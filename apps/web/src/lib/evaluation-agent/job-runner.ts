import type { SupabaseClient } from '@supabase/supabase-js'
import {
  getEffectiveCohortEvaluationSettings,
  getEffectiveEvaluationSettings,
  type EffectiveEvaluationSettings,
} from '@/lib/profiles/settings-manager'
import { getUserEffectiveEvaluationSettings } from '@/lib/profiles/user-evaluation-config'
import { resolveEvaluationProfileRuntime } from '@/lib/profiles/evaluation-profiles'
import type { EvaluationMetric, Judge, VideoAnalysisNormalizedOutput } from '@/lib/types'
import { formatDeckEvidence, normalizeDeckEvidence } from './deck-evidence'
import { getSafeErrorMessage } from './errors'
import { incrementReviewerWorkloads, selectReviewers } from './judge-selection'
import {
  clearEvaluationJobArtifacts,
  claimEvaluationJob,
  createEvaluationJob,
  getEvaluationJob,
  saveEvaluationEvidence,
  saveEvaluationReport,
} from './persistence'
import { buildSanitizedEvidencePackage } from './prompt-security'
import { updateJobProgress } from './progress'
import { runResearchAgent } from './research-agent'
import { aggregateReviewerReports } from './report-aggregator'
import { runGeminiProductionReviewerPanel, type GeminiProductionReviewMaterial } from './gemini-production-reviewer'
import { withOpikSpan, withOpikTrace } from '@/lib/observability/opik'
import {
  GEMINI_DIRECT_JUDGES,
  GEMINI_DIRECT_RUBRICS,
  runGeminiDirectPdfLab,
  type GeminiDirectJudge,
  type GeminiDirectLabResult,
  type GeminiDirectRubric,
  type GeminiDirectReviewRow,
} from './gemini-direct-pdf-lab'
import { runOpenAIDirectPdfLab } from './openai-direct-pdf-lab'
import type { DeckEvidence, EvaluationDepth, EvaluationReportSummary, ReviewerEvaluationResult, SanitizedEvidencePackage, StartEvaluationInput } from './types'
import {
  buildJudgeOwnedCompatibilitySummary,
  buildJudgeOwnedReviewerEvaluations,
  DEFAULT_PITCH_DECK_JUDGE_IDS,
  DEFAULT_PITCH_DECK_TEMPLATE,
  isDefaultPitchDeckJudgeSelection,
  isDefaultPitchDeckRubric,
} from './judge-owned-scoring'
import { readSharedEvidence } from './shared-evidence-reader'
import { PITCH_DECK_SCORING_CONFIG } from './scoring-config'
import { isQuestionPanelSnapshot, QUESTION_PANEL_TEMPLATE, questionPanelMaterial } from './question-panel/job'
import { runQuestionPanel } from './question-panel/run'
import { isJudgeOwnedModelSnapshot } from '@/lib/evaluation/reports/report-contract'
import { fetchMaterial } from '@/lib/workspace/material-storage-server'

type DeckRow = {
  deck_id: string
  team_id: string
  team_name: string
  cohort_id?: string | null
  file_url: string
  status: string
  content_type?: string | null
  submitted_by_user_id?: string | null
}

function getVisionMimeType(deck: DeckRow): string {
  if (deck.content_type === 'image') {
    const lower = deck.file_url.toLowerCase()
    if (lower.includes('.jpg') || lower.includes('.jpeg')) return 'image/jpeg'
    if (lower.includes('.webp')) return 'image/webp'
    return 'image/png'
  }

  return 'application/pdf'
}

function getStoredDisplayName(fileUrl: string): string | null {
  try {
    const parsed = new URL(fileUrl)
    const rawName = parsed.pathname.split('/').filter(Boolean).pop()
    if (!rawName) return null
    const decoded = decodeURIComponent(rawName)
    return decoded.replace(/^\d+-/, '') || null
  } catch {
    const rawName = fileUrl.split('?')[0]?.split('/').filter(Boolean).pop()
    return rawName ? decodeURIComponent(rawName).replace(/^\d+-/, '') : null
  }
}

function getVisionDisplayName(deck: DeckRow): string {
  const storedName = getStoredDisplayName(deck.file_url)
  if (storedName) return storedName

  if (deck.content_type === 'image') {
    const lower = deck.file_url.toLowerCase()
    const extension = lower.includes('.jpg') || lower.includes('.jpeg')
      ? 'jpg'
      : lower.includes('.webp')
        ? 'webp'
        : 'png'
    return `version-${deck.deck_id}.${extension}`
  }

  return `version-${deck.deck_id}.pdf`
}

async function getAgentEvaluationSettings(
  ownerUserId: string | null | undefined,
  teamId: string,
  cohortId: string | null | undefined,
  db: SupabaseClient
): Promise<EffectiveEvaluationSettings> {
  if (cohortId) {
    return getEffectiveCohortEvaluationSettings(cohortId, db)
  }

  if (!ownerUserId) {
    return getEffectiveEvaluationSettings(teamId, db)
  }

  return getUserEffectiveEvaluationSettings({
    db,
    ownerUserId,
    teamId,
  })
}

function directRubricsFromEvaluationMetrics(metrics: EvaluationMetric[]): GeminiDirectRubric[] {
  if (!metrics.length) return GEMINI_DIRECT_RUBRICS
  const defaultIds = new Set(GEMINI_DIRECT_RUBRICS.map((rubric) => rubric.id))
  const metricIds = new Set(metrics.map((metric) => metric.id))
  const defaultMatches = GEMINI_DIRECT_RUBRICS.filter((rubric) => metricIds.has(rubric.id)).length
  if (defaultMatches === GEMINI_DIRECT_RUBRICS.length && metrics.length === GEMINI_DIRECT_RUBRICS.length) {
    return GEMINI_DIRECT_RUBRICS
  }

  return metrics.map((metric) => {
    const subcriteria = metric.subcriteria?.length ? metric.subcriteria : [{
      id: metric.id,
      name: metric.name,
      weight: 100,
      description: metric.description,
    }]

    return {
      id: metric.id || metric.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
      name: metric.name,
      purpose: metric.description,
      criteria: subcriteria.map((criterion) => ({
        id: criterion.id || criterion.name.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
        name: criterion.name,
        weight: Number(criterion.weight ?? Math.round(100 / subcriteria.length)),
        description: criterion.description || metric.description,
      })),
    }
  }).filter((rubric) => rubric.id && !defaultIds.has(`legacy_${rubric.id}`))
}

async function getDeckForEvaluation(db: SupabaseClient, deckId: string): Promise<DeckRow> {
  const { data, error } = await db
    .from('decks')
    .select('deck_id, team_id, cohort_id, file_url, status, content_type, submitted_by_user_id, teams(team_name)')
    .eq('deck_id', deckId)
    .single()

  if (error || !data) {
    throw new Error('Version not found')
  }

  const raw = data as Record<string, unknown>
  const teamName = (raw.teams as { team_name?: string } | null)?.team_name ?? 'Unknown'

  return { ...raw, team_name: teamName } as DeckRow
}

type DeckReadResult = { evidence: DeckEvidence; model: string; durationMs: number; rawOutput: unknown }

const DIRECT_JUDGE_ID_BY_SYSTEM_JUDGE_ID: Record<string, string> = {
  J101: 'LIVE_EARLY_VISION',
  J102: 'LIVE_FINANCIAL_RISK',
  J103: 'LIVE_TECHNICAL_DILIGENCE',
  J104: 'LIVE_DESIGN_STORY',
  J105: 'LIVE_MARKET_ADOPTION',
  J106: 'LIVE_PRODUCT_GROWTH',
  J107: 'LIVE_ENTERPRISE_SALES',
  J108: 'LIVE_IMPACT_MISSION',
  J109: 'LIVE_FOUNDER_RESILIENCE',
  J110: 'LIVE_DATA_METRICS',
}

function shouldReviewOriginalMaterialDirectly(deck: DeckRow): boolean {
  return (deck.content_type ?? 'pdf') !== 'video'
}

function getDirectReviewMaterial(deck: DeckRow): GeminiProductionReviewMaterial {
  return {
    fileUrl: deck.file_url,
    fileName: getVisionDisplayName(deck),
    mimeType: getVisionMimeType(deck),
  }
}

function buildDirectMaterialDeckRead(deck: DeckRow): DeckReadResult {
  return {
    evidence: normalizeDeckEvidence({
      startup_name: deck.team_name,
      summary: 'The original uploaded material is reviewed directly by the configured vision model in the reviewer step.',
      problem: 'Reviewed directly from the attached original material.',
      solution: 'Reviewed directly from the attached original material.',
      market: 'Reviewed directly from the attached original material.',
      business_model: 'Reviewed directly from the attached original material.',
      traction: 'Reviewed directly from the attached original material.',
      team: 'Reviewed directly from the attached original material.',
      financials: 'Reviewed directly from the attached original material.',
      ask: 'Reviewed directly from the attached original material.',
      visual_quality: 'Reviewed directly from the attached original material.',
      chart_quality: 'Reviewed directly from the attached original material.',
      strengths: [],
      risks: [],
      missing_information: [],
    }),
    model: 'direct-original-material',
    durationMs: 0,
    rawOutput: {
      pipeline: 'direct_original_material',
      note: 'Deck reader extraction was bypassed so the selected reviewers can inspect the original uploaded asset directly.',
    },
  }
}

async function readEvidenceForDeck(db: SupabaseClient, deck: DeckRow): Promise<DeckReadResult> {
  if ((deck.content_type ?? 'pdf') !== 'video') {
    throw new Error('PDF and image evaluations must use the direct original-material reviewer pipeline.')
  }

  // For video decks, pull the existing analysis. If not ready, run the pipeline inline.
  const { data: existing } = await db
    .from('video_analyses')
    .select('normalized_output, model_used')
    .eq('deck_id', deck.deck_id)
    .maybeSingle()

  let normalizedOutput: VideoAnalysisNormalizedOutput | null =
    (existing?.normalized_output as VideoAnalysisNormalizedOutput | null) ?? null

  if (!normalizedOutput) {
    const { runVideoPipeline } = await import('@/lib/media/video-pipeline')
    const result = await runVideoPipeline(deck.deck_id, db)
    normalizedOutput = result.normalizedOutput
  }

  if (!normalizedOutput) {
    throw new Error('Video analysis is not yet complete. Please retry in a moment.')
  }

  const evidence = normalizeDeckEvidence({
    startup_name: deck.team_name,
    summary: normalizedOutput.summary,
    problem: normalizedOutput.problem,
    solution: normalizedOutput.solution,
    market: normalizedOutput.market,
    business_model: normalizedOutput.business_model,
    traction: normalizedOutput.traction,
    team: normalizedOutput.team,
    financials: 'Not stated',
    ask: 'Not stated',
    visual_quality: normalizedOutput.delivery_notes.join('; ') || 'Not stated',
    chart_quality: 'Not stated (video pitch)',
    strengths: normalizedOutput.strengths,
    risks: normalizedOutput.risks,
    missing_information: normalizedOutput.unanswered_questions,
  })

  return {
    evidence,
    model: (existing?.model_used as string | null) ?? 'gemini',
    durationMs: 0,
    rawOutput: JSON.stringify(normalizedOutput),
  }
}

async function getJudgesByIdsForDeck(
  db: SupabaseClient,
  teamId: string,
  cohortId: string | null | undefined,
  judgeIds: string[]
): Promise<Judge[]> {
  if (judgeIds.length === 0) return []

  return selectReviewers({
    db,
    teamId,
    cohortId,
    mode: 'manual',
    requestedJudgeIds: judgeIds,
    count: judgeIds.length,
  })
}

async function runProductionReviewerPanel(input: {
  judges: Judge[]
  evidence: SanitizedEvidencePackage
  settings: EffectiveEvaluationSettings
  evaluationDepth: EvaluationDepth
  material?: GeminiProductionReviewMaterial
}): Promise<ReviewerEvaluationResult[]> {
  return runGeminiProductionReviewerPanel(input)
}

async function fetchOriginalMaterialBytes(fileUrl: string): Promise<Uint8Array> {
  const response = await fetchMaterial(fileUrl)
  if (!response.ok) {
    throw new Error(`Failed to download original material: ${response.status}`)
  }
  return new Uint8Array(await response.arrayBuffer())
}

function directJudgeForSourceJudge(judge: Judge): GeminiDirectJudge {
  const directJudgeId = DIRECT_JUDGE_ID_BY_SYSTEM_JUDGE_ID[judge.judge_id] || judge.judge_id
  const defaultJudge = GEMINI_DIRECT_JUDGES.find((candidate) => candidate.id === directJudgeId)
  if (defaultJudge) return defaultJudge

  return {
    id: directJudgeId,
    name: judge.name,
    role: judge.role_label || judge.title || 'Custom Reviewer',
    title: judge.title || judge.role_label || 'Reviewer',
    expertise: judge.expertise || judge.traits?.industry_focus?.join(', ') || 'General evaluation',
    personality: judge.personality || judge.traits?.form_notes || 'Evidence-focused and consistent',
    strategy: judge.investment_strategy || judge.traits?.prompt_override || 'Evaluate using the selected rubric and visible evidence.',
  }
}

function uniqueTop(items: string[], limit = 5): string[] {
  const seen = new Set<string>()
  const output: string[] = []
  for (const item of items) {
    const normalized = item.trim()
    if (!normalized || seen.has(normalized.toLowerCase())) continue
    seen.add(normalized.toLowerCase())
    output.push(normalized)
    if (output.length >= limit) break
  }
  return output
}

function directRowsByJudge(rows: GeminiDirectReviewRow[]) {
  const groups = new Map<string, GeminiDirectReviewRow[]>()
  for (const row of rows) {
    if (!groups.has(row.judge_id)) groups.set(row.judge_id, [])
    groups.get(row.judge_id)?.push(row)
  }
  return groups
}

function mean(values: number[]) {
  return values.length
    ? Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2))
    : 0
}

function directRecommendationVote(rows: GeminiDirectReviewRow[], passFail: boolean): 'Y' | 'N' {
  const votes = rows
    .map((row) => (row.recommendation || '').toLowerCase())
    .filter(Boolean)
  if (votes.some((vote) => vote === 'yes')) return 'Y'
  if (votes.length > 0 && votes.every((vote) => vote === 'no')) return 'N'
  return passFail ? 'Y' : 'N'
}

function directRowRunMode(row: GeminiDirectReviewRow): EvaluationDepth {
  return row.run_mode === 'full' ? 'detailed' : 'fast'
}

function directRowToRubricEvaluation(row: GeminiDirectReviewRow) {
  return {
    rubric_id: row.rubric_id,
    rubric_name: row.rubric_name,
    run_mode: directRowRunMode(row),
    overall_score: typeof row.overall_score === 'number' ? row.overall_score : null,
    recommendation: row.recommendation || null,
    strengths: row.strengths || [],
    concerns: row.concerns || [],
    recommendations: row.recommendations || [],
    judge_specific_take: row.judge_specific_take || null,
    visual_grounding: row.overall_visual_grounding || null,
    criterion_scores: row.scores || null,
    criterion_reasoning: row.criterion_reasoning || null,
    slide_references: row.slide_references || null,
    repaired_json: Boolean(row.repaired_json),
    error: row.error || null,
    raw_response: row,
  }
}

function directRowsToReviewerEvaluations(input: {
  result: GeminiDirectLabResult
  sourceJudges: Judge[]
  directJudges: GeminiDirectJudge[]
}): ReviewerEvaluationResult[] {
  const provider = input.result.model.startsWith('gpt-') ? 'openai' : 'gemini'
  const sourceJudgeByDirectId = new Map(input.directJudges.map((directJudge, index) => [
    directJudge.id,
    input.sourceJudges[index],
  ]))

  return [...directRowsByJudge(input.result.rows).entries()].map(([directJudgeId, rows]) => {
    const sourceJudge = sourceJudgeByDirectId.get(directJudgeId)
    if (!sourceJudge) {
      throw new Error(`Direct PDF result returned unknown judge id: ${directJudgeId}`)
    }
    const validScores = rows
      .map((row) => row.overall_score)
      .filter((score): score is number => typeof score === 'number')
    const overallScore = mean(validScores)
    const passFail = overallScore >= 70
    const criterionScores = Object.fromEntries(rows.map((row) => [
      row.rubric_id,
      typeof row.overall_score === 'number' ? row.overall_score : 0,
    ]))
    const criterionReasoning = Object.fromEntries(rows.map((row) => [
      row.rubric_id,
      row.judge_specific_take ||
        row.overall_visual_grounding ||
        row.concerns?.[0] ||
        row.strengths?.[0] ||
        row.error ||
        'No direct row reasoning returned.',
    ]))

    return {
      judge: sourceJudge,
      overall_score: overallScore,
      pass_fail: passFail,
      recommend_vote: directRecommendationVote(rows, passFail),
      criterion_scores: criterionScores,
      criterion_reasoning: criterionReasoning,
      comments: rows
        .map((row) => row.judge_specific_take || row.overall_visual_grounding)
        .find((text): text is string => Boolean(text?.trim())) || `${sourceJudge.name} completed a direct PDF review.`,
      rejection_reasons: passFail ? [] : rows.flatMap((row) => row.error ? [row.error] : []),
      pros: uniqueTop(rows.flatMap((row) => row.strengths || [])),
      cons: uniqueTop(rows.flatMap((row) => row.concerns?.length ? row.concerns : row.error ? [row.error] : [])),
      recommendations: uniqueTop(rows.flatMap((row) => row.recommendations || [])),
      prompt_used: `${provider}-direct-pdf-lab`,
      raw_response: {
        pipeline: `${provider}_direct_pdf_lab`,
        direct_judge_id: directJudgeId,
        run_mode: input.result.run_mode,
        rows,
      },
      rubric_evaluations: rows.map(directRowToRubricEvaluation),
    }
  })
}

function directLabResultToSummary(input: {
  result: GeminiDirectLabResult
  reviewerEvaluations: ReviewerEvaluationResult[]
}): EvaluationReportSummary {
  const criteriaAverages = Object.fromEntries(input.result.by_rubric.map((rubric) => [
    GEMINI_DIRECT_RUBRICS.find((candidate) => candidate.name === rubric.name)?.id || rubric.name,
    rubric.mean,
  ]))
  const reviewerCount = input.reviewerEvaluations.length
  const passCount = input.reviewerEvaluations.filter((evaluation) => evaluation.pass_fail).length

  return {
    average_score: input.result.summary.mean,
    pass_count: passCount,
    reviewer_count: reviewerCount,
    pass_rate: reviewerCount ? Number(((passCount / reviewerCount) * 100).toFixed(0)) : 0,
    decision: input.result.summary.error_count > 0
      ? 'partial'
      : passCount > reviewerCount / 2
        ? 'recommended'
        : 'not_recommended',
    criteria_averages: criteriaAverages,
    strengths: uniqueTop(input.result.rows.flatMap((row) => row.strengths || [])),
    concerns: uniqueTop(input.result.rows.flatMap((row) => row.concerns?.length ? row.concerns : row.error ? [row.error] : [])),
    recommendations: uniqueTop(input.result.rows.flatMap((row) => row.recommendations || [])),
  }
}

async function runDirectLabProductionPipeline(input: {
  material: GeminiProductionReviewMaterial
  judges: Judge[]
  evaluationDepth: EvaluationDepth
  settings: EffectiveEvaluationSettings
}): Promise<{
  result: GeminiDirectLabResult
  reviewerEvaluations: ReviewerEvaluationResult[]
  summary: EvaluationReportSummary
}> {
  const directJudges = input.judges.map(directJudgeForSourceJudge)
  const runDirectPdfLab = input.material.mimeType === 'application/pdf'
    ? runOpenAIDirectPdfLab
    : runGeminiDirectPdfLab
  const result = await runDirectPdfLab({
    fileBytes: await fetchOriginalMaterialBytes(input.material.fileUrl),
    fileName: input.material.fileName,
    mimeType: input.material.mimeType,
    runMode: input.evaluationDepth === 'detailed' ? 'full' : 'fast',
    rubrics: directRubricsFromEvaluationMetrics(input.settings.evaluation_metrics),
    judges: directJudges,
    guidancePrompt: input.settings.guidance_prompt,
  })
  const reviewerEvaluations = directRowsToReviewerEvaluations({
    result,
    sourceJudges: input.judges,
    directJudges,
  })

  return {
    result,
    reviewerEvaluations,
    summary: directLabResultToSummary({ result, reviewerEvaluations }),
  }
}

export async function startEvaluationJob(input: {
  db: SupabaseClient
  payload: StartEvaluationInput
}): Promise<string> {
  return withOpikTrace({
    project: 'trieval-evaluation-agent',
    name: 'evaluation_agent.start_job',
    tags: ['trieval-evaluation-agent', 'job-start'],
    input: {
      deck_id: input.payload.deckId,
      mode: input.payload.mode,
      evaluation_depth: input.payload.evaluationDepth,
      reviewer_selection: input.payload.reviewerSelection,
      requested_judge_count: input.payload.requestedJudgeIds.length,
      evaluation_profile_id: input.payload.evaluationProfileId || null,
    },
    metadata: {
      deck_id: input.payload.deckId,
      mode: input.payload.mode,
      evaluation_depth: input.payload.evaluationDepth,
    },
    output: (jobId) => ({ job_id: jobId }),
  }, async () => {
    const deck = await withOpikSpan({
      name: 'evaluation.start.load_deck',
      type: 'tool',
      input: { deck_id: input.payload.deckId },
      output: (row) => ({
        deck_id: row.deck_id,
        team_id: row.team_id,
        cohort_id: row.cohort_id || null,
        content_type: row.content_type || null,
        status: row.status,
      }),
    }, () => getDeckForEvaluation(input.db, input.payload.deckId))
    const profileRuntime = await resolveEvaluationProfileRuntime({
      db: input.db,
      ownerUserId: deck.submitted_by_user_id,
      teamId: deck.team_id,
      cohortId: deck.cohort_id,
      explicitProfileId: input.payload.evaluationProfileId,
    })
    const settings = profileRuntime?.settings
      ?? await getAgentEvaluationSettings(deck.submitted_by_user_id, deck.team_id, deck.cohort_id, input.db)
    const hasManualPayloadSelection =
      input.payload.reviewerSelection === 'manual' && input.payload.requestedJudgeIds.length > 0
    const reviewerSelection = hasManualPayloadSelection
      ? input.payload.reviewerSelection
      : profileRuntime?.reviewerSelection ?? input.payload.reviewerSelection
    const requestedJudgeIds = hasManualPayloadSelection
      ? input.payload.requestedJudgeIds
      : profileRuntime?.requestedJudgeIds ?? input.payload.requestedJudgeIds
    const manualUsesDefaultPanel = hasManualPayloadSelection &&
      isDefaultPitchDeckJudgeSelection(requestedJudgeIds)
    const usesJudgeOwnedTemplate = isDefaultPitchDeckRubric(settings.evaluation_metrics) &&
      (!hasManualPayloadSelection || manualUsesDefaultPanel) &&
      profileRuntime?.profile.source_type !== 'custom'
    const defaultTemplateJudgeIds = !hasManualPayloadSelection &&
      (profileRuntime?.candidateJudgeIds.length || 0) === 0 &&
      usesJudgeOwnedTemplate
      ? [...DEFAULT_PITCH_DECK_JUDGE_IDS]
      : []
    const candidateJudgeIds = profileRuntime?.candidateJudgeIds.length
      ? profileRuntime.candidateJudgeIds
      : defaultTemplateJudgeIds
    const reviewerCount = hasManualPayloadSelection
      ? requestedJudgeIds.length
      : candidateJudgeIds.length || undefined
    const selectedJudges = await withOpikSpan({
      name: 'evaluation.start.select_reviewers',
      type: 'tool',
      input: {
        team_id: deck.team_id,
        cohort_id: deck.cohort_id || null,
        reviewer_selection: reviewerSelection,
        requested_judge_ids: requestedJudgeIds,
        candidate_judge_ids: candidateJudgeIds,
        avoid_previous_judges: usesJudgeOwnedTemplate ? false : input.payload.avoidPreviousJudges,
      },
      output: (selected) => ({
        judge_count: selected.length,
        judge_ids: selected.map((judge) => judge.judge_id),
        judge_names: selected.map((judge) => judge.name),
      }),
    }, () => selectReviewers({
      db: input.db,
      teamId: deck.team_id,
      cohortId: deck.cohort_id ?? null,
      mode: reviewerSelection,
      requestedJudgeIds,
      candidateJudgeIds,
      avoidPreviousJudges: usesJudgeOwnedTemplate ? false : input.payload.avoidPreviousJudges,
      count: reviewerCount,
    }))
    const defaultJudgeOrder = new Map<string, number>(
      DEFAULT_PITCH_DECK_JUDGE_IDS.map((judgeId, index) => [judgeId, index])
    )
    const judges = usesJudgeOwnedTemplate
      ? [...selectedJudges].sort((left, right) =>
          (defaultJudgeOrder.get(left.judge_id) ?? 999) - (defaultJudgeOrder.get(right.judge_id) ?? 999))
      : selectedJudges
    // Read once, so the job and its profile snapshot always name the same method.
    const scoringMethod = usesJudgeOwnedTemplate ? PITCH_DECK_SCORING_CONFIG.method : undefined
    const jobId = await createEvaluationJob({
      db: input.db,
      payload: {
        ...input.payload,
        teamId: deck.team_id,
        cohortId: deck.cohort_id ?? null,
        evaluationProfileId: profileRuntime?.profile.source_type === 'custom' ? profileRuntime.profile.profile_id : null,
        reviewerSelection,
        requestedJudgeIds,
        avoidPreviousJudges: usesJudgeOwnedTemplate ? false : input.payload.avoidPreviousJudges,
      },
      settings,
      selectedJudgeIds: judges.map((judge) => judge.judge_id),
      usesJudgeOwnedTemplate,
      scoringMethod,
      profileSnapshot: {
        ...(profileRuntime?.snapshot || {}),
        ...(usesJudgeOwnedTemplate
          ? { evaluation_template: scoringMethod === 'jev-questions' ? QUESTION_PANEL_TEMPLATE : DEFAULT_PITCH_DECK_TEMPLATE }
          : {}),
      },
      materialContentType: deck.content_type ?? 'pdf',
    })

    try {
      await incrementReviewerWorkloads(input.db, judges)
    } catch (error) {
      try {
        await updateJobProgress({ db: input.db, jobId, step: 'failed', status: 'failed', errorMessage: getSafeErrorMessage(error) })
      } catch (recoveryError) {
        console.error('[evaluation-agent] Failed to record startup failure:', recoveryError)
      }
      throw error
    }

    return jobId
  })
}

export async function runEvaluationJob(input: {
  db: SupabaseClient
  jobId: string
  resetArtifacts?: boolean
  claimed?: boolean
}): Promise<void> {
  await withOpikTrace({
    project: 'trieval-evaluation-agent',
    name: 'evaluation_agent.job',
    threadId: input.jobId,
    tags: ['trieval-evaluation-agent', 'evaluation-job'],
    input: {
      job_id: input.jobId,
      reset_artifacts: Boolean(input.resetArtifacts),
    },
    metadata: {
      job_id: input.jobId,
      reset_artifacts: Boolean(input.resetArtifacts),
    },
    output: (executed) => ({
      job_id: input.jobId,
      status: executed ? 'completed' : 'not_claimed',
    }),
  }, () => runEvaluationJobInner(input))
}

async function runEvaluationJobInner(input: {
  db: SupabaseClient
  jobId: string
  resetArtifacts?: boolean
  claimed?: boolean
}): Promise<boolean> {
  if (!input.claimed && !await claimEvaluationJob(input.db, input.jobId, input.resetArtifacts ? 'failed' : 'queued')) return false
  let deckId: string | null = null
  try {
    const job = await withOpikSpan({
      name: 'evaluation.load_job',
      type: 'tool',
      input: { job_id: input.jobId },
      output: (loadedJob) => ({
        job_id: loadedJob.job_id,
        deck_id: loadedJob.deck_id,
        mode: loadedJob.mode,
        evaluation_depth: loadedJob.evaluation_depth,
        selected_judge_count: loadedJob.selected_judge_ids.length,
        evaluation_profile_id: loadedJob.evaluation_profile_id || null,
      }),
    }, () => getEvaluationJob(input.db, input.jobId))
    if (job.status !== 'running') return false
    deckId = job.deck_id

    if (input.resetArtifacts) {
      await withOpikSpan({
        name: 'evaluation.clear_artifacts',
        type: 'tool',
        input: { job_id: input.jobId },
        output: () => ({ cleared: true }),
      }, () => clearEvaluationJobArtifacts(input.db, input.jobId))
    }

    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'preparing',
      status: 'running',
    })

    const deck = await withOpikSpan({
      name: 'evaluation.load_deck',
      type: 'tool',
      input: { deck_id: job.deck_id },
      output: (row) => ({
        deck_id: row.deck_id,
        team_id: row.team_id,
        team_name: row.team_name,
        cohort_id: row.cohort_id || null,
        content_type: row.content_type || null,
      }),
    }, () => getDeckForEvaluation(input.db, job.deck_id))
    await setDeckEvaluationStatus(input.db, deck.deck_id, 'evaluating')
    const profileRuntime = await withOpikSpan({
      name: 'evaluation.resolve_profile_runtime',
      type: 'tool',
      input: {
        owner_user_id: deck.submitted_by_user_id || null,
        team_id: deck.team_id,
        cohort_id: deck.cohort_id || null,
        evaluation_profile_id: job.evaluation_profile_id || null,
      },
      output: (runtime) => ({
        has_profile_runtime: Boolean(runtime),
        profile_id: runtime?.profile.profile_id || null,
        source_type: runtime?.profile.source_type || null,
        candidate_judge_count: runtime?.candidateJudgeIds?.length || 0,
      }),
    }, () => resolveEvaluationProfileRuntime({
      db: input.db,
      ownerUserId: deck.submitted_by_user_id,
      teamId: deck.team_id,
      cohortId: deck.cohort_id,
      explicitProfileId: job.evaluation_profile_id,
    }))
    const liveSettings = profileRuntime?.settings
      ?? await getAgentEvaluationSettings(deck.submitted_by_user_id, deck.team_id, deck.cohort_id, input.db)
    const settings = {
      ...liveSettings,
      evaluation_metrics: Array.isArray(job.rubric_snapshot?.metrics) && job.rubric_snapshot.metrics.length > 0
        ? job.rubric_snapshot.metrics
        : liveSettings.evaluation_metrics,
      rejection_reasons: Array.isArray(job.rubric_snapshot?.rejection_reasons)
        ? job.rubric_snapshot.rejection_reasons
        : liveSettings.rejection_reasons,
      evaluation_prompt_template: job.prompt_snapshot || liveSettings.evaluation_prompt_template,
    }
    const judges = await withOpikSpan({
      name: 'evaluation.load_selected_judges',
      type: 'tool',
      input: {
        team_id: deck.team_id,
        cohort_id: deck.cohort_id || null,
        selected_judge_ids: job.selected_judge_ids,
      },
      output: (loadedJudges) => ({
        judge_count: loadedJudges.length,
        judge_ids: loadedJudges.map((judge) => judge.judge_id),
        judge_names: loadedJudges.map((judge) => judge.name),
      }),
    }, () => getJudgesByIdsForDeck(input.db, deck.team_id, deck.cohort_id, job.selected_judge_ids))

    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'reading_deck',
      status: 'running',
    })
    const directReviewMaterial = shouldReviewOriginalMaterialDirectly(deck)
      ? getDirectReviewMaterial(deck)
      : undefined
    const deckRead = directReviewMaterial
      ? buildDirectMaterialDeckRead(deck)
      : await withOpikSpan({
        name: 'evaluation.read_evidence',
        type: 'tool',
        input: {
          deck_id: deck.deck_id,
          content_type: deck.content_type || null,
        },
        output: (read) => ({
          model: read.model,
          duration_ms: read.durationMs,
          evidence_summary: read.evidence.summary,
          missing_information_count: read.evidence.missing_information.length,
        }),
      }, () => readEvidenceForDeck(input.db, deck))

    let researchEvidence = null
    if (job.mode === 'research') {
      await updateJobProgress({
        db: input.db,
        jobId: input.jobId,
        step: 'researching',
        status: 'running',
      })

      try {
        researchEvidence = await withOpikSpan({
          name: 'evaluation.research_agent',
          type: 'tool',
          input: {
            startup_name: deckRead.evidence.startup_name,
            summary: deckRead.evidence.summary,
          },
          output: (evidence) => ({
            configured: Boolean(evidence),
            summary: evidence ? String(evidence).slice(0, 500) : null,
          }),
        }, () => runResearchAgent(deckRead.evidence))
        if (!researchEvidence) {
          await input.db
            .from('evaluation_job_events')
            .insert({
              job_id: input.jobId,
              step: 'researching',
              status: 'completed',
              message: 'Internet research is not configured. Continuing with deck evidence.',
            })
        }
      } catch (researchError) {
        await input.db
          .from('evaluation_job_events')
          .insert({
            job_id: input.jobId,
            step: 'researching',
            status: 'failed',
            message: 'Internet research could not complete. Continuing with deck evidence.',
          })
        console.warn('[evaluation-agent] Research failed; continuing with standard evidence.', researchError)
      }
    }

    const sanitizedEvidence = buildSanitizedEvidencePackage({
      deckEvidence: deckRead.evidence,
      researchEvidence,
      userNotes: job.user_notes,
    })

    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'reviewing',
      status: 'running',
    })

    let directLabResult: GeminiDirectLabResult | null = null
    let sharedEvidenceLedger: Awaited<ReturnType<typeof readSharedEvidence>> | null = null
    let questionPanelLedger: Record<string, unknown> | null = null
    let reviewerEvaluations: ReviewerEvaluationResult[]
    let summary: EvaluationReportSummary

    if (isJudgeOwnedModelSnapshot(job.model_snapshot) && isQuestionPanelSnapshot(job.model_snapshot)) {
      // 'jev-questions' (scoring-config.ts): Jev answers each judge's questions
      // from the deck's text and slide images; code scores; DeepSeek writes.
      const panelRun = await withOpikSpan({
        name: 'evaluation.jev_question_panel',
        type: 'tool',
        input: {
          content_type: deck.content_type || 'pdf',
          judge_count: judges.length,
        },
        output: (run) => ({
          reviewer_count: run.reviewerEvaluations.length,
          panel_score: run.summary.average_score,
        }),
      }, async () => runQuestionPanel({
        judges,
        evaluationDepth: job.evaluation_depth,
        material: await questionPanelMaterial({
          mimeType: directReviewMaterial?.mimeType ?? null,
          bytes: directReviewMaterial ? await fetchOriginalMaterialBytes(directReviewMaterial.fileUrl) : undefined,
          // A video pitch has no file Jev can read: it gets the video analysis as text.
          text: directReviewMaterial ? null : formatDeckEvidence(deckRead.evidence),
        }),
      }))
      questionPanelLedger = panelRun.ledger
      reviewerEvaluations = panelRun.reviewerEvaluations
      summary = panelRun.summary
    } else if (isJudgeOwnedModelSnapshot(job.model_snapshot)) {
      const rubrics = directRubricsFromEvaluationMetrics(settings.evaluation_metrics)
      const pdfBytes = directReviewMaterial?.mimeType === 'application/pdf'
        ? await fetchOriginalMaterialBytes(directReviewMaterial.fileUrl)
        : undefined
      sharedEvidenceLedger = await withOpikSpan({
        name: 'evaluation.shared_canonical_evidence',
        type: 'tool',
        input: {
          content_type: deck.content_type || 'pdf',
          category_count: rubrics.length,
          evidence_passes_per_category: 3,
        },
        output: (ledger) => ({
          category_count: ledger.categories.length,
          criterion_count: ledger.categories.reduce((sum, category) => sum + category.criteria.length, 0),
          unavailable_count: ledger.categories.flatMap((category) => category.criteria).filter((criterion) => criterion.level === null).length,
        }),
      }, () => readSharedEvidence({
        rubrics,
        settings,
        material: directReviewMaterial,
        pdfBytes,
        textEvidence: directReviewMaterial ? undefined : sanitizedEvidence.text,
      }))
      reviewerEvaluations = buildJudgeOwnedReviewerEvaluations({
        judges,
        rubrics,
        ledger: sharedEvidenceLedger,
        evaluationDepth: job.evaluation_depth,
      })
      summary = buildJudgeOwnedCompatibilitySummary(reviewerEvaluations)
    } else if (directReviewMaterial) {
      const directProvider = directReviewMaterial.mimeType === 'application/pdf' ? 'openai' : 'gemini'
      const directRun = await withOpikSpan({
        name: `evaluation.${directProvider}_direct_original_material`,
        type: 'tool',
        input: {
          file_name: directReviewMaterial.fileName,
          mime_type: directReviewMaterial.mimeType,
          judge_count: judges.length,
          evaluation_depth: job.evaluation_depth,
          metric_count: settings.evaluation_metrics.length,
        },
        output: (run) => ({
          row_count: run.result.rows.length,
          valid_count: run.result.summary.valid_count,
          error_count: run.result.summary.error_count,
          mean_score: run.result.summary.mean,
          reviewer_count: run.reviewerEvaluations.length,
          decision: run.summary.decision,
        }),
      }, () => runDirectLabProductionPipeline({
        material: directReviewMaterial,
        judges,
        evaluationDepth: job.evaluation_depth,
        settings,
      }))
      directLabResult = directRun.result
      reviewerEvaluations = directRun.reviewerEvaluations
      summary = directRun.summary
    } else {
      reviewerEvaluations = await withOpikSpan({
        name: 'evaluation.production_reviewer_panel',
        type: 'tool',
        input: {
          judge_count: judges.length,
          metric_count: settings.evaluation_metrics.length,
          evaluation_depth: job.evaluation_depth,
        },
        output: (evaluations) => ({
          reviewer_count: evaluations.length,
          scores: evaluations.map((evaluation) => evaluation.overall_score),
          pass_count: evaluations.filter((evaluation) => evaluation.pass_fail).length,
        }),
      }, () => runProductionReviewerPanel({
        judges,
        evidence: sanitizedEvidence,
        settings,
        evaluationDepth: job.evaluation_depth,
      }))
      summary = aggregateReviewerReports({
        reviewerEvaluations,
        metrics: settings.evaluation_metrics,
      })
    }

    await withOpikSpan({
      name: 'evaluation.save_evidence',
      type: 'tool',
      input: {
        job_id: input.jobId,
        deck_id: deck.deck_id,
        prompt_injection_findings: sanitizedEvidence.promptInjectionFindings,
      },
      output: () => ({ saved: true }),
    }, () => saveEvaluationEvidence({
      db: input.db,
      jobId: input.jobId,
      deckId: deck.deck_id,
      deckEvidence: deckRead.evidence,
      researchEvidence,
      sanitizedEvidenceText: sanitizedEvidence.text,
      promptInjectionFindings: sanitizedEvidence.promptInjectionFindings,
      rawModelOutput: {
        deck_reader_model: deckRead.model,
        deck_reader_duration_ms: deckRead.durationMs,
        deck_reader_raw: deckRead.rawOutput,
        direct_pdf_lab_result: directLabResult,
        shared_evidence_ledger: sharedEvidenceLedger,
        ...(questionPanelLedger ? { question_panel: questionPanelLedger } : {}),
      },
    }))

    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'building_report',
      status: 'running',
    })

    await withOpikSpan({
      name: 'evaluation.save_report',
      type: 'tool',
      input: {
        job_id: input.jobId,
        deck_id: deck.deck_id,
        team_id: deck.team_id,
        decision: summary.decision,
        average_score: summary.average_score,
        reviewer_count: summary.reviewer_count,
      },
      output: () => ({ saved: true }),
    }, () => saveEvaluationReport({
      db: input.db,
      jobId: input.jobId,
      deckId: deck.deck_id,
      teamId: deck.team_id,
      summary,
      reviewerEvaluations,
    }))

    await setDeckEvaluationStatus(input.db, deck.deck_id, 'completed')
    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'completed',
      status: 'completed',
      eventStatus: 'completed',
    })
    return true
  } catch (error) {
    const message = getSafeErrorMessage(error)
    if (deckId) {
      try { await setDeckEvaluationStatus(input.db, deckId, 'failed') } catch (recoveryError) {
        console.error('[evaluation-agent] Failed to persist deck failure:', recoveryError)
      }
    }
    try { await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'failed',
      status: 'failed',
      eventStatus: 'failed',
      message,
      errorMessage: message,
    }) } catch (recoveryError) {
      console.error('[evaluation-agent] Failed to persist job failure:', recoveryError)
    }
    throw error
  }
}

async function setDeckEvaluationStatus(db: SupabaseClient, deckId: string, status: 'evaluating' | 'completed' | 'failed') {
  const { data, error } = await db.from('decks').update({ status }).eq('deck_id', deckId).select('deck_id').maybeSingle()
  if (error || !data) throw new Error('Unable to save version evaluation status')
}

export async function retryEvaluationJob(input: {
  db: SupabaseClient
  jobId: string
  claimed?: boolean
}): Promise<void> {
  await runEvaluationJob({
    db: input.db,
    jobId: input.jobId,
    resetArtifacts: true,
    claimed: input.claimed,
  })
}

import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  getEffectiveCohortEvaluationSettings,
  getEffectiveEvaluationSettings,
  type EffectiveEvaluationSettings,
} from '@/lib/profiles/settings-manager'
import { getUserEffectiveEvaluationSettings } from '@/lib/profiles/user-evaluation-config'
import { resolveEvaluationProfileRuntime } from '@/lib/profiles/evaluation-profiles'
import type { Judge, VideoAnalysisNormalizedOutput } from '@/lib/types'
import type { StandardEvaluationRun } from '@trieval/evaluation-contracts'
import { normalizeDeckEvidence } from './deck-evidence'
import { getSafeErrorMessage } from './errors'
import { incrementReviewerWorkloads, selectReviewers } from './judge-selection'
import {
  clearEvaluationJobArtifacts,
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
import { runCodexProductionReviewerPanel, type CodexReviewerPanelOutcome } from './codex-reviewer'
import { runDirectExecutionReviewerPanel } from './direct-execution-reviewer'
import { isDirectExecutionEngine, resolveExecutionEngineModel, resolveExecutionProvider } from './execution-provider'
import { withOpikSpan, withOpikTrace } from '@/lib/observability/opik'
import { loadControlledRepresentationArtifact, type ControlledRepresentationArtifact } from '@/lib/media/controlled-representations'
import { buildCodexOutputSchema } from './codex-reviewer'
import { buildCodexReviewerPrompt } from './gemini-production-reviewer'
import { estimateEvaluationUsage } from './usage-estimate'
import type { DeckEvidence, EvaluationDepth, EvaluationReportSummary, ReviewerEvaluationResult, SanitizedEvidencePackage, StartEvaluationInput } from './types'

type DeckRow = {
  deck_id: string
  team_id: string
  team_name: string
  cohort_id?: string | null
  file_url: string
  status: string
  content_type?: string | null
  submitted_by_user_id?: string | null
  comparison_group_id?: string | null
}

export type EvaluationAttemptOutcome =
  | {
      status: 'waiting_for_representation' | 'waiting_for_provider_capacity' | 'waiting_for_provider'
      retry_after_seconds: number
      provider_job_ids?: string[]
    }
  | {
      status: 'completed' | 'failed' | 'partial'
      error?: string | null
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

function metricsForStandardRun(
  settings: EffectiveEvaluationSettings,
  standardRun?: StandardEvaluationRun | null,
): EffectiveEvaluationSettings {
  const selectedIds = new Set(standardRun?.selected_dimension_ids || [])
  if (selectedIds.size === 0) return settings

  const selectedMetrics = settings.evaluation_metrics.filter((metric) => selectedIds.has(metric.id))
  return selectedMetrics.length > 0
    ? { ...settings, evaluation_metrics: selectedMetrics }
    : settings
}

function repeatJudges(judges: Judge[], repetitions: number): Judge[] {
  const count = Math.max(1, Math.min(20, Math.round(repetitions || 1)))
  return Array.from({ length: count }, () => judges).flat()
}

async function getDeckForEvaluation(db: SupabaseClient, deckId: string): Promise<DeckRow> {
  const { data, error } = await db
    .from('decks')
    .select('deck_id, team_id, cohort_id, file_url, status, content_type, submitted_by_user_id, comparison_group_id, teams(team_name)')
    .eq('deck_id', deckId)
    .single()

  if (error || !data) {
    throw new Error('Version not found')
  }

  const raw = data as Record<string, unknown>
  const teamName = (raw.teams as { team_name?: string } | null)?.team_name ?? 'Unknown'

  return { ...raw, team_name: teamName } as DeckRow
}

async function reconcileComparisonGroupStatus(
  db: SupabaseClient,
  comparisonGroupId: string | null | undefined,
): Promise<void> {
  if (!comparisonGroupId) return

  const { data: decks, error } = await db
    .from('decks')
    .select('status')
    .eq('comparison_group_id', comparisonGroupId)
  if (error) {
    console.error('[evaluation] failed to reconcile comparison group decks', {
      comparison_group_id: comparisonGroupId,
      error: error.message,
    })
    return
  }

  const statuses = (decks || []).map((deck) => String(deck.status || ''))
  if (statuses.some((status) => status === 'assigned' || status === 'evaluating')) return
  if (!statuses.some((status) => status === 'completed' || status === 'failed')) return

  const now = new Date().toISOString()
  const groupStatus = statuses.some((status) => status === 'failed') ? 'failed' : 'completed'
  const { error: updateError } = await db
    .from('comparison_groups')
    .update({ status: groupStatus, completed_at: now, updated_at: now })
    .eq('group_id', comparisonGroupId)
    .eq('status', 'running')
  if (updateError) {
    console.error('[evaluation] failed to reconcile comparison group status', {
      comparison_group_id: comparisonGroupId,
      error: updateError.message,
    })
  }
}

async function reconcileComparisonGroupForDeck(db: SupabaseClient, deckId: string): Promise<void> {
  const { data, error } = await db
    .from('decks')
    .select('comparison_group_id')
    .eq('deck_id', deckId)
    .maybeSingle()
  if (error) {
    console.error('[evaluation] failed to resolve comparison group for deck', {
      deck_id: deckId,
      error: error.message,
    })
    return
  }
  await reconcileComparisonGroupStatus(
    db,
    (data as { comparison_group_id?: string | null } | null)?.comparison_group_id,
  )
}

type DeckReadResult = { evidence: DeckEvidence; model: string; durationMs: number; rawOutput: unknown }

function shouldReviewOriginalMaterialDirectly(deck: DeckRow): boolean {
  return (deck.content_type ?? 'pdf') !== 'video'
}

function buildControlledMaterialDeckRead(
  deck: DeckRow,
  artifact: ControlledRepresentationArtifact,
): DeckReadResult {
  return {
    evidence: normalizeDeckEvidence({
      startup_name: deck.team_name,
      summary: artifact.text || 'The selected controlled representation contains no extracted text.',
      visual_quality: artifact.pages.some((page) => Boolean(page.image_storage_path))
        ? 'Review the supplied ordered page images for visual quality.'
        : 'No page images were selected for this representation.',
      chart_quality: 'Review the supplied controlled document evidence.',
      missing_information: artifact.text ? [] : ['Machine-readable text was not included in this representation.'],
    }),
    model: `controlled-${artifact.representation_id}`,
    durationMs: 0,
    rawOutput: {
      pipeline: 'controlled_document_representation',
      representation_id: artifact.representation_id,
      representation_version: artifact.representation_version,
      artifact_sha256: artifact.artifact_sha256,
      manifest: artifact.manifest,
    },
  }
}

function hashJson(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value ?? null)).digest('hex')
}

async function terminalOutcomeIfInactive(
  db: SupabaseClient,
  jobId: string,
): Promise<Extract<EvaluationAttemptOutcome, { status: 'completed' | 'failed' | 'partial' }> | null> {
  const { data, error } = await db
    .from('evaluation_jobs')
    .select('status, error_message')
    .eq('job_id', jobId)
    .single()
  if (error || !data) throw new Error(error?.message || 'Evaluation job not found')
  if (data.status === 'queued' || data.status === 'running') return null
  if (data.status === 'completed' || data.status === 'failed' || data.status === 'partial') {
    return { status: data.status, error: data.error_message || null }
  }
  throw new Error(`Unsupported evaluation job status: ${data.status}`)
}

async function getProviderRunId(db: SupabaseClient, jobId: string): Promise<string> {
  const { data, error } = await db
    .from('evaluation_orchestration_jobs')
    .select('started_at')
    .eq('job_id', jobId)
    .maybeSingle()
  if (error) throw new Error(`Could not resolve provider run identity: ${error.message}`)
  return data?.started_at || 'initial'
}

async function loadControlledRepresentationForAttempt(input: {
  db: SupabaseClient
  deckId: string
  representation: StandardEvaluationRun['document_representation']
  includeImageBytes: boolean
}): Promise<
  | { status: 'ready'; artifact: ControlledRepresentationArtifact }
  | { status: 'waiting_for_representation'; retry_after_seconds: number }
> {
  const artifact = await loadControlledRepresentationArtifact({
    db: input.db,
    deckId: input.deckId,
    representation: input.representation,
    includeImageBytes: input.includeImageBytes,
  })
  if (artifact) return { status: 'ready', artifact }
  const { data: preparationJob } = await input.db
    .from('deck_representation_jobs')
    .select('status, error_message')
    .eq('deck_id', input.deckId)
    .eq('representation_id', input.representation)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (preparationJob?.status === 'failed' || preparationJob?.status === 'cancelled') {
    throw new Error(preparationJob.error_message || `Controlled ${input.representation} preparation failed.`)
  }
  return { status: 'waiting_for_representation', retry_after_seconds: 10 }
}

async function storeInputPayload(db: SupabaseClient, storagePath: string, value: string, contentType: string) {
  const { error } = await db.storage.from('evaluation-inputs').upload(
    storagePath,
    new TextEncoder().encode(value),
    { contentType, upsert: false },
  )
  if (error && !error.message.toLowerCase().includes('already exists')) {
    throw new Error(`Could not store evaluation input payload: ${error.message}`)
  }
}

async function persistExactReviewerPrompts(input: {
  db: SupabaseClient
  inputBundleId: string
  storagePrefix: string
  prompts: Array<{ judge_id: string; judge_name: string; prompt: string }>
}) {
  const promptStoragePath = `${input.storagePrefix}/exact-prompts.json`
  const serialized = JSON.stringify({ prompts: input.prompts }, null, 2)
  await storeInputPayload(input.db, promptStoragePath, serialized, 'application/json')
  await input.db.from('evaluation_input_bundles').update({
    prompt_sha256: hashJson(input.prompts),
    prompt_storage_path: promptStoragePath,
  }).eq('input_bundle_id', input.inputBundleId)
}

async function persistEvaluationInputBundle(input: {
  db: SupabaseClient
  jobId: string
  deckId: string
  createdByUserId: string
  artifact: ControlledRepresentationArtifact
  job: { prompt_snapshot?: string | null; evaluation_profile_snapshot?: Record<string, unknown> }
  standardRun?: StandardEvaluationRun | null
}) {
  const manifest = input.artifact.manifest
  const manifestStoragePath = typeof manifest.manifest_storage_path === 'string'
    ? manifest.manifest_storage_path
    : `${input.artifact.storage_prefix}/manifest.json`
  const payloadPrefix = `evaluation-jobs/${input.jobId}/${input.artifact.artifact_id}`
  const promptStoragePath = `${payloadPrefix}/prompt-seed.txt`
  const schemaStoragePath = `${payloadPrefix}/output-fields.json`
  await storeInputPayload(
    input.db,
    promptStoragePath,
    [input.job.prompt_snapshot || '', '', 'Selected controlled document text:', input.artifact.text].join('\n'),
    'text/plain; charset=utf-8',
  )
  await storeInputPayload(
    input.db,
    schemaStoragePath,
    JSON.stringify({ requested_output_fields: input.standardRun?.requested_output_fields || ['score'] }, null, 2),
    'application/json',
  )
  const { data, error } = await input.db
    .from('evaluation_input_bundles')
    .upsert({
      evaluation_job_id: input.jobId,
      deck_id: input.deckId,
      artifact_id: input.artifact.artifact_id,
      representation_id: input.artifact.representation_id,
      representation_version: input.artifact.representation_version,
      source_sha256: input.artifact.source_sha256,
      artifact_sha256: input.artifact.artifact_sha256,
      prompt_sha256: hashJson(input.job.prompt_snapshot),
      output_schema_sha256: hashJson(input.standardRun?.requested_output_fields || ['score']),
      profile_snapshot_sha256: hashJson(input.job.evaluation_profile_snapshot),
      provider: input.standardRun?.execution_engine
        ? resolveExecutionProvider(input.standardRun.execution_engine)
        : null,
      model: input.standardRun?.execution_engine
        ? resolveExecutionEngineModel(input.standardRun.execution_engine)
        : null,
      reasoning_effort: 'medium',
      generation_settings: {
        evaluation_mode: input.standardRun?.evaluation_mode || null,
        concurrency: input.standardRun?.concurrency || 1,
        repetitions: input.standardRun?.repetitions || 1,
      },
      manifest_storage_path: manifestStoragePath,
      prompt_storage_path: promptStoragePath,
      schema_storage_path: schemaStoragePath,
      created_by_user_id: input.createdByUserId,
    }, { onConflict: 'evaluation_job_id,artifact_id,prompt_sha256,output_schema_sha256' })
    .select('input_bundle_id')
    .single()
  if (error || !data) throw new Error(`Could not persist evaluation input bundle: ${error?.message || 'unknown error'}`)
  await input.db.from('evaluation_jobs').update({
    input_bundle_id: data.input_bundle_id,
    document_representation: input.artifact.representation_id,
    document_representation_version: input.artifact.representation_version,
  }).eq('job_id', input.jobId)
  return data.input_bundle_id as string
}

async function completeQueuedRepresentationPreparation(input: {
  db: SupabaseClient
  jobId: string
  deckId: string
  representation: string
  artifactId: string
}) {
  await input.db
    .from('deck_representation_jobs')
    .update({
      status: 'completed',
      artifact_id: input.artifactId,
      completed_at: new Date().toISOString(),
      lease_expires_at: null,
      last_heartbeat_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('deck_id', input.deckId)
    .eq('representation_id', input.representation)
    .in('status', ['queued', 'leased', 'running'])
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
  concurrency?: number
  requestedOutputFields?: string[]
}): Promise<ReviewerEvaluationResult[]> {
  return runGeminiProductionReviewerPanel(input)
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
    const settings = metricsForStandardRun(profileRuntime?.settings
      ?? await getAgentEvaluationSettings(deck.submitted_by_user_id, deck.team_id, deck.cohort_id, input.db)
      , input.payload.standardRun)
    const standardJudgeIds = input.payload.standardRun?.selected_judge_ids || []
    const configuredReviewerCount = input.payload.standardRun?.reviewer_count ?? 3
    const explicitNoJudgeSelection = input.payload.reviewerSelection === 'manual' && configuredReviewerCount === 0
    const hasManualPayloadSelection =
      input.payload.reviewerSelection === 'manual' &&
      (input.payload.requestedJudgeIds.length > 0 || standardJudgeIds.length > 0 || explicitNoJudgeSelection)
    const reviewerSelection = hasManualPayloadSelection
      ? input.payload.reviewerSelection
      : profileRuntime?.reviewerSelection ?? input.payload.reviewerSelection
    const requestedJudgeIds = hasManualPayloadSelection
      ? input.payload.requestedJudgeIds.length > 0
        ? input.payload.requestedJudgeIds
        : standardJudgeIds
      : profileRuntime?.requestedJudgeIds ?? input.payload.requestedJudgeIds
    const judges = await withOpikSpan({
      name: 'evaluation.start.select_reviewers',
      type: 'tool',
      input: {
        team_id: deck.team_id,
        cohort_id: deck.cohort_id || null,
        reviewer_selection: reviewerSelection,
        requested_judge_ids: requestedJudgeIds,
        candidate_judge_ids: profileRuntime?.candidateJudgeIds,
        avoid_previous_judges: input.payload.avoidPreviousJudges,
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
      candidateJudgeIds: profileRuntime?.candidateJudgeIds,
      avoidPreviousJudges: input.payload.avoidPreviousJudges,
      count: explicitNoJudgeSelection
        ? 0
        : Math.max(1, requestedJudgeIds.length || standardJudgeIds.length || configuredReviewerCount),
    }))
    const jobId = await createEvaluationJob({
      db: input.db,
      payload: {
        ...input.payload,
        teamId: deck.team_id,
        cohortId: deck.cohort_id ?? null,
        evaluationProfileId: profileRuntime?.profile.source_type === 'custom' ? profileRuntime.profile.profile_id : null,
        reviewerSelection,
        requestedJudgeIds,
      },
      settings,
      selectedJudgeIds: judges.map((judge) => judge.judge_id),
      profileSnapshot: {
        ...(profileRuntime?.snapshot || {}),
        standard_run: input.payload.standardRun || null,
      },
      materialContentType: deck.content_type ?? 'pdf',
    })

    // The durable worker owns the queued evaluation from this point onward.
    // Update the deck immediately so list views do not continue showing a
    // stale uploaded/failed status while preparation is in progress.
    const { error: deckStatusError } = await input.db
      .from('decks')
      .update({ status: 'evaluating' })
      .eq('deck_id', deck.deck_id)
    if (deckStatusError) throw new Error(`Could not mark deck as evaluating: ${deckStatusError.message}`)

    const requestedRepresentation = input.payload.standardRun?.document_representation || 'hybrid_text_plus_images'
    if ((deck.content_type || 'pdf') !== 'video') {
      const idempotencyKey = `deck:${deck.deck_id}:${requestedRepresentation}:v1`
      const { data: existingPreparation, error: existingPreparationError } = await input.db
        .from('deck_representation_jobs')
        .select('preparation_job_id, status, attempt_count, max_attempts')
        .eq('idempotency_key', idempotencyKey)
        .maybeSingle()
      if (existingPreparationError) throw new Error(`Could not inspect representation preparation: ${existingPreparationError.message}`)
      const retryExhaustedQueuedPreparation = existingPreparation
        && existingPreparation.status === 'queued'
        && Number(existingPreparation.attempt_count || 0) >= Number(existingPreparation.max_attempts || 0)
      const retryablePreparation = existingPreparation && (
        ['failed', 'cancelled'].includes(existingPreparation.status)
        || retryExhaustedQueuedPreparation
      )
      if (!existingPreparation || retryablePreparation) {
        const { error: preparationError } = await input.db
          .from('deck_representation_jobs')
          .upsert({
            deck_id: deck.deck_id,
            requested_by_user_id: input.payload.createdByUserId,
            representation_id: requestedRepresentation,
            representation_version: '1',
            status: 'queued',
            idempotency_key: idempotencyKey,
            input_reference: { evaluation_job_id: jobId },
            attempt_count: 0,
            error_message: null,
            artifact_id: null,
            lease_owner: null,
            lease_expires_at: null,
            started_at: null,
            completed_at: null,
            last_heartbeat_at: null,
          }, { onConflict: 'idempotency_key' })
        if (preparationError) throw new Error(`Could not queue representation preparation: ${preparationError.message}`)
      } else {
        await input.db.from('deck_representation_jobs').update({ input_reference: { evaluation_job_id: jobId } }).eq('preparation_job_id', existingPreparation.preparation_job_id)
      }
    }

    await incrementReviewerWorkloads(input.db, judges)

    return jobId
  })
}

export async function buildEvaluationPreview(input: {
  db: SupabaseClient
  payload: StartEvaluationInput
}) {
  const deck = await getDeckForEvaluation(input.db, input.payload.deckId)
  const profileRuntime = await resolveEvaluationProfileRuntime({
    db: input.db,
    ownerUserId: deck.submitted_by_user_id,
    teamId: deck.team_id,
    cohortId: deck.cohort_id,
    explicitProfileId: input.payload.evaluationProfileId,
  })
  const liveSettings = profileRuntime?.settings
    ?? await getAgentEvaluationSettings(deck.submitted_by_user_id, deck.team_id, deck.cohort_id, input.db)
  const settings = metricsForStandardRun(liveSettings, input.payload.standardRun)
  const representation = input.payload.standardRun?.document_representation || 'hybrid_text_plus_images'
  const artifact = await loadControlledRepresentationArtifact({
    db: input.db,
    deckId: deck.deck_id,
    representation,
  })
  if (!artifact) {
    throw new Error(`Controlled representation is not ready: ${representation}`)
  }
  const requestedJudgeIds = input.payload.standardRun?.selected_judge_ids?.length
    ? input.payload.standardRun.selected_judge_ids
    : input.payload.requestedJudgeIds
  const reviewerCount = input.payload.standardRun?.reviewer_count ?? 3
  const judges = reviewerCount === 0
    ? []
    : requestedJudgeIds.length > 0
    ? await getJudgesByIdsForDeck(input.db, deck.team_id, deck.cohort_id, requestedJudgeIds)
    : await selectReviewers({
      db: input.db,
      teamId: deck.team_id,
      cohortId: deck.cohort_id ?? null,
      mode: 'random',
      requestedJudgeIds: [],
      count: reviewerCount,
    })
  const deckRead = buildControlledMaterialDeckRead(deck, artifact)
  const evidence = buildSanitizedEvidencePackage({
    deckEvidence: deckRead.evidence,
    controlledSourceText: artifact.text,
    userNotes: input.payload.userNotes,
  })
  const evaluationDepth = input.payload.evaluationDepth || 'fast'
  const executionEngine = input.payload.standardRun?.execution_engine || 'Codex'
  const prompts = judges.map((judge) => buildCodexReviewerPrompt({
    judge,
    evidence,
    settings,
    evaluationDepth,
    representationId: artifact.representation_id,
    requestedOutputFields: input.payload.standardRun?.requested_output_fields,
    customOutputInstruction: input.payload.standardRun?.custom_output_instruction,
  }))
  return {
    deck_id: deck.deck_id,
    representation_id: artifact.representation_id,
    representation_version: artifact.representation_version,
    source_sha256: artifact.source_sha256,
    artifact_sha256: artifact.artifact_sha256,
    manifest: artifact.manifest,
    text: artifact.text,
    pages: artifact.pages,
    prompts: judges.map((judge, index) => ({
      judge_id: judge.judge_id,
      judge_name: judge.name,
      prompt: prompts[index],
    })),
    output_schema: buildCodexOutputSchema(settings, input.payload.standardRun?.requested_output_fields),
    estimate: estimateEvaluationUsage({
      prompts,
      pageCount: artifact.pages.length,
      representation: artifact.representation_id,
      repetitions: input.payload.standardRun?.repetitions || 1,
      provider: executionEngine,
      model: resolveExecutionEngineModel(executionEngine),
      hasImages: (executionEngine === 'Codex' || executionEngine === 'Gemini')
        && artifact.pages.some((page) => Boolean(page.image_storage_path)),
      requestedOutputFields: input.payload.standardRun?.requested_output_fields,
    }),
    execution_engine: executionEngine,
    execution_provider: resolveExecutionProvider(executionEngine),
    execution_model: resolveExecutionEngineModel(executionEngine),
  }
}

export async function runEvaluationJob(input: {
  db: SupabaseClient
  jobId: string
  resetArtifacts?: boolean
}): Promise<EvaluationAttemptOutcome> {
  return withOpikTrace({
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
    output: (outcome) => ({
      job_id: input.jobId,
      status: outcome.status,
    }),
  }, () => runEvaluationJobInner(input))
}

async function runEvaluationJobInner(input: {
  db: SupabaseClient
  jobId: string
  resetArtifacts?: boolean
}): Promise<EvaluationAttemptOutcome> {
  if (input.resetArtifacts) {
    await withOpikSpan({
      name: 'evaluation.clear_artifacts',
      type: 'tool',
      input: { job_id: input.jobId },
      output: () => ({ cleared: true }),
    }, () => clearEvaluationJobArtifacts(input.db, input.jobId))
  }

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

  if (job.status === 'completed' || job.status === 'failed' || job.status === 'partial') {
    return { status: job.status }
  }

  // If a previous attempt saved the complete report but was interrupted before
  // writing the final parent status, repair only the status and avoid rerunning
  // Codex. If output was only partially written, clear it before resuming so
  // the retry remains idempotent.
  const { data: existingReport } = await input.db
    .from('evaluation_reports')
    .select('report_id')
    .eq('job_id', input.jobId)
    .maybeSingle()
  if (existingReport?.report_id) {
    const { count: reviewerCount } = await input.db
      .from('reviewer_evaluations')
      .select('reviewer_evaluation_id', { count: 'exact', head: true })
      .eq('job_id', input.jobId)
    const expectedReviewerCount = job.selected_judge_ids.length
      * Math.max(1, Math.min(20, Math.round(job.standard_run?.repetitions || 1)))
    if ((reviewerCount || 0) >= expectedReviewerCount) {
      const recovered = await updateJobProgress({
        db: input.db,
        jobId: input.jobId,
        step: 'completed',
        status: 'completed',
        eventStatus: 'completed',
        message: 'Recovered a completed report after an interrupted worker attempt.',
      })
      if (!recovered) {
        return (await terminalOutcomeIfInactive(input.db, input.jobId)) || { status: 'failed' }
      }
      await input.db.from('decks').update({ status: 'completed' }).eq('deck_id', job.deck_id)
      await reconcileComparisonGroupForDeck(input.db, job.deck_id)
      return { status: 'completed' }
    }
    await clearEvaluationJobArtifacts(input.db, input.jobId)
  }

  try {
    if (job.status === 'queued') {
      await updateJobProgress({
        db: input.db,
        jobId: input.jobId,
        step: 'preparing',
        status: 'running',
      })
    }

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
    await input.db.from('decks').update({ status: 'evaluating' }).eq('deck_id', deck.deck_id)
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
    const settings = metricsForStandardRun({
      ...liveSettings,
      evaluation_metrics: Array.isArray(job.rubric_snapshot?.metrics) && job.rubric_snapshot.metrics.length > 0
        ? job.rubric_snapshot.metrics
        : liveSettings.evaluation_metrics,
      rejection_reasons: Array.isArray(job.rubric_snapshot?.rejection_reasons)
        ? job.rubric_snapshot.rejection_reasons
        : liveSettings.rejection_reasons,
      evaluation_prompt_template: job.prompt_snapshot || liveSettings.evaluation_prompt_template,
    }, job.standard_run)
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
    }, async () => repeatJudges(
      await getJudgesByIdsForDeck(input.db, deck.team_id, deck.cohort_id, job.selected_judge_ids),
      job.standard_run?.repetitions || 1,
    ))

    if (job.current_step !== 'reviewing' && job.current_step !== 'building_report') {
      await updateJobProgress({
        db: input.db,
        jobId: input.jobId,
        step: 'reading_deck',
        status: 'running',
      })
    }
    const executionEngine = job.standard_run?.execution_engine || 'Codex'
    const controlledRepresentation = shouldReviewOriginalMaterialDirectly(deck)
      ? await loadControlledRepresentationForAttempt({
        db: input.db,
        deckId: deck.deck_id,
        representation: job.standard_run?.document_representation || 'hybrid_text_plus_images',
        includeImageBytes: executionEngine !== 'Codex',
      })
      : null
    if (controlledRepresentation?.status === 'waiting_for_representation') {
      return controlledRepresentation
    }
    const controlledArtifact = controlledRepresentation?.status === 'ready'
      ? controlledRepresentation.artifact
      : null
    const controlledMaterial: GeminiProductionReviewMaterial | undefined = controlledArtifact
      ? {
        representationId: controlledArtifact.representation_id,
        fileName: getVisionDisplayName(deck),
        text: controlledArtifact.text,
        pageImages: controlledArtifact.page_images.map((page) => ({
          fileName: page.file_name,
          bytes: page.bytes,
          mimeType: page.mime_type,
        })),
      }
      : undefined
    let inputBundleId: string | null = null
    if (controlledArtifact) {
      inputBundleId = await persistEvaluationInputBundle({
        db: input.db,
        jobId: input.jobId,
        deckId: deck.deck_id,
        createdByUserId: job.created_by_user_id,
        artifact: controlledArtifact,
        job,
        standardRun: job.standard_run,
      })
      await completeQueuedRepresentationPreparation({
        db: input.db,
        jobId: input.jobId,
        deckId: deck.deck_id,
        representation: controlledArtifact.representation_id,
        artifactId: controlledArtifact.artifact_id,
      })
    }
    const deckRead = controlledArtifact
      ? buildControlledMaterialDeckRead(deck, controlledArtifact)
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
      controlledSourceText: controlledArtifact?.text || null,
      researchEvidence,
      userNotes: job.user_notes,
    })

    const terminalBeforeReview = await terminalOutcomeIfInactive(input.db, input.jobId)
    if (terminalBeforeReview) return terminalBeforeReview

    const reviewerPanel: CodexReviewerPanelOutcome = await withOpikSpan({
      name: 'evaluation.production_reviewer_panel',
      type: 'tool',
      input: {
        judge_count: judges.length,
        metric_count: settings.evaluation_metrics.length,
        evaluation_depth: job.evaluation_depth,
        execution_engine: executionEngine,
        representation: controlledArtifact?.representation_id || 'video_evidence',
      },
      output: (outcome: CodexReviewerPanelOutcome) => {
        const evaluations = 'evaluations' in outcome ? outcome.evaluations : []
        return {
          status: outcome.status,
          reviewer_count: evaluations.length,
          scores: evaluations.map((evaluation) => evaluation.overall_score),
          pass_count: evaluations.filter((evaluation) => evaluation.pass_fail).length,
        }
      },
    }, async () => {
      if (executionEngine === 'Codex' && controlledArtifact) {
        if (!inputBundleId) throw new Error('Controlled evaluation input bundle was not persisted.')
        return runCodexProductionReviewerPanel({
          db: input.db,
          jobId: input.jobId,
          providerRunId: await getProviderRunId(input.db, input.jobId),
          userId: job.created_by_user_id,
          judges,
          evidence: sanitizedEvidence,
          settings,
          evaluationDepth: job.evaluation_depth,
          artifact: controlledArtifact,
          inputBundleId,
          concurrency: job.standard_run?.concurrency,
          requestedOutputFields: job.standard_run?.requested_output_fields,
          customOutputInstruction: job.standard_run?.custom_output_instruction,
        })
      }
      await updateJobProgress({
        db: input.db,
        jobId: input.jobId,
        step: 'reviewing',
        status: 'running',
      })
      if (executionEngine === 'Gemini') {
        return {
          status: 'completed' as const,
          evaluations: await runProductionReviewerPanel({
          judges,
          evidence: sanitizedEvidence,
          settings,
          evaluationDepth: job.evaluation_depth,
          material: controlledMaterial,
          concurrency: job.standard_run?.concurrency,
          requestedOutputFields: job.standard_run?.requested_output_fields,
          }),
          provider_job_ids: [],
        }
      }
      if (isDirectExecutionEngine(executionEngine)) {
        return {
          status: 'completed' as const,
          evaluations: await runDirectExecutionReviewerPanel({
          engine: executionEngine,
          judges,
          evidence: sanitizedEvidence,
          settings,
          evaluationDepth: job.evaluation_depth,
          representationId: controlledArtifact?.representation_id || 'video_evidence',
          concurrency: job.standard_run?.concurrency,
          requestedOutputFields: job.standard_run?.requested_output_fields,
          customOutputInstruction: job.standard_run?.custom_output_instruction,
          }),
          provider_job_ids: [],
        }
      }
      return {
        status: 'completed' as const,
        evaluations: await runProductionReviewerPanel({
          judges,
          evidence: sanitizedEvidence,
          settings,
          evaluationDepth: job.evaluation_depth,
          material: controlledMaterial,
          concurrency: job.standard_run?.concurrency,
          requestedOutputFields: job.standard_run?.requested_output_fields,
        }),
        provider_job_ids: [],
      }
    })
    if (!('evaluations' in reviewerPanel)) {
      if (job.current_step !== 'reviewing') {
        await updateJobProgress({
          db: input.db,
          jobId: input.jobId,
          step: 'reviewing',
          status: 'running',
          message: reviewerPanel.status === 'waiting_for_provider_capacity'
            ? 'Waiting for available Codex worker capacity.'
            : 'Codex reviewer job is queued or running.',
        })
      }
      return reviewerPanel
    }
    const reviewerEvaluations = reviewerPanel.evaluations
    const terminalBeforePersistence = await terminalOutcomeIfInactive(input.db, input.jobId)
    if (terminalBeforePersistence) return terminalBeforePersistence
    if (controlledArtifact && inputBundleId) {
      await persistExactReviewerPrompts({
        db: input.db,
        inputBundleId,
        storagePrefix: `evaluation-jobs/${input.jobId}/${controlledArtifact.artifact_id}`,
        prompts: reviewerEvaluations.map((evaluation) => ({
          judge_id: evaluation.judge.judge_id,
          judge_name: evaluation.judge.name,
          prompt: evaluation.prompt_used,
        })),
      })
    }
    const summary: EvaluationReportSummary = aggregateReviewerReports({
      reviewerEvaluations,
      metrics: settings.evaluation_metrics,
    })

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
        controlled_representation: controlledArtifact
          ? {
            artifact_id: controlledArtifact.artifact_id,
            representation_id: controlledArtifact.representation_id,
            representation_version: controlledArtifact.representation_version,
            source_sha256: controlledArtifact.source_sha256,
            artifact_sha256: controlledArtifact.artifact_sha256,
            manifest: controlledArtifact.manifest,
          }
          : null,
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

    const markedCompleted = await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'completed',
      status: 'completed',
      eventStatus: 'completed',
    })
    if (!markedCompleted) {
      return (await terminalOutcomeIfInactive(input.db, input.jobId)) || { status: 'failed' }
    }
    await input.db.from('decks').update({ status: 'completed' }).eq('deck_id', deck.deck_id)
    await reconcileComparisonGroupStatus(input.db, deck.comparison_group_id)
    return { status: 'completed' }
  } catch (error) {
    const message = getSafeErrorMessage(error)
    const markedFailed = await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'failed',
      status: 'failed',
      eventStatus: 'failed',
      message,
      errorMessage: message,
    })
    if (markedFailed) {
      await input.db.from('decks').update({ status: 'failed' }).eq('deck_id', job.deck_id)
      await reconcileComparisonGroupForDeck(input.db, job.deck_id)
    }
    throw error
  }
}

export async function retryEvaluationJob(input: {
  db: SupabaseClient
  jobId: string
}): Promise<void> {
  await runEvaluationJob({
    db: input.db,
    jobId: input.jobId,
    resetArtifacts: true,
  })
}

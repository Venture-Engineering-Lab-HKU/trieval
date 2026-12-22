import { PPTX_MIME_TYPE } from '@/lib/media/pptx'
import { isPptxUrl } from '@/lib/workspace/materials'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  getEffectiveCohortEvaluationSettings,
  getEffectiveEvaluationSettings,
  type EffectiveEvaluationSettings,
} from '@/lib/profiles/settings-manager'
import { getUserEffectiveEvaluationSettings } from '@/lib/profiles/user-evaluation-config'
import { resolveEvaluationProfileRuntime, type EvaluationProfileRuntime } from '@/lib/profiles/evaluation-profiles'
import type { Judge, VideoAnalysisNormalizedOutput } from '@/lib/types'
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
  updateJobModelSnapshot,
} from './persistence'
import { buildSanitizedEvidencePackage } from './prompt-security'
import { updateJobProgress } from './progress'
import { withOpikSpan, withOpikTrace } from '@/lib/observability/opik'
import type { DeckEvidence, StartEvaluationInput } from './types'
import {
  DEFAULT_PITCH_DECK_JUDGE_IDS,
  isDefaultPitchDeckJudgeSelection,
  isDefaultPitchDeckRubric,
} from './default-panel'
import {
  isQuestionPanelSnapshot,
  QUESTION_PANEL_TEMPLATE,
  questionPanelMaterial,
  questionPanelModelSnapshot,
  withTemplateBank,
  type PanelTemplateInfo,
} from './question-panel/job'
import { runQuestionPanel } from './question-panel/run'
import { DEFAULT_QUESTION_BANK } from './question-panel/bank'
import { usesDefaultBank } from './question-panel/template-bank'
import { questionBankForJob, TEMPLATE_SPEC_KEY, templatePurpose, templateSpecFor } from './question-panel/template-job'

// Every evaluation is scored by the Jev question panel: Jev reads the
// uploaded material once (text and slide images) and answers each judge's
// questions, code turns the answers into scores, and DeepSeek writes the
// report's words. The default Pitch Deck panel uses the tested question bank;
// a template, a team's own rubric or a hand-picked panel uses a bank written
// from its criteria and judges (question-panel/template-bank.ts).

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

function getMaterialMimeType(deck: DeckRow): string {
  if (deck.content_type === 'image') {
    const lower = deck.file_url.toLowerCase()
    if (lower.includes('.jpg') || lower.includes('.jpeg')) return 'image/jpeg'
    if (lower.includes('.webp')) return 'image/webp'
    return 'image/png'
  }

  // A document deck is a PDF or a PowerPoint file; the address says which.
  if (isPptxUrl(deck.file_url)) return PPTX_MIME_TYPE
  return 'application/pdf'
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

type DeckReadResult = { evidence: DeckEvidence; model: string; rawOutput: unknown }

function isVideo(deck: DeckRow): boolean {
  return (deck.content_type ?? 'pdf') === 'video'
}

/** A PDF or image is read by Jev itself; the evidence record only says so. */
function originalMaterialRead(deck: DeckRow): DeckReadResult {
  const note = 'Read directly from the uploaded material by Jev.'
  return {
    evidence: normalizeDeckEvidence({
      startup_name: deck.team_name,
      summary: 'Jev reads the original uploaded material (its text and slide images) and answers each judge\'s questions.',
      problem: note,
      solution: note,
      market: note,
      business_model: note,
      traction: note,
      team: note,
      financials: note,
      ask: note,
      visual_quality: note,
      chart_quality: note,
      strengths: [],
      risks: [],
      missing_information: [],
    }),
    model: 'jev-original-material',
    rawOutput: { pipeline: 'jev_original_material' },
  }
}

/** A video pitch has no file Jev can read: its video analysis is sent as text. */
async function readVideoEvidence(db: SupabaseClient, deck: DeckRow): Promise<DeckReadResult> {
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
    model: (existing?.model_used as string | null) ?? 'video-analysis',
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

async function fetchOriginalMaterialBytes(fileUrl: string): Promise<Uint8Array> {
  const response = await fetch(fileUrl)
  if (!response.ok) {
    throw new Error(`Failed to download original material: ${response.status}`)
  }
  return new Uint8Array(await response.arrayBuffer())
}

/** What a job names its panel: the template it came from, or the team's own rubric. */
function panelTemplateInfo(profileRuntime: EvaluationProfileRuntime | null): PanelTemplateInfo {
  return profileRuntime
    ? { id: profileRuntime.profile.profile_id, name: profileRuntime.profile.name }
    : { id: 'team-rubric', name: 'Team rubric' }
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
    // The default panel: all ten default judges in their fixed order. A
    // template or a hand-picked panel keeps the judges it names.
    const defaultPanel = isDefaultPitchDeckRubric(settings.evaluation_metrics) &&
      (!hasManualPayloadSelection || manualUsesDefaultPanel) &&
      profileRuntime?.profile.source_type !== 'custom'
    const defaultTemplateJudgeIds = !hasManualPayloadSelection &&
      (profileRuntime?.candidateJudgeIds.length || 0) === 0 &&
      defaultPanel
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
        avoid_previous_judges: defaultPanel ? false : input.payload.avoidPreviousJudges,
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
      avoidPreviousJudges: defaultPanel ? false : input.payload.avoidPreviousJudges,
      count: reviewerCount,
    }))
    const defaultJudgeOrder = new Map<string, number>(
      DEFAULT_PITCH_DECK_JUDGE_IDS.map((judgeId, index) => [judgeId, index])
    )
    const judges = defaultPanel
      ? [...selectedJudges].sort((left, right) =>
          (defaultJudgeOrder.get(left.judge_id) ?? 999) - (defaultJudgeOrder.get(right.judge_id) ?? 999))
      : selectedJudges
    const spec = templateSpecFor({ metrics: settings.evaluation_metrics, judges, purpose: templatePurpose(profileRuntime?.profile, profileRuntime ? settings.rubric_description : null) })
    const defaultBank = usesDefaultBank(spec)
    const template = defaultBank ? null : panelTemplateInfo(profileRuntime)
    const jobId = await createEvaluationJob({
      db: input.db,
      payload: {
        ...input.payload,
        teamId: deck.team_id,
        cohortId: deck.cohort_id ?? null,
        evaluationProfileId: profileRuntime?.profile.source_type === 'custom' ? profileRuntime.profile.profile_id : null,
        reviewerSelection,
        requestedJudgeIds,
        avoidPreviousJudges: defaultPanel ? false : input.payload.avoidPreviousJudges,
      },
      settings,
      selectedJudgeIds: judges.map((judge) => judge.judge_id),
      template,
      profileSnapshot: {
        ...(profileRuntime?.snapshot || {}),
        evaluation_template: defaultBank ? QUESTION_PANEL_TEMPLATE : template,
        // The worker writes this panel's questions from the spec (cached) and
        // saves them on the job before Jev reads the deck.
        ...(defaultBank ? {} : { [TEMPLATE_SPEC_KEY]: spec }),
      },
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

    // The questions this panel answers: the tested bank, or the template's
    // bank, written once from its spec and saved on the job.
    const profileSnapshot = job.evaluation_profile_snapshot ?? {}
    const startedOnPanel = isQuestionPanelSnapshot(job.model_snapshot)
    const { bank } = await withOpikSpan({
      name: 'evaluation.question_bank',
      type: 'tool',
      input: { job_id: input.jobId, judge_count: judges.length, started_on_panel: startedOnPanel },
      output: (result) => ({ bank_version: result.bank.version, questions: result.bank.questions.length, parts: result.bank.parts.length }),
    }, () => questionBankForJob({
      db: input.db,
      jobId: input.jobId,
      profileSnapshot,
      metrics: Array.isArray(job.rubric_snapshot?.metrics) ? job.rubric_snapshot.metrics : [],
      judges,
      purpose: [profileSnapshot.purpose, profileSnapshot.description].filter((item) => typeof item === 'string').join(' '),
    }))
    const templateName = typeof (profileSnapshot.evaluation_template as { name?: unknown } | undefined)?.name === 'string'
      ? String((profileSnapshot.evaluation_template as { name: string }).name)
      : typeof profileSnapshot.name === 'string' ? profileSnapshot.name : 'Team rubric'
    const templateId = typeof profileSnapshot.profile_id === 'string' ? profileSnapshot.profile_id : 'team-rubric'
    if (bank !== DEFAULT_QUESTION_BANK) {
      await updateJobModelSnapshot(input.db, input.jobId, withTemplateBank(job.model_snapshot, bank, { id: templateId, name: templateName }))
    } else if (!startedOnPanel) {
      // A job of a scoring method that no longer exists, retried: scored on the default panel.
      await updateJobModelSnapshot(input.db, input.jobId, questionPanelModelSnapshot({ evaluationDepth: job.evaluation_depth }))
    }

    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'reading_deck',
      status: 'running',
    })
    const deckRead = isVideo(deck) ? await readVideoEvidence(input.db, deck) : originalMaterialRead(deck)
    const sanitizedEvidence = buildSanitizedEvidencePackage({
      deckEvidence: deckRead.evidence,
      researchEvidence: null,
      userNotes: job.user_notes,
    })

    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'reviewing',
      status: 'running',
    })

    // Jev answers each judge's questions from the deck's text and slide
    // images; code scores; DeepSeek writes.
    const panelRun = await withOpikSpan({
      name: 'evaluation.jev_question_panel',
      type: 'tool',
      input: {
        content_type: deck.content_type || 'pdf',
        judge_count: judges.length,
        question_bank: bank.version,
      },
      output: (run) => ({
        reviewer_count: run.reviewerEvaluations.length,
        panel_score: run.summary.average_score,
      }),
    }, async () => runQuestionPanel({
      judges,
      evaluationDepth: job.evaluation_depth,
      bank,
      material: await questionPanelMaterial({
        mimeType: isVideo(deck) ? null : getMaterialMimeType(deck),
        bytes: isVideo(deck) ? undefined : await fetchOriginalMaterialBytes(deck.file_url),
        // A video pitch has no file Jev can read: it gets the video analysis as text.
        text: isVideo(deck) ? formatDeckEvidence(deckRead.evidence) : null,
        submitterNotes: job.user_notes,
      }),
    }))
    const reviewerEvaluations = panelRun.reviewerEvaluations
    const summary = panelRun.summary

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
      researchEvidence: null,
      sanitizedEvidenceText: sanitizedEvidence.text,
      promptInjectionFindings: sanitizedEvidence.promptInjectionFindings,
      rawModelOutput: {
        deck_reader_model: deckRead.model,
        deck_reader_raw: deckRead.rawOutput,
        question_panel: panelRun.ledger,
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

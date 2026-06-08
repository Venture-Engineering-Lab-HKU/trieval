import type { SupabaseClient } from '@supabase/supabase-js'
import {
  getEffectiveCohortEvaluationSettings,
  getEffectiveEvaluationSettings,
  type EffectiveEvaluationSettings,
} from '@/lib/settings-manager'
import { getUserEffectiveEvaluationSettings } from '@/lib/user-evaluation-config'
import type { Judge, VideoAnalysisNormalizedOutput } from '@/lib/types'
import { readDeckWithVision } from './deck-reader'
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
import { runReviewerPanel } from './reviewer-panel'
import type { DeckEvidence, StartEvaluationInput } from './types'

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

function getVisionDisplayName(deck: DeckRow): string {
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

async function readEvidenceForDeck(db: SupabaseClient, deck: DeckRow): Promise<DeckReadResult> {
  if ((deck.content_type ?? 'pdf') !== 'video') {
    // Reuse evidence extracted by a previous evaluation of the same deck version.
    // The file hasn't changed (same deck_id), so Gemini would produce identical output.
    const { data: cached } = await db
      .from('evaluation_evidence')
      .select('structured_evidence')
      .eq('deck_id', deck.deck_id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (cached?.structured_evidence) {
      return {
        evidence: normalizeDeckEvidence(cached.structured_evidence as Partial<DeckEvidence>),
        model: 'cached',
        durationMs: 0,
        rawOutput: null,
      }
    }

    return readDeckWithVision({
      fileUrl: deck.file_url,
      displayName: getVisionDisplayName(deck),
      mimeType: getVisionMimeType(deck),
    })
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
    const { runVideoPipeline } = await import('@/lib/video-pipeline')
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

export async function startEvaluationJob(input: {
  db: SupabaseClient
  payload: StartEvaluationInput
}): Promise<string> {
  const deck = await getDeckForEvaluation(input.db, input.payload.deckId)
  const settings = await getAgentEvaluationSettings(deck.submitted_by_user_id, deck.team_id, deck.cohort_id, input.db)
  const judges = await selectReviewers({
    db: input.db,
    teamId: deck.team_id,
    cohortId: deck.cohort_id ?? null,
    mode: input.payload.reviewerSelection,
    requestedJudgeIds: input.payload.requestedJudgeIds,
    avoidPreviousJudges: input.payload.avoidPreviousJudges,
  })
  const jobId = await createEvaluationJob({
    db: input.db,
    payload: {
      ...input.payload,
      teamId: deck.team_id,
      cohortId: deck.cohort_id ?? null,
    },
    settings,
    selectedJudgeIds: judges.map((judge) => judge.judge_id),
  })

  await incrementReviewerWorkloads(input.db, judges)

  return jobId
}

export async function runEvaluationJob(input: {
  db: SupabaseClient
  jobId: string
  resetArtifacts?: boolean
}): Promise<void> {
  if (input.resetArtifacts) {
    await clearEvaluationJobArtifacts(input.db, input.jobId)
  }

  const job = await getEvaluationJob(input.db, input.jobId)

  try {
    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'preparing',
      status: 'running',
    })

    const deck = await getDeckForEvaluation(input.db, job.deck_id)
    await input.db.from('decks').update({ status: 'evaluating' }).eq('deck_id', deck.deck_id)
    const settings = await getAgentEvaluationSettings(deck.submitted_by_user_id, deck.team_id, deck.cohort_id, input.db)
    const judges = await getJudgesByIdsForDeck(input.db, deck.team_id, deck.cohort_id, job.selected_judge_ids)

    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'reading_deck',
      status: 'running',
    })
    const deckRead = await readEvidenceForDeck(input.db, deck)

    let researchEvidence = null
    if (job.mode === 'research') {
      await updateJobProgress({
        db: input.db,
        jobId: input.jobId,
        step: 'researching',
        status: 'running',
      })

      try {
        researchEvidence = await runResearchAgent(deckRead.evidence)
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

    await saveEvaluationEvidence({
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
      },
    })

    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'reviewing',
      status: 'running',
    })
    const reviewerEvaluations = await runReviewerPanel({
      judges,
      evidence: sanitizedEvidence,
      settings,
    })

    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'building_report',
      status: 'running',
    })
    const summary = aggregateReviewerReports({
      reviewerEvaluations,
      metrics: settings.evaluation_metrics,
    })

    await saveEvaluationReport({
      db: input.db,
      jobId: input.jobId,
      deckId: deck.deck_id,
      teamId: deck.team_id,
      summary,
      reviewerEvaluations,
    })

    await input.db.from('decks').update({ status: 'completed' }).eq('deck_id', deck.deck_id)
    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'completed',
      status: 'completed',
      eventStatus: 'completed',
    })
  } catch (error) {
    const message = getSafeErrorMessage(error)
    await input.db.from('decks').update({ status: 'failed' }).eq('deck_id', job.deck_id)
    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'failed',
      status: 'failed',
      eventStatus: 'failed',
      message,
      errorMessage: message,
    })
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

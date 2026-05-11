import type { SupabaseClient } from '@supabase/supabase-js'
import {
  getEffectiveCohortEvaluationSettings,
  getEffectiveEvaluationSettings,
  type EffectiveEvaluationSettings,
} from '@/lib/settings-manager'
import { getEntrepreneurEffectiveEvaluationSettings } from '@/lib/entrepreneur-evaluation-config'
import type { Judge } from '@/lib/types'
import { readDeckWithVision } from './deck-reader'
import { getSafeErrorMessage } from './errors'
import { selectReviewers } from './judge-selection'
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
import type { StartEvaluationInput } from './types'

type DeckRow = {
  deck_id: string
  team_id: string
  cohort_id?: string | null
  file_url: string
  status: string
  content_type?: string | null
  submitted_by_user_id?: string | null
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

  return getEntrepreneurEffectiveEvaluationSettings({
    db,
    ownerUserId,
    teamId,
  })
}

async function getDeckForEvaluation(db: SupabaseClient, deckId: string): Promise<DeckRow> {
  const { data, error } = await db
    .from('decks')
    .select('deck_id, team_id, cohort_id, file_url, status, content_type, submitted_by_user_id')
    .eq('deck_id', deckId)
    .single()

  if (error || !data) {
    throw new Error('Version not found')
  }

  if ((data.content_type || 'pdf') !== 'pdf') {
    throw new Error('This evaluation flow currently supports PDF pitch decks')
  }

  return data as DeckRow
}

async function getJudgesByIds(db: SupabaseClient, teamId: string, judgeIds: string[]): Promise<Judge[]> {
  if (judgeIds.length === 0) return []

  return selectReviewers({
    db,
    teamId,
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
    mode: input.payload.reviewerSelection,
    requestedJudgeIds: input.payload.requestedJudgeIds,
    avoidPreviousJudges: input.payload.avoidPreviousJudges,
  })

  return createEvaluationJob({
    db: input.db,
    payload: {
      ...input.payload,
      teamId: deck.team_id,
      cohortId: deck.cohort_id ?? null,
    },
    settings,
    selectedJudgeIds: judges.map((judge) => judge.judge_id),
  })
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
    const judges = await getJudgesByIds(input.db, deck.team_id, job.selected_judge_ids)

    await updateJobProgress({
      db: input.db,
      jobId: input.jobId,
      step: 'reading_deck',
      status: 'running',
    })
    const deckRead = await readDeckWithVision({
      fileUrl: deck.file_url,
      displayName: `version-${deck.deck_id}.pdf`,
    })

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

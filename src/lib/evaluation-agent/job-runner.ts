import type { SupabaseClient } from '@supabase/supabase-js'
import { getEffectiveEvaluationSettings, getUserSettings, type EffectiveEvaluationSettings } from '@/lib/settings-manager'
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
  file_url: string
  status: string
  content_type?: string | null
  submitted_by_user_id?: string | null
}

async function getAgentEvaluationSettings(
  teamId: string,
  db: SupabaseClient
): Promise<EffectiveEvaluationSettings> {
  const teamSettings = await getUserSettings(teamId, db)
  if (teamSettings) {
    return {
      evaluation_metrics: teamSettings.evaluation_metrics,
      evaluation_prompt_template: teamSettings.evaluation_prompt_template,
      visual_analysis_prompt_template: teamSettings.visual_analysis_prompt_template,
      default_llm_provider: teamSettings.default_llm_provider || 'deepseek',
      guidance_prompt: teamSettings.guidance_prompt || '',
      rejection_reasons: [],
    }
  }

  return getEffectiveEvaluationSettings(teamId, db)
}

async function getDeckForEvaluation(db: SupabaseClient, deckId: string): Promise<DeckRow> {
  const { data, error } = await db
    .from('decks')
    .select('deck_id, team_id, file_url, status, content_type, submitted_by_user_id')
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

async function getJudgesByIds(db: SupabaseClient, judgeIds: string[]): Promise<Judge[]> {
  if (judgeIds.length === 0) return []

  return selectReviewers({
    db,
    teamId: '',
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
  const settings = await getAgentEvaluationSettings(deck.team_id, input.db)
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
    const settings = await getAgentEvaluationSettings(deck.team_id, input.db)
    const judges = await getJudgesByIds(input.db, job.selected_judge_ids)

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

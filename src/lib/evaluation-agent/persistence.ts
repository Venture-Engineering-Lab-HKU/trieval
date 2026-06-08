import type { SupabaseClient } from '@supabase/supabase-js'
import type { EffectiveEvaluationSettings } from '@/lib/settings-manager'
import { INTERNAL_VISION_MODEL } from './constants'
import { resolveReviewerModel, resolveReviewerProvider } from './reviewer-model'
import type {
  DeckEvidence,
  EvaluationJobSnapshot,
  EvaluationMode,
  EvaluationJobStatus,
  EvaluationStep,
  EvaluationReportSummary,
  ResearchEvidence,
  ReviewerEvaluationResult,
  ReviewerSelectionMode,
  StartEvaluationInput,
} from './types'

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

export async function createEvaluationJob(input: {
  db: SupabaseClient
  payload: StartEvaluationInput
  settings: EffectiveEvaluationSettings
  selectedJudgeIds: string[]
}): Promise<string> {
  const reviewerProvider = resolveReviewerProvider(input.settings.default_llm_provider)

  const { data, error } = await input.db
    .from('evaluation_jobs')
    .insert({
      deck_id: input.payload.deckId,
      team_id: input.payload.teamId,
      cohort_id: input.payload.cohortId ?? null,
      created_by_user_id: input.payload.createdByUserId,
      mode: input.payload.mode,
      selected_judge_ids: input.selectedJudgeIds,
      avoid_previous_judges: input.payload.avoidPreviousJudges,
      user_notes: input.payload.userNotes || null,
      rubric_snapshot: {
        metrics: input.settings.evaluation_metrics,
        rejection_reasons: input.settings.rejection_reasons,
      },
      prompt_snapshot: input.settings.evaluation_prompt_template,
      model_snapshot: {
        deck_reader: INTERNAL_VISION_MODEL,
        configured_reviewer_provider: input.settings.default_llm_provider,
        reviewer_provider: reviewerProvider,
        reviewer: resolveReviewerModel(reviewerProvider),
      },
    })
    .select('job_id')
    .single()

  if (error || !data?.job_id) {
    throw new Error(error?.message || 'Failed to create evaluation job')
  }

  return data.job_id
}

export async function getEvaluationJob(db: SupabaseClient, jobId: string): Promise<EvaluationJobSnapshot> {
  const { data, error } = await db
    .from('evaluation_jobs')
    .select('*')
    .eq('job_id', jobId)
    .single()

  if (error || !data) {
    throw new Error('Evaluation job not found')
  }

  return {
    job_id: data.job_id,
    deck_id: data.deck_id,
    team_id: data.team_id,
    cohort_id: data.cohort_id,
    created_by_user_id: data.created_by_user_id,
    mode: data.mode as EvaluationMode,
    status: data.status as EvaluationJobStatus,
    current_step: data.current_step as EvaluationStep,
    selected_judge_ids: stringArray(data.selected_judge_ids),
    avoid_previous_judges: Boolean(data.avoid_previous_judges),
    user_notes: data.user_notes,
    rubric_snapshot: data.rubric_snapshot,
  }
}

export async function saveEvaluationEvidence(input: {
  db: SupabaseClient
  jobId: string
  deckId: string
  deckEvidence: DeckEvidence
  researchEvidence?: ResearchEvidence | null
  sanitizedEvidenceText: string
  promptInjectionFindings: unknown[]
  rawModelOutput: unknown
}) {
  const { error } = await input.db
    .from('evaluation_evidence')
    .insert({
      job_id: input.jobId,
      deck_id: input.deckId,
      deck_summary: input.deckEvidence.summary,
      structured_evidence: input.deckEvidence,
      research_evidence: input.researchEvidence || null,
      research_sources: input.researchEvidence?.queries || [],
      sanitized_evidence_text: input.sanitizedEvidenceText,
      prompt_injection_findings: input.promptInjectionFindings,
      raw_model_output: input.rawModelOutput || {},
    })

  if (error) throw new Error(error.message)
}

export async function saveEvaluationReport(input: {
  db: SupabaseClient
  jobId: string
  deckId: string
  teamId: string
  summary: EvaluationReportSummary
  reviewerEvaluations: ReviewerEvaluationResult[]
}): Promise<string> {
  const { data: report, error: reportError } = await input.db
    .from('evaluation_reports')
    .insert({
      job_id: input.jobId,
      deck_id: input.deckId,
      team_id: input.teamId,
      average_score: input.summary.average_score,
      pass_count: input.summary.pass_count,
      reviewer_count: input.summary.reviewer_count,
      pass_rate: input.summary.pass_rate,
      decision: input.summary.decision,
      criteria_averages: input.summary.criteria_averages,
      strengths: input.summary.strengths,
      concerns: input.summary.concerns,
      recommendations: input.summary.recommendations,
    })
    .select('report_id')
    .single()

  if (reportError || !report?.report_id) {
    throw new Error(reportError?.message || 'Failed to save evaluation report')
  }

  const rows = input.reviewerEvaluations.map((evaluation) => {
    const customJudgeId = evaluation.judge.judge_id.startsWith('custom:')
      ? evaluation.judge.judge_id.replace(/^custom:/, '')
      : null

    return {
      report_id: report.report_id,
      job_id: input.jobId,
      judge_id: customJudgeId ? null : evaluation.judge.judge_id,
      custom_judge_id: customJudgeId,
      judge_snapshot: evaluation.judge,
      overall_score: evaluation.overall_score,
      pass_fail: evaluation.pass_fail,
      recommend_vote: evaluation.recommend_vote,
      criterion_scores: evaluation.criterion_scores,
      criterion_reasoning: evaluation.criterion_reasoning,
      comments: evaluation.comments,
      pros: evaluation.pros,
      cons: evaluation.cons,
      recommendations: evaluation.recommendations,
      rejection_reasons: evaluation.rejection_reasons,
      prompt_used: evaluation.prompt_used,
      raw_response: evaluation.raw_response,
    }
  })

  const { error: reviewerError } = await input.db
    .from('reviewer_evaluations')
    .insert(rows)

  if (reviewerError) throw new Error(reviewerError.message)

  return report.report_id
}

export async function clearEvaluationJobArtifacts(db: SupabaseClient, jobId: string) {
  await db.from('reviewer_evaluations').delete().eq('job_id', jobId)
  await db.from('evaluation_reports').delete().eq('job_id', jobId)
  await db.from('evaluation_evidence').delete().eq('job_id', jobId)
  await db.from('evaluation_job_events').delete().eq('job_id', jobId)
}

export function normalizeReviewerSelection(value: unknown): ReviewerSelectionMode {
  return value === 'manual' ? 'manual' : 'random'
}

export function normalizeEvaluationMode(value: unknown): EvaluationMode {
  return value === 'research' ? 'research' : 'standard'
}

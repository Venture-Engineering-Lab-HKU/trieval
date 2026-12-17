import type { SupabaseClient } from '@supabase/supabase-js'
import type { EffectiveEvaluationSettings } from '@/lib/profiles/settings-manager'
import { INTERNAL_VISION_MODEL } from './constants'
import { resolveGeminiDirectModel } from './gemini-direct-pdf-lab'
import {
  OPENAI_DIRECT_PDF_MODEL,
  OPENAI_DIRECT_PDF_REASONING_EFFORT,
} from './openai-direct-pdf-lab'
import { resolveProductionReviewerEngine } from './reviewer-engine'
import { resolveReviewerModel, resolveReviewerProvider } from './reviewer-model'
import type {
  DeckEvidence,
  EvaluationJobSnapshot,
  EvaluationDepth,
  EvaluationMode,
  EvaluationJobStatus,
  EvaluationStep,
  EvaluationReportSummary,
  ResearchEvidence,
  ReviewerEvaluationResult,
  ReviewerSelectionMode,
  StartEvaluationInput,
} from './types'
import { DEFAULT_PITCH_DECK_TEMPLATE, JUDGE_OWNED_REPORT_VERSION } from './judge-owned-scoring'
import { questionPanelModelSnapshot } from './question-panel/job'
import type { PitchDeckScoringMethod } from './scoring-config'

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
}

function jsonArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function jsonObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

export async function createEvaluationJob(input: {
  db: SupabaseClient
  payload: StartEvaluationInput
  settings: EffectiveEvaluationSettings
  selectedJudgeIds: string[]
  usesJudgeOwnedTemplate: boolean
  /** How the default Pitch Deck panel is scored; set only with the judge-owned template. */
  scoringMethod?: PitchDeckScoringMethod
  profileSnapshot?: Record<string, unknown>
  materialContentType?: string | null
}): Promise<string> {
  const reviewerProvider = resolveReviewerProvider(input.settings.default_llm_provider)
  const reviewerEngine = resolveProductionReviewerEngine()
  const useGeminiReviewer = reviewerEngine === 'gemini-strict'
  const useOpenAIPdfReviewer = (input.materialContentType ?? 'pdf') === 'pdf'
  const useGeminiImageReviewer = input.materialContentType === 'image'
  const evaluationDepth = input.payload.evaluationDepth || 'fast'
  const { data, error } = await input.db
    .from('evaluation_jobs')
    .insert({
      deck_id: input.payload.deckId,
      team_id: input.payload.teamId,
      cohort_id: input.payload.cohortId ?? null,
      created_by_user_id: input.payload.createdByUserId,
      mode: input.payload.mode,
      evaluation_depth: evaluationDepth,
      selected_judge_ids: input.selectedJudgeIds,
      avoid_previous_judges: input.payload.avoidPreviousJudges,
      user_notes: input.payload.userNotes || null,
      evaluation_profile_id: input.payload.evaluationProfileId || null,
      ...(input.payload.comparisonGroupId ? { comparison_group_id: input.payload.comparisonGroupId } : {}),
      evaluation_profile_snapshot: input.profileSnapshot || {},
      rubric_snapshot: {
        metrics: input.settings.evaluation_metrics,
        rejection_reasons: input.settings.rejection_reasons,
      },
      prompt_snapshot: input.settings.evaluation_prompt_template,
      // The 'shared-evidence' snapshot below is unchanged, so its reports keep
      // ranking with the ones made before the 'jev-questions' method existed.
      model_snapshot: input.usesJudgeOwnedTemplate && input.scoringMethod === 'jev-questions'
        ? questionPanelModelSnapshot({ evaluationDepth, configuredReviewerProvider: input.settings.default_llm_provider })
        : {
        report_contract_version: input.usesJudgeOwnedTemplate ? JUDGE_OWNED_REPORT_VERSION : 'legacy-panel-report',
        aggregation: input.usesJudgeOwnedTemplate ? 'none' : 'panel-summary',
        evaluation_template: input.usesJudgeOwnedTemplate ? DEFAULT_PITCH_DECK_TEMPLATE : null,
        deck_reader: useOpenAIPdfReviewer
          ? 'bypassed_for_direct_openai_pdf_review'
          : useGeminiImageReviewer
            ? 'bypassed_for_direct_gemini_image_review'
            : INTERNAL_VISION_MODEL,
        configured_reviewer_provider: input.settings.default_llm_provider,
        reviewer_engine: useOpenAIPdfReviewer || useGeminiImageReviewer
          ? 'direct-original-material'
          : useGeminiReviewer
            ? reviewerEngine
            : 'legacy',
        evaluation_depth: evaluationDepth,
        reviewer_provider: useOpenAIPdfReviewer
          ? 'openai-direct-pdf-lab'
          : useGeminiImageReviewer || useGeminiReviewer
            ? 'gemini-direct-pdf-lab'
            : reviewerProvider,
        reviewer: useOpenAIPdfReviewer
          ? OPENAI_DIRECT_PDF_MODEL
          : useGeminiImageReviewer || useGeminiReviewer
            ? resolveGeminiDirectModel()
            : resolveReviewerModel(reviewerProvider),
        reasoning_effort: useOpenAIPdfReviewer ? OPENAI_DIRECT_PDF_REASONING_EFFORT : null,
        legacy_reviewer_provider: reviewerProvider,
        legacy_reviewer: resolveReviewerModel(reviewerProvider),
        legacy_deck_reader: INTERNAL_VISION_MODEL,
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
    evaluation_depth: normalizeEvaluationDepth(data.evaluation_depth),
    status: data.status as EvaluationJobStatus,
    current_step: data.current_step as EvaluationStep,
    selected_judge_ids: stringArray(data.selected_judge_ids),
    avoid_previous_judges: Boolean(data.avoid_previous_judges),
    user_notes: data.user_notes,
    prompt_snapshot: data.prompt_snapshot,
    evaluation_profile_id: data.evaluation_profile_id,
    evaluation_profile_snapshot: jsonObject(data.evaluation_profile_snapshot),
    model_snapshot: jsonObject(data.model_snapshot),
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

  const reviewerRows = input.reviewerEvaluations.map((evaluation) => {
    const customJudgeId = evaluation.judge.judge_id.startsWith('custom:')
      ? evaluation.judge.judge_id.replace(/^custom:/, '')
      : null
    const reviewerEvaluationId = crypto.randomUUID()

    return {
      reviewerEvaluationId,
      customJudgeId,
      evaluation,
      row: {
        reviewer_evaluation_id: reviewerEvaluationId,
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
      },
    }
  })

  const { error: reviewerError } = await input.db
    .from('reviewer_evaluations')
    .insert(reviewerRows.map((item) => item.row))

  if (reviewerError) throw new Error(reviewerError.message)

  const rubricRows = reviewerRows.flatMap(({ reviewerEvaluationId, customJudgeId, evaluation }) => {
    return (evaluation.rubric_evaluations || []).map((rubric) => ({
      report_id: report.report_id,
      reviewer_evaluation_id: reviewerEvaluationId,
      job_id: input.jobId,
      judge_id: customJudgeId ? null : evaluation.judge.judge_id,
      custom_judge_id: customJudgeId,
      judge_snapshot: evaluation.judge,
      rubric_id: rubric.rubric_id,
      rubric_name: rubric.rubric_name,
      run_mode: rubric.run_mode,
      overall_score: rubric.overall_score ?? null,
      recommendation: rubric.recommendation ?? null,
      strengths: jsonArray(rubric.strengths),
      concerns: jsonArray(rubric.concerns),
      recommendations: jsonArray(rubric.recommendations),
      judge_specific_take: rubric.judge_specific_take ?? null,
      visual_grounding: rubric.visual_grounding ?? null,
      criterion_scores: jsonObject(rubric.criterion_scores),
      criterion_reasoning: jsonObject(rubric.criterion_reasoning),
      slide_references: jsonArray(rubric.slide_references),
      repaired_json: Boolean(rubric.repaired_json),
      error: rubric.error ?? null,
      raw_response: jsonObject(rubric.raw_response),
    }))
  })

  if (rubricRows.length > 0) {
    const { error: rubricError } = await input.db
      .from('reviewer_rubric_evaluations')
      .insert(rubricRows)

    if (rubricError) throw new Error(rubricError.message)
  }

  return report.report_id
}

export async function clearEvaluationJobArtifacts(db: SupabaseClient, jobId: string) {
  for (const table of ['reviewer_rubric_evaluations', 'reviewer_evaluations', 'evaluation_reports', 'evaluation_evidence', 'evaluation_job_events']) {
    const { error } = await db.from(table).delete().eq('job_id', jobId)
    if (error) throw new Error(`Failed to clear ${table}`)
  }
}

/** Conditional database write: only one runner may claim a queued/failed job. */
export async function claimEvaluationJob(db: SupabaseClient, jobId: string, expectedStatus: 'queued' | 'failed') {
  const { data, error } = await db.from('evaluation_jobs')
    .update({ status: 'running', current_step: 'preparing', error_message: null,
      started_at: new Date().toISOString(), completed_at: null, updated_at: new Date().toISOString() })
    .eq('job_id', jobId).eq('status', expectedStatus).select('job_id').maybeSingle()
  if (error) throw new Error('Unable to claim evaluation job')
  return Boolean(data?.job_id)
}

export function normalizeReviewerSelection(value: unknown): ReviewerSelectionMode {
  return value === 'manual' ? 'manual' : 'random'
}

export function normalizeEvaluationMode(value: unknown): EvaluationMode {
  return value === 'research' ? 'research' : 'standard'
}

export function normalizeEvaluationDepth(value: unknown): EvaluationDepth {
  return value === 'detailed' || value === 'full' ? 'detailed' : 'fast'
}

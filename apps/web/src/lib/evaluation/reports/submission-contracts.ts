import type { EvaluationMetric } from '@/lib/types'

export type JudgeProfile = {
  judge_id: string
  name: string
  role_label?: string | null
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  years_in_vc?: number | null
}

export type EvaluationRow = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  created_at: string
  criterion_scores?: Record<string, number> | null
  metrics_config?: EvaluationMetric[] | null
  assignments: {
    assignment_id: string
    deck_id: string
    panel_name?: string | null
    status: string
    assignment_type?: 'ai' | 'human' | null
    judges?: JudgeProfile | null
  } | Array<{
    assignment_id: string
    deck_id: string
    panel_name?: string | null
    status: string
    assignment_type?: 'ai' | 'human' | null
    judges?: JudgeProfile | null
  }>
}

export type ReviewerEvaluationRow = {
  reviewer_evaluation_id: string
  judge_id?: string | null
  custom_judge_id?: string | null
  judge_snapshot?: Partial<JudgeProfile> | null
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, number> | null
  comments?: string | null
  rejection_reasons?: string[] | null
  pros?: string[] | null
  cons?: string[] | null
  recommendations?: string[] | null
  raw_response?: unknown
  reviewer_rubric_evaluations?: ReviewerRubricEvaluationRow[] | null
  created_at: string
  judges?: JudgeProfile | JudgeProfile[] | null
}

export type ReviewerRubricEvaluationRow = {
  reviewer_rubric_evaluation_id: string
  rubric_id: string
  rubric_name: string
  run_mode?: 'fast' | 'detailed' | 'full' | null
  overall_score?: number | null
  recommendation?: string | null
  strengths?: string[] | null
  concerns?: string[] | null
  recommendations?: string[] | null
  judge_specific_take?: string | null
  visual_grounding?: string | null
  criterion_scores?: Record<string, number | null> | null
  criterion_reasoning?: Record<string, string> | null
  slide_references?: Array<{ slide_number?: number | string; reason?: string }> | null
  repaired_json?: boolean | null
  error?: string | null
  raw_response?: unknown
}

export type AgentReportRow = {
  report_id: string
  deck_id: string
  average_score: number
  decision: 'recommended' | 'not_recommended' | 'partial'
  criteria_averages?: Record<string, number> | null
  strengths?: string[] | null
  concerns?: string[] | null
  recommendations?: string[] | null
  reviewer_count: number
  created_at: string
  evaluation_jobs?: AgentReportJob | AgentReportJob[] | null
  reviewer_evaluations?: ReviewerEvaluationRow[] | null
}

type AgentReportJob = {
  rubric_snapshot?: { metrics?: EvaluationMetric[] } | null
  evaluation_depth?: 'fast' | 'detailed' | null
  model_snapshot?: Record<string, unknown> | null
  /** Only the deck summary a Jev question-panel job saved in its ledger. */
  evaluation_evidence?: { panel_summary?: unknown } | Array<{ panel_summary?: unknown }> | null
}

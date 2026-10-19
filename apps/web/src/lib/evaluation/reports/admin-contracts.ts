import type { EvaluationResultsReport } from './contracts'

export interface EvaluationWithJudge {
  evaluation_id: string
  score_novelty?: number
  score_usefulness?: number
  score_team?: number
  score_market?: number
  score_traction?: number
  score_financials?: number
  score_story_design?: number
  criterion_scores?: Record<string, number>
  overall_score: number
  feedback_pros: string
  feedback_cons: string
  feedback_recommendations: string
  comments?: string | null
  rejection_reasons?: string[]
  recommend_vote?: 'Y' | 'N'
  evaluation_depth?: 'fast' | 'detailed' | null
  evaluation_profile_id?: string | null
  pass_fail: boolean
  created_at?: string
  visual_evidence?: EvaluationResultsReport['visual_evidence']
  raw_response?: unknown
  assignments: {
    judges: {
      name: string
      judge_id: string
      personality?: string
      expertise?: string
      years_in_vc?: number
      title?: string
      firm?: string
    }
  }
}

export type AgentReviewerEvaluation = {
  reviewer_evaluation_id: string
  judge_id?: string | null
  custom_judge_id?: string | null
  judge_snapshot?: {
    judge_id?: string
    name?: string
    personality?: string
    expertise?: string
    years_in_vc?: number
    title?: string
    firm?: string
  } | null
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
  reviewer_rubric_evaluations?: Array<{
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
  }> | null
  created_at: string
  judges?: {
    judge_id: string
    name: string
    personality?: string | null
    expertise?: string | null
    years_in_vc?: number | null
    title?: string | null
    firm?: string | null
  } | Array<{
    judge_id: string
    name: string
    personality?: string | null
    expertise?: string | null
    years_in_vc?: number | null
    title?: string | null
    firm?: string | null
  }> | null
}

export type AgentRubricEvaluationRow = NonNullable<AgentReviewerEvaluation['reviewer_rubric_evaluations']>[number] & {
  reviewer_evaluation_id: string
}

export type AgentReport = {
  report_id: string
  created_at: string
  deck_id?: string
  average_score?: number
  decision?: 'recommended' | 'not_recommended' | 'partial'
  evaluation_jobs?: {
    evaluation_depth?: 'fast' | 'detailed' | null
    evaluation_profile_id?: string | null
    model_snapshot?: Record<string, unknown> | null
  } | Array<{
    evaluation_depth?: 'fast' | 'detailed' | null
    evaluation_profile_id?: string | null
    model_snapshot?: Record<string, unknown> | null
  }> | null
  reviewer_evaluations?: AgentReviewerEvaluation[] | null
}

export type DeckVersionRow = {
  deck_id: string
  team_id?: string | null
  status: string
  file_url?: string | null
  requested_evaluation_mode?: 'ai' | 'human' | 'hybrid' | null
  request_notes?: string | null
  created_at: string
  branch_name?: string | null
  branch_notes?: string | null
  branch_order?: number | null
  branch_created_from_deck_id?: string | null
  cohort_id?: string | null
  content_type?: 'pdf' | 'image' | 'video' | null
  source_type?: 'upload' | 'external_url' | null
}

export type VersionLegacyEvaluationRow = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  created_at: string
  assignments: { deck_id?: string | null } | Array<{ deck_id?: string | null }>
}

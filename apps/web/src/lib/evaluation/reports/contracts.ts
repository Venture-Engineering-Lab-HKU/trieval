import type { EvaluationMetric } from '@/lib/types'

export type EvaluationResultsRubric = {
  rubric_id: string
  rubric_name: string
  score?: number | null
  run_mode?: string | null
  recommendation?: string | null
  strengths?: string[] | null
  concerns?: string[] | null
  recommendations?: string[] | null
  visual_grounding?: string | null
  judge_specific_take?: string | null
  criterion_scores?: Record<string, number | null> | null
  criterion_reasoning?: Record<string, string> | null
  slide_references?: Array<{ slide_number?: number | string; reason?: string }> | null
  repaired_json?: boolean | null
  error?: string | null
  raw_response?: unknown
}

export type EvaluationResultsReport = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  comments?: string | null
  rejection_reasons?: string[] | null
  created_at?: string | null
  criterion_scores?: Record<string, number> | null
  assignment_type?: 'ai' | 'human' | null
  panel_name?: string | null
  evaluation_depth?: 'fast' | 'detailed' | null
  judge_name?: string | null
  judge_id?: string | null
  judge_title?: string | null
  judge_firm?: string | null
  judge_expertise?: string | null
  judge_personality?: string | null
  judge_years_in_vc?: number | null
  raw_response?: unknown
  visual_evidence?: EvaluationResultsRubric[] | null
}

// Submission wire contract: required timestamp and the existing snapshot fields.
export type EvaluationReport = Omit<EvaluationResultsReport, 'created_at'> & {
  created_at: string
  metrics_config?: EvaluationMetric[] | null
  reviewer_model?: string | null
  assignment_id?: string | null
}

export type RubricView = {
  id: string
  name: string
  score: number | null
  recommendation: string | null
  takeaway: string
  strengths: string[]
  concerns: string[]
  actions: string[]
  visualGrounding: string | null
  criterionScores: Record<string, number | null>
  criterionReasoning: Record<string, string>
  slideReferences: Array<{ slide_number?: number | string; reason?: string }>
}

/** One strength or concern of a Jev question-panel report. */
export type PanelPoint = {
  title: string
  detail: string
  /** The deck's own words behind the point, found in its text. */
  quote: string | null
  slide: number | null
  /** Concerns: what to change in the deck. */
  fix: string | null
  /** The rubric part the point belongs to. */
  part: string | null
}

/**
 * The deck summary of a Jev question-panel report: the panel's verdict, one
 * headline sentence, the deck's top strengths and concerns, and further fixes.
 */
export type PanelSummary = {
  verdict: string
  panelScore: number
  backers: number
  judges: number
  headline: string | null
  strengths: PanelPoint[]
  concerns: PanelPoint[]
  moreFixes: PanelPoint[]
}

/** One judge's own notes in a Jev question-panel report. */
export type JudgePanelNotes = {
  lens: string | null
  strengths: PanelPoint[]
  concerns: PanelPoint[]
}

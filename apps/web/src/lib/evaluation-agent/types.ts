import type { EvaluationMetric, Judge } from '@/lib/types'
import type { StandardEvaluationRun } from '@trieval/evaluation-contracts'

export type EvaluationMode = 'standard' | 'research'
export type EvaluationDepth = 'fast' | 'detailed'

export type EvaluationJobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'partial'

export type EvaluationStep =
  | 'preparing'
  | 'reading_deck'
  | 'researching'
  | 'reviewing'
  | 'building_report'
  | 'completed'
  | 'failed'

export type ReviewerSelectionMode = 'random' | 'manual'

export type EvaluationJobInput = {
  jobId: string
}

export type StartEvaluationInput = {
  deckId: string
  teamId: string
  cohortId?: string | null
  createdByUserId: string
  mode: EvaluationMode
  evaluationDepth?: EvaluationDepth
  reviewerSelection: ReviewerSelectionMode
  requestedJudgeIds: string[]
  avoidPreviousJudges: boolean
  userNotes?: string | null
  evaluationProfileId?: string | null
  standardRun?: StandardEvaluationRun | null
}

export type DeckEvidence = {
  startup_name: string
  summary: string
  problem: string
  solution: string
  market: string
  business_model: string
  traction: string
  team: string
  financials: string
  ask: string
  visual_quality: string
  chart_quality: string
  strengths: string[]
  risks: string[]
  missing_information: string[]
}

export type ResearchSource = {
  title?: string
  url?: string
  content?: string
  score?: number
}

export type ResearchQueryResult = {
  query: string
  answer: string
  results: ResearchSource[]
}

export type ResearchEvidence = {
  duration_ms: number
  queries: ResearchQueryResult[]
  evidence_text: string
}

export type PromptInjectionFinding = {
  pattern: string
  severity: 'low' | 'medium' | 'high'
  excerpt: string
}

export type SanitizedEvidencePackage = {
  text: string
  controlled_source_text?: string | null
  deckEvidence: DeckEvidence
  researchEvidence?: ResearchEvidence | null
  userNotes?: string | null
  promptInjectionFindings: PromptInjectionFinding[]
}

export type ReviewerEvaluationResult = {
  judge: Judge
  overall_score: number
  pass_fail: boolean
  recommend_vote: 'Y' | 'N'
  criterion_scores: Record<string, number>
  criterion_reasoning: Record<string, string>
  subscores?: Record<string, Record<string, number>>
  evidence_ledger?: Record<string, {
    supporting_evidence: string[]
    missing_evidence: string[]
    risk_flags: string[]
    confidence: 'low' | 'medium' | 'high'
  }>
  comments: string
  rejection_reasons: string[]
  pros: string[]
  cons: string[]
  recommendations: string[]
  prompt_used: string
  raw_response: unknown
  rubric_evaluations?: ReviewerRubricEvaluationResult[]
}

export type ReviewerRubricEvaluationResult = {
  rubric_id: string
  rubric_name: string
  run_mode: EvaluationDepth
  overall_score?: number | null
  recommendation?: string | null
  strengths: string[]
  concerns: string[]
  recommendations: string[]
  judge_specific_take?: string | null
  visual_grounding?: string | null
  criterion_scores?: Record<string, number | null> | null
  criterion_reasoning?: Record<string, string> | null
  slide_references?: Array<{ slide_number?: number | string; reason?: string }> | null
  repaired_json?: boolean
  error?: string | null
  raw_response: unknown
}

export type EvaluationReportSummary = {
  average_score: number
  pass_count: number
  reviewer_count: number
  pass_rate: number
  decision: 'recommended' | 'not_recommended' | 'partial'
  criteria_averages: Record<string, number>
  strengths: string[]
  concerns: string[]
  recommendations: string[]
}

export type EvaluationJobSnapshot = {
  job_id: string
  deck_id: string
  team_id: string
  cohort_id?: string | null
  created_by_user_id: string
  mode: EvaluationMode
  evaluation_depth: EvaluationDepth
  status: EvaluationJobStatus
  current_step: EvaluationStep
  selected_judge_ids: string[]
  avoid_previous_judges: boolean
  user_notes?: string | null
  prompt_snapshot?: string | null
  evaluation_profile_id?: string | null
  evaluation_profile_snapshot?: Record<string, unknown>
  rubric_snapshot?: {
    metrics?: EvaluationMetric[]
    rejection_reasons?: string[]
  }
  standard_run?: StandardEvaluationRun | null
}

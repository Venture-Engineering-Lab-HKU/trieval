import type { DeckContentType } from '@/lib/types'
import type { ComparisonTrack } from '@/lib/workspace/comparison-track'

export type GroupDetailsPayload = {
  category_rankings?: import('./ranking-contracts').GroupCategoryRanking[]
  group: {
    group_id: string
    name: string
    track: ComparisonTrack
    judge_assignment_mode: 'fixed' | 'flexible' | 'all'
    status: 'draft' | 'running' | 'completed' | 'failed'
    llm_provider: string
    created_at: string
    started_at?: string | null
    completed_at?: string | null
  }
  judges: Array<{
    judge_id: string
    panel_name: string
    position: number
    name: string
    current_workload: number
    title: string
    firm: string
    expertise: string
    years_in_vc: number
    comparison_tracks: ComparisonTrack[]
  }>
  decks: Array<{
    deck_id: string
    team_name: string
    version: string
    content_type: DeckContentType
    source_type: 'upload' | 'external_url'
    status: string
    file_url?: string | null
    evaluations_count: number
    average_score: number | null
    pass_votes: number
    fail_votes: number
    pass_rate: string
    rank: number | null
    created_at: string
  }>
  totals: {
    total_decks: number
    uploaded: number
    assigned: number
    evaluating: number
    completed: number
    failed: number
    total_evaluations: number
  }
}

export type DeckRow = GroupDetailsPayload['decks'][number]

export type RunMode = 'pending' | 'failed' | 'all'

export type JudgeOption = {
  judge_id: string
  name: string
  current_workload: number
  title?: string | null
  firm?: string | null
  expertise?: string | null
  years_in_vc?: number | null
  comparison_tracks?: ComparisonTrack[]
  traits?: unknown
}

export type LegacyEvaluationRow = {
  evaluation_id: string
  created_at?: string | null
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, number> | null
  comments?: string | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  assignments?: {
    judges?: {
      judge_id?: string
      name?: string
      title?: string | null
      firm?: string | null
      expertise?: string | null
      years_in_vc?: number | null
    } | null
  } | Array<{
    judges?: {
      judge_id?: string
      name?: string
      title?: string | null
      firm?: string | null
      expertise?: string | null
      years_in_vc?: number | null
    } | null
  }> | null
}

export type AgentReviewerRow = {
  reviewer_evaluation_id: string
  created_at?: string | null
  judge_id?: string | null
  custom_judge_id?: string | null
  judge_snapshot?: {
    name?: string
    title?: string
    firm?: string
    expertise?: string
    years_in_vc?: number
  } | null
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  criterion_scores?: Record<string, number> | null
  comments?: string | null
  pros?: string[] | null
  cons?: string[] | null
  recommendations?: string[] | null
  judges?: {
    judge_id?: string
    name?: string
    title?: string | null
    firm?: string | null
    expertise?: string | null
    years_in_vc?: number | null
  } | Array<{
    judge_id?: string
    name?: string
    title?: string | null
    firm?: string | null
    expertise?: string | null
    years_in_vc?: number | null
  }> | null
}

export type AgentReportRow = {
  report_id: string
  reviewer_evaluations?: AgentReviewerRow[] | null
}

export type AssignmentLite = {
  assignment_id: string
  status?: string | null
}

export type ReviewerResult = {
  id: string
  createdAt?: string | null
  judgeName: string
  judgeSubtitle: string
  overallScore: number
  passFail: boolean
  recommendVote?: 'Y' | 'N' | null
  comments?: string | null
  pros?: string | null
  cons?: string | null
  recommendations?: string | null
  criterionScores?: Record<string, number> | null
}

export type DeckResultDetails = {
  deckId: string
  evaluations: ReviewerResult[]
  assignmentCount: number
  failedCount: number
}

export type GroupListItem = {
  group_id: string
  name: string
  track: ComparisonTrack
  judge_assignment_mode: GroupDetailsPayload['group']['judge_assignment_mode']
  status: 'draft' | 'running' | 'completed' | 'failed'
  llm_provider: string
  created_at: string
  totals?: {
    total_decks: number
    uploaded: number
    assigned: number
    evaluating: number
    completed: number
    failed: number
    total_evaluations: number
  }
}

export type ExportType = 'summary' | 'detailed'

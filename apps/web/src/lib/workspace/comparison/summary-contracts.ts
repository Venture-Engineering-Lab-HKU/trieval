import type { DeckContentType, DeckSourceType, LLMProvider, VideoAnalysisStatus } from '@/lib/types'
import type { ComparisonTrack } from '@/lib/workspace/comparison-track'
import type { ComparisonGroupJudgeAssignmentMode, ComparisonGroupStatus } from './config'
import type { GroupCategoryRanking } from './ranking-contracts'

export type ComparisonGroupRow = {
  group_id: string
  name: string
  track: ComparisonTrack
  judge_assignment_mode: ComparisonGroupJudgeAssignmentMode
  status: ComparisonGroupStatus
  llm_provider: LLMProvider
  created_by_user_id?: string | null
  started_at?: string | null
  completed_at?: string | null
  created_at: string
  updated_at: string
}

export type ComparisonGroupJudgeRow = {
  judge_id: string
  panel_name: string
  position: number
  judges?: {
    judge_id?: string
    name?: string
    current_workload?: number
    title?: string | null
    firm?: string | null
    expertise?: string | null
    years_in_vc?: number | null
    comparison_tracks?: string[] | null
    traits?: unknown
  } | {
    judge_id?: string
    name?: string
    current_workload?: number
    title?: string | null
    firm?: string | null
    expertise?: string | null
    years_in_vc?: number | null
    comparison_tracks?: string[] | null
    traits?: unknown
  }[]
}

export type ComparisonDeckSummary = {
  deck_id: string
  team_id: string
  team_name: string
  version: string
  content_type: DeckContentType
  source_type: DeckSourceType
  status: string
  file_url?: string | null
  created_at: string
  evaluations_count: number
  average_score: number | null
  pass_votes: number
  fail_votes: number
  pass_rate: string
  rank: number | null
  video_analysis_status?: VideoAnalysisStatus | null
  video_analysis_summary?: string | null
}

export type ComparisonGroupSummary = {
  category_rankings?: GroupCategoryRanking[]
  group: ComparisonGroupRow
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
  decks: ComparisonDeckSummary[]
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

export type DeckRow = {
  deck_id: string
  team_id: string
  version: string
  content_type?: DeckContentType
  source_type?: DeckSourceType
  status: string
  file_url?: string | null
  created_at: string
  teams?: { team_name?: string } | { team_name?: string }[]
}

export type VideoAnalysisRow = {
  deck_id: string
  status: VideoAnalysisStatus
  summary?: string | null
}

export type EvaluationRow = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  assignments?: {
    assignment_id?: string
    deck_id?: string
    panel_name?: string | null
  } | {
    assignment_id?: string
    deck_id?: string
    panel_name?: string | null
  }[]
}

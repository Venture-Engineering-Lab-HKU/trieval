export type ReviewMode = 'ai' | 'human' | 'hybrid'
export type MaterialType = 'pdf' | 'image' | 'video'
export type SourceType = 'upload' | 'external_url'

export interface DeckWithTeamAndScore {
  deck_id: string
  team_id?: string | null
  cohort_id?: string | null
  version: string
  branch_name?: string | null
  branch_created_from_deck_id?: string | null
  branch_order?: number | null
  status: string
  requested_evaluation_mode?: ReviewMode | null
  content_type?: MaterialType | null
  source_type?: SourceType | null
  created_at: string
  file_url?: string | null
  teams?: { team_name?: string | null } | null
  cohorts?: { name?: string | null } | null
  average_score?: number
  pass_rate?: string
  scale_max?: number
}

export type AdminSubmissionRow = {
  submission_id: string
  title: string
  track: string
  latest_status: string
  latest_score: number | null
  updated_at: string
  latest_deck_id: string
  branches: Array<{
    branch_id: string
    branch_name: string
    branch_order: number
    status: string
    latest_score: number | null
    created_at: string
  }>
}

export type StatusFilter = 'all' | 'uploaded' | 'assigned' | 'evaluating' | 'completed' | 'failed'
export type ModeFilter = 'all' | ReviewMode

export type ShortlistRow = {
  team_id: string
  team_name: string
  track: string
  deck_id: string
  deck_version: 'before' | 'after'
  yes_votes: number
  no_votes: number
  total_votes: number
  average_score: number
  evaluations_count: number
  tier: 0 | 1 | 2 | 3
  selected: boolean
  rank: number | null
}

export type ShortlistResponse = {
  quota: number
  track?: string | null
  rows: ShortlistRow[]
  totals: {
    applications: number
    tier1: number
    tier2: number
    tier3: number
    selected: number
  }
}


export type DirectoryReadState = 'loading' | 'ready' | 'unavailable'

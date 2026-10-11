export type PersonalSubmissionRow = {
  submission_id: string
  title: string
  track?: string | null
  latest_status: string
  latest_score: number | null
  updated_at: string
  branches: Array<{
    branch_id: string
    branch_name: string
    branch_order: number
    status: string
    latest_score: number | null
    created_at: string
  }>
  team_context?: {
    name?: string | null
  } | null
}

export interface AccessibleDeckRow {
  deck_id: string
  cohort_id?: string | null
  version?: string | null
  branch_name?: string | null
  status: string
  requested_evaluation_mode?: string | null
  created_at: string
  file_url?: string | null
  cohort_name?: string | null
  team_name?: string | null
  teams?: { team_name?: string | null } | null
  average_score?: number | null
}

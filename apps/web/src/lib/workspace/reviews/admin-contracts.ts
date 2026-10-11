export type DeckRow = {
  deck_id: string
  version: string
  branch_name?: string | null
  branch_order?: number | null
  status: string
  requested_evaluation_mode?: string | null
  request_notes?: string | null
  requested_at?: string | null
  file_url?: string | null
  created_at: string
  teams: { team_name: string } | { team_name: string }[] | null
}

export type EvaluatorRow = {
  user_id: string
  email?: string | null
  full_name?: string | null
  organization?: string | null
  expertise?: string | null
}

export type HumanAssignmentRow = {
  assignment_id: string
  deck_id: string
  panel_name?: string | null
  status: string
  evaluator_user_id?: string | null
  assigned_at?: string | null
}

export type ReviewReadState = 'loading' | 'ready' | 'unavailable'

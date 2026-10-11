export interface AssignmentWithJudgeLite {
  assignment_id: string
  status: 'pending' | 'completed' | 'failed'
  assignment_type?: 'ai' | 'human' | null
  judges?: { judge_id: string; name?: string; title?: string; firm?: string } | null
}

export interface DeckWithTeam {
  deck_id: string
  team_id?: string | null
  version: string
  status: string
  file_url?: string | null
  extracted_text?: string
  branch_name?: string | null
  branch_notes?: string | null
  branch_order?: number | null
  branch_created_from_deck_id?: string | null
  cohort_id?: string | null
  content_type?: 'pdf' | 'image' | 'video' | null
  source_type?: 'upload' | 'external_url' | null
  requested_evaluation_mode?: 'ai' | 'human' | 'hybrid' | null
  submitted_by_user_id?: string | null
  request_notes?: string | null
  created_at?: string | null
  teams?: { team_name?: string | null } | null
  cohorts?: { name?: string | null } | null
}

export type EvaluationDepth = 'fast' | 'detailed'

export type EvaluationProfileOption = {
  profile_id: string
  name: string
  description?: string | null
  purpose?: string | null
  is_default?: boolean
}

export type DeckQueryRow = Omit<DeckWithTeam, 'teams' | 'cohorts'> & {
  teams?: DeckWithTeam['teams'] | Array<NonNullable<DeckWithTeam['teams']>>
  cohorts?: DeckWithTeam['cohorts'] | Array<NonNullable<DeckWithTeam['cohorts']>>
}

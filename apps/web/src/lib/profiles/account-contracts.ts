// Account membership display DTO; not a management or authorization contract.
export type AccountTeamContext = {
  team_id: string
  name: string
  evaluation_mode_policy: 'entrepreneur_choice' | 'locked'
  locked_evaluation_mode: 'ai' | 'human' | 'hybrid' | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
}

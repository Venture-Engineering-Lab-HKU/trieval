import type { Deck } from '@/lib/types'

// Read DTOs only. Selection policy and SDK commands remain with the route.
export interface AssignmentDeck extends Deck {
  teams: { team_name: string }
  requested_evaluation_mode?: 'ai' | 'human' | 'hybrid'
}

export type AssignmentSummaryRow = {
  assignment_id: string
  assignment_type?: 'ai' | 'human' | null
  judge_id?: string | null
  panel_name?: string | null
  status: 'pending' | 'evaluating' | 'completed' | 'failed'
}

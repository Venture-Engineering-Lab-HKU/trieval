import type { DeckRow, EvaluatorRow, HumanAssignmentRow } from './admin-contracts'
import { readReviewRows } from './read'

// Validate display/identity fields, not authorization or review policy. No data
// normalization or silent malformed-row filtering; invalid reads are unavailable.
function textFields(row: Record<string, unknown>, keys: string[]) {
  return keys.every(key => row[key] == null || typeof row[key] === 'string')
}

export async function readAdminReviewDecks(): Promise<DeckRow[]> {
  const rows = await readReviewRows<DeckRow>('/api/decks', true)
  if (rows.some(row => !row || typeof row.deck_id !== 'string' || typeof row.status !== 'string' || typeof row.created_at !== 'string' ||
    !textFields(row, ['branch_name', 'request_notes', 'requested_at', 'file_url', 'requested_evaluation_mode']) ||
    (row.branch_order != null && typeof row.branch_order !== 'number') ||
    (row.teams != null && (Array.isArray(row.teams) ? row.teams : [row.teams]).some(team => !team || typeof team.team_name !== 'string'))))
    throw new Error('Invalid review deck response')
  return rows
}

export async function readAdminEvaluators(): Promise<EvaluatorRow[]> {
  const rows = await readReviewRows<EvaluatorRow>('/api/admin/evaluators')
  if (rows.some(row => !row || typeof row.user_id !== 'string' || !textFields(row, ['email', 'full_name', 'organization', 'expertise'])))
    throw new Error('Invalid evaluator response')
  return rows
}

export async function readAdminHumanAssignments(deckId: string): Promise<HumanAssignmentRow[]> {
  const rows = await readReviewRows<HumanAssignmentRow>(`/api/admin/human-assignments?deck_id=${deckId}`)
  if (rows.some(row => !row || typeof row.assignment_id !== 'string' || row.deck_id !== deckId || typeof row.status !== 'string' ||
    !textFields(row, ['panel_name', 'evaluator_user_id', 'assigned_at']))) throw new Error('Invalid assignment response')
  return rows
}

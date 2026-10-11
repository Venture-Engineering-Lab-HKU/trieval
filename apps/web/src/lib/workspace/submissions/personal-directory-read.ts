import { authFetch } from '@/lib/api-client'
import type { AccessibleDeckRow, PersonalSubmissionRow } from './personal-directory-contracts'

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown) => typeof value === 'string'
const optionalText = (value: unknown) => value == null || text(value)
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
const nullableNumber = (value: unknown) => value === null || number(value)

function validSubmission(value: unknown): value is PersonalSubmissionRow {
  return record(value) && ['submission_id', 'title', 'latest_status', 'updated_at'].every(key => text(value[key])) &&
    optionalText(value.track) && nullableNumber(value.latest_score) &&
    (value.team_context == null || (record(value.team_context) && optionalText(value.team_context.name))) &&
    Array.isArray(value.branches) && value.branches.every(branch => record(branch) &&
      ['branch_id', 'branch_name', 'status', 'created_at'].every(key => text(branch[key])) &&
      number(branch.branch_order) && nullableNumber(branch.latest_score))
}

function validDeck(value: Record<string, unknown>) {
  return ['deck_id', 'status', 'created_at'].every(key => text(value[key])) &&
    ['cohort_id', 'version', 'branch_name', 'requested_evaluation_mode', 'cohort_name', 'team_name'].every(key => optionalText(value[key])) &&
    (value.average_score === undefined || nullableNumber(value.average_score)) &&
    (value.teams == null || (record(value.teams) && optionalText(value.teams.team_name)))
}

// Initial loads keep the shared cache policy. Explicit recovery bypasses it so
// a successful-but-malformed cached response cannot make retry ineffective.
export async function readOwnSubmissionDirectory(fresh = false): Promise<PersonalSubmissionRow[]> {
  const response = await (fresh ? authFetch('/api/user/submissions', { cache: 'no-store' }) : authFetch('/api/user/submissions'))
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) throw new Error(record(payload) && text(payload.error) ? payload.error as string : 'Failed to load submissions')
  if (!record(payload) || !Array.isArray(payload.data) || !payload.data.every(validSubmission)) {
    throw new Error('Invalid submissions response')
  }
  return payload.data
}

export async function readAccessibleDeckDirectory(fresh = false): Promise<AccessibleDeckRow[]> {
  const response = await (fresh ? authFetch('/api/decks', { cache: 'no-store' }) : authFetch('/api/decks'))
  if (!response.ok) throw new Error('Failed to load submissions')
  const payload: unknown = await response.json()
  const raw = Array.isArray(payload) ? payload : record(payload) ? payload.data : null
  if (!Array.isArray(raw)) throw new Error('Invalid accessible submissions response')
  return raw.map(d => {
    if (!record(d)) throw new Error('Invalid accessible submission')
    const deck = { ...d, teams: Array.isArray(d.teams) ? d.teams[0] ?? null : d.teams }
    if (!validDeck(deck)) throw new Error('Invalid accessible submission')
    return deck as AccessibleDeckRow
  })
}

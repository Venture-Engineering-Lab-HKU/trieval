import { authFetch } from '@/lib/api-client'
import { readOwnSubmissionDirectory } from '../submissions/personal-directory-read'
import type { AnalyticsData, DashboardReaders } from './dashboard-contracts'

const record = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const text = (value: unknown) => typeof value === 'string'
const optionalText = (value: unknown) => value == null || text(value)
const optionalNumber = (value: unknown) => value == null || (typeof value === 'number' && Number.isFinite(value))
const asOne = (value: unknown) => Array.isArray(value) ? value[0] ?? null : value

function validReview(value: unknown) {
  if (!record(value) || !text(value.assignment_id) || !text(value.status) || !optionalText(value.panel_name) || !optionalText(value.assigned_at)) return false
  const deck = asOne(value.decks)
  if (deck == null) return true
  if (!record(deck)) return false
  const team = asOne(deck.teams)
  return team == null || (record(team) && optionalText(team.team_name))
}

function validTeam(value: unknown, id: 'cohort_id' | 'team_id') {
  return record(value) && text(value[id]) && text(value.name) &&
    optionalText(value.evaluation_mode_policy) && optionalText(value.locked_evaluation_mode) &&
    (id === 'team_id' || optionalNumber(value.member_count))
}

function validRequest(value: unknown) {
  return record(value) && text(value.request_id) && text(value.status)
}

function validActivity(value: unknown) {
  return record(value) && ['deck_id', 'team_name', 'status', 'created_at'].every(key => text(value[key])) &&
    (value.version === null || text(value.version))
}

async function readPayload(url: string, fresh: boolean): Promise<unknown> {
  const response = await (fresh ? authFetch(url, { cache: 'no-store' }) : authFetch(url))
  if (!response.ok) throw new Error('Dashboard source is unavailable')
  return response.json()
}

async function readList<T>(url: string, envelope: string, validRow: (value: unknown) => boolean, fresh = false): Promise<T[]> {
  const payload = await readPayload(url, fresh)
  if (!record(payload) || !Array.isArray(payload[envelope]) || !payload[envelope].every(validRow)) {
    throw new Error('Invalid dashboard source response')
  }
  return payload[envelope] as T[]
}

// The route owns the analytics gate. These adapters never grant permissions or
// infer successful emptiness from a failed source. Initial cache policy stays;
// explicit source recovery bypasses the cache but does not replace old entries.
export const dashboardReaders: DashboardReaders = {
  submissions: readOwnSubmissionDirectory,
  reviews: fresh => readList('/api/user/review-assignments?limit=6', 'data', validReview, fresh),
  managedTeams: fresh => readList('/api/cohorts?status=active', 'cohorts', value => validTeam(value, 'cohort_id'), fresh),
  memberships: fresh => readList('/api/user/team-contexts', 'teams', value => validTeam(value, 'team_id'), fresh),
  pendingRequests: fresh => readList('/api/human-assignment-requests?status=pending', 'data', validRequest, fresh),
  analytics: async (fresh = false) => {
    const payload = await readPayload('/api/admin/analytics?compact=1', fresh)
    if (!record(payload) || !Array.isArray(payload.recentActivity) || !payload.recentActivity.every(validActivity)) {
      throw new Error('Invalid dashboard analytics response')
    }
    return payload as AnalyticsData
  },
}

import type { AiEvaluator, AnalyticsSummary, CohortDetail, DeckRow, Invitation, Member } from './contracts'
import type { Leaderboard } from '@/lib/workspace/leaderboard/contracts'

type Request = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

async function readPayload(request: Request, url: string, fallback: string): Promise<unknown> {
  const response = await request(url)
  const payload: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = payload && typeof payload === 'object' ? (payload as Record<string, unknown>).error : null
    throw new Error(typeof error === 'string' && error ? error : fallback)
  }
  if (payload === null) throw new Error(`${fallback}: invalid response`)
  return payload
}

function arrayField<T>(payload: unknown, field: string, fallback: string): T[] {
  const value = payload && typeof payload === 'object' ? (payload as Record<string, unknown>)[field] : null
  if (!Array.isArray(value)) throw new Error(`${fallback}: invalid response`)
  return value as T[]
}

// Existing read-only wire contracts. No replacement counts, normalization of
// scores, management grants, SDK persistence or new endpoints are inferred.
export function createTeamWorkspaceClient(request: Request) {
  return {
    async readCohort(id: string) {
      const payload = await readPayload(request, `/api/cohorts/${id}`, 'Failed to load team')
      const cohort = payload && typeof payload === 'object' ? (payload as { cohort?: CohortDetail }).cohort : null
      if (!cohort || typeof cohort.cohort_id !== 'string') throw new Error('Failed to load team: invalid response')
      return cohort
    },
    async readAnalytics(id: string) {
      const payload = await readPayload(request, `/api/admin/analytics?cohort_id=${id}`, 'Failed to load analytics')
      if (!payload || typeof payload !== 'object' || !Array.isArray((payload as AnalyticsSummary).scoreTrend) || typeof (payload as AnalyticsSummary).totalReports !== 'number') throw new Error('Failed to load analytics: invalid response')
      return payload as AnalyticsSummary
    },
    async readSubmissions(id: string) {
      const payload = await readPayload(request, `/api/decks?cohort_id=${id}`, 'Failed to load submissions')
      return Array.isArray(payload) ? payload as DeckRow[] : arrayField<DeckRow>(payload, 'data', 'Failed to load submissions')
    },
    async readLeaderboard(id: string) {
      const payload = await readPayload(request, `/api/cohorts/${id}/leaderboard`, 'Failed to load leaderboard')
      const leaderboard = payload && typeof payload === 'object' ? (payload as { leaderboard?: Leaderboard }).leaderboard : null
      if (!leaderboard || !Array.isArray(leaderboard.rows) || !Array.isArray(leaderboard.notRanked) || !Array.isArray(leaderboard.tracks)) throw new Error('Failed to load leaderboard: invalid response')
      return leaderboard
    },
    async readMembers(id: string) {
      return arrayField<Member>(await readPayload(request, `/api/cohorts/${id}/members`, 'Failed to load members'), 'members', 'Failed to load members')
    },
    async readInvitations(id: string) {
      return arrayField<Invitation>(await readPayload(request, `/api/cohorts/${id}/invitations`, 'Failed to load invitations'), 'invitations', 'Failed to load invitations')
    },
    async readAiEvaluators(id: string) {
      return arrayField<AiEvaluator>(await readPayload(request, `/api/cohorts/${id}/ai-evaluators`, 'Failed to load AI evaluators'), 'data', 'Failed to load AI evaluators')
    },
  }
}

export type TeamWorkspaceClient = ReturnType<typeof createTeamWorkspaceClient>

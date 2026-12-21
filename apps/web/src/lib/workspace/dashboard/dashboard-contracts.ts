import type { PersonalSubmissionRow } from '../submissions/personal-directory-contracts'

export type ReviewAssignment = {
  assignment_id: string
  panel_name?: string | null
  // Unknown legacy statuses retain the original Start review fallback.
  status: string
  assigned_at?: string | null
  decks?: ReviewDeck | ReviewDeck[] | null
}

type ReviewDeck = {
  deck_id?: string
  version?: string | null
  status?: string | null
  requested_evaluation_mode?: string | null
  teams?: { team_name?: string | null } | Array<{ team_name?: string | null }> | null
}

export type TeamRow = {
  cohort_id: string
  name: string
  description?: string | null
  member_count?: number | null
  evaluation_mode_policy?: string | null
  locked_evaluation_mode?: string | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
  created_at?: string | null
}

export type TeamContext = {
  team_id: string
  name: string
  evaluation_mode_policy?: string | null
  locked_evaluation_mode?: string | null
}

export type AssignmentRequest = {
  request_id: string
  status: string
  panel_name?: string | null
  requested_at?: string | null
}

export type AnalyticsData = {
  recentActivity: Array<{
    deck_id: string
    team_name: string
    version: string | null
    status: string
    created_at: string
  }>
}

export type DashboardValues = {
  submissions: PersonalSubmissionRow[]
  reviews: ReviewAssignment[]
  managedTeams: TeamRow[]
  memberships: TeamContext[]
  pendingRequests: AssignmentRequest[]
  analytics: AnalyticsData
}

export type DashboardSource = keyof DashboardValues
export type DashboardData = Omit<DashboardValues, 'analytics'> & { analytics: AnalyticsData | null }
export type DashboardRead<T> =
  | { state: 'ready'; value: T; error: null }
  | { state: 'loading' | 'unavailable' | 'not-requested'; value: null; error: string | null }
export type DashboardReads = { [K in DashboardSource]: DashboardRead<DashboardValues[K]> }
export type DashboardReaders = { [K in DashboardSource]: (fresh?: boolean) => Promise<DashboardValues[K]> }

export const dashboardSources: DashboardSource[] = ['submissions', 'reviews', 'managedTeams', 'memberships', 'pendingRequests', 'analytics']
export const dashboardSourceLabels: Record<DashboardSource, string> = {
  submissions: 'Submissions', reviews: 'Assigned reviews', managedTeams: 'Managed teams',
  memberships: 'Team memberships', pendingRequests: 'Review requests', analytics: 'Recent team activity',
}

export function initialDashboardReads(includeAnalytics: boolean): DashboardReads {
  const loading = { state: 'loading', value: null, error: null } as const
  return { submissions: loading, reviews: loading, managedTeams: loading, memberships: loading,
    pendingRequests: loading, analytics: includeAnalytics ? loading : { state: 'not-requested', value: null, error: null } }
}

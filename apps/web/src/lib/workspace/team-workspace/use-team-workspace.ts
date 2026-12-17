'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { teamWorkspaceClient } from './browser-client'
import type { TeamWorkspaceClient } from './client'
import type { CohortDetail } from './contracts'

// Resource caching is scoped to the keyed provider instance. Failed reads are
// settled states, retried explicitly; forced overlaps accept only the latest
// response. A prior successful value is retained and labeled stale by the view.
function useWorkspaceRead<T>(read: () => Promise<T>, fallback: string, retainOnError = true) {
  const [state, setState] = useState<{ data: T | null; loading: boolean; error: string | null; settled: boolean }>({ data: null, loading: false, error: null, settled: false })
  const mounted = useRef(true)
  const loaded = useRef(false)
  const generation = useRef(0)
  const pending = useRef<Promise<void> | null>(null)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      generation.current += 1
      pending.current = null
    }
  }, [])

  const load = useCallback((force = false): Promise<void> => {
    if (!force && pending.current) return pending.current
    if (!force && loaded.current) return Promise.resolve()
    const requestGeneration = ++generation.current
    if (mounted.current) setState(current => ({ ...current, loading: true, error: null }))
    const request = (async () => {
      try {
        const data = await read()
        if (mounted.current && requestGeneration === generation.current) {
          loaded.current = true
          setState({ data, loading: false, error: null, settled: true })
        }
      } catch (error) {
        if (mounted.current && requestGeneration === generation.current) {
          loaded.current = true
          setState(current => ({ ...current, data: retainOnError ? current.data : null, loading: false, error: error instanceof Error ? error.message : fallback, settled: true }))
        }
      } finally {
        if (requestGeneration === generation.current) pending.current = null
      }
    })()
    pending.current = request
    return request
  }, [fallback, read, retainOnError])

  const setData = useCallback((next: T | null | ((current: T | null) => T | null)) => {
    setState(current => ({ ...current, data: typeof next === 'function' ? (next as (current: T | null) => T | null)(current.data) : next }))
  }, [])
  return { ...state, load, setData, ready: state.data !== null }
}

export function useTeamWorkspaceState({ cohortId, client = teamWorkspaceClient }: {
  cohortId: string; client?: TeamWorkspaceClient
}) {
  const reads = useMemo(() => ({
    cohort: () => client.readCohort(cohortId),
    analytics: () => client.readAnalytics(cohortId),
    submissions: () => client.readSubmissions(cohortId),
    leaderboard: () => client.readLeaderboard(cohortId),
    members: () => client.readMembers(cohortId),
    invitations: () => client.readInvitations(cohortId),
    evaluators: () => client.readAiEvaluators(cohortId),
  }), [client, cohortId])
  const cohort = useWorkspaceRead(reads.cohort, 'Failed to load team', false)
  const analytics = useWorkspaceRead(reads.analytics, 'Failed to load analytics')
  const submissions = useWorkspaceRead(reads.submissions, 'Failed to load submissions')
  const leaderboard = useWorkspaceRead(reads.leaderboard, 'Failed to load leaderboard')
  const members = useWorkspaceRead(reads.members, 'Failed to load members')
  const invitations = useWorkspaceRead(reads.invitations, 'Failed to load invitations')
  const evaluators = useWorkspaceRead(reads.evaluators, 'Failed to load AI evaluators')
  const loadCohort = cohort.load
  const loadMemberRows = members.load
  const loadInvitationRows = invitations.load

  useEffect(() => { void loadCohort() }, [loadCohort])

  const loadMembers = useCallback(async (force = false) => {
    await Promise.all([loadMemberRows(force), loadInvitationRows(force)])
  }, [loadMemberRows, loadInvitationRows])

  return {
    cohortId,
    cohort: cohort.data,
    cohortLoading: cohort.loading || !cohort.settled,
    cohortError: cohort.error,
    analytics: analytics.data,
    analyticsLoading: analytics.loading,
    analyticsError: analytics.error,
    analyticsReady: analytics.ready,
    submissions: submissions.data ?? [],
    submissionsLoading: submissions.loading,
    submissionsError: submissions.error,
    submissionsReady: submissions.ready,
    leaderboard: leaderboard.data,
    leaderboardLoading: leaderboard.loading,
    leaderboardError: leaderboard.error,
    leaderboardReady: leaderboard.ready,
    members: members.data ?? [],
    invitations: invitations.data ?? [],
    membersLoading: members.loading || invitations.loading,
    membersError: members.error,
    invitationsError: invitations.error,
    membersReady: members.ready,
    invitationsReady: invitations.ready,
    aiEvaluators: evaluators.data ?? [],
    aiEvaluatorsLoading: evaluators.loading,
    aiEvaluatorsError: evaluators.error,
    setCohort: cohort.setData as (next: CohortDetail | null | ((current: CohortDetail | null) => CohortDetail | null)) => void,
    loadCohort,
    loadAnalytics: analytics.load,
    loadSubmissions: submissions.load,
    loadLeaderboard: leaderboard.load,
    loadMembers,
    loadAiEvaluators: evaluators.load,
  }
}

export type TeamWorkspaceState = ReturnType<typeof useTeamWorkspaceState>

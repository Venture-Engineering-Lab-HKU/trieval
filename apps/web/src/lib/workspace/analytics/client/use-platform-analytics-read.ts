'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { readPlatformAnalytics, readPlatformTeamOptions } from '../platform-analytics-read'
import type { PlatformAnalyticsScope, PlatformRead } from '../platform-analytics-contracts'

// Shared only by this dashboard's analytics and independent team-options reads.
// An activation masks obsolete output before replacement effects and prevents
// A -> B -> A from reviving prior results. This is not token/RLS certification.
function useScopedRead<T>(key: string | null, readValue: () => Promise<T>, failureMessage: string) {
  const scope = useRef({ key, epoch: 0 })
  if (scope.current.key !== key) scope.current = { key, epoch: scope.current.epoch + 1 }
  const activation = scope.current
  const active = useRef(false), generation = useRef(0)
  const [read, setRead] = useState<{ activation: typeof activation | null; result: PlatformRead<T> }>({ activation: null, result: { state: 'loading', data: null, error: null } })
  const load = useCallback(async () => {
    if (!key || !active.current || scope.current !== activation) return
    const requestId = ++generation.current
    const current = () => active.current && scope.current === activation && generation.current === requestId
    setRead({ activation, result: { state: 'loading', data: null, error: null } })
    try {
      const data = await readValue()
      if (current()) setRead({ activation, result: { state: 'ready', data, error: null } })
    } catch {
      if (current()) setRead({ activation, result: { state: 'unavailable', data: null, error: failureMessage } })
    }
  }, [activation, key, readValue, failureMessage])

  useEffect(() => {
    const mounted = active, requests = generation
    if (!key) {
      setRead({ activation: null, result: { state: 'loading', data: null, error: null } })
      return
    }
    mounted.current = true
    void load()
    return () => { mounted.current = false; requests.current++ }
  }, [key, load])

  return {
    read: key && read.activation === activation ? read.result : { state: 'loading', data: null, error: null } as PlatformRead<T>,
    retry: () => void load(),
  }
}

export function usePlatformAnalyticsRead({ actorId, enabled, timeRange, cohortFilter }: PlatformAnalyticsScope & { actorId: string | null; enabled: boolean }) {
  const analyticsKey = enabled && actorId ? JSON.stringify([actorId, timeRange, cohortFilter]) : null
  const teamsKey = enabled && actorId ? JSON.stringify([actorId, 'active-team-options']) : null
  const readAnalytics = useCallback(() => readPlatformAnalytics({ timeRange, cohortFilter }), [timeRange, cohortFilter])
  const analytics = useScopedRead(analyticsKey, readAnalytics, 'Could not load analytics for this selection. Query errors, invalid source data, or over 10,000 detail rows prevent a reliable result. Retry, or choose a shorter time range.')
  const teams = useScopedRead(teamsKey, readPlatformTeamOptions, 'Could not load team options. Your current selection is unchanged.')
  return { analytics: analytics.read, teams: teams.read, retryAnalytics: analytics.retry, retryTeams: teams.retry }
}

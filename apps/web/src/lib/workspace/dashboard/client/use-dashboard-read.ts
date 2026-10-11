'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { dashboardReaders } from '../dashboard-read'
import { dashboardSources, dashboardSourceLabels, initialDashboardReads, type DashboardReads, type DashboardSource } from '../dashboard-contracts'

export function useDashboardRead({ actorId, authLoading, includeAnalytics }: {
  actorId: string | null; authLoading: boolean; includeAnalytics: boolean
}) {
  const key = authLoading || !actorId ? null : JSON.stringify([actorId, includeAnalytics])
  // A new activation object masks old presentation during render, before the
  // replacement effect. Its epoch also prevents A -> B -> A from reviving data
  // or Scout state belonging to A's previous activation. This is not token/RLS
  // validation or a substitute for the auth provider's profile lifecycle.
  const scope = useRef({ key, activation: 0 })
  if (scope.current.key !== key) scope.current = { key, activation: scope.current.activation + 1 }
  const activation = scope.current
  const active = useRef(false)
  // Each source owns its generation: retrying reviews cannot invalidate a
  // concurrent submissions read. Scope changes/cleanup invalidate all sources.
  const generations = useRef<Record<DashboardSource, number>>({ submissions: 0, reviews: 0, managedTeams: 0, memberships: 0, pendingRequests: 0, analytics: 0 })
  const [read, setRead] = useState<{ activation: typeof activation | null; reads: DashboardReads }>({ activation: null, reads: initialDashboardReads(includeAnalytics) })

  const loadSource = useCallback(async (source: DashboardSource, fresh = false) => {
    if (!key || !active.current || scope.current !== activation || (source === 'analytics' && !includeAnalytics)) return
    const requestId = ++generations.current[source]
    const current = () => active.current && scope.current === activation && generations.current[source] === requestId
    const commit = (state: DashboardReads[DashboardSource]) => {
      if (!current()) return
      setRead(previous => ({ activation, reads: {
        ...(previous.activation === activation ? previous.reads : initialDashboardReads(includeAnalytics)), [source]: state,
      } as DashboardReads })) // Reader and state share the same source key.
    }
    commit({ state: 'loading', value: null, error: null })
    try {
      const value = await dashboardReaders[source](fresh)
      commit({ state: 'ready', value, error: null })
    } catch {
      commit({ state: 'unavailable', value: null, error: `Could not load ${dashboardSourceLabels[source].toLowerCase()}.` })
    }
  }, [key, activation, includeAnalytics])

  useEffect(() => {
    const mounted = active, requests = generations
    if (!key) {
      setRead({ activation: null, reads: initialDashboardReads(includeAnalytics) })
      return
    }
    mounted.current = true
    setRead({ activation, reads: initialDashboardReads(includeAnalytics) })
    for (const source of dashboardSources) void loadSource(source)
    return () => {
      mounted.current = false
      for (const source of dashboardSources) requests.current[source]++
    }
  }, [key, activation, includeAnalytics, loadSource])

  return {
    reads: key && read.activation === activation ? read.reads : initialDashboardReads(includeAnalytics),
    activation: activation.activation,
    retrySource: (source: DashboardSource) => void loadSource(source, true),
  }
}

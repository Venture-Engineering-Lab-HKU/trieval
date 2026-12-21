'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/layout/auth-provider'
import { DashboardWorkspaceScreen } from '@/components/layout/dashboard/dashboard-workspace-screen'
import { dashboardDataFromReads, firstName, pickSpotlightTeam, summarizeDashboard } from '@/lib/workspace/dashboard/dashboard-model'
import { useDashboardRead } from '@/lib/workspace/dashboard/client/use-dashboard-read'
import { useTeamSpotlight } from '@/lib/workspace/dashboard/client/use-team-spotlight'

export default function UserWorkspacePage() {
  const router = useRouter()
  const { loading: authLoading, user, profile } = useAuth()
  const userId = user?.id ?? null
  const { reads, retrySource } = useDashboardRead({ actorId: userId, authLoading, includeAnalytics: false })
  const data = useMemo(() => dashboardDataFromReads(reads), [reads])
  const stats = useMemo(() => summarizeDashboard(data), [data])
  // Set after mount so the greeting and dates are the browser's, not the server's.
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => { setNow(new Date()) }, [])
  const spotlightTeam = useMemo(() => now && reads.managedTeams.state === 'ready' ? pickSpotlightTeam(data.managedTeams, now) : null, [data.managedTeams, reads.managedTeams.state, now])
  const spotlight = useTeamSpotlight(spotlightTeam?.cohort_id ?? null)

  useEffect(() => {
    if (!authLoading && !userId) router.replace('/auth/login')
  }, [authLoading, userId, router])

  if (!authLoading && !user) return null

  // While the account loads the page already shows its shape (no full-screen spinner).
  return <DashboardWorkspaceScreen data={data} reads={reads} stats={stats} onRetrySource={retrySource}
    name={firstName(profile?.full_name)} now={now} spotlightTeam={spotlightTeam}
    spotlight={spotlight.read} onRetrySpotlight={spotlight.retry} />
}

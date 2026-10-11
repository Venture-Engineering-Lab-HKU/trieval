'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/components/layout/auth-provider'
import { isAdminTier } from '@/lib/auth'
import { PageLoader } from '@/components/layout/page-loader'
import { DashboardScoutPanel } from '@/components/assistant/surfaces/dashboard/dashboard-scout-panel'
import { DashboardWorkspaceScreen } from '@/components/layout/dashboard/dashboard-workspace-screen'
import { dashboardSources } from '@/lib/workspace/dashboard/dashboard-contracts'
import { dashboardAssistantVisibleState, dashboardDataFromReads, summarizeDashboard } from '@/lib/workspace/dashboard/dashboard-model'
import { useDashboardRead } from '@/lib/workspace/dashboard/client/use-dashboard-read'

export default function UserWorkspacePage() {
  const router = useRouter()
  const { loading: authLoading, user, profile } = useAuth()
  const userId = user?.id ?? null
  const isAdminUser = Boolean(
    profile && (isAdminTier(profile.role) || profile.roles.some(isAdminTier))
  )
  const { reads, activation, retrySource } = useDashboardRead({ actorId: userId, authLoading, includeAnalytics: isAdminUser })
  const [scout, setScout] = useState<{ activation: number | null; open: boolean }>({ activation: null, open: false })
  const data = useMemo(() => dashboardDataFromReads(reads), [reads])
  const stats = useMemo(() => summarizeDashboard(data), [data])
  const assistantVisibleState = useMemo(() => ({
    ...dashboardAssistantVisibleState(data, stats),
    readAvailability: {
      sources: Object.fromEntries(dashboardSources.map(source => [source, reads[source].state])),
      note: 'Counts and lists are authoritative only for ready sources. Other counts are placeholders, not known zeros. Open reviews covers only the latest six assignments.',
    },
  }), [data, stats, reads])

  useEffect(() => {
    if (!authLoading && !userId) router.replace('/auth/login')
  }, [authLoading, userId, router])

  if (authLoading) return <PageLoader label="Opening workspace" />
  if (!user) return null

  return <DashboardWorkspaceScreen data={data} reads={reads} stats={stats} onRetrySource={retrySource}
    onAskScout={() => setScout({ activation, open: true })}
    scout={<DashboardScoutPanel key={`${userId}:${activation}`} open={scout.activation === activation && scout.open}
      visibleState={assistantVisibleState} onClose={() => setScout({ activation, open: false })} />} />
}

'use client'

import { useState } from 'react'
import { useAuth } from '@/components/layout/auth-provider'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { PlatformAnalyticsScreen } from '@/components/analytics/platform/platform-analytics-screen'
import { PlatformAnalyticsFilters } from '@/components/analytics/platform/platform-analytics-filters'
import type { AnalyticsTimeRange } from '@/lib/workspace/analytics/platform-analytics-contracts'
import { usePlatformAnalyticsRead } from '@/lib/workspace/analytics/client/use-platform-analytics-read'

export default function AnalyticsPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const { user, loading: authLoading } = useAuth()
  const [timeRange, setTimeRange] = useState<AnalyticsTimeRange>('30d')
  const [cohortFilter, setCohortFilter] = useState<string | null>(null)
  const { analytics, teams, retryAnalytics, retryTeams } = usePlatformAnalyticsRead({
    actorId: user?.id ?? null, enabled: !checking && !authLoading && authorized, timeRange, cohortFilter,
  })

  if (checking || authLoading) return <PageLoader label="Opening analytics" />
  if (!authorized) return null

  return <PlatformAnalyticsScreen analytics={analytics} cohortFiltered={!!cohortFilter} onRetry={retryAnalytics}
    filters={<PlatformAnalyticsFilters timeRange={timeRange} cohortFilter={cohortFilter} teams={teams}
      onTimeRangeChange={setTimeRange} onCohortChange={setCohortFilter} onRetryTeams={retryTeams} />} />
}

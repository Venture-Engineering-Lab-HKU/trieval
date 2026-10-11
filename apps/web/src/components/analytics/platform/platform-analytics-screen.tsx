import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { ContentState } from '@/components/layout/content-state'
import { AnalyticsHero, AnalyticsMetricCard, AnalyticsMetricGrid, AnalyticsPageShell } from '../analytics-shell'
import { formatScore } from '@/lib/workspace/analytics/platform-analytics-model'
import type { PlatformAnalyticsData, PlatformRead } from '@/lib/workspace/analytics/platform-analytics-contracts'
import { PlatformAnalyticsCharts, PlatformJobModeChart } from './platform-analytics-charts'
import { PlatformAnalyticsPanels } from './platform-analytics-panels'

export function PlatformAnalyticsScreen({ analytics, filters, cohortFiltered, onRetry }: {
  analytics: PlatformRead<PlatformAnalyticsData>; filters: ReactNode; cohortFiltered: boolean; onRetry: () => void
}) {
  const data = analytics.state === 'ready' ? analytics.data : null
  const unavailable = analytics.state === 'loading' ? 'Loading' : 'Unavailable'
  return <AnalyticsPageShell>
    <AnalyticsHero eyebrow="Analytics" title="System analytics"
      description="Evaluation pipeline health, report trends, judge utilization and criteria performance from the returned data."
      actions={filters}>
      <AnalyticsMetricGrid>
        <AnalyticsMetricCard label="Total decks" value={data ? String(data.totalDecks) : unavailable} detail="All time in selected team scope" />
        <AnalyticsMetricCard label="Total jobs" value={data ? String(data.totalJobs) : unavailable} detail="All time in selected team scope" />
        <AnalyticsMetricCard label="Reports" value={data ? String(data.totalReports) : unavailable} detail="All time in selected report scope" />
        <AnalyticsMetricCard label="Avg score" value={data ? formatScore(data.averageScore) : unavailable} detail="Returned reports in selected range" />
        <AnalyticsMetricCard label="Pass rate" value={data ? data.passRate === null ? '—' : `${data.passRate}%` : unavailable} detail="Pass rate ≥ 0.5 in selected reports" />
        <AnalyticsMetricCard label="Recommended" value={data ? data.recommendedRate === null ? '—' : `${data.recommendedRate}%` : unavailable} detail="Recommended decision in selected reports" />
      </AnalyticsMetricGrid>
    </AnalyticsHero>
    <section className="rounded-[var(--radius-control)] border border-border bg-muted/40 p-4 text-sm leading-6 text-muted-foreground" aria-label="Analytics scope notes">
      <p>Headline totals are all-time counts. Report, job, reviewer criteria and judge details use the selected range and team scope. Only reports from completed jobs are included.</p>
      <p className="mt-2">Team filters follow deck ownership. Details are paged and checked against exact counts, up to 10,000 rows per source; larger ranges or incomplete pages are unavailable, not partial totals. A failed query is unavailable, not zero. Scores are not normalized; chart axes follow verified score scales.</p>
      {data ? <p className="mt-2" role="note">{data.scoreScaleNote}</p> : null}
    </section>
    {analytics.state !== 'ready' ? <ContentState kind={analytics.state} title={analytics.state === 'loading' ? 'Analytics loading' : 'Analytics unavailable'}
      description={analytics.state === 'loading' ? 'Loading analytics for the current selection.' : analytics.error || 'Could not load analytics data.'}
      action={analytics.state === 'unavailable' ? <Button type="button" variant="outline" onClick={onRetry}>Retry analytics</Button> : undefined} /> : null}
    {data ? <>
      <PlatformAnalyticsCharts data={data} cohortFiltered={cohortFiltered} />
      <PlatformAnalyticsPanels data={data} cohortFiltered={cohortFiltered} />
      <PlatformJobModeChart modes={data.jobModes} />
    </> : null}
  </AnalyticsPageShell>
}

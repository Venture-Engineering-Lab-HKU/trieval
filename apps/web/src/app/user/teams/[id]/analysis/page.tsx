'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { DeferredChart } from '@/components/ui/deferred-chart'
import { ContentState } from '@/components/layout/content-state'
import { StatStrip } from '@/components/ui/stat-strip'
import {
  EmptyState,
  ExportCsvButton,
  Panel,
  TeamDataError,
  TeamDetailShell,
  TeamManagerOnly,
  TeamNotFound,
  TeamPageSkeleton,
  formatDate,
  formatPercent,
  formatScore,
} from '../_components/team-detail-ui'
import { useTeamWorkspace } from '../_components/team-workspace-provider'

const loadScoreTrend = () => import('@/components/teams/workspace/team-score-trend-plot').then(module => ({ default: module.TeamScoreTrendPlot }))

function decisionLabel(value?: string | null) {
  if (value === 'recommended') return 'Recommended'
  if (value === 'partial') return 'Borderline'
  if (value === 'not_recommended') return 'Not recommended'
  return 'Not recorded'
}

export default function TeamAnalysisPage() {
  const {
    cohort,
    cohortLoading,
    cohortError,
    analytics,
    analyticsLoading,
    analyticsError,
    analyticsReady,
    loadAnalytics,
    loadCohort,
  } = useTeamWorkspace()

  useEffect(() => {
    if (cohort?.can_manage) void loadAnalytics()
  }, [cohort?.can_manage, loadAnalytics])

  if (cohortLoading) return <TeamPageSkeleton label="Loading team analysis" />
  if (!cohort) return <TeamNotFound message={cohortError ?? undefined} onRetry={() => void loadCohort(true)} />
  if (!cohort.can_manage) return <TeamManagerOnly cohort={cohort} />

  const scoreScaleMax = analytics?.scoreScaleMax ?? 5

  return (
    <TeamDetailShell
      cohort={cohort}
      active="analysis"
      actions={<ExportCsvButton cohortId={cohort.cohort_id} />}
    >
      {!analyticsReady && !analyticsError ? <ContentState kind="loading" description="Loading analysis…" /> : null}
      {analyticsLoading && analyticsReady ? <ContentState kind="loading" description="Refreshing analysis…" /> : null}
      {analyticsError ? <TeamDataError message={analytics ? `${analyticsError}. Previously loaded analysis may be out of date.` : analyticsError} onRetry={() => void loadAnalytics(true)} /> : null}

      {analytics ? (
        <>
          {!analyticsError ? <StatStrip items={[
            { label: 'Mean score', value: formatScore(analytics?.averageScore), detail: `out of ${scoreScaleMax}` },
            { label: 'Reports in sample', value: analytics?.totalReports ?? 0, detail: analytics.coverage ? `of ${analytics.coverage.reportsAvailable} available` : 'latest reports' },
            { label: 'Recommended', value: formatPercent(analytics?.recommendedRate), detail: 'decision rate' },
            { label: 'Evaluators', value: analytics?.evaluatorCount ?? 0, detail: 'on this team' },
          ]} /> : null}

          <section className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
            <Panel className="flex min-h-[35rem] min-w-0 flex-col">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-bold">Score trend</h2>
                <p className="text-xs font-semibold text-muted-foreground">Average of completed reports, by week</p>
              </div>
              {!analytics?.scoreTrend?.length ? (
                <EmptyState message="Score trends will appear after reports are completed." />
              ) : (
                <div className="flex min-h-0 flex-1 flex-col">
                  <DeferredChart load={loadScoreTrend} chartProps={{ data: analytics.scoreTrend, scoreScaleMax }} label="Score trend" className="flex-1 p-0" />
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                    <p className="text-xs font-semibold text-muted-foreground">Uses the latest {analytics.coverage?.reportLimit ?? 200} reports. Score scales are not normalised.</p>
                  <details className="min-w-0">
                    <summary className="cursor-pointer rounded-sm text-right text-xs font-bold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring" aria-label="View score trend data">View data</summary>
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <caption className="sr-only">Daily score trend, scale / {scoreScaleMax}</caption>
                        <thead><tr className="border-b border-border"><th scope="col" className="p-2">Date</th><th scope="col" className="p-2">Mean score</th><th scope="col" className="p-2">Reports</th></tr></thead>
                        <tbody>{analytics.scoreTrend.map(point => <tr key={point.date} className="border-b border-border"><th scope="row" className="p-2 font-normal">{point.date}</th><td className="p-2">{formatScore(point.avgScore)}</td><td className="p-2">{point.reports}</td></tr>)}</tbody>
                      </table>
                    </div>
                  </details>
                  </div>
                </div>
              )}
            </Panel>

            <div className="grid min-w-0 content-start gap-4 xl:grid-rows-[auto_1fr]">
              <Panel title="Evaluation health">
                <StatStrip className="min-h-0 grid-cols-2 lg:grid-cols-2 [&>div]:p-3" items={[
                  { label: 'Score spread', value: formatScore(analytics?.scoreStdDev, 2), detail: 'standard deviation' },
                  { label: 'Pass rate', value: formatPercent(analytics?.passRate), detail: 'across reports' },
                ]} />
              </Panel>
              <Panel title="Recent reports" className="h-full">
            {!analytics?.recentReports?.length ? (
              <EmptyState message="No completed reports yet." />
            ) : (
              <div className="grid gap-3">
                {analytics.recentReports.map((report) => (
                  <Link
                    key={report.report_id}
                    href={`/user/teams/${cohort.cohort_id}/submissions/${report.deck_id}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto_2rem] items-center gap-3 border-b border-border py-3 transition last:border-0 hover:bg-muted/40"
                  >
                    <div className="min-w-0">
                      <div className="break-words text-sm font-semibold">{report.team_name || 'Submission report'}</div>
                      <div className="mt-1 text-xs font-semibold text-muted-foreground">Updated {formatDate(report.created_at)}</div>
                    </div>
                    <div className="text-right text-sm font-semibold sm:text-left">{formatScore(report.average_score)}</div>
                    <span className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground" aria-label={decisionLabel(report.decision)}><ArrowUpRight className="size-4" /></span>
                  </Link>
                ))}
              </div>
            )}
              </Panel>
            </div>
          </section>
        </>
      ) : null}
    </TeamDetailShell>
  )
}

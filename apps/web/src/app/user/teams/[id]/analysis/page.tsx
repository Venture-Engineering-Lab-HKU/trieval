'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import { DeferredChart } from '@/components/ui/deferred-chart'
import { ContentState } from '@/components/layout/content-state'
import {
  EmptyState,
  ExportCsvButton,
  MetricTile,
  Panel,
  SectionHeader,
  StatePill,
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

function decisionTone(decision: string): 'good' | 'warn' | 'bad' {
  if (decision === 'recommended') return 'good'
  if (decision === 'partial') return 'warn'
  return 'bad'
}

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
      <SectionHeader
        title="Analysis"
        description="Evaluation results and patterns from completed reports."
      />

      {!analyticsReady && !analyticsError ? <ContentState kind="loading" description="Loading analysis…" /> : null}
      {analyticsLoading && analyticsReady ? <ContentState kind="loading" description="Refreshing analysis…" /> : null}
      {analyticsError ? <TeamDataError message={analytics ? `${analyticsError}. Previously loaded analysis may be out of date.` : analyticsError} onRetry={() => void loadAnalytics(true)} /> : null}

      {analytics ? (
        <>
          {!analyticsError ? <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <MetricTile label="Mean score" value={formatScore(analytics?.averageScore)} detail={`Scale / ${scoreScaleMax}`} tone="accent" />
            <MetricTile label="Reports in sample" value={analytics?.totalReports ?? 0} detail={analytics.coverage ? `${analytics.coverage.reportsAvailable} available in team scope` : 'Latest returned reports'} />
            <MetricTile label="Recommended" value={formatPercent(analytics?.recommendedRate)} detail="Decision rate" />
            <MetricTile label="Evaluators" value={analytics?.evaluatorCount ?? 0} detail="Team evaluator memberships" />
          </section> : null}

          <section aria-label="Analysis coverage" className="rounded-[var(--radius-control)] border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
            <p>Scores and decision rates use the latest {analytics.coverage?.reportLimit ?? 200} reports, not lifetime totals. {analytics.coverage ? `${analytics.coverage.reportsReturned} of ${analytics.coverage.reportsAvailable} reports are included.` : 'Coverage totals are unavailable for this response.'}</p>
            <p className="mt-2">Reviewer details are paged with count checks; legacy evaluations use at most {analytics.coverage?.legacyLimit ?? 1000} rows. {analytics.coverage ? `${analytics.coverage.legacyReturned} of ${analytics.coverage.legacyAvailable} legacy evaluations are included.` : ''} Score scales are not normalized. Sources are independent reads, not one database snapshot.</p>
          </section>

          <section className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(0,0.65fr)]">
            <Panel className="min-w-0" title="Score trend" description="Daily average from completed reports.">
              {!analytics?.scoreTrend?.length ? (
                <EmptyState message="Score trends will appear after reports are completed." />
              ) : (
                <div className="space-y-3">
                  <DeferredChart load={loadScoreTrend} chartProps={{ data: analytics.scoreTrend, scoreScaleMax }} label="Score trend" className="h-[220px] rounded-[var(--radius)] bg-muted/40 p-1 sm:h-[260px] sm:p-3" />
                  <details className="min-w-0 rounded-[var(--radius)] border border-border p-4">
                    <summary className="cursor-pointer rounded-sm text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">View score trend data</summary>
                    <div className="mt-4 overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <caption className="sr-only">Daily score trend, scale / {scoreScaleMax}</caption>
                        <thead><tr className="border-b border-border"><th scope="col" className="p-2">Date</th><th scope="col" className="p-2">Mean score</th><th scope="col" className="p-2">Reports</th></tr></thead>
                        <tbody>{analytics.scoreTrend.map(point => <tr key={point.date} className="border-b border-border"><th scope="row" className="p-2 font-normal">{point.date}</th><td className="p-2">{formatScore(point.avgScore)}</td><td className="p-2">{point.reports}</td></tr>)}</tbody>
                      </table>
                    </div>
                  </details>
                </div>
              )}
            </Panel>

            <Panel title="Evaluation health" description="A compact view of result consistency.">
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                <MetricTile label="Score spread" value={formatScore(analytics?.scoreStdDev, 2)} detail="Standard deviation" />
                <MetricTile label="Pass rate" value={formatPercent(analytics?.passRate)} detail="Across completed reports" />
              </div>
            </Panel>
          </section>

          <Panel title="Recent reports" description="Latest completed evaluations for this team.">
            {!analytics?.recentReports?.length ? (
              <EmptyState message="No completed reports yet." />
            ) : (
              <div className="grid gap-3">
                {analytics.recentReports.map((report) => (
                  <Link
                    key={report.report_id}
                    href={`/user/teams/${cohort.cohort_id}/submissions/${report.deck_id}`}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-[var(--radius)] bg-muted/40 p-3.5 transition hover:bg-secondary sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:p-4"
                  >
                    <div className="min-w-0">
                      <div className="break-words text-sm font-semibold">{report.team_name || 'Submission report'}</div>
                      <div className="mt-1 text-xs font-semibold text-muted-foreground">Updated {formatDate(report.created_at)}</div>
                    </div>
                    <div className="text-right text-sm font-semibold sm:text-left">{formatScore(report.average_score)} / {scoreScaleMax}</div>
                    <StatePill tone={decisionTone(report.decision)}>{decisionLabel(report.decision)}</StatePill>
                  </Link>
                ))}
              </div>
            )}
          </Panel>
        </>
      ) : null}
    </TeamDetailShell>
  )
}

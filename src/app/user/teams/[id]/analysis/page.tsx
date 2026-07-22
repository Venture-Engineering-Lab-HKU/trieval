'use client'

import Link from 'next/link'
import { useEffect } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  EmptyState,
  ExportCsvButton,
  MetricTile,
  Panel,
  SectionHeader,
  StatePill,
  TeamDetailShell,
  TeamManagerOnly,
  TeamNotFound,
  TeamPageSkeleton,
  formatDate,
  formatPercent,
  formatScore,
} from '../_components/team-detail-ui'
import { useTeamWorkspace } from '../_components/team-workspace-provider'

const chartTooltipStyle = {
  border: '1px solid rgba(14,15,12,0.12)',
  borderRadius: 14,
  boxShadow: 'rgba(14,15,12,0.12) 0 0 0 1px',
  fontSize: 12,
  fontWeight: 700,
} as const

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

      {analyticsLoading && !analytics ? <EmptyState message="Loading analysis…" /> : null}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile label="Mean score" value={formatScore(analytics?.averageScore)} detail={`Scale / ${scoreScaleMax}`} tone="accent" />
        <MetricTile label="Reports" value={analytics?.totalReports ?? 0} detail="Completed evaluations" />
        <MetricTile label="Recommended" value={formatPercent(analytics?.recommendedRate)} detail="Decision rate" />
        <MetricTile label="Evaluators" value={analytics?.evaluatorCount ?? 0} detail="Active reviewers" />
      </section>

      <section className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)]">
        <Panel className="min-w-0" title="Score trend" description="Daily average from completed reports.">
          {!analytics?.scoreTrend?.length ? (
            <EmptyState message="Score trends will appear after reports are completed." />
          ) : (
            <div className="h-[220px] min-w-0 overflow-hidden rounded-[16px] bg-[#fbfcf8] p-1 sm:h-[260px] sm:rounded-[20px] sm:p-3">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <LineChart data={analytics.scoreTrend} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
                  <CartesianGrid stroke="rgba(14,15,12,0.08)" strokeDasharray="3 3" />
                  <XAxis dataKey="date" interval="preserveStartEnd" minTickGap={18} tick={{ fontSize: 10, fontWeight: 800 }} />
                  <YAxis width={34} domain={[0, scoreScaleMax]} tick={{ fontSize: 10, fontWeight: 800 }} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Line
                    type="monotone"
                    dataKey="avgScore"
                    name="Mean score"
                    stroke="#0e0f0c"
                    strokeWidth={4}
                    dot={{ r: 4, fill: '#9fe870', stroke: '#0e0f0c', strokeWidth: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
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
                className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-[18px] bg-[#fbfcf8] p-3.5 transition hover:bg-[#f2f4ee] sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:p-4"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-black">{report.team_name || 'Submission report'}</div>
                  <div className="mt-1 text-xs font-semibold text-[#454745]">Updated {formatDate(report.created_at)}</div>
                </div>
                <div className="text-right text-sm font-black sm:text-left">{formatScore(report.average_score)} / {scoreScaleMax}</div>
                <StatePill tone={decisionTone(report.decision)}>{decisionLabel(report.decision)}</StatePill>
              </Link>
            ))}
          </div>
        )}
      </Panel>
    </TeamDetailShell>
  )
}

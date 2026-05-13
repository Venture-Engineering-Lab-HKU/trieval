'use client'

import Link from 'next/link'
import { useEffect, useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Mail } from 'lucide-react'
import { PageLoader } from '@/components/page-loader'
import { Button } from '@/components/ui/button'
import {
  EmptyState,
  ExportCsvButton,
  MetricTile,
  Panel,
  StatePill,
  TeamDetailShell,
  TeamNotFound,
  formatDate,
  formatPercent,
  formatScore,
} from './_components/team-detail-ui'
import { useTeamWorkspace } from './_components/team-workspace-provider'

const chartTooltipStyle = {
  border: '1px solid rgba(14,15,12,0.12)',
  borderRadius: 14,
  boxShadow: 'rgba(14,15,12,0.12) 0 0 0 1px',
  fontSize: 12,
  fontWeight: 700,
} as const

function maxCount(items: Array<{ count: number }>) {
  return Math.max(1, ...items.map((item) => item.count))
}

function decisionTone(decision: string): 'good' | 'warn' | 'bad' {
  if (decision === 'recommended') return 'good'
  if (decision === 'partial') return 'warn'
  return 'bad'
}

function decisionLabel(value?: string | null) {
  if (value === 'recommended') return 'Recommended'
  if (value === 'partial') return 'Borderline'
  if (value === 'not_recommended') return 'Not recommended'
  return '-'
}

export default function TeamAdminTeamAnalysisPage() {
  const { cohort, cohortLoading, analytics, analyticsLoading, loadAnalytics } = useTeamWorkspace()

  useEffect(() => {
    void loadAnalytics()
  }, [loadAnalytics])

  const distributionMax = useMemo(() => maxCount(analytics?.scoreDistribution ?? []), [analytics?.scoreDistribution])

  if (cohortLoading) return <PageLoader label="Loading team" />
  if (!cohort) return <TeamNotFound />

  const scoreScaleMax = analytics?.scoreScaleMax ?? 5

  return (
    <TeamDetailShell
      cohort={cohort}
      active="analysis"
      actions={
        <>
          <ExportCsvButton cohortId={cohort.cohort_id} />
          <Button asChild>
            <Link href={`/team-admin/teams/${cohort.cohort_id}/members`}>
              <Mail className="size-4" />
              Invite evaluator
            </Link>
          </Button>
        </>
      }
    >
      <section className="relative overflow-hidden rounded-[30px] border border-[rgba(14,15,12,0.12)] bg-[#0e0f0c] p-5 text-white md:p-7">
        <div className="absolute -right-20 -top-24 size-56 rounded-full bg-[#9fe870] opacity-20 blur-2xl" />
        <div className="relative">
          <h1 className="max-w-5xl text-[clamp(2.5rem,5vw,4.75rem)] font-black leading-[0.88] tracking-[-0.07em]">
            {cohort.name}
          </h1>
          {cohort.description?.trim() ? (
            <p className="mt-4 max-w-3xl text-sm font-semibold leading-6 text-white/65 md:text-base">
              {cohort.description.trim()}
            </p>
          ) : null}
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-[22px] border border-white/10 bg-white/[0.07] p-4">
              <div className="text-3xl font-black leading-none tracking-[-0.05em]">{analytics?.totalDecks ?? 0}</div>
              <div className="mt-2 text-[11px] font-black uppercase tracking-wide text-white/55">Submissions</div>
            </div>
            <div className="rounded-[22px] border border-white/10 bg-white/[0.07] p-4">
              <div className="text-3xl font-black leading-none tracking-[-0.05em]">{analytics?.totalReports ?? 0}</div>
              <div className="mt-2 text-[11px] font-black uppercase tracking-wide text-white/55">Reports</div>
            </div>
            <div className="rounded-[22px] border border-white/10 bg-white/[0.07] p-4">
              <div className="text-3xl font-black leading-none tracking-[-0.05em]">{formatScore(analytics?.averageScore)}</div>
              <div className="mt-2 text-[11px] font-black uppercase tracking-wide text-white/55">Mean / {scoreScaleMax}</div>
            </div>
            <div className="rounded-[22px] border border-white/10 bg-white/[0.07] p-4">
              <div className="text-3xl font-black leading-none tracking-[-0.05em]">{formatScore(analytics?.scoreStdDev, 2)}</div>
              <div className="mt-2 text-[11px] font-black uppercase tracking-wide text-white/55">Std dev</div>
            </div>
          </div>
        </div>
      </section>
      {analyticsLoading && !analytics ? <EmptyState message="Loading analysis..." /> : null}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Mean score" value={formatScore(analytics?.averageScore)} detail={`Scale / ${scoreScaleMax}`} />
        <MetricTile label="Std dev" value={formatScore(analytics?.scoreStdDev, 2)} detail="Score spread" />
        <MetricTile label="Recommended" value={formatPercent(analytics?.recommendedRate)} detail="Decision rate" />
        <MetricTile label="Evaluators" value={analytics?.evaluatorCount ?? 0} detail="Team members" />
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,0.85fr)]">
        <Panel title="Mean score trend" description="Daily average from completed reports.">
          {!analytics?.scoreTrend?.length ? (
            <EmptyState message="No completed reports yet." />
          ) : (
            <div className="rounded-[20px] bg-[#fbfcf8] p-3">
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={analytics.scoreTrend}>
                  <CartesianGrid stroke="rgba(14,15,12,0.08)" strokeDasharray="3 3" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fontWeight: 800 }} />
                  <YAxis domain={[0, scoreScaleMax]} tick={{ fontSize: 11, fontWeight: 800 }} />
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

        <Panel title="Score distribution" description="Completed reports by score bucket.">
          {!analytics?.scoreDistribution?.length ? (
            <EmptyState message="No score distribution yet." />
          ) : (
            <ResponsiveContainer width="100%" height={250}>
              <BarChart data={analytics.scoreDistribution}>
                <CartesianGrid stroke="rgba(14,15,12,0.08)" strokeDasharray="3 3" />
                <XAxis dataKey="range" tick={{ fontSize: 11, fontWeight: 800 }} />
                <YAxis tick={{ fontSize: 11, fontWeight: 800 }} />
                <Tooltip contentStyle={chartTooltipStyle} />
                <Bar dataKey="count" name="Reports" radius={[12, 12, 0, 0]}>
                  {analytics.scoreDistribution.map((bucket) => (
                    <Cell key={bucket.range} fill={bucket.count === distributionMax ? '#0e0f0c' : '#9fe870'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </Panel>
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(360px,0.85fr)]">
        <Panel title="Rubric analytics" description="Mean and standard deviation by scored criterion.">
          {!analytics?.criteriaPerformance?.length ? (
            <EmptyState message="No rubric-level evaluator data yet." />
          ) : (
            <div className="grid gap-3">
              {analytics.criteriaPerformance.slice(0, 14).map((criterion) => (
                <div key={criterion.criterion} className="grid gap-2 lg:grid-cols-[190px_minmax(0,1fr)_92px] lg:items-center">
                  <div className="truncate text-sm font-black">{criterion.label}</div>
                  <div className="h-3 rounded-full bg-[#e8ebe1]">
                    <div
                      className="h-3 rounded-full bg-[#0e0f0c]"
                      style={{ width: `${Math.max(4, ((criterion.average ?? 0) / scoreScaleMax) * 100)}%` }}
                    />
                  </div>
                  <div className="text-right text-xs font-black text-[#454745]">
                    {formatScore(criterion.average)} / {formatScore(criterion.stdDev, 2)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="Evaluator comparison" description="Recorded evaluator sources only.">
          {!analytics?.evaluatorComparison?.length ? (
            <EmptyState message="No evaluator comparison data yet." />
          ) : (
            <div className="space-y-3">
              {analytics.evaluatorComparison.map((item) => (
                <div key={item.key} className="rounded-[20px] bg-[#fbfcf8] p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-black">{item.label}</div>
                      <div className="mt-1 text-xs font-semibold text-[#454745]">{item.evaluations} evaluations</div>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-black tracking-[-0.04em]">{formatScore(item.average)}</div>
                      <div className="text-xs font-bold text-[#454745]">std {formatScore(item.stdDev, 2)}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </section>

      <Panel title="Recent reports" description="Latest completed evaluation reports for this team.">
        {!analytics?.recentReports?.length ? (
          <EmptyState message="No reports yet." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-separate border-spacing-y-2">
              <thead>
                <tr className="text-left text-[11px] font-black uppercase text-[#454745]">
                  <th className="px-3 py-1">Submission</th>
                  <th className="px-3 py-1">Mean</th>
                  <th className="px-3 py-1">Pass rate</th>
                  <th className="px-3 py-1">Decision</th>
                  <th className="px-3 py-1">Updated</th>
                  <th className="px-3 py-1">Action</th>
                </tr>
              </thead>
              <tbody>
                {analytics.recentReports.map((report) => (
                  <tr key={report.report_id} className="bg-[#fbfcf8] text-sm font-bold">
                    <td className="rounded-l-[16px] px-3 py-3 font-black">{report.team_name || report.deck_id.slice(0, 8)}</td>
                    <td className="px-3 py-3">{formatScore(report.average_score)}</td>
                    <td className="px-3 py-3">{formatPercent(report.pass_rate)}</td>
                    <td className="px-3 py-3">
                      <StatePill tone={decisionTone(report.decision)}>{decisionLabel(report.decision)}</StatePill>
                    </td>
                    <td className="px-3 py-3">{formatDate(report.created_at)}</td>
                    <td className="rounded-r-[16px] px-3 py-3">
                      <Link href={`/team-admin/teams/${cohort.cohort_id}/submissions/${report.deck_id}`} className="font-black text-[#163300] hover:text-[#0e0f0c]">
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </TeamDetailShell>
  )
}

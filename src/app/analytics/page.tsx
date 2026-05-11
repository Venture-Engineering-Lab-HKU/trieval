'use client'

import { useState, useEffect } from 'react'
import type { ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/page-loader'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { CohortSelector } from '@/components/cohort-selector'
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
import {
  Activity,
  BarChart3,
  Calendar,
  CheckCircle2,
  FileText,
  Infinity as InfinityIcon,
  Layers,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react'

// ─── types ────────────────────────────────────────────────────────────────────

interface AnalyticsData {
  totalDecks: number
  totalJobs: number
  totalReports: number
  averageScore: number | null
  passRate: number | null
  recommendedRate: number | null

  scoreTrend: Array<{ date: string; avgScore: number; reports: number }>
  criteriaPerformance: Array<{ criterion: string; average: number }>
  judgeUtilization: Array<{ name: string; evaluations: number; avgScore: number; isCustom: boolean }>
  decisionBreakdown: Array<{ label: string; count: number; color: string }>
  jobModes: Array<{ mode: string; count: number }>
  jobStatuses: Array<{ status: string; count: number }>
  recentReports: Array<{
    report_id: string
    deck_id: string
    team_name: string
    average_score: number
    pass_rate: number
    decision: string
    created_at: string
  }>
}

// ─── helpers ──────────────────────────────────────────────────────────────────

function formatScore(val: number | null | undefined) {
  return val === null || val === undefined ? '—' : val.toFixed(1)
}

function decisionLabel(d: string) {
  if (d === 'recommended') return 'Recommended'
  if (d === 'partial') return 'Partial'
  return 'Not recommended'
}

function decisionColor(d: string) {
  if (d === 'recommended') return '#9fe870'
  if (d === 'partial') return '#fde68a'
  return '#fca5a5'
}

const TIME_RANGE_DAYS: Record<string, number | null> = { '7d': 7, '30d': 30, '90d': 90, all: null }

// ─── page ─────────────────────────────────────────────────────────────────────

export default function AnalyticsPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d')
  const [cohortFilter, setCohortFilter] = useState<string | null>(null)
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!authorized) return
    fetchAnalytics()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized, timeRange, cohortFilter])

  const fetchAnalytics = async () => {
    setLoading(true)
    try {
      const days = TIME_RANGE_DAYS[timeRange]
      const cutoff = days ? new Date(Date.now() - days * 86_400_000).toISOString() : null

      // Parallel count queries — scoped by cohort if selected
      let decksCountQ = supabase.from('decks').select('*', { count: 'exact', head: true })
      let jobsCountQ = supabase.from('evaluation_jobs').select('*', { count: 'exact', head: true })
      let reportsCountQ = supabase.from('evaluation_reports').select('*', { count: 'exact', head: true })
      if (cohortFilter) {
        decksCountQ = decksCountQ.eq('cohort_id', cohortFilter)
        jobsCountQ = jobsCountQ.eq('cohort_id', cohortFilter)
        reportsCountQ = reportsCountQ.eq('cohort_id', cohortFilter)
      }
      const [{ count: totalDecks }, { count: totalJobs }, { count: totalReports }] = await Promise.all([
        decksCountQ, jobsCountQ, reportsCountQ,
      ])

      // Evaluation reports for trend + decisions
      let reportsQuery = supabase
        .from('evaluation_reports')
        .select('report_id, deck_id, team_id, average_score, pass_rate, decision, created_at, teams(team_name)')
        .order('created_at', { ascending: false })
      if (cutoff) reportsQuery = reportsQuery.gte('created_at', cutoff)
      if (cohortFilter) reportsQuery = reportsQuery.eq('cohort_id', cohortFilter)
      const { data: reports } = await reportsQuery

      // Reviewer evaluations for criteria + judge stats
      let reviewerQuery = supabase
        .from('reviewer_evaluations')
        .select('reviewer_evaluation_id, judge_id, custom_judge_id, overall_score, criterion_scores, judge_snapshot, created_at')
      if (cutoff) reviewerQuery = reviewerQuery.gte('created_at', cutoff)
      // reviewer_evaluations joins via evaluation_jobs; cohort filter applied through jobs
      const { data: reviewerEvals } = await reviewerQuery

      // Evaluation jobs for pipeline health
      let jobsQuery = supabase
        .from('evaluation_jobs')
        .select('job_id, mode, status, created_at')
      if (cutoff) jobsQuery = jobsQuery.gte('created_at', cutoff)
      if (cohortFilter) jobsQuery = jobsQuery.eq('cohort_id', cohortFilter)
      const { data: jobs } = await jobsQuery

      const safeReports = reports ?? []
      const safeReviewers = reviewerEvals ?? []
      const safeJobs = jobs ?? []

      // ── aggregate metrics ─────────────────────────────────────────────
      const avgScore = safeReports.length
        ? safeReports.reduce((s, r) => s + r.average_score, 0) / safeReports.length
        : null
      const passRate = safeReports.length
        ? (safeReports.filter((r) => r.pass_rate >= 0.5).length / safeReports.length) * 100
        : null
      const recommendedRate = safeReports.length
        ? (safeReports.filter((r) => r.decision === 'recommended').length / safeReports.length) * 100
        : null

      // ── score trend ───────────────────────────────────────────────────
      const trendMap: Record<string, { total: number; count: number }> = {}
      safeReports.forEach((r) => {
        const day = r.created_at.slice(0, 10)
        if (!trendMap[day]) trendMap[day] = { total: 0, count: 0 }
        trendMap[day].total += r.average_score
        trendMap[day].count++
      })
      const scoreTrend = Object.entries(trendMap)
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(-14)
        .map(([date, { total, count }]) => ({
          date: date.slice(5),
          avgScore: Number((total / count).toFixed(2)),
          reports: count,
        }))

      // ── decision breakdown ────────────────────────────────────────────
      const decisionCounts: Record<string, number> = {}
      safeReports.forEach((r) => {
        decisionCounts[r.decision] = (decisionCounts[r.decision] ?? 0) + 1
      })
      const decisionBreakdown = Object.entries(decisionCounts).map(([d, count]) => ({
        label: decisionLabel(d),
        count,
        color: decisionColor(d),
      }))

      // ── criteria performance ──────────────────────────────────────────
      const criteriaAcc: Record<string, number[]> = {}
      safeReviewers.forEach((re) => {
        const scores = re.criterion_scores as Record<string, number> | null
        if (!scores || typeof scores !== 'object') return
        Object.entries(scores).forEach(([id, val]) => {
          if (!Number.isFinite(Number(val))) return
          if (!criteriaAcc[id]) criteriaAcc[id] = []
          criteriaAcc[id].push(Number(val))
        })
      })
      const criteriaPerformance = Object.entries(criteriaAcc)
        .map(([criterion, values]) => ({
          criterion: criterion.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
          average: Number((values.reduce((s, v) => s + v, 0) / values.length).toFixed(2)),
        }))
        .sort((a, b) => b.average - a.average)

      // ── judge utilization ─────────────────────────────────────────────
      const judgeMap: Record<string, { name: string; scores: number[]; isCustom: boolean }> = {}
      safeReviewers.forEach((re) => {
        const key = re.custom_judge_id ?? re.judge_id ?? 'unknown'
        const snapshot = re.judge_snapshot as { name?: string } | null
        const name = snapshot?.name ?? (re.custom_judge_id ? 'Custom judge' : re.judge_id ?? 'Unknown')
        const isCustom = Boolean(re.custom_judge_id)
        if (!judgeMap[key]) judgeMap[key] = { name, scores: [], isCustom }
        judgeMap[key].scores.push(re.overall_score)
      })
      const judgeUtilization = Object.values(judgeMap)
        .map(({ name, scores, isCustom }) => ({
          name,
          evaluations: scores.length,
          avgScore: Number((scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(2)),
          isCustom,
        }))
        .sort((a, b) => b.evaluations - a.evaluations)
        .slice(0, 10)

      // ── job pipeline ──────────────────────────────────────────────────
      const modeMap: Record<string, number> = {}
      const statusMap: Record<string, number> = {}
      safeJobs.forEach((j) => {
        modeMap[j.mode] = (modeMap[j.mode] ?? 0) + 1
        statusMap[j.status] = (statusMap[j.status] ?? 0) + 1
      })
      const jobModes = Object.entries(modeMap).map(([mode, count]) => ({
        mode: mode.charAt(0).toUpperCase() + mode.slice(1),
        count,
      }))
      const jobStatuses = Object.entries(statusMap).map(([status, count]) => ({
        status: status.charAt(0).toUpperCase() + status.slice(1),
        count,
      }))

      // ── recent reports ────────────────────────────────────────────────
      const recentReports = safeReports.slice(0, 8).map((r) => {
        const teamsData = r.teams
        const teamName = Array.isArray(teamsData)
          ? (teamsData[0] as { team_name?: string } | undefined)?.team_name ?? 'Unknown'
          : (teamsData as { team_name?: string } | null)?.team_name ?? 'Unknown'
        return {
          report_id: r.report_id,
          deck_id: r.deck_id,
          team_name: teamName,
          average_score: r.average_score,
          pass_rate: r.pass_rate,
          decision: r.decision,
          created_at: r.created_at,
        }
      })

      setData({
        totalDecks: totalDecks ?? 0,
        totalJobs: totalJobs ?? 0,
        totalReports: totalReports ?? 0,
        averageScore: avgScore !== null ? Number(avgScore.toFixed(2)) : null,
        passRate: passRate !== null ? Number(passRate.toFixed(1)) : null,
        recommendedRate: recommendedRate !== null ? Number(recommendedRate.toFixed(1)) : null,
        scoreTrend,
        criteriaPerformance,
        judgeUtilization,
        decisionBreakdown,
        jobModes,
        jobStatuses,
        recentReports,
      })
    } catch (err) {
      console.error('Analytics error:', err)
    } finally {
      setLoading(false)
    }
  }

  if (checking) return <PageLoader label="Opening analytics" />
  if (!authorized) return null
  if (loading) return <PageLoader label="Loading analytics" />

  if (!data) {
    return (
      <div className="min-h-screen bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c]">
        <Card className="mx-auto max-w-3xl rounded-[28px]">
          <CardContent className="p-8">
            <h1 className="text-3xl font-black">Analytics unavailable</h1>
            <p className="mt-2 text-sm font-semibold text-[#454745]">Could not load analytics data.</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1760px] space-y-5">

        {/* ── header ───────────────────────────────────────────────────── */}
        <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#fbfcf8] px-3 py-1 text-xs font-bold text-[#454745] ring-1 ring-[rgba(14,15,12,0.10)]">
                <Sparkles className="size-3.5" />
                Live insights
              </div>
              <h1 className="mt-3 text-5xl font-black leading-none tracking-normal">System analytics</h1>
              <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
                Evaluation pipeline health, score trends, judge utilization, and criteria performance across all decks.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3">
              {/* Cohort filter */}
              <CohortSelector
                value={cohortFilter}
                onChange={(id) => { setCohortFilter(id); }}
                placeholder="All Teams"
                includeAll
                className="w-48"
              />
              {/* Time range */}
              <div className="flex shrink-0 items-center rounded-[20px] bg-[#fbfcf8] p-1 ring-1 ring-[rgba(14,15,12,0.10)]">
                {(['7d', '30d', '90d', 'all'] as const).map((range) => (
                  <button
                    key={range}
                    onClick={() => setTimeRange(range)}
                    className={`flex items-center gap-1.5 rounded-[16px] px-4 py-2 text-sm font-black transition ${
                      timeRange === range
                        ? 'bg-[#9fe870] text-[#163300]'
                        : 'text-[#454745] hover:text-[#0e0f0c]'
                    }`}
                  >
                    {range === 'all' ? (
                      <InfinityIcon className="size-3.5" />
                    ) : (
                      <Calendar className="size-3.5" />
                    )}
                    {range === 'all' ? 'All time' : range.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* metric cards */}
          <div className="mt-6 grid gap-3 md:grid-cols-3 xl:grid-cols-6">
            <MetricCard label="Total decks" value={String(data.totalDecks)} icon={<Layers className="size-4" />} />
            <MetricCard label="Total jobs" value={String(data.totalJobs)} icon={<Activity className="size-4" />} />
            <MetricCard label="Reports" value={String(data.totalReports)} icon={<FileText className="size-4" />} />
            <MetricCard
              label="Avg score"
              value={formatScore(data.averageScore)}
              icon={<Target className="size-4" />}
            />
            <MetricCard
              label="Pass rate"
              value={data.passRate === null ? '—' : `${data.passRate}%`}
              icon={<CheckCircle2 className="size-4" />}
            />
            <MetricCard
              label="Recommended"
              value={data.recommendedRate === null ? '—' : `${data.recommendedRate}%`}
              icon={<TrendingUp className="size-4" />}
            />
          </div>
        </section>

        {/* ── charts row 1 ─────────────────────────────────────────────── */}
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(420px,0.8fr)]">
          <ChartPanel title="Score trend" subtitle="Average report score by date (up to 14 days).">
            {data.scoreTrend.length === 0 ? (
              <EmptyChart />
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={data.scoreTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.08)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fontWeight: 700 }} />
                  <YAxis domain={[0, 10]} tick={{ fontSize: 12, fontWeight: 700 }} />
                  <Tooltip
                    contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)', fontSize: 13 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="avgScore"
                    name="Avg score"
                    stroke="#0e0f0c"
                    strokeWidth={4}
                    dot={{ r: 6, fill: '#9fe870', stroke: '#0e0f0c', strokeWidth: 2 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </ChartPanel>

          <ChartPanel title="Criteria performance" subtitle="Average scores across all reviewer evaluations.">
            {data.criteriaPerformance.length === 0 ? (
              <EmptyChart />
            ) : (
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={data.criteriaPerformance.slice(0, 8)} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.08)" />
                  <XAxis type="number" domain={[0, 10]} tick={{ fontSize: 12, fontWeight: 700 }} />
                  <YAxis
                    dataKey="criterion"
                    type="category"
                    width={160}
                    tick={{ fontSize: 11, fontWeight: 800 }}
                  />
                  <Tooltip
                    contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)', fontSize: 13 }}
                  />
                  <Bar dataKey="average" name="Avg score" fill="#9fe870" radius={[0, 12, 12, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartPanel>
        </div>

        {/* ── charts row 2 ─────────────────────────────────────────────── */}
        <div className="grid gap-5 xl:grid-cols-2">
          <ChartPanel
            title="Judge utilization"
            subtitle="Evaluations completed per judge. Green = system, dark = custom."
          >
            {data.judgeUtilization.length === 0 ? (
              <EmptyChart />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={data.judgeUtilization.slice(0, 8)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.08)" />
                  <XAxis
                    dataKey="name"
                    angle={-35}
                    textAnchor="end"
                    height={70}
                    interval={0}
                    tick={{ fontSize: 11, fontWeight: 700 }}
                  />
                  <YAxis tick={{ fontSize: 12, fontWeight: 700 }} />
                  <Tooltip
                    contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)', fontSize: 13 }}
                  />
                  <Bar dataKey="evaluations" name="Evaluations" radius={8}>
                    {data.judgeUtilization.slice(0, 8).map((entry, i) => (
                      <Cell key={i} fill={entry.isCustom ? '#0e0f0c' : '#9fe870'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartPanel>

          <ChartPanel
            title="Decision breakdown"
            subtitle="Recommended, partial, and not recommended across all reports."
          >
            {data.decisionBreakdown.length === 0 ? (
              <EmptyChart />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={data.decisionBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.08)" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fontWeight: 700 }} />
                  <YAxis tick={{ fontSize: 12, fontWeight: 700 }} />
                  <Tooltip
                    contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)', fontSize: 13 }}
                  />
                  <Bar dataKey="count" name="Reports" radius={12}>
                    {data.decisionBreakdown.map((entry, i) => (
                      <Cell key={i} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartPanel>
        </div>

        {/* ── bottom row: recent reports + pipeline health ──────────────── */}
        <div className="grid gap-5 xl:grid-cols-2">

          {/* recent reports */}
          <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
            <div className="flex items-center gap-2">
              <Trophy className="size-5 text-[#454745]" />
              <h2 className="text-2xl font-black">Recent reports</h2>
            </div>
            <div className="mt-5 grid gap-3">
              {data.recentReports.length === 0 ? (
                <p className="text-sm font-semibold text-[#454745]">No reports in this range.</p>
              ) : (
                data.recentReports.map((r) => (
                  <div
                    key={r.report_id}
                    className="grid gap-3 rounded-[22px] bg-[#fbfcf8] p-4 md:grid-cols-[minmax(0,1fr)_80px_140px] md:items-center"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-black">{r.team_name}</div>
                      <div className="mt-1 text-xs font-bold text-[#454745]">
                        {new Date(r.created_at).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="text-2xl font-black">{formatScore(r.average_score)}</div>
                    <Badge
                      className={
                        r.decision === 'recommended'
                          ? 'bg-[#e2f6d5] text-[#163300] hover:bg-[#e2f6d5]'
                          : r.decision === 'partial'
                          ? 'bg-[#fef9c3] text-[#713f12] hover:bg-[#fef9c3]'
                          : 'bg-[#0e0f0c] text-white hover:bg-[#0e0f0c]'
                      }
                    >
                      {decisionLabel(r.decision)}
                    </Badge>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* pipeline health */}
          <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
            <div className="flex items-center gap-2">
              <Activity className="size-5 text-[#454745]" />
              <h2 className="text-2xl font-black">Pipeline health</h2>
            </div>
            <div className="mt-5 space-y-6">
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-[#454745]">By mode</p>
                <div className="mt-3 grid gap-2">
                  {data.jobModes.length === 0 ? (
                    <p className="text-sm font-semibold text-[#454745]">No jobs in this range.</p>
                  ) : (
                    data.jobModes.map((m) => (
                      <div
                        key={m.mode}
                        className="flex items-center justify-between rounded-[18px] bg-[#fbfcf8] px-4 py-3"
                      >
                        <span className="font-black">{m.mode}</span>
                        <span className="rounded-full bg-[#9fe870] px-3 py-1 text-sm font-black text-[#163300]">
                          {m.count}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-[#454745]">By status</p>
                <div className="mt-3 grid gap-2">
                  {data.jobStatuses.map((s) => (
                    <div
                      key={s.status}
                      className="flex items-center justify-between rounded-[18px] bg-[#fbfcf8] px-4 py-3"
                    >
                      <span className="font-black">{s.status}</span>
                      <span
                        className={`rounded-full px-3 py-1 text-sm font-black ${
                          s.status === 'Completed'
                            ? 'bg-[#e2f6d5] text-[#163300]'
                            : s.status === 'Failed'
                            ? 'bg-[#fde8e8] text-[#8a1f1f]'
                            : s.status === 'Running'
                            ? 'bg-[#fff7d6] text-[#5a4700]'
                            : 'bg-[#fbfcf8] text-[#454745] ring-1 ring-[rgba(14,15,12,0.10)]'
                        }`}
                      >
                        {s.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </section>
        </div>

        {/* ── judge performance table ──────────────────────────────────── */}
        <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
          <div className="flex items-center gap-2">
            <Users className="size-5 text-[#454745]" />
            <h2 className="text-2xl font-black">Judge performance</h2>
          </div>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[640px] border-separate border-spacing-y-2">
              <thead>
                <tr className="text-left text-xs font-black uppercase text-[#454745]">
                  <th className="px-4 py-2">Judge</th>
                  <th className="px-4 py-2">Type</th>
                  <th className="px-4 py-2">Evaluations</th>
                  <th className="px-4 py-2">Avg score</th>
                </tr>
              </thead>
              <tbody>
                {data.judgeUtilization.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-4 text-sm font-semibold text-[#454745]">
                      No evaluations in this range.
                    </td>
                  </tr>
                ) : (
                  data.judgeUtilization.map((judge, i) => (
                    <tr key={i} className="bg-[#fbfcf8] text-sm font-bold">
                      <td className="rounded-l-[18px] px-4 py-4 font-black">{judge.name}</td>
                      <td className="px-4 py-4">
                        <Badge
                          variant="outline"
                          className={
                            judge.isCustom
                              ? 'border-[rgba(14,15,12,0.20)] text-[#0e0f0c]'
                              : 'border-[#c8efb1] bg-[#e2f6d5] text-[#163300]'
                          }
                        >
                          {judge.isCustom ? 'Custom' : 'System'}
                        </Badge>
                      </td>
                      <td className="px-4 py-4">{judge.evaluations}</td>
                      <td className="rounded-r-[18px] px-4 py-4 font-black">{formatScore(judge.avgScore)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* ── evaluation mode chart (jobs in range) ────────────────────── */}
        {data.jobModes.length > 0 && (
          <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
            <div className="flex items-center gap-2">
              <BarChart3 className="size-5 text-[#454745]" />
              <h2 className="text-2xl font-black">Jobs by evaluation mode</h2>
            </div>
            <p className="mt-1 text-sm font-semibold text-[#454745]">
              Standard vs research mode breakdown for the selected time range.
            </p>
            <div className="mt-5">
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={data.jobModes} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.08)" />
                  <XAxis type="number" tick={{ fontSize: 12, fontWeight: 700 }} />
                  <YAxis
                    dataKey="mode"
                    type="category"
                    width={120}
                    tick={{ fontSize: 12, fontWeight: 800 }}
                  />
                  <Tooltip
                    contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)', fontSize: 13 }}
                  />
                  <Bar dataKey="count" name="Jobs" fill="#9fe870" radius={[0, 12, 12, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}

      </main>
    </div>
  )
}

// ─── sub-components ───────────────────────────────────────────────────────────

function MetricCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string
  value: string
  detail?: string
  icon: ReactNode
}) {
  return (
    <div className="rounded-[20px] bg-[#fbfcf8] p-4">
      <div className="flex items-center justify-between gap-3 text-[#454745]">
        <div className="text-xs font-black uppercase">{label}</div>
        {icon}
      </div>
      <div className="mt-2 truncate text-3xl font-black leading-none">{value}</div>
      {detail ? <div className="mt-1 text-xs font-bold text-[#454745]">{detail}</div> : null}
    </div>
  )
}

function ChartPanel({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle: string
  children: ReactNode
}) {
  return (
    <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
      <h2 className="text-2xl font-black">{title}</h2>
      <p className="mt-1 text-sm font-semibold text-[#454745]">{subtitle}</p>
      <div className="mt-5">{children}</div>
    </section>
  )
}

function EmptyChart() {
  return (
    <div className="flex h-[280px] items-center justify-center rounded-[22px] bg-[#fbfcf8]">
      <p className="text-sm font-semibold text-[#454745]">No data for this time range.</p>
    </div>
  )
}

'use client'

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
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
  Users,
} from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { PageLoader } from '@/components/page-loader'
import { Card, CardContent } from '@/components/ui/card'

const TIME_RANGE_DAYS: Record<string, number | null> = { '7d': 7, '30d': 30, '90d': 90, all: null }

interface AnalyticsData {
  totalDecks: number
  totalJobs: number
  totalReports: number
  averageScore: number | null
  passRate: number | null
  recommendedRate: number | null
  scoreTrend: Array<{ date: string; avgScore: number; reports: number }>
  criteriaPerformance: Array<{ criterion: string; average: number }>
  decisionBreakdown: Array<{ label: string; count: number; color: string }>
}

function formatScore(v: number | null | undefined) {
  return v == null ? '—' : v.toFixed(1)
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

export default function TeamAdminAnalyticsPage() {
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d')
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => { void fetchData() }, [timeRange])

  const fetchData = async () => {
    setLoading(true)
    try {
      // Fetch admin analytics for counts
      const analyticsRes = await authFetch('/api/admin/analytics')
      if (!analyticsRes.ok) throw new Error()
      const analytics = await analyticsRes.json()

      // For charts we need more granular data — fetch cohort-scoped decks via /api/decks
      const decksRes = await authFetch('/api/decks')
      const decksPayload = decksRes.ok ? await decksRes.json() : []
      const deckIds: string[] = (Array.isArray(decksPayload) ? decksPayload : (decksPayload.data ?? []))
        .map((d: { deck_id: string }) => d.deck_id)

      if (deckIds.length === 0) {
        setData({
          totalDecks: analytics.totalDecks,
          totalJobs: analytics.totalJobs,
          totalReports: 0,
          averageScore: analytics.averageScore,
          passRate: null,
          recommendedRate: analytics.recommendedRate,
          scoreTrend: [],
          criteriaPerformance: [],
          decisionBreakdown: [],
        })
        return
      }

      const days = TIME_RANGE_DAYS[timeRange]
      const cutoff = days ? new Date(Date.now() - days * 86_400_000).toISOString() : null

      let reportsQ = supabase
        .from('evaluation_reports')
        .select('report_id, deck_id, average_score, pass_rate, decision, created_at')
        .in('deck_id', deckIds)
        .order('created_at', { ascending: false })
      if (cutoff) reportsQ = reportsQ.gte('created_at', cutoff)
      const { data: reports } = await reportsQ

      let reviewerQ = supabase
        .from('reviewer_evaluations')
        .select('criterion_scores, created_at')
      if (cutoff) reviewerQ = reviewerQ.gte('created_at', cutoff)
      const { data: reviewers } = await reviewerQ

      const safeReports = reports ?? []
      const safeReviewers = reviewers ?? []

      const avgScore = safeReports.length
        ? safeReports.reduce((s: number, r: { average_score: number }) => s + r.average_score, 0) / safeReports.length
        : null

      const passRate = safeReports.length
        ? (safeReports.filter((r: { pass_rate: number }) => r.pass_rate >= 0.5).length / safeReports.length) * 100
        : null

      const recommendedRate = safeReports.length
        ? (safeReports.filter((r: { decision: string }) => r.decision === 'recommended').length / safeReports.length) * 100
        : null

      // Score trend
      const trendMap: Record<string, { total: number; count: number }> = {}
      safeReports.forEach((r: { created_at: string; average_score: number }) => {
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

      // Decision breakdown
      const decisionCounts: Record<string, number> = {}
      safeReports.forEach((r: { decision: string }) => {
        decisionCounts[r.decision] = (decisionCounts[r.decision] ?? 0) + 1
      })
      const decisionBreakdown = Object.entries(decisionCounts).map(([d, count]) => ({
        label: decisionLabel(d),
        count,
        color: decisionColor(d),
      }))

      // Criteria performance
      const criteriaAcc: Record<string, number[]> = {}
      safeReviewers.forEach((re: { criterion_scores: Record<string, number> | null }) => {
        const scores = re.criterion_scores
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

      setData({
        totalDecks: analytics.totalDecks,
        totalJobs: analytics.totalJobs,
        totalReports: safeReports.length,
        averageScore: avgScore !== null ? Number(avgScore.toFixed(2)) : null,
        passRate: passRate !== null ? Number(passRate.toFixed(1)) : null,
        recommendedRate: recommendedRate !== null ? Number(recommendedRate.toFixed(1)) : null,
        scoreTrend,
        criteriaPerformance,
        decisionBreakdown,
      })
    } catch (err) {
      console.error(err)
      toast.error('Failed to load analytics')
    } finally {
      setLoading(false)
    }
  }

  if (loading) return <PageLoader label="Loading analytics" />

  if (!data) {
    return (
      <div className="min-h-screen bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c]">
        <Card className="mx-auto max-w-lg rounded-[28px]">
          <CardContent className="p-8 text-center">
            <h1 className="text-2xl font-black">Analytics unavailable</h1>
            <p className="mt-2 text-sm font-semibold text-[#454745]">Could not load analytics data.</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className="mx-auto w-full max-w-[1760px] space-y-5">

        {/* Header */}
        <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-[#fbfcf8] px-3 py-1 text-xs font-bold text-[#454745] ring-1 ring-[rgba(14,15,12,0.10)]">
                <Sparkles className="size-3.5" />
                Team insights
              </div>
              <h1 className="mt-3 text-4xl font-black leading-none md:text-5xl">Analytics</h1>
              <p className="mt-3 max-w-2xl text-sm font-semibold leading-6 text-[#454745]">
                Evaluation pipeline health, score trends, and criteria performance for your cohort.
              </p>
            </div>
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
                  {range === 'all' ? <InfinityIcon className="size-3.5" /> : <Calendar className="size-3.5" />}
                  {range === 'all' ? 'All time' : range.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {/* Metric cards */}
          <div className="mt-6 grid gap-3 md:grid-cols-3 xl:grid-cols-6">
            <MetricCard label="Submissions" value={String(data.totalDecks)} icon={<Layers className="size-4" />} />
            <MetricCard label="Jobs" value={String(data.totalJobs)} icon={<Activity className="size-4" />} />
            <MetricCard label="Reports" value={String(data.totalReports)} icon={<FileText className="size-4" />} />
            <MetricCard label="Avg score" value={formatScore(data.averageScore)} icon={<Target className="size-4" />} />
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

        {/* Charts */}
        <div className="grid gap-5 xl:grid-cols-2">
          <ChartPanel title="Score trend" subtitle="Average report score by date (up to 14 days).">
            {data.scoreTrend.length === 0 ? (
              <EmptyChart />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={data.scoreTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.08)" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fontWeight: 700 }} />
                  <YAxis domain={[0, 10]} tick={{ fontSize: 12, fontWeight: 700 }} />
                  <Tooltip contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)', fontSize: 13 }} />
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
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={data.criteriaPerformance.slice(0, 8)} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.08)" />
                  <XAxis type="number" domain={[0, 10]} tick={{ fontSize: 12, fontWeight: 700 }} />
                  <YAxis dataKey="criterion" type="category" width={160} tick={{ fontSize: 11, fontWeight: 800 }} />
                  <Tooltip contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)', fontSize: 13 }} />
                  <Bar dataKey="average" name="Avg score" fill="#9fe870" radius={[0, 12, 12, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </ChartPanel>

          <ChartPanel title="Decision breakdown" subtitle="Recommended, partial, and not recommended.">
            {data.decisionBreakdown.length === 0 ? (
              <EmptyChart />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={data.decisionBreakdown}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.08)" />
                  <XAxis dataKey="label" tick={{ fontSize: 12, fontWeight: 700 }} />
                  <YAxis tick={{ fontSize: 12, fontWeight: 700 }} />
                  <Tooltip contentStyle={{ borderRadius: 18, border: '1px solid rgba(14,15,12,0.12)', fontSize: 13 }} />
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
      </main>
    </div>
  )
}

function MetricCard({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return (
    <div className="rounded-[20px] bg-[#fbfcf8] p-4">
      <div className="flex items-center justify-between gap-3 text-[#454745]">
        <div className="text-xs font-black uppercase">{label}</div>
        {icon}
      </div>
      <div className="mt-2 truncate text-3xl font-black leading-none">{value}</div>
    </div>
  )
}

function ChartPanel({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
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
    <div className="flex h-[260px] items-center justify-center rounded-[22px] bg-[#fbfcf8]">
      <p className="text-sm font-semibold text-[#454745]">No data for this time range.</p>
    </div>
  )
}

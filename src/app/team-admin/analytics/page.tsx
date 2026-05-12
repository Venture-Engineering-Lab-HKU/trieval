'use client'

import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import {
  Activity,
  Calendar,
  CheckCircle2,
  FileText,
  Infinity as InfinityIcon,
  Layers,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react'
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
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { PageLoader } from '@/components/page-loader'
import {
  AnalyticsChartPanel,
  AnalyticsEmptyChart,
  AnalyticsHero,
  AnalyticsMetricCard,
  AnalyticsMetricGrid,
  AnalyticsPageShell,
  AnalyticsRangeTabs,
  AnalyticsUnavailableState,
  analyticsTooltipStyle,
} from '@/components/analytics-shell'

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
  const searchParams = useSearchParams()
  const cohortId = searchParams.get('cohort_id')
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d')
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)

  const fetchData = useCallback(async () => {
    setLoading(true)
    try {
      const analyticsRes = await authFetch(cohortId ? `/api/admin/analytics?cohort_id=${cohortId}` : '/api/admin/analytics')
      if (!analyticsRes.ok) throw new Error()
      const analytics = await analyticsRes.json()

      const decksRes = await authFetch('/api/decks')
      const decksPayload = decksRes.ok ? await decksRes.json() : []
      const rawDecks = Array.isArray(decksPayload) ? decksPayload : (decksPayload.data ?? [])
      const deckIds: string[] = rawDecks
        .filter((d: { cohort_id?: string | null }) => !cohortId || d.cohort_id === cohortId)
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

      const decisionCounts: Record<string, number> = {}
      safeReports.forEach((r: { decision: string }) => {
        decisionCounts[r.decision] = (decisionCounts[r.decision] ?? 0) + 1
      })
      const decisionBreakdown = Object.entries(decisionCounts).map(([d, count]) => ({
        label: decisionLabel(d),
        count,
        color: decisionColor(d),
      }))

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
  }, [cohortId, timeRange])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  if (loading) return <PageLoader label="Loading analytics" />

  if (!data) {
    return <AnalyticsUnavailableState description="Could not load analytics data." />
  }

  return (
    <AnalyticsPageShell>
      <AnalyticsHero
        eyebrow={(
          <div className="inline-flex items-center gap-2 rounded-full bg-[#fbfcf8] px-3 py-1 text-xs font-bold text-[#454745] ring-1 ring-[rgba(14,15,12,0.10)]">
            <Sparkles className="size-3.5" />
            Team insights
          </div>
        )}
        title="Analytics"
        description={cohortId
          ? 'Evaluation pipeline health, score trends, and criteria performance for the selected team.'
          : 'Evaluation pipeline health, score trends, and criteria performance for your cohort.'}
        actions={(
          <AnalyticsRangeTabs
            value={timeRange}
            onChange={setTimeRange}
            options={[
              { value: '7d', label: '7D', icon: <Calendar className="size-3.5" /> },
              { value: '30d', label: '30D', icon: <Calendar className="size-3.5" /> },
              { value: '90d', label: '90D', icon: <Calendar className="size-3.5" /> },
              { value: 'all', label: 'All time', icon: <InfinityIcon className="size-3.5" /> },
            ]}
          />
        )}
      >
        <AnalyticsMetricGrid>
          <AnalyticsMetricCard label="Submissions" value={String(data.totalDecks)} icon={<Layers className="size-4" />} />
          <AnalyticsMetricCard label="Jobs" value={String(data.totalJobs)} icon={<Activity className="size-4" />} />
          <AnalyticsMetricCard label="Reports" value={String(data.totalReports)} icon={<FileText className="size-4" />} />
          <AnalyticsMetricCard label="Avg score" value={formatScore(data.averageScore)} icon={<Target className="size-4" />} />
          <AnalyticsMetricCard
            label="Pass rate"
            value={data.passRate === null ? '—' : `${data.passRate}%`}
            icon={<CheckCircle2 className="size-4" />}
          />
          <AnalyticsMetricCard
            label="Recommended"
            value={data.recommendedRate === null ? '—' : `${data.recommendedRate}%`}
            icon={<TrendingUp className="size-4" />}
          />
        </AnalyticsMetricGrid>
      </AnalyticsHero>

      <div className="grid gap-5 xl:grid-cols-2">
        <AnalyticsChartPanel title="Score trend" subtitle="Average report score by date (up to 14 days).">
          {data.scoreTrend.length === 0 ? (
            <AnalyticsEmptyChart />
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <LineChart data={data.scoreTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.08)" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fontWeight: 700 }} />
                <YAxis domain={[0, 10]} tick={{ fontSize: 12, fontWeight: 700 }} />
                <Tooltip contentStyle={analyticsTooltipStyle} />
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
        </AnalyticsChartPanel>

        <AnalyticsChartPanel title="Criteria performance" subtitle="Average scores across all reviewer evaluations.">
          {data.criteriaPerformance.length === 0 ? (
            <AnalyticsEmptyChart />
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={data.criteriaPerformance.slice(0, 8)} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.08)" />
                <XAxis type="number" domain={[0, 10]} tick={{ fontSize: 12, fontWeight: 700 }} />
                <YAxis dataKey="criterion" type="category" width={160} tick={{ fontSize: 11, fontWeight: 800 }} />
                <Tooltip contentStyle={analyticsTooltipStyle} />
                <Bar dataKey="average" name="Avg score" fill="#9fe870" radius={[0, 12, 12, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </AnalyticsChartPanel>

        <AnalyticsChartPanel title="Decision breakdown" subtitle="Recommended, partial, and not recommended.">
          {data.decisionBreakdown.length === 0 ? (
            <AnalyticsEmptyChart />
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={data.decisionBreakdown}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(14,15,12,0.08)" />
                <XAxis dataKey="label" tick={{ fontSize: 12, fontWeight: 700 }} />
                <YAxis tick={{ fontSize: 12, fontWeight: 700 }} />
                <Tooltip contentStyle={analyticsTooltipStyle} />
                <Bar dataKey="count" name="Reports" radius={12}>
                  {data.decisionBreakdown.map((entry, index) => (
                    <Cell key={index} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </AnalyticsChartPanel>
      </div>
    </AnalyticsPageShell>
  )
}

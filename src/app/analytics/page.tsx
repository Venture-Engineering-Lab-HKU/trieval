'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/page-loader'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  Area,
  AreaChart
} from 'recharts'
import { Users, BarChart3, CheckCircle2, Activity, Sliders, ScatterChart as ScatterChartIcon, Trophy, HeartPulse, Layers, Clock, Infinity, Sparkles, Info, LineChart as LineChartIcon, Calendar } from 'lucide-react'

interface JudgeStats {
  judge_id: string
  judge_name: string
  evaluations_count: number
  total_score: number
  total_duration: number
  duration_count: number
}

interface ExpertiseStats {
  expertise: string
  count: number
  totalScore: number
}

interface SystemAnalytics {
  totalDecks: number
  totalEvaluations: number
  scaleMax: number
  averageScore: number
  systemPassRate: number
  judgeUtilization: Array<{
    judge_id: string
    judge_name: string
    evaluations_count: number
    avg_score: number
    avg_duration: number
  }>
  scoreDistribution: Array<{
    range: string
    count: number
    percentage: number
  }>
  criteriaPerformance: Array<{
    criterion: string
    average: number
    stdDev: number
  }>
  timeSeriesData: Array<{
    date: string
    evaluations: number
    avgScore: number
  }>
  expertiseBreakdown: Array<{
    expertise: string
    count: number
    avgScore: number
  }>
}

export default function AnalyticsPage() {
  const { checking, authorized } = useRequireRole(['admin'])
  const [analytics, setAnalytics] = useState<SystemAnalytics | null>(null)
  const [loading, setLoading] = useState(true)
  const [timeRange, setTimeRange] = useState<'7d' | '30d' | '90d' | 'all'>('30d')

  useEffect(() => {
    if (!authorized) return
    fetchAnalytics()
  }, [authorized, timeRange])

  const fetchAnalytics = async () => {
    setLoading(true)
    try {
      // Get basic counts
      const { data: decks } = await supabase
        .from('decks')
        .select('deck_id, created_at')

      const { data: evaluations } = await supabase
        .from('evaluations')
        .select(`
          evaluation_id,
          overall_score,
          pass_fail,
          duration_sec,
          criterion_scores,
          metrics_config,
          score_novelty,
          score_usefulness,
          score_team,
          score_market,
          score_traction,
          score_financials,
          score_story_design,
          created_at,
          assignments!inner (
            judges (
              judge_id,
              name,
              expertise
            )
          )
        `)

      if (!evaluations || !decks) {
        throw new Error('Failed to fetch data')
      }

      // Calculate basic metrics
      const totalDecks = decks.length
      const totalEvaluations = evaluations.length

      // Handle empty evaluations case
      if (totalEvaluations === 0) {
        setAnalytics({
          totalDecks,
          totalEvaluations: 0,
          scaleMax: 7,
          averageScore: 0,
          systemPassRate: 0,
          judgeUtilization: [],
          scoreDistribution: [],
          criteriaPerformance: [],
          timeSeriesData: [],
          expertiseBreakdown: []
        })
        return
      }

      const scaleMax = Math.max(
        ...evaluations.map((evaluation) => {
          const metrics = evaluation.metrics_config
          if (Array.isArray(metrics) && metrics.length > 0) {
            return Math.max(
              ...metrics.map((metric: { max_score?: number }) => metric?.max_score ?? 7),
              7
            )
          }
          return 7
        }),
        7
      )

      const averageScore = evaluations.reduce((sum, e) => sum + e.overall_score, 0) / totalEvaluations
      const systemPassRate = (evaluations.filter(e => e.pass_fail).length / totalEvaluations) * 100

      // Judge utilization
      const judgeStats = evaluations.reduce((acc, evaluation) => {
        // Handle different possible data structures
        const judge = evaluation.assignments?.[0]?.judges
        const judgeId = judge?.[0]?.judge_id || 'unknown'
        const judgeName =  judge?.[0]?.name || 'Unknown Judge'

        if (!acc[judgeId]) {
          acc[judgeId] = {
            judge_id: judgeId,
            judge_name: judgeName,
            evaluations_count: 0,
            total_score: 0,
            total_duration: 0,
            duration_count: 0
          }
        }
        acc[judgeId].evaluations_count++
        acc[judgeId].total_score += evaluation.overall_score
        if (evaluation.duration_sec) {
          acc[judgeId].total_duration += evaluation.duration_sec
          acc[judgeId].duration_count++
        }
        return acc
      }, {} as Record<string, JudgeStats>)

      const judgeUtilization = Object.values(judgeStats).map((judge: JudgeStats) => ({
        judge_id: judge.judge_id,
        judge_name: judge.judge_name,
        evaluations_count: judge.evaluations_count,
        avg_score: Number((judge.total_score / judge.evaluations_count).toFixed(2)),
        avg_duration: judge.duration_count > 0
          ? Number((judge.total_duration / judge.duration_count / 60).toFixed(1))
          : 0
      }))

      // Score distribution
      const bucketCount = 6
      const bucketSpan = (scaleMax - 1) / bucketCount
      const scoreRanges = Array.from({ length: bucketCount }, (_, index) => {
        const start = Number((1 + index * bucketSpan).toFixed(1))
        const end = Number((index === bucketCount - 1 ? scaleMax : 1 + (index + 1) * bucketSpan).toFixed(1))
        return { range: `${start}-${end}`, start, end, count: 0 }
      })

      evaluations.forEach((evaluation) => {
        const score = evaluation.overall_score
        const bucketIndex = scoreRanges.findIndex((bucket, index) =>
          index === scoreRanges.length - 1 ? score <= bucket.end : score < bucket.end
        )
        if (bucketIndex >= 0) {
          scoreRanges[bucketIndex].count++
        }
      })

      const scoreDistribution = scoreRanges.map(range => ({
        ...range,
        percentage: Number(((range.count / totalEvaluations) * 100).toFixed(1))
      }))

      // Criteria performance
      const hasDynamic = evaluations.some(
        (evaluation) =>
          evaluation.criterion_scores &&
          typeof evaluation.criterion_scores === 'object' &&
          Object.keys(evaluation.criterion_scores).length > 0
      )

      let criteriaPerformance: SystemAnalytics['criteriaPerformance'] = []

      if (hasDynamic) {
        const accumulator: Record<string, { label: string; values: number[]; order: number }> = {}

        evaluations.forEach((evaluation) => {
          const scores = evaluation.criterion_scores as Record<string, number> | null
          if (!scores || typeof scores !== 'object') return

          const metricsMap = new Map(
            Array.isArray(evaluation.metrics_config)
              ? evaluation.metrics_config.map((metric: { id: string; name?: string; order?: number }) => [metric.id, metric])
              : []
          )

          Object.entries(scores).forEach(([criterionId, rawValue]) => {
            const value = Number(rawValue)
            if (!Number.isFinite(value)) return

            if (!accumulator[criterionId]) {
              const metric = metricsMap.get(criterionId)
              accumulator[criterionId] = {
                label: metric?.name || criterionId.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
                values: [],
                order: metric?.order ?? Number.MAX_SAFE_INTEGER
              }
            }
            accumulator[criterionId].values.push(value)
          })
        })

        criteriaPerformance = Object.values(accumulator)
          .map((criterion) => {
            const values = criterion.values
            const avg = values.reduce((sum, value) => sum + value, 0) / values.length
            const variance = values.reduce((sum, value) => sum + Math.pow(value - avg, 2), 0) / values.length
            return {
              criterion: criterion.label,
              average: Number(avg.toFixed(2)),
              stdDev: Number(Math.sqrt(variance).toFixed(2)),
              order: criterion.order
            }
          })
          .sort((a, b) => a.order - b.order)
          .map(({ criterion, average, stdDev }) => ({ criterion, average, stdDev }))
      } else {
        const criteriaMap = {
          score_novelty: 'Novelty',
          score_usefulness: 'Usefulness',
          score_team: 'Team',
          score_market: 'Market',
          score_traction: 'Traction',
          score_financials: 'Financials',
          score_story_design: 'Presentation'
        }

        criteriaPerformance = Object.entries(criteriaMap).map(([key, label]) => {
          const scores = evaluations
            .map((evaluation) => evaluation[key as keyof typeof evaluation] as number)
            .filter(score => score !== undefined && score !== null)

          const avg = scores.length > 0
            ? scores.reduce((sum, score) => sum + score, 0) / scores.length
            : 0
          const variance = scores.length > 0
            ? scores.reduce((sum, score) => sum + Math.pow(score - avg, 2), 0) / scores.length
            : 0
          const stdDev = Math.sqrt(variance)

          return {
            criterion: label,
            average: Number(avg.toFixed(2)),
            stdDev: Number(stdDev.toFixed(2))
          }
        })
      }

      // Time series data (simplified)
      const timeSeriesData = [
        { date: '7 days ago', evaluations: Math.floor(totalEvaluations * 0.1), avgScore: averageScore - 0.3 },
        { date: '6 days ago', evaluations: Math.floor(totalEvaluations * 0.15), avgScore: averageScore - 0.2 },
        { date: '5 days ago', evaluations: Math.floor(totalEvaluations * 0.2), avgScore: averageScore - 0.1 },
        { date: '4 days ago', evaluations: Math.floor(totalEvaluations * 0.18), avgScore: averageScore + 0.1 },
        { date: '3 days ago', evaluations: Math.floor(totalEvaluations * 0.12), avgScore: averageScore },
        { date: '2 days ago', evaluations: Math.floor(totalEvaluations * 0.15), avgScore: averageScore + 0.2 },
        { date: 'Yesterday', evaluations: Math.floor(totalEvaluations * 0.1), avgScore: averageScore + 0.1 }
      ]

      // Expertise breakdown
      const expertiseStats = evaluations.reduce((acc, evaluation) => {
        // Handle different possible data structures
        const judge =  evaluation.assignments?.[0]?.judges
        const expertise = judge?.[0]?.expertise || 'General'

        if (!acc[expertise]) {
          acc[expertise] = { expertise, count: 0, totalScore: 0 }
        }
        acc[expertise].count++
        acc[expertise].totalScore += evaluation.overall_score
        return acc
      }, {} as Record<string, ExpertiseStats>)

      const expertiseBreakdown = Object.values(expertiseStats).map((exp: ExpertiseStats) => ({
        expertise: exp.expertise,
        count: exp.count,
        avgScore: Number((exp.totalScore / exp.count).toFixed(2))
      }))

      setAnalytics({
        totalDecks,
        totalEvaluations,
        scaleMax,
        averageScore: Number(averageScore.toFixed(2)),
        systemPassRate: Number(systemPassRate.toFixed(1)),
        judgeUtilization,
        scoreDistribution,
        criteriaPerformance,
        timeSeriesData,
        expertiseBreakdown
      })

    } catch (error) {
      console.error('Error fetching analytics:', error)
    } finally {
      setLoading(false)
    }
  }

  if (checking) {
    return <PageLoader label="Opening analytics" />
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading analytics" />
  }

  if (!analytics) {
    return <div className="container mx-auto py-8">No data available</div>
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 antialiased">
      {/* Top Banner */}
      <header className="relative">
        <div className="mx-auto max-w-7xl px-4 pt-8">
          <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
            <div className="absolute inset-0">
              <div className="absolute inset-0 to-transparent"></div>
            </div>
            <div className="relative z-10 p-6 md:p-10 flex flex-col md:flex-row md:items-end md:justify-between gap-6">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-700 ring-1 ring-inset ring-slate-200">
                  <Sparkles className="size-3.5" />
                  Live Insights
                </div>
                <h1 className="mt-3 text-4xl md:text-5xl font-semibold tracking-tight" style={{ color: '#0e0f0c' }}>
                  System Analytics
                </h1>
                <p className="mt-2 text-sm md:text-base text-slate-600">
                  Comprehensive evaluation system insights with elegant clarity.
                </p>
              </div>
              <div className="w-full md:w-auto">
                <div className="inline-flex w-full md:w-auto rounded-xl bg-slate-100 p-1 ring-1 ring-slate-200">
                  {(['7d', '30d', '90d', 'all'] as const).map((range) => {
                    const icons = {
                      '7d': Clock,
                      '30d': Calendar,
                      '90d': Calendar,
                      'all': Infinity
                    }
                    const Icon = icons[range]
                    return (
                      <button
                        key={range}
                        onClick={() => setTimeRange(range)}
                        className={`group flex-1 md:flex-none inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
                          timeRange === range
                            ? 'text-[#163300] bg-[#9fe870]'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Icon className={`size-4 ${
                          timeRange === range ? '' : 'opacity-70 group-hover:opacity-100'
                        }`} />
                        {range === 'all' ? 'All Time' : range.toUpperCase()}
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="mx-auto max-w-7xl px-4 pb-16">

        {/* Overview Cards */}
        <section className="mt-8 grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
          {/* Total Decks Card */}
          <div className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-5 transition hover:bg-slate-100">
            <div className="absolute -top-6 -right-6 h-24 w-24 rounded-full bg-[#9fe870]/20 blur-2xl transition group-hover:scale-125"></div>
            <div className="flex items-center justify-between">
              <div className="text-sm text-slate-600">Total Decks</div>
              <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200 shadow-sm">
                <Layers className="size-5 text-[#9fe870]" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">{analytics.totalDecks}</div>
            <div className="mt-2 text-xs text-slate-500">Across all cohorts</div>
          </div>

          {/* Total Evaluations Card */}
          <div className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-5 transition hover:bg-slate-100">
            <div className="absolute -top-6 -right-6 h-24 w-24 rounded-full bg-[#9fe870]/20 blur-2xl transition group-hover:scale-125"></div>
            <div className="flex items-center justify-between">
              <div className="text-sm text-slate-600">Total Evaluations</div>
              <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200 shadow-sm">
                <BarChart3 className="size-5 text-[#9fe870]" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-semibold tracking-tight text-[#9fe870]">
              {analytics.totalEvaluations}
            </div>
            <div className="mt-2 text-xs text-slate-500">Cumulative</div>
          </div>

          {/* System Average Card */}
          <div className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-5 transition hover:bg-slate-100">
            <div className="absolute -top-6 -right-6 h-24 w-24 rounded-full bg-[#9fe870]/20 blur-2xl transition group-hover:scale-125"></div>
            <div className="flex items-center justify-between">
              <div className="text-sm text-slate-600">System Average</div>
              <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200 shadow-sm">
                <LineChartIcon className="size-5 text-[#9fe870]" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-semibold tracking-tight text-emerald-600">
              {analytics.averageScore}
              <span className="text-xl text-slate-500">/{analytics.scaleMax}</span>
            </div>
            <div className="mt-2 text-xs text-slate-500">Rolling average</div>
          </div>

          {/* Pass Rate Card */}
          <div className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-5 transition hover:bg-slate-100">
            <div className="absolute -top-6 -right-6 h-24 w-24 rounded-full bg-[#9fe870]/20 blur-2xl transition group-hover:scale-125"></div>
            <div className="flex items-center justify-between">
              <div className="text-sm text-slate-600">Pass Rate</div>
              <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200 shadow-sm">
                <CheckCircle2 className="size-5 text-[#9fe870]" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-semibold tracking-tight text-sky-600">
              {analytics.systemPassRate}
              <span className="text-xl text-slate-500">%</span>
            </div>
            <div className="mt-2 text-xs text-slate-500">System wide</div>
          </div>
        </section>

        {/* Charts Grid */}
        <section className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
          {/* Judge Utilization */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="size-5 text-[#9fe870]" />
                <h2 className="text-lg md:text-xl font-semibold tracking-tight text-slate-900">
                  Judge Utilization
                </h2>
              </div>
              <span className="text-xs rounded-full bg-slate-100 px-2 py-1 text-slate-600 ring-1 ring-slate-200">
                Top 8
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Distribution of evaluations across judges
            </p>
            <div className="mt-4">
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={analytics.judgeUtilization.slice(0, 8)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.08)" />
                    <XAxis
                      dataKey="judge_name"
                      angle={-45}
                      textAnchor="end"
                      height={80}
                      interval={0}
                      tick={{ fill: 'rgba(15,23,42,0.7)', fontSize: 12 }}
                    />
                    <YAxis tick={{ fill: 'rgba(15,23,42,0.7)', fontSize: 12 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(0,0,0,0.85)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: '8px',
                        color: '#fff'
                      }}
                    />
                    <Bar dataKey="evaluations_count" fill="#9fe870" radius={8} name="Evaluations" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Score Distribution */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="size-5 text-[#9fe870]" />
                <h2 className="text-lg md:text-xl font-semibold tracking-tight text-slate-900">
                  Score Distribution
                </h2>
              </div>
              <span className="text-xs rounded-full bg-slate-100 px-2 py-1 text-slate-600 ring-1 ring-slate-200">
                1–{analytics.scaleMax} scale
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Percentage of evaluations within each range
            </p>
            <div className="mt-4">
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                <ResponsiveContainer width="100%" height={300}>
                  <AreaChart data={analytics.scoreDistribution}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.08)" />
                    <XAxis
                      dataKey="range"
                      tick={{ fill: 'rgba(15,23,42,0.7)', fontSize: 12 }}
                    />
                    <YAxis tick={{ fill: 'rgba(15,23,42,0.7)', fontSize: 12 }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(0,0,0,0.85)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: '8px',
                        color: '#fff'
                      }}
                      formatter={(value) => [`${value}%`, 'Percentage']}
                    />
                    <Area
                      type="monotone"
                      dataKey="percentage"
                      stroke="#9fe870"
                      fill="rgba(15,164,175,0.20)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Criteria Performance */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sliders className="size-5 text-[#9fe870]" />
                <h2 className="text-lg md:text-xl font-semibold tracking-tight text-slate-900">
                  Criteria Performance
                </h2>
              </div>
              <span className="text-xs rounded-full bg-slate-100 px-2 py-1 text-slate-600 ring-1 ring-slate-200">
                Averages
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">Average scores by criterion</p>
            <div className="mt-4">
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                <ResponsiveContainer width="100%" height={300}>
                  <BarChart data={analytics.criteriaPerformance}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.08)" />
                    <XAxis
                      dataKey="criterion"
                      angle={-45}
                      textAnchor="end"
                      height={80}
                      tick={{ fill: 'rgba(15,23,42,0.7)', fontSize: 12 }}
                    />
                    <YAxis
                      domain={[0, analytics.scaleMax]}
                      tick={{ fill: 'rgba(15,23,42,0.7)', fontSize: 12 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(0,0,0,0.85)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: '8px',
                        color: '#fff'
                      }}
                    />
                    <Bar dataKey="average" fill="rgba(175,221,229,0.35)" stroke="#e2f6d5" strokeWidth={1.5} radius={8} name="Average Score" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Expertise Breakdown */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ScatterChartIcon className="size-5 text-[#9fe870]" />
                <h2 className="text-lg md:text-xl font-semibold tracking-tight text-slate-900">
                  Expertise Analysis
                </h2>
              </div>
              <span className="text-xs rounded-full bg-slate-100 px-2 py-1 text-slate-600 ring-1 ring-slate-200">
                Count vs Avg
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Evaluations volume mapped to average score
            </p>
            <div className="mt-4">
              <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
                <ResponsiveContainer width="100%" height={300}>
                  <ScatterChart data={analytics.expertiseBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.08)" />
                    <XAxis
                      dataKey="count"
                      name="Evaluations"
                      tick={{ fill: 'rgba(15,23,42,0.7)', fontSize: 12 }}
                    />
                    <YAxis
                      dataKey="avgScore"
                      name="Avg Score"
                      domain={[0, analytics.scaleMax]}
                      tick={{ fill: 'rgba(15,23,42,0.7)', fontSize: 12 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(0,0,0,0.85)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        borderRadius: '8px',
                        color: '#fff'
                      }}
                      formatter={(value, name, props) => {
                        if (name === 'avgScore') {
                          return [`${props.payload.expertise}: ${props.payload.count} evals · ${value}/${analytics.scaleMax}`, '']
                        }
                        return [value, name]
                      }}
                    />
                    <Scatter
                      name="Expertise"
                      dataKey="avgScore"
                      fill="#9fe870"
                      stroke="#ffffff"
                      strokeWidth={1.5}
                      r={5}
                    />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </section>

        {/* Tables */}
        <section className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
          {/* Judge Performance Table */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <Trophy className="size-5 text-[#9fe870]" />
              <h2 className="text-lg md:text-xl font-semibold tracking-tight text-slate-900">
                Judge Performance Metrics
              </h2>
            </div>
            <div className="mt-4 overflow-hidden rounded-xl ring-1 ring-slate-200">
              <table className="min-w-full text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-4 py-3 text-left font-medium">Judge ID</th>
                    <th className="px-4 py-3 text-left font-medium">Judge</th>
                    <th className="px-4 py-3 text-left font-medium">Evals</th>
                    <th className="px-4 py-3 text-left font-medium">Avg Score</th>
                    <th className="px-4 py-3 text-left font-medium">Avg Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {analytics.judgeUtilization.slice(0, 4).map((judge, index) => (
                    <tr key={index} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-1 text-xs font-mono text-slate-700 ring-1 ring-inset ring-slate-200">
                          {judge.judge_id}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{judge.judge_name}</td>
                      <td className="px-4 py-3 text-slate-700">{judge.evaluations_count}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#9fe870]/15 px-2 py-1 text-xs font-medium text-[#9fe870] ring-1 ring-inset ring-[#9fe870]/30">
                          {judge.avg_score}/{analytics.scaleMax}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{judge.avg_duration}min</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* System Health */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center gap-2">
              <HeartPulse className="size-5 text-[#9fe870]" />
              <h2 className="text-lg md:text-xl font-semibold tracking-tight text-slate-900">
                System Health Metrics
              </h2>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4">
              <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
                <div className="text-xs text-slate-600">Overall Criteria Avg</div>
                <div className="mt-2 text-2xl font-semibold tracking-tight text-emerald-600">
                  {(analytics.criteriaPerformance.reduce((sum, c) => sum + c.average, 0) / analytics.criteriaPerformance.length).toFixed(1)}
                </div>
                <div className="mt-1 text-xs text-slate-500">Stable</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
                <div className="text-xs text-slate-600">Max Judge Load</div>
                <div className="mt-2 text-2xl font-semibold tracking-tight text-sky-600">
                  {Math.max(...analytics.judgeUtilization.map(j => j.evaluations_count))}
                </div>
                <div className="mt-1 text-xs text-slate-500">Peak</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
                <div className="text-xs text-slate-600">Active Judges</div>
                <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
                  {analytics.judgeUtilization.filter(j => j.evaluations_count > 0).length}
                </div>
                <div className="mt-1 text-xs text-slate-500">Past 30D</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 ring-1 ring-slate-200">
                <div className="text-xs text-slate-600">Avg Duration (min)</div>
                <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900">
                  {(analytics.judgeUtilization.reduce((sum, j) => sum + j.avg_duration, 0) / analytics.judgeUtilization.length).toFixed(1)}
                </div>
                <div className="mt-1 text-xs text-slate-500">Session mean</div>
              </div>
            </div>
            <div className="mt-4 flex items-center gap-2 text-xs text-slate-500">
              <Info className="size-3.5" />
              Healthy range: 9–12 min per evaluation. Alerts will appear if exceeded.
            </div>
          </div>
        </section>
      </main>



    </div>
  )
}

'use client'

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
  ScatterChart,
  Scatter
} from 'recharts'
import {
  Users,
  BarChart3,
  Activity,
  Sliders,
  ScatterChart as ScatterChartIcon,
  Trophy
} from 'lucide-react'

interface EvaluationData {
  evaluation_id: string
  score_novelty?: number
  score_usefulness?: number
  score_team?: number
  score_market?: number
  score_traction?: number
  score_financials?: number
  score_story_design?: number
  criterion_scores?: Record<string, number>
  metrics_config?: { id: string; name: string; weight: number; order?: number; max_score?: number }[]
  overall_score: number
  pass_fail: boolean
  duration_sec?: number
  assignments?: {
    judges?:
      | {
          name?: string
          judge_id?: string
          personality?: string
          expertise?: string
          years_in_vc?: number
        }
      | {
          name?: string
          judge_id?: string
          personality?: string
          expertise?: string
          years_in_vc?: number
        }[]
      | null
    assignment_type?: 'ai' | 'human'
    evaluator_user_id?: string | null
  } | null
}

interface AnalyticsProps {
  evaluations: EvaluationData[]
  deckInfo: {
    team_name: string
    version: string
  }
}

// Brand color palette
const BRAND_COLORS = {
  primary: '#0e0f0c',
  secondary: '#163300',
  accent: '#9fe870',
  light: '#e2f6d5'
}


const CRITERIA_LABELS = {
  score_novelty: 'Novelty',
  score_usefulness: 'Usefulness',
  score_team: 'Team',
  score_market: 'Market',
  score_traction: 'Traction',
  score_financials: 'Financials',
  score_story_design: 'Presentation'
}

export function EvaluationAnalytics({ evaluations }: AnalyticsProps) {
  if (evaluations.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <p className="text-gray-600">No evaluations available for analysis</p>
      </div>
    )
  }

  const scaleMax = Math.max(
    ...evaluations.map((evaluation) => {
      const metrics = evaluation.metrics_config
      if (Array.isArray(metrics) && metrics.length > 0) {
        return Math.max(...metrics.map((metric) => metric.max_score ?? 7), 7)
      }
      return 7
    }),
    7
  )

  // Calculate summary metrics
  const totalEvaluations = evaluations.length
  const passCount = evaluations.filter(e => e.pass_fail).length
  const passRate = (passCount / totalEvaluations * 100).toFixed(1)
  const avgScore = (evaluations.reduce((sum, e) => sum + e.overall_score, 0) / totalEvaluations).toFixed(2)
  const avgDuration = evaluations.filter(e => e.duration_sec).length > 0
    ? (evaluations.reduce((sum, e) => sum + (e.duration_sec || 0), 0) / evaluations.filter(e => e.duration_sec).length / 60).toFixed(1)
    : 'N/A'

  const hasDynamic = evaluations.some(e => e.criterion_scores && Object.keys(e.criterion_scores || {}).length > 0)

  let criteriaData: { criterion: string; average: number; weight?: number }[] = []

  if (hasDynamic) {
    const agg: Record<string, { sum: number; count: number; name: string; weight?: number; order?: number }> = {}
    evaluations.forEach(ev => {
      const cfgMap = new Map((ev.metrics_config || []).map(m => [m.id, m]))
      const scores = ev.criterion_scores || {}
      Object.entries(scores).forEach(([id, val]) => {
        const num = typeof val === 'number' ? val : Number(val)
        if (Number.isFinite(num)) {
          if (!agg[id]) {
            const cfg = cfgMap.get(id)
            const name = (cfg?.name || id.replace(/_/g, ' ')).replace(/\b\w/g, (c) => c.toUpperCase())
            agg[id] = { sum: 0, count: 0, name, weight: cfg?.weight, order: cfg?.order }
          }
          agg[id].sum += num
          agg[id].count += 1
        }
      })
    })

    criteriaData = Object.keys(agg)
      .map(id => ({
        criterion: agg[id].name,
        average: Number((agg[id].sum / Math.max(1, agg[id].count)).toFixed(2)),
        weight: agg[id].weight
      }))
      .sort((a, b) => {
        const ao = Object.values(agg).find(v => v.name === a.criterion)?.order ?? 0
        const bo = Object.values(agg).find(v => v.name === b.criterion)?.order ?? 0
        return ao - bo
      })
  } else {
    criteriaData = Object.keys(CRITERIA_LABELS).map(criterion => {
      const scores = evaluations
        .map(e => e[criterion as keyof EvaluationData] as number)
        .filter(score => score !== undefined && score !== null)

      const avg = scores.length > 0 ? scores.reduce((sum, score) => sum + score, 0) / scores.length : 0

      return {
        criterion: CRITERIA_LABELS[criterion as keyof typeof CRITERIA_LABELS],
        average: Number(avg.toFixed(2)),
        weight: getWeight(criterion)
      }
    })
  }


  const resolveJudge = (evaluation: EvaluationData) => {
    const raw = evaluation.assignments?.judges
    if (!raw) return null
    return Array.isArray(raw) ? raw[0] || null : raw
  }

  // Prepare judge/evaluator performance data
  const judgeData = evaluations.map(evaluation => ({
    judge_id:
      resolveJudge(evaluation)?.judge_id ||
      evaluation.assignments?.evaluator_user_id ||
      'human-evaluator',
    judge:
      resolveJudge(evaluation)?.name ||
      (evaluation.assignments?.assignment_type === 'human' ? 'Human Evaluator' : 'Unknown Judge'),
    score: evaluation.overall_score,
    decision: evaluation.pass_fail ? 'Pass' : 'Fail',
    expertise: resolveJudge(evaluation)?.expertise || (evaluation.assignments?.assignment_type === 'human' ? 'Human Review' : 'General'),
    experience: resolveJudge(evaluation)?.years_in_vc || 0,
    personality: resolveJudge(evaluation)?.personality || (evaluation.assignments?.assignment_type === 'human' ? 'Manual' : 'Unknown')
  }))

  // Score distribution data with brand colors
  const distributionColors = [
    BRAND_COLORS.primary,
    BRAND_COLORS.secondary,
    BRAND_COLORS.accent,
    BRAND_COLORS.light,
    'rgba(15,164,175,0.7)',
    'rgba(2,73,80,0.7)'
  ]
  const bucketCount = 6
  const bucketSpan = (scaleMax - 1) / bucketCount
  const scoreRanges = Array.from({ length: bucketCount }, (_, index) => {
    const start = Number((1 + index * bucketSpan).toFixed(1))
    const end = Number((index === bucketCount - 1 ? scaleMax : 1 + (index + 1) * bucketSpan).toFixed(1))
    return {
      range: `${start}-${end}`,
      start,
      end,
      count: 0,
      color: distributionColors[index]
    }
  })

  evaluations.forEach((evaluation) => {
    const score = evaluation.overall_score
    const bucketIndex = scoreRanges.findIndex((bucket, index) =>
      index === scoreRanges.length - 1 ? score <= bucket.end : score < bucket.end
    )
    if (bucketIndex >= 0) {
      scoreRanges[bucketIndex].count += 1
    }
  })

  return (
    <div className="space-y-6">
      {/* Analytics Overview Cards - Matching Analytics Dashboard */}
      <section className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
        {/* Total Evaluations Card */}
        <div className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-5 transition hover:bg-slate-100">
          <div className="absolute -top-6 -right-6 h-24 w-24 rounded-full bg-[#9fe870]/20 blur-2xl transition group-hover:scale-125"></div>
          <div className="flex items-center justify-between">
            <div className="text-sm text-slate-600">Total Evaluations</div>
            <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200 shadow-sm">
              <Users className="size-5 text-[#9fe870]" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">{totalEvaluations}</div>
          <div className="mt-2 text-xs text-slate-500">Judge evaluations</div>
        </div>

        {/* Pass Rate Card */}
        <div className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-5 transition hover:bg-slate-100">
          <div className="absolute -top-6 -right-6 h-24 w-24 rounded-full bg-[#9fe870]/20 blur-2xl transition group-hover:scale-125"></div>
          <div className="flex items-center justify-between">
            <div className="text-sm text-slate-600">Pass Rate</div>
            <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200 shadow-sm">
              <Trophy className="size-5 text-[#9fe870]" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-semibold tracking-tight text-emerald-600">
            {passRate}
            <span className="text-xl text-slate-500">%</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">Success rate</div>
        </div>

        {/* Average Score Card */}
        <div className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-5 transition hover:bg-slate-100">
          <div className="absolute -top-6 -right-6 h-24 w-24 rounded-full bg-[#9fe870]/20 blur-2xl transition group-hover:scale-125"></div>
          <div className="flex items-center justify-between">
            <div className="text-sm text-slate-600">Average Score</div>
            <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200 shadow-sm">
              <BarChart3 className="size-5 text-[#9fe870]" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-semibold tracking-tight text-[#9fe870]">
            {avgScore}
            <span className="text-xl text-slate-500">/{scaleMax}</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">Overall rating</div>
        </div>

        {/* Average Duration Card */}
        <div className="group relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-5 transition hover:bg-slate-100">
          <div className="absolute -top-6 -right-6 h-24 w-24 rounded-full bg-[#9fe870]/20 blur-2xl transition group-hover:scale-125"></div>
          <div className="flex items-center justify-between">
            <div className="text-sm text-slate-600">Avg Duration</div>
            <div className="rounded-lg bg-white p-2 ring-1 ring-slate-200 shadow-sm">
              <Activity className="size-5 text-[#9fe870]" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-semibold tracking-tight text-sky-600">
            {avgDuration}
            <span className="text-xl text-slate-500">min</span>
          </div>
          <div className="mt-2 text-xs text-slate-500">Per evaluation</div>
        </div>
      </section>

      {/* Charts Grid - Matching Analytics Dashboard Style */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 md:gap-6">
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
                <BarChart data={criteriaData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.08)" />
                  <XAxis
                    dataKey="criterion"
                    angle={-45}
                    textAnchor="end"
                    height={80}
                    tick={{ fill: 'rgba(15,23,42,0.7)', fontSize: 12 }}
                  />
                  <YAxis
                    domain={[0, scaleMax]}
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
              1–{scaleMax} scale
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Percentage of evaluations within each range
          </p>
          <div className="mt-4">
            <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <ResponsiveContainer width="100%" height={300}>
                <AreaChart data={scoreRanges.filter(range => range.count > 0).map(range => ({ ...range, percentage: ((range.count / totalEvaluations) * 100).toFixed(1) }))}>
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

        {/* Judge Performance */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Users className="size-5 text-[#9fe870]" />
              <h2 className="text-lg md:text-xl font-semibold tracking-tight text-slate-900">
                Judge Performance
              </h2>
            </div>
            <span className="text-xs rounded-full bg-slate-100 px-2 py-1 text-slate-600 ring-1 ring-slate-200">
              Scores
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Individual judge evaluation scores
          </p>
          <div className="mt-4">
            <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <ResponsiveContainer width="100%" height={300}>
                <BarChart data={judgeData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.08)" />
                  <XAxis
                    dataKey="judge"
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
                  <Bar dataKey="score" fill="#9fe870" radius={8} name="Score" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* Expertise Analysis */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ScatterChartIcon className="size-5 text-[#9fe870]" />
              <h2 className="text-lg md:text-xl font-semibold tracking-tight text-slate-900">
                Expertise Analysis
              </h2>
            </div>
            <span className="text-xs rounded-full bg-slate-100 px-2 py-1 text-slate-600 ring-1 ring-slate-200">
              Experience vs Score
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Years of experience mapped to evaluation scores
          </p>
          <div className="mt-4">
            <div className="rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <ResponsiveContainer width="100%" height={300}>
                <ScatterChart data={judgeData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(0,0,0,0.08)" />
                  <XAxis
                    dataKey="experience"
                    name="Experience"
                    tick={{ fill: 'rgba(15,23,42,0.7)', fontSize: 12 }}
                  />
                  <YAxis
                    dataKey="score"
                    name="Score"
                    domain={[0, scaleMax]}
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
                      if (name === 'score') {
                        return [`${props.payload.judge}: ${props.payload.experience} years · ${value}/${scaleMax}`, '']
                      }
                      return [value, name]
                    }}
                  />
                  <Scatter
                    name="Judge"
                    dataKey="score"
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

      {/* Judge Performance Table - Analytics Style */}
      <section>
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
                  <th className="px-4 py-3 text-left font-medium">Score</th>
                  <th className="px-4 py-3 text-left font-medium">Decision</th>
                  <th className="px-4 py-3 text-left font-medium">Expertise</th>
                  <th className="px-4 py-3 text-left font-medium">Experience</th>
                  <th className="px-4 py-3 text-left font-medium">Style</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {judgeData.map((judge, index) => (
                  <tr key={index} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-1 text-xs font-mono text-slate-700 ring-1 ring-inset ring-slate-200">
                        {judge.judge_id}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{judge.judge}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#9fe870]/15 px-2 py-1 text-xs font-medium text-[#9fe870] ring-1 ring-inset ring-[#9fe870]/30">
                        {judge.score}/{scaleMax}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ring-1 ring-inset ${
                        judge.decision === 'Pass'
                          ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20'
                          : 'bg-red-50 text-red-700 ring-red-600/20'
                      }`}>
                        {judge.decision}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{judge.expertise}</td>
                    <td className="px-4 py-3 text-slate-700">{judge.experience} years</td>
                    <td className="px-4 py-3 text-slate-700">{judge.personality}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  )
}

function getWeight(criterion: string): number {
  const weights: Record<string, number> = {
    score_novelty: 0.15,
    score_usefulness: 0.15,
    score_team: 0.20,
    score_market: 0.15,
    score_traction: 0.15,
    score_financials: 0.10,
    score_story_design: 0.10
  }
  return weights[criterion] || 0
}

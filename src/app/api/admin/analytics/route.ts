import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership, getAdminCohortIds } from '@/lib/workspace/cohort-utils'

type ReportRow = {
  report_id: string
  deck_id: string
  average_score: number
  pass_rate: number
  decision: string
  created_at: string
}

type ReviewerRow = {
  reviewer_evaluation_id: string
  report_id: string
  judge_id?: string | null
  custom_judge_id?: string | null
  overall_score: number
  criterion_scores?: Record<string, number> | null
  judge_snapshot?: { name?: string } | null
  created_at: string
}

type LegacyEvaluationRow = {
  evaluation_id: string
  overall_score: number
  evaluation_source?: 'ai' | 'human' | string | null
  criterion_scores?: Record<string, number> | null
  created_at: string
}

type DeckMetaRow = {
  deck_id: string
  teams?: { team_name?: string | null } | Array<{ team_name?: string | null }> | null
}

function asSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

function average(values: number[]) {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function stdDev(values: number[]) {
  const mean = average(values)
  if (mean === null || values.length < 2) return null
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length
  return Math.sqrt(variance)
}

function round(value: number | null, digits = 2) {
  return value === null ? null : Number(value.toFixed(digits))
}

function titleize(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase())
}

function emptyAnalyticsResponse(extra: Record<string, unknown> = {}) {
  return NextResponse.json({
    totalDecks: 0,
    totalJobs: 0,
    totalAssignments: 0,
    entrepreneurCount: 0,
    evaluatorCount: 0,
    totalReports: 0,
    averageScore: null,
    scoreStdDev: null,
    passRate: null,
    recommendedRate: null,
    scoreScaleMax: 5,
    scoreTrend: [],
    scoreDistribution: [],
    criteriaPerformance: [],
    decisionBreakdown: [],
    evaluatorComparison: [],
    recentReports: [],
    recentActivity: [],
    ...extra,
  })
}

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response
  const db = auth.supabase

  try {
  // Determine cohort scope
  const searchParams = new URL(request.url).searchParams
  let cohortIds: string[] | null = null
  const cohortId = searchParams.get('cohort_id')
  const compact = searchParams.get('compact') === '1' || searchParams.get('compact') === 'true'
  if (auth.role !== 'super_admin') {
    if (cohortId) {
      const owned = await assertCohortOwnership(cohortId, auth.user.id, auth.supabase)
      if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      cohortIds = [cohortId]
    } else {
      cohortIds = await getAdminCohortIds(auth.user.id, auth.role, auth.supabase)
    }
    if (!cohortIds?.length) {
      return emptyAnalyticsResponse()
    }
  } else {
    // super_admin: optional query param
    cohortIds = cohortId ? [cohortId] : null
  }

  // ── Counts ─────────────────────────────────────────────────────────────────
  let decksQuery = auth.supabase.from('decks').select('*', { count: 'exact', head: true })
  let jobsQuery = auth.supabase.from('evaluation_jobs').select('*', { count: 'exact', head: true })
  let assignmentsQuery = auth.supabase.from('assignments').select('*', { count: 'exact', head: true })

  if (cohortIds?.length) {
    decksQuery = decksQuery.in('cohort_id', cohortIds)
    jobsQuery = jobsQuery.in('cohort_id', cohortIds)
    assignmentsQuery = assignmentsQuery.in('cohort_id', cohortIds)
  }

  const [{ count: totalDecks }, { count: totalJobs }, { count: totalAssignments }] = await Promise.all([
    decksQuery,
    jobsQuery,
    assignmentsQuery,
  ])

  // ── Member counts ───────────────────────────────────────────────────────────
  let entrepreneurCount = 0
  let evaluatorCount = 0

  if (cohortIds?.length) {
    const [{ count: ec }, { count: ev }] = await Promise.all([
      auth.supabase
        .from('cohort_members')
        .select('*', { count: 'exact', head: true })
        .in('cohort_id', cohortIds)
        .eq('role', 'entrepreneur'),
      auth.supabase
        .from('cohort_members')
        .select('*', { count: 'exact', head: true })
        .in('cohort_id', cohortIds)
        .eq('role', 'evaluator'),
    ])
    entrepreneurCount = ec ?? 0
    evaluatorCount = ev ?? 0
  }

  // ── Score averages from evaluation_reports ──────────────────────────────────
  let scopedDeckIds: string[] | null = null
  let reportsQuery = auth.supabase
    .from('evaluation_reports')
    .select('report_id, deck_id, average_score, pass_rate, decision, created_at')

  if (cohortIds?.length) {
    // Join through decks to scope by cohort
    const { data: cohortDeckIds } = await auth.supabase
      .from('decks')
      .select('deck_id')
      .in('cohort_id', cohortIds)

    scopedDeckIds = (cohortDeckIds ?? []).map((d: { deck_id: string }) => d.deck_id)
    if (scopedDeckIds.length > 0) {
      reportsQuery = reportsQuery.in('deck_id', scopedDeckIds)
    } else {
      // No decks in cohort — return zeroes
      return emptyAnalyticsResponse({
        totalDecks: totalDecks ?? 0,
        totalJobs: totalJobs ?? 0,
        totalAssignments: totalAssignments ?? 0,
        entrepreneurCount,
        evaluatorCount,
      })
    }
  }

  const { data: reports } = await reportsQuery.order('created_at', { ascending: false }).limit(200)
  const safeReports = (reports ?? []) as ReportRow[]
  const reportScores = safeReports
    .map((report) => Number(report.average_score))
    .filter((score) => Number.isFinite(score))
  const reportIds = safeReports.map((report) => report.report_id)

  async function loadRecentActivity() {
    let recentQuery = db
      .from('decks')
      .select('deck_id, version, status, created_at, teams(team_name)')
      .eq('status', 'completed')
      .order('created_at', { ascending: false })
      .limit(5)

    if (cohortIds?.length) {
      recentQuery = recentQuery.in('cohort_id', cohortIds)
    }

    const { data: recentDecks } = await recentQuery

    return (recentDecks ?? []).map((d: {
      deck_id: string
      version: string
      status: string
      created_at: string
      teams: { team_name: string } | { team_name: string }[] | null
    }) => {
      const t = d.teams
      const teamName = Array.isArray(t) ? (t[0]?.team_name ?? 'Unknown') : (t?.team_name ?? 'Unknown')
      return {
        deck_id: d.deck_id,
        team_name: teamName,
        version: d.version,
        status: d.status,
        created_at: d.created_at,
      }
    })
  }

  const avgScore = average(reportScores)

  const recommendedRate =
    safeReports.length > 0
      ? (safeReports.filter((r: { decision: string }) => r.decision === 'recommended').length / safeReports.length) * 100
      : null

  const passRate =
    safeReports.length > 0
      ? (safeReports.filter((r) => Number(r.pass_rate) >= 0.5).length / safeReports.length) * 100
      : null

  if (compact) {
    return NextResponse.json({
      totalDecks: totalDecks ?? 0,
      totalJobs: totalJobs ?? 0,
      totalAssignments: totalAssignments ?? 0,
      entrepreneurCount,
      evaluatorCount,
      totalReports: safeReports.length,
      averageScore: round(avgScore),
      scoreStdDev: null,
      passRate: round(passRate, 1),
      recommendedRate: round(recommendedRate, 1),
      scoreScaleMax: 5,
      scoreTrend: [],
      scoreDistribution: [],
      criteriaPerformance: [],
      decisionBreakdown: [],
      evaluatorComparison: [],
      recentReports: [],
      recentActivity: await loadRecentActivity(),
    })
  }

  let reviewerRows: ReviewerRow[] = []
  if (reportIds.length > 0) {
    const { data: reviewers } = await auth.supabase
      .from('reviewer_evaluations')
      .select('reviewer_evaluation_id, report_id, judge_id, custom_judge_id, overall_score, criterion_scores, judge_snapshot, created_at')
      .in('report_id', reportIds)
      .order('created_at', { ascending: false })

    reviewerRows = (reviewers ?? []) as ReviewerRow[]
  }

  const deckIdsForLegacy = scopedDeckIds ?? Array.from(new Set(safeReports.map((report) => report.deck_id)))
  let legacyRows: LegacyEvaluationRow[] = []
  if (deckIdsForLegacy.length > 0) {
    const { data: legacyEvaluations } = await auth.supabase
      .from('evaluations')
      .select(`
        evaluation_id,
        overall_score,
        evaluation_source,
        criterion_scores,
        created_at,
        assignments!inner (
          deck_id
        )
      `)
      .in('assignments.deck_id', deckIdsForLegacy)
      .order('created_at', { ascending: false })
      .limit(1000)

    legacyRows = (legacyEvaluations ?? []) as LegacyEvaluationRow[]
  }

  const deckMetaIds = Array.from(new Set([...safeReports.map((report) => report.deck_id), ...deckIdsForLegacy]))
  const deckNameById = new Map<string, string | null>()
  if (deckMetaIds.length > 0) {
    const { data: deckMetaRows } = await auth.supabase
      .from('decks')
      .select('deck_id, teams(team_name)')
      .in('deck_id', deckMetaIds)

    for (const row of ((deckMetaRows ?? []) as DeckMetaRow[])) {
      const team = asSingle(row.teams)
      deckNameById.set(row.deck_id, team?.team_name ?? null)
    }
  }

  const scoreDeviation = stdDev(reportScores)

  const maxObservedScore = Math.max(5, ...reportScores)
  const scoreScaleMax = maxObservedScore > 5 ? 10 : 5

  const trendMap: Record<string, { total: number; count: number }> = {}
  safeReports.forEach((report) => {
    const day = report.created_at.slice(0, 10)
    if (!trendMap[day]) trendMap[day] = { total: 0, count: 0 }
    trendMap[day].total += Number(report.average_score || 0)
    trendMap[day].count += 1
  })
  const scoreTrend = Object.entries(trendMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-14)
    .map(([date, stats]) => ({
      date: date.slice(5),
      avgScore: round(stats.total / stats.count),
      reports: stats.count,
    }))

  const bucketCount = scoreScaleMax === 5 ? 5 : 6
  const bucketSpan = scoreScaleMax / bucketCount
  const scoreDistribution = Array.from({ length: bucketCount }, (_, index) => {
    const start = Number((index * bucketSpan).toFixed(1))
    const end = Number(((index + 1) * bucketSpan).toFixed(1))
    const lowerLabel = index === 0 ? 0 : start
    return {
      range: `${lowerLabel}-${end}`,
      count: 0,
    }
  })

  reportScores.forEach((score) => {
    const rawIndex = Math.floor(score / bucketSpan)
    const index = Math.min(scoreDistribution.length - 1, Math.max(0, rawIndex))
    scoreDistribution[index].count += 1
  })

  const criteriaMap: Record<string, number[]> = {}
  const collectCriteria = (scores?: Record<string, number> | null) => {
    if (!scores || typeof scores !== 'object') return
    Object.entries(scores).forEach(([criterion, value]) => {
      const score = Number(value)
      if (!Number.isFinite(score)) return
      if (!criteriaMap[criterion]) criteriaMap[criterion] = []
      criteriaMap[criterion].push(score)
    })
  }
  reviewerRows.forEach((reviewer) => {
    collectCriteria(reviewer.criterion_scores)
  })
  legacyRows.forEach((evaluation) => {
    collectCriteria(evaluation.criterion_scores)
  })
  const criteriaPerformance = Object.entries(criteriaMap)
    .map(([criterion, scores]) => ({
      criterion,
      label: titleize(criterion),
      average: round(average(scores)),
      stdDev: round(stdDev(scores)),
      count: scores.length,
    }))
    .sort((a, b) => Number(b.average ?? 0) - Number(a.average ?? 0))

  const decisionColors: Record<string, string> = {
    recommended: '#9fe870',
    partial: '#ffd11a',
    not_recommended: '#ffc091',
  }
  const decisionCounts: Record<string, number> = {}
  safeReports.forEach((report) => {
    decisionCounts[report.decision] = (decisionCounts[report.decision] ?? 0) + 1
  })
  const decisionBreakdown = Object.entries(decisionCounts).map(([decision, count]) => ({
    decision,
    label: titleize(decision),
    count,
    color: decisionColors[decision] ?? '#e8ebe6',
  }))

  const evaluatorMap: Record<string, { label: string; scores: number[] }> = {
    human: { label: 'Human evaluators', scores: [] },
    ai: { label: 'AI evaluations', scores: [] },
    custom_ai: { label: 'Custom AI judges', scores: [] },
  }
  reviewerRows.forEach((reviewer) => {
    const score = Number(reviewer.overall_score)
    if (!Number.isFinite(score)) return
    const key = reviewer.custom_judge_id ? 'custom_ai' : 'ai'
    evaluatorMap[key].scores.push(score)
  })
  legacyRows.forEach((evaluation) => {
    const score = Number(evaluation.overall_score)
    if (!Number.isFinite(score)) return
    const key = evaluation.evaluation_source === 'human' ? 'human' : 'ai'
    evaluatorMap[key].scores.push(score)
  })
  const evaluatorComparison = Object.entries(evaluatorMap)
    .map(([key, stats]) => ({
      key,
      label: stats.label,
      evaluations: stats.scores.length,
      average: round(average(stats.scores)),
      stdDev: round(stdDev(stats.scores)),
    }))
    .filter((item) => item.evaluations > 0)

  const recentReports = safeReports.slice(0, 8).map((report) => ({
    report_id: report.report_id,
    deck_id: report.deck_id,
    team_name: deckNameById.get(report.deck_id) ?? null,
    average_score: round(Number(report.average_score)),
    pass_rate: round(Number(report.pass_rate) * 100, 1),
    decision: report.decision,
    created_at: report.created_at,
  }))

  const recentActivity = await loadRecentActivity()

  return NextResponse.json({
    totalDecks: totalDecks ?? 0,
    totalJobs: totalJobs ?? 0,
    totalAssignments: totalAssignments ?? 0,
    entrepreneurCount,
    evaluatorCount,
    totalReports: safeReports.length,
    averageScore: round(avgScore),
    scoreStdDev: round(scoreDeviation),
    passRate: round(passRate, 1),
    recommendedRate: round(recommendedRate, 1),
    scoreScaleMax,
    scoreTrend,
    scoreDistribution,
    criteriaPerformance,
    decisionBreakdown,
    evaluatorComparison,
    recentReports,
    recentActivity,
  })
  } catch (error) {
    console.error('Failed to load admin analytics', error)
    return emptyAnalyticsResponse()
  }
}

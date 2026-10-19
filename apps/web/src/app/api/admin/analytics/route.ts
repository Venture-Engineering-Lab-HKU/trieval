import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership, getAdminCohortIds } from '@/lib/workspace/cohort-utils'
import { readAnalyticsPages } from '@/lib/workspace/analytics/read-pages'
import { commonScoreMax, storedScoreMax } from '@/lib/evaluation/reports/score-scale'
import { isJudgeOwnedEvaluationJob } from '@/lib/evaluation/reports/report-contract'

type ReportRow = {
  evaluation_jobs?: unknown
  score_max?: number | null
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

function checkedCount(result: { error: unknown; count: number | null }) {
  if (result.error || result.count === null || !Number.isSafeInteger(result.count) || result.count < 0) {
    throw new Error('Analytics counts unavailable')
  }
  return result.count
}

function checkedRows<T>(result: { error: unknown; data: T[] | null }): T[] {
  if (result.error || (result.data !== null && !Array.isArray(result.data))) throw new Error('Analytics rows unavailable')
  return result.data ?? []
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
    scoreScaleMax: null,
    scoreTrend: [],
    scoreDistribution: [],
    criteriaPerformance: [],
    decisionBreakdown: [],
    evaluatorComparison: [],
    recentReports: [],
    recentActivity: [],
    coverage: { reportLimit: 200, reportsReturned: 0, reportsAvailable: 0, reportsSampled: false,
      legacyLimit: 1000, legacyReturned: 0, legacyAvailable: 0, legacySampled: false,
      reviewerRows: 0, reviewerDetailsIncluded: true, scoresNormalized: false, snapshot: 'independent_reads' },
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

  // ── Member counts ───────────────────────────────────────────────────────────
  const memberQueries = cohortIds?.length ? [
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
    ] : []
  // Independent count requests share one wave; ownership is resolved first.
  const [totalDecks, totalJobs, totalAssignments, ec, ev] = (await Promise.all([
    decksQuery, jobsQuery, assignmentsQuery, ...memberQueries,
  ])).map(checkedCount)
  const entrepreneurCount = ec ?? 0
  const evaluatorCount = ev ?? 0

  // ── Score averages from evaluation_reports ──────────────────────────────────
  let reportsQuery = cohortIds?.length
    ? auth.supabase.from('evaluation_reports').select('report_id, deck_id, average_score, pass_rate, decision, created_at, evaluation_jobs!inner(status, model_snapshot), decks!inner(cohort_id)', { count: 'exact' })
    : auth.supabase.from('evaluation_reports').select('report_id, deck_id, average_score, pass_rate, decision, created_at, evaluation_jobs!inner(status, model_snapshot)', { count: 'exact' })
  reportsQuery = reportsQuery.eq('evaluation_jobs.status', 'completed')

  if (cohortIds?.length) {
    // The FK filter avoids an unpaged, row-capped ID lookup and large URL lists.
    reportsQuery = reportsQuery.in('decks.cohort_id', cohortIds)
    if (totalDecks === 0) {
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

  const reportsResult = await reportsQuery.order('created_at', { ascending: false }).order('report_id', { ascending: false }).limit(200)
  const reportsAvailable = checkedCount(reportsResult)
  const reports = checkedRows(reportsResult)
  const allReports = (reports as ReportRow[]).map(report => ({ ...report, score_max: storedScoreMax(report.evaluation_jobs) }))
  if (allReports.length !== Math.min(200, reportsAvailable)) throw new Error('Analytics report coverage unavailable')
  const safeReports = allReports.filter((report) => !isJudgeOwnedEvaluationJob(report.evaluation_jobs))
  const scoreScaleMax = commonScoreMax(safeReports)
  const reportScores = (scoreScaleMax === null ? [] : safeReports)
    .map((report) => Number(report.average_score))
    .filter((score) => Number.isFinite(score))
  const reportIds = safeReports.map((report) => report.report_id)
  const coverage = { reportLimit: 200, reportsReturned: allReports.length, reportsAvailable,
    reportsSampled: reportsAvailable > allReports.length, legacyLimit: 1000,
    legacyReturned: 0, legacyAvailable: 0, legacySampled: false, reviewerRows: 0,
    reviewerDetailsIncluded: !compact, scoresNormalized: false, scoreScaleMax,
    scoreAggregatesWithheld: allReports.length > safeReports.length || (safeReports.length > 0 && scoreScaleMax === null),
    judgeOwnedReportsExcluded: allReports.length - safeReports.length,
    snapshot: 'independent_reads' }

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

    const recentDecks = checkedRows(await recentQuery)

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
      totalReports: allReports.length,
      averageScore: round(avgScore),
      scoreStdDev: null,
      passRate: round(passRate, 1),
      recommendedRate: round(recommendedRate, 1),
      scoreScaleMax,
      scoreTrend: [],
      scoreDistribution: [],
      criteriaPerformance: [],
      decisionBreakdown: [],
      evaluatorComparison: [],
      recentReports: [],
      recentActivity: await loadRecentActivity(),
      coverage,
    })
  }

  const deckIdsForLegacy = Array.from(new Set(safeReports.map((report) => report.deck_id)))
  const deckMetaIds = deckIdsForLegacy
  let legacyQuery = cohortIds?.length
    ? auth.supabase.from('evaluations').select('evaluation_id, overall_score, evaluation_source, criterion_scores, created_at, assignments!inner(deck_id, decks!inner(cohort_id))', { count: 'exact' })
    : auth.supabase.from('evaluations').select('evaluation_id, overall_score, evaluation_source, criterion_scores, created_at, assignments!inner(deck_id)', { count: 'exact' })
  legacyQuery = legacyQuery.order('created_at', { ascending: false }).order('evaluation_id', { ascending: false }).limit(1000)
  legacyQuery = cohortIds?.length ? legacyQuery.in('assignments.decks.cohort_id', cohortIds) : legacyQuery.in('assignments.deck_id', deckIdsForLegacy)
  const reviewerQuery = auth.supabase.from('reviewer_evaluations')
    .select('reviewer_evaluation_id, report_id, judge_id, custom_judge_id, overall_score, criterion_scores, judge_snapshot, created_at', { count: 'exact' })
    .in('report_id', reportIds).order('created_at', { ascending: false }).order('reviewer_evaluation_id', { ascending: false })
  // All four sources depend on scope/report IDs, not on each other's results.
  // Keep the same filters, sample caps and required-read failure contract.
  const [reviewerRows, legacyRows, deckMetaRows, recentActivity] = await Promise.all([
    reportIds.length ? readAnalyticsPages<ReviewerRow>((from, to) => reviewerQuery.range(from, to),
      row => !!row && typeof row === 'object' && typeof (row as ReviewerRow).reviewer_evaluation_id === 'string', 'reviewer_evaluation_id') : Promise.resolve([]),
    cohortIds?.length || deckIdsForLegacy.length ? Promise.resolve(legacyQuery).then(result => {
      coverage.legacyAvailable = checkedCount(result)
      const rows = checkedRows<LegacyEvaluationRow>(result)
      if (rows.length !== Math.min(1000, coverage.legacyAvailable)) throw new Error('Analytics legacy coverage unavailable')
      coverage.legacyReturned = rows.length
      coverage.legacySampled = coverage.legacyAvailable > rows.length
      return rows
    }) : Promise.resolve([]),
    deckMetaIds.length ? Promise.resolve(auth.supabase
      .from('decks')
      .select('deck_id, teams(team_name)')
      .in('deck_id', deckMetaIds)).then(checkedRows<DeckMetaRow>) : Promise.resolve([]),
    loadRecentActivity(),
  ])
  coverage.reviewerRows = reviewerRows.length
  const deckNameById = new Map<string, string | null>()
  for (const row of deckMetaRows) {
    const team = asSingle(row.teams)
    deckNameById.set(row.deck_id, team?.team_name ?? null)
  }

  const scoreDeviation = stdDev(reportScores)

  const trendMap: Record<string, { total: number; count: number }> = Object.create(null)
  ;(scoreScaleMax === null ? [] : safeReports).forEach((report) => {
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
  const bucketSpan = (scoreScaleMax ?? 1) / bucketCount
  const scoreDistribution = Array.from({ length: scoreScaleMax === null ? 0 : bucketCount }, (_, index) => {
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

  const criteriaMap: Record<string, number[]> = Object.create(null)
  const collectCriteria = (scores?: Record<string, number> | null) => {
    if (!scores || typeof scores !== 'object') return
    Object.entries(scores).forEach(([criterion, value]) => {
      const score = Number(value)
      if (!Number.isFinite(score)) return
      if (!criteriaMap[criterion]) criteriaMap[criterion] = []
      criteriaMap[criterion].push(score)
    })
  }
  const reportScaleById = new Map(safeReports.map(report => [report.report_id, report.score_max]))
  const reviewerScale = commonScoreMax(reviewerRows.map(row => ({ ...row, score_max: reportScaleById.get(row.report_id) })))
  // Legacy rows do not persist compatible scale provenance. Do not blend them
  // with agent rubric scores or infer a scale from observed values.
  if (legacyRows.length === 0 && reviewerScale !== null) reviewerRows.forEach(reviewer => collectCriteria(reviewer.criterion_scores))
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
    partial: '#e8ebe6',
    not_recommended: '#f4c7c7',
  }
  const decisionCounts: Record<string, number> = Object.create(null)
  safeReports.forEach((report) => {
    decisionCounts[report.decision] = (decisionCounts[report.decision] ?? 0) + 1
  })
  const decisionBreakdown = Object.entries(decisionCounts).map(([decision, count]) => ({
    decision,
    label: titleize(decision),
    count,
    color: Object.hasOwn(decisionColors, decision) ? decisionColors[decision] : '#e8ebe6',
  }))

  const evaluatorMap: Record<string, { label: string; scores: number[]; incomparable: boolean; scale: number | null }> = {
    human: { label: 'Human evaluators', scores: [], incomparable: false, scale: null },
    ai: { label: 'AI evaluations', scores: [], incomparable: false, scale: null },
    custom_ai: { label: 'Custom AI judges', scores: [], incomparable: false, scale: null },
  }
  reviewerRows.forEach((reviewer) => {
    const score = Number(reviewer.overall_score)
    if (!Number.isFinite(score)) return
    const key = reviewer.custom_judge_id ? 'custom_ai' : 'ai'
    const maximum = reportScaleById.get(reviewer.report_id) ?? null
    if (maximum === null || score < 0 || score > maximum || (evaluatorMap[key].scale !== null && evaluatorMap[key].scale !== maximum)) evaluatorMap[key].incomparable = true
    evaluatorMap[key].scale = maximum
    evaluatorMap[key].scores.push(score)
  })
  legacyRows.forEach((evaluation) => {
    const score = Number(evaluation.overall_score)
    if (!Number.isFinite(score)) return
    const key = evaluation.evaluation_source === 'human' ? 'human' : 'ai'
    evaluatorMap[key].incomparable = true
    evaluatorMap[key].scores.push(score)
  })
  const evaluatorComparison = Object.entries(evaluatorMap)
    .map(([key, stats]) => ({
      key,
      label: stats.label,
      evaluations: stats.scores.length,
      average: stats.incomparable ? null : round(average(stats.scores)),
      stdDev: stats.incomparable ? null : round(stdDev(stats.scores)),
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

  return NextResponse.json({
    totalDecks: totalDecks ?? 0,
    totalJobs: totalJobs ?? 0,
    totalAssignments: totalAssignments ?? 0,
    entrepreneurCount,
    evaluatorCount,
    totalReports: allReports.length,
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
    coverage,
  })
  } catch (error) {
    console.error('Failed to load admin analytics', error)
    return NextResponse.json({ error: 'Analytics unavailable. Please retry.' }, { status: 503 })
  }
}

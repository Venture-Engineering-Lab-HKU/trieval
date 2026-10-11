import type { PlatformAnalyticsData, PlatformAnalyticsInput } from './platform-analytics-contracts'
import { commonScoreMax } from '@/lib/evaluation/reports/score-scale'

export function formatScore(val: number | null | undefined) {
  return val === null || val === undefined ? '—' : val.toFixed(1)
}

export function decisionLabel(d: string) {
  if (d === 'recommended') return 'Recommended'
  if (d === 'partial') return 'Partial'
  if (d === 'not_recommended') return 'Not recommended'
  return `Unknown (${d})`
}

export function decisionColor(d: string) {
  if (d === 'recommended') return 'var(--success)'
  if (d === 'partial') return 'var(--warning)'
  return 'var(--destructive)'
}

// Raw scores are never normalized. Incomparable/unproven scales suppress score
// aggregates, while counts, decisions and per-report raw scores remain visible.
export function projectPlatformAnalytics(input: PlatformAnalyticsInput): PlatformAnalyticsData {
  const { totalDecks, totalJobs, totalReports } = input
  const safeReports = input.reports
  const safeReviewers = input.reviewerEvals
  const safeJobs = input.jobs
  const scoreScaleMax = commonScoreMax(safeReports)
  const reviewerScaleMax = commonScoreMax(safeReviewers)

  // ── aggregate metrics ─────────────────────────────────────────────
  const avgScore = scoreScaleMax !== null
    ? safeReports.reduce((s, r) => s + r.average_score, 0) / safeReports.length
    : null
  const passRate = safeReports.length
    ? (safeReports.filter((r) => r.pass_rate >= 0.5).length / safeReports.length) * 100
    : null
  const recommendedRate = safeReports.length
    ? (safeReports.filter((r) => r.decision === 'recommended').length / safeReports.length) * 100
    : null

  // ── score trend ───────────────────────────────────────────────────
  const trendMap: Record<string, { total: number; count: number }> = Object.create(null)
  ;(scoreScaleMax === null ? [] : safeReports).forEach((r) => {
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
  const decisionCounts: Record<string, number> = Object.create(null)
  safeReports.forEach((r) => {
    decisionCounts[r.decision] = (decisionCounts[r.decision] ?? 0) + 1
  })
  const decisionBreakdown = Object.entries(decisionCounts).map(([d, count]) => ({
    label: decisionLabel(d),
    count,
    color: decisionColor(d),
  }))

  // ── criteria performance ──────────────────────────────────────────
  const criteriaAcc: Record<string, number[]> = Object.create(null)
  ;(reviewerScaleMax === null ? [] : safeReviewers).forEach((re) => {
    const scores = re.criterion_scores as Record<string, unknown> | null
    if (!scores || typeof scores !== 'object' || Array.isArray(scores)) return
    Object.entries(scores).forEach(([id, val]) => {
      if (typeof val !== 'number' && (typeof val !== 'string' || !val.trim())) return
      if (!Number.isFinite(Number(val))) return
      if (Number(val) < 0 || Number(val) > reviewerScaleMax!) return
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
  const judgeMap: Record<string, { name: string; scores: number[]; rows: typeof safeReviewers; isCustom: boolean }> = Object.create(null)
  safeReviewers.forEach((re) => {
    const key = re.custom_judge_id ?? re.judge_id ?? 'unknown'
    const snapshot = re.judge_snapshot as { name?: string } | null
    const name = snapshot?.name ?? (re.custom_judge_id ? 'Custom judge' : re.judge_id ?? 'Unknown')
    const isCustom = Boolean(re.custom_judge_id)
    if (!judgeMap[key]) judgeMap[key] = { name, scores: [], rows: [], isCustom }
    judgeMap[key].scores.push(re.overall_score)
    judgeMap[key].rows.push(re)
  })
  const judgeUtilization = Object.values(judgeMap)
    .map(({ name, scores, rows, isCustom }) => ({
      name,
      evaluations: scores.length,
      avgScore: commonScoreMax(rows) === null ? null : Number((scores.reduce((s, v) => s + v, 0) / scores.length).toFixed(2)),
      isCustom,
    }))
    .sort((a, b) => b.evaluations - a.evaluations)
    .slice(0, 10)

  // ── job pipeline ──────────────────────────────────────────────────
  const modeMap: Record<string, number> = Object.create(null)
  const statusMap: Record<string, number> = Object.create(null)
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
  return {
    scoreScaleMax,
    reviewerScoreScaleMax: reviewerScaleMax,
    scoreScaleNote: (safeReports.length && scoreScaleMax === null) || (safeReviewers.length && reviewerScaleMax === null)
      ? 'Mixed, invalid or unknown score scales: incomparable score aggregates are withheld. Raw report scores remain unchanged.'
      : `Raw scores${scoreScaleMax ? ` on a 0–${scoreScaleMax} scale` : ''}; no normalization.`,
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
  }
}

import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'
import { isJudgeOwnedEvaluationJob } from '@/lib/evaluation/reports/report-contract'

type TeamRow = {
  team_id: string
  team_name: string
  created_at: string
}

type DeckRow = {
  deck_id: string
  team_id: string
  branch_name?: string | null
  branch_order?: number | null
  status: string
  created_at: string
}

type ReportRow = {
  evaluation_jobs?: unknown
  report_id: string
  deck_id: string
  team_id: string
  average_score: number
  pass_count: number
  reviewer_count: number
  pass_rate: number
  decision: 'recommended' | 'not_recommended' | 'partial'
  criteria_averages?: Record<string, number> | null
  created_at: string
}

type ReviewerRow = {
  reviewer_evaluation_id: string
  report_id: string
  judge_id?: string | null
  custom_judge_id?: string | null
  judge_snapshot?: { name?: string } | null
  overall_score: number
  pass_fail: boolean
  criterion_scores?: Record<string, number> | null
  created_at: string
  judges?: { name?: string | null } | Array<{ name?: string | null }> | null
}

function one<T>(value: T | T[] | undefined | null): T | null {
  if (!value) return null
  return Array.isArray(value) ? value[0] || null : value
}

function versionName(deck?: DeckRow) {
  if (!deck) return 'Version'
  return deck.branch_name || `Version ${deck.branch_order || 1}`
}

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response

  try {
    const db = auth.supabase

    const { data: teams, error: teamsError } = await db
      .from('teams')
      .select('team_id, team_name, created_at')
      .eq('owner_user_id', auth.user.id)
      .order('created_at', { ascending: false })

    if (teamsError) throw new Error(teamsError.message)

    const teamRows = (teams || []) as TeamRow[]
    const teamIds = teamRows.map((team) => team.team_id)

    if (teamIds.length === 0) {
      return NextResponse.json({
        summary: {
          submissions: 0,
          versions: 0,
          reports: 0,
          averageScore: null,
          passRate: null,
          bestVersion: null,
        },
        versionTrend: [],
        criteria: [],
        reviewerAgreement: [],
        recentReports: [],
        submissions: [],
      })
    }

    const { data: decks, error: decksError } = await db
      .from('decks')
      .select('deck_id, team_id, branch_name, branch_order, status, created_at')
      .in('team_id', teamIds)
      .eq('submitted_by_user_id', auth.user.id)
      .order('created_at', { ascending: true })

    if (decksError) throw new Error(decksError.message)

    const deckRows = (decks || []) as DeckRow[]
    const deckIds = deckRows.map((deck) => deck.deck_id)
    const deckById = new Map(deckRows.map((deck) => [deck.deck_id, deck]))
    const teamById = new Map(teamRows.map((team) => [team.team_id, team]))

    let reportRows: ReportRow[] = []
    let allReportRows: ReportRow[] = []
    let reviewerRows: ReviewerRow[] = []

    if (deckIds.length > 0) {
      const { data: reports, error: reportsError } = await db
        .from('evaluation_reports')
        .select('report_id, deck_id, team_id, average_score, pass_count, reviewer_count, pass_rate, decision, criteria_averages, created_at, evaluation_jobs!inner(model_snapshot)')
        .in('deck_id', deckIds)
        .order('created_at', { ascending: false })

      if (reportsError) throw new Error(reportsError.message)
      allReportRows = (reports || []) as ReportRow[]
      reportRows = allReportRows.filter((report) => !isJudgeOwnedEvaluationJob(report.evaluation_jobs))

      const reportIds = reportRows.map((report) => report.report_id)
      if (reportIds.length > 0) {
        const { data: reviewers, error: reviewersError } = await db
          .from('reviewer_evaluations')
          .select(`
            reviewer_evaluation_id,
            report_id,
            judge_id,
            custom_judge_id,
            judge_snapshot,
            overall_score,
            pass_fail,
            criterion_scores,
            created_at,
            judges (
              name
            )
          `)
          .in('report_id', reportIds)
          .order('created_at', { ascending: false })

        if (reviewersError) throw new Error(reviewersError.message)
        reviewerRows = (reviewers || []) as ReviewerRow[]
      }
    }

    const totalReports = allReportRows.length
    const aggregateReportCount = reportRows.length
    const scoreTotal = reportRows.reduce((sum, report) => sum + Number(report.average_score || 0), 0)
    const passReports = reportRows.filter((report) => report.decision === 'recommended').length
    const bestReport = reportRows.reduce<ReportRow | null>((best, report) => {
      if (!best) return report
      return Number(report.average_score || 0) > Number(best.average_score || 0) ? report : best
    }, null)

    const criteriaAccumulator = new Map<string, { total: number; count: number }>()
    reportRows.forEach((report) => {
      Object.entries(report.criteria_averages || {}).forEach(([criterion, value]) => {
        if (typeof value !== 'number' || !Number.isFinite(value)) return
        const current = criteriaAccumulator.get(criterion) || { total: 0, count: 0 }
        current.total += value
        current.count += 1
        criteriaAccumulator.set(criterion, current)
      })
    })

    const criteria = Array.from(criteriaAccumulator.entries())
      .map(([criterion, stats]) => ({
        criterion,
        label: criterion.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()),
        average: Number((stats.total / stats.count).toFixed(2)),
      }))
      .sort((a, b) => b.average - a.average)

    const reviewerAccumulator = new Map<string, { name: string; total: number; count: number; pass: number }>()
    reviewerRows.forEach((reviewer) => {
      const judge = one(reviewer.judges)
      const id = reviewer.judge_id || (reviewer.custom_judge_id ? `custom:${reviewer.custom_judge_id}` : reviewer.reviewer_evaluation_id)
      const current = reviewerAccumulator.get(id) || {
        name: judge?.name || reviewer.judge_snapshot?.name || 'Reviewer',
        total: 0,
        count: 0,
        pass: 0,
      }
      current.total += Number(reviewer.overall_score || 0)
      current.count += 1
      current.pass += reviewer.pass_fail ? 1 : 0
      reviewerAccumulator.set(id, current)
    })

    const reviewerAgreement = Array.from(reviewerAccumulator.entries()).map(([id, stats]) => ({
      reviewer_id: id,
      name: stats.name,
      evaluations: stats.count,
      averageScore: Number((stats.total / stats.count).toFixed(2)),
      passRate: Math.round((stats.pass / stats.count) * 100),
    }))

    const latestReportByDeck = new Map<string, ReportRow>()
    reportRows.forEach((report) => {
      if (!latestReportByDeck.has(report.deck_id)) latestReportByDeck.set(report.deck_id, report)
    })

    const versionTrend = deckRows
      .map((deck) => {
        const report = latestReportByDeck.get(deck.deck_id)
        const team = teamById.get(deck.team_id)
        return {
          deck_id: deck.deck_id,
          team_id: deck.team_id,
          submission: team?.team_name || 'Submission',
          version: versionName(deck),
          score: report ? Number(report.average_score.toFixed(2)) : null,
          decision: report?.decision || null,
          created_at: deck.created_at,
        }
      })
      .filter((row) => row.score !== null)

    const recentReports = reportRows.slice(0, 8).map((report) => {
      const deck = deckById.get(report.deck_id)
      const team = teamById.get(report.team_id)
      return {
        report_id: report.report_id,
        submission_id: report.team_id,
        deck_id: report.deck_id,
        submission: team?.team_name || 'Submission',
        version: versionName(deck),
        score: Number(report.average_score.toFixed(2)),
        passRate: Math.round(Number(report.pass_rate || 0) * 100),
        decision: report.decision,
        created_at: report.created_at,
      }
    })

    const submissions = teamRows.map((team) => {
      const teamDecks = deckRows.filter((deck) => deck.team_id === team.team_id)
      const teamReports = reportRows.filter((report) => report.team_id === team.team_id)
      const teamReportCount = allReportRows.filter((report) => report.team_id === team.team_id).length
      const best = teamReports.reduce<ReportRow | null>((current, report) => {
        if (!current) return report
        return report.average_score > current.average_score ? report : current
      }, null)
      return {
        submission_id: team.team_id,
        title: team.team_name,
        versions: teamDecks.length,
        reports: teamReportCount,
        averageScore: teamReports.length
          ? Number((teamReports.reduce((sum, report) => sum + report.average_score, 0) / teamReports.length).toFixed(2))
          : null,
        bestScore: best ? Number(best.average_score.toFixed(2)) : null,
      }
    })

    return NextResponse.json({
      summary: {
        submissions: teamRows.length,
        versions: deckRows.length,
        reports: totalReports,
        averageScore: aggregateReportCount ? Number((scoreTotal / aggregateReportCount).toFixed(2)) : null,
        passRate: aggregateReportCount ? Math.round((passReports / aggregateReportCount) * 100) : null,
        bestVersion: bestReport
          ? {
              submission: teamById.get(bestReport.team_id)?.team_name || 'Submission',
              version: versionName(deckById.get(bestReport.deck_id)),
              score: Number(bestReport.average_score.toFixed(2)),
            }
          : null,
      },
      versionTrend,
      criteria,
      reviewerAgreement,
      recentReports,
      submissions,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load analytics'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

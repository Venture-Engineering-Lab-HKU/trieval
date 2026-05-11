import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { getAdminCohortId } from '@/lib/cohort-utils'

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  // Determine cohort scope
  let cohortId: string | null = null
  if (auth.role === 'admin') {
    cohortId = await getAdminCohortId(auth.user.id, auth.role, auth.supabase)
    if (!cohortId) {
      return NextResponse.json({ error: 'No cohort assigned to your account' }, { status: 403 })
    }
  } else {
    // super_admin: optional query param
    cohortId = new URL(request.url).searchParams.get('cohort_id')
  }

  // ── Counts ─────────────────────────────────────────────────────────────────
  let decksQuery = auth.supabase.from('decks').select('*', { count: 'exact', head: true })
  let jobsQuery = auth.supabase.from('evaluation_jobs').select('*', { count: 'exact', head: true })
  let assignmentsQuery = auth.supabase.from('assignments').select('*', { count: 'exact', head: true })

  if (cohortId) {
    decksQuery = decksQuery.eq('cohort_id', cohortId)
    jobsQuery = jobsQuery.eq('cohort_id', cohortId)
    assignmentsQuery = assignmentsQuery.eq('cohort_id', cohortId)
  }

  const [{ count: totalDecks }, { count: totalJobs }, { count: totalAssignments }] = await Promise.all([
    decksQuery,
    jobsQuery,
    assignmentsQuery,
  ])

  // ── Member counts ───────────────────────────────────────────────────────────
  let entrepreneurCount = 0
  let evaluatorCount = 0

  if (cohortId) {
    const [{ count: ec }, { count: ev }] = await Promise.all([
      auth.supabase
        .from('cohort_members')
        .select('*', { count: 'exact', head: true })
        .eq('cohort_id', cohortId)
        .eq('role', 'entrepreneur'),
      auth.supabase
        .from('cohort_members')
        .select('*', { count: 'exact', head: true })
        .eq('cohort_id', cohortId)
        .eq('role', 'evaluator'),
    ])
    entrepreneurCount = ec ?? 0
    evaluatorCount = ev ?? 0
  }

  // ── Score averages from evaluation_reports ──────────────────────────────────
  let reportsQuery = auth.supabase
    .from('evaluation_reports')
    .select('average_score, decision, deck_id')

  if (cohortId) {
    // Join through decks to scope by cohort
    const { data: cohortDeckIds } = await auth.supabase
      .from('decks')
      .select('deck_id')
      .eq('cohort_id', cohortId)

    const ids = (cohortDeckIds ?? []).map((d: { deck_id: string }) => d.deck_id)
    if (ids.length > 0) {
      reportsQuery = reportsQuery.in('deck_id', ids)
    } else {
      // No decks in cohort — return zeroes
      return NextResponse.json({
        totalDecks: totalDecks ?? 0,
        totalJobs: totalJobs ?? 0,
        totalAssignments: totalAssignments ?? 0,
        entrepreneurCount,
        evaluatorCount,
        averageScore: null,
        recommendedRate: null,
        recentActivity: [],
      })
    }
  }

  const { data: reports } = await reportsQuery.order('created_at', { ascending: false }).limit(200)
  const safeReports = reports ?? []

  const avgScore =
    safeReports.length > 0
      ? safeReports.reduce((s: number, r: { average_score: number }) => s + r.average_score, 0) / safeReports.length
      : null

  const recommendedRate =
    safeReports.length > 0
      ? (safeReports.filter((r: { decision: string }) => r.decision === 'recommended').length / safeReports.length) * 100
      : null

  // ── Recent activity (last 5 completed decks) ────────────────────────────────
  let recentQuery = auth.supabase
    .from('decks')
    .select('deck_id, version, status, created_at, teams(team_name)')
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(5)

  if (cohortId) {
    recentQuery = recentQuery.eq('cohort_id', cohortId)
  }

  const { data: recentDecks } = await recentQuery

  const recentActivity = (recentDecks ?? []).map((d: {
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

  return NextResponse.json({
    totalDecks: totalDecks ?? 0,
    totalJobs: totalJobs ?? 0,
    totalAssignments: totalAssignments ?? 0,
    entrepreneurCount,
    evaluatorCount,
    averageScore: avgScore !== null ? Number(avgScore.toFixed(2)) : null,
    recommendedRate: recommendedRate !== null ? Number(recommendedRate.toFixed(1)) : null,
    recentActivity,
  })
}

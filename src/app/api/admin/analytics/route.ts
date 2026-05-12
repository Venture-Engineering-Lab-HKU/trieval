import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership, getAdminCohortIds } from '@/lib/cohort-utils'

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  // Determine cohort scope
  let cohortIds: string[] | null = null
  const cohortId = new URL(request.url).searchParams.get('cohort_id')
  if (auth.role !== 'super_admin') {
    if (cohortId) {
      const owned = await assertCohortOwnership(cohortId, auth.user.id, auth.supabase)
      if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      cohortIds = [cohortId]
    } else {
      cohortIds = await getAdminCohortIds(auth.user.id, auth.role, auth.supabase)
    }
    if (!cohortIds?.length) {
      return NextResponse.json({
        totalDecks: 0,
        totalJobs: 0,
        totalAssignments: 0,
        entrepreneurCount: 0,
        evaluatorCount: 0,
        averageScore: null,
        recommendedRate: null,
        recentActivity: [],
      })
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
  let reportsQuery = auth.supabase
    .from('evaluation_reports')
    .select('average_score, decision, deck_id')

  if (cohortIds?.length) {
    // Join through decks to scope by cohort
    const { data: cohortDeckIds } = await auth.supabase
      .from('decks')
      .select('deck_id')
      .in('cohort_id', cohortIds)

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

  if (cohortIds?.length) {
    recentQuery = recentQuery.in('cohort_id', cohortIds)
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

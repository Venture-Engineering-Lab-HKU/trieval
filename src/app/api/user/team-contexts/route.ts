import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'

type CohortRow = {
  cohort_id: string
  name: string
  description?: string | null
  evaluation_mode_policy?: 'entrepreneur_choice' | 'locked' | null
  locked_evaluation_mode?: 'ai' | 'human' | 'hybrid' | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
  status?: string | null
}

function normalizeMode(value: unknown): 'ai' | 'human' | 'hybrid' | null {
  return value === 'ai' || value === 'human' || value === 'hybrid' ? value : null
}

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  const [memberRows, adminRows, ownedRows] = await Promise.all([
    auth.supabase
      .from('cohort_members')
      .select(`
        role,
        cohorts!inner(
          cohort_id,
          name,
          description,
          status,
          evaluation_mode_policy,
          locked_evaluation_mode,
          submission_opens_at,
          submission_closes_at
        )
      `)
      .eq('user_id', auth.user.id)
      .eq('cohorts.status', 'active'),
    auth.supabase
      .from('cohort_admins')
      .select(`
        cohorts!inner(
          cohort_id,
          name,
          description,
          status,
          evaluation_mode_policy,
          locked_evaluation_mode,
          submission_opens_at,
          submission_closes_at
        )
      `)
      .eq('user_id', auth.user.id)
      .eq('cohorts.status', 'active'),
    auth.supabase
      .from('cohorts')
      .select(`
        cohort_id,
        name,
        description,
        status,
        evaluation_mode_policy,
        locked_evaluation_mode,
        submission_opens_at,
        submission_closes_at
      `)
      .or(`admin_user_id.eq.${auth.user.id},created_by.eq.${auth.user.id}`)
      .eq('status', 'active'),
  ])

  if (memberRows.error) {
    return NextResponse.json({ error: memberRows.error.message }, { status: 500 })
  }
  if (adminRows.error) {
    return NextResponse.json({ error: adminRows.error.message }, { status: 500 })
  }
  if (ownedRows.error) {
    return NextResponse.json({ error: ownedRows.error.message }, { status: 500 })
  }

  const byId = new Map<string, CohortRow>()
  const accessById = new Map<string, { access_role: string; can_manage: boolean }>()
  for (const row of memberRows.data ?? []) {
    const cohort = Array.isArray(row.cohorts) ? row.cohorts[0] : row.cohorts
    if (cohort?.cohort_id) {
      byId.set(cohort.cohort_id, cohort as CohortRow)
      accessById.set(cohort.cohort_id, {
        access_role: row.role === 'entrepreneur' || row.role === 'evaluator' ? row.role : 'member',
        can_manage: false,
      })
    }
  }
  for (const row of adminRows.data ?? []) {
    const cohort = Array.isArray(row.cohorts) ? row.cohorts[0] : row.cohorts
    if (cohort?.cohort_id) {
      byId.set(cohort.cohort_id, cohort as CohortRow)
      accessById.set(cohort.cohort_id, { access_role: 'team_admin', can_manage: true })
    }
  }
  for (const cohort of ownedRows.data ?? []) {
    if (cohort.cohort_id) {
      byId.set(cohort.cohort_id, cohort as CohortRow)
      accessById.set(cohort.cohort_id, { access_role: 'team_admin', can_manage: true })
    }
  }

  const teams = Array.from(byId.values()).map((cohort) => ({
    team_id: cohort.cohort_id,
    name: cohort.name,
    description: cohort.description,
    evaluation_mode_policy: cohort.evaluation_mode_policy || 'entrepreneur_choice',
    locked_evaluation_mode: normalizeMode(cohort.locked_evaluation_mode),
    submission_opens_at: cohort.submission_opens_at,
    submission_closes_at: cohort.submission_closes_at,
    ...accessById.get(cohort.cohort_id),
  }))

  return NextResponse.json({ teams })
}

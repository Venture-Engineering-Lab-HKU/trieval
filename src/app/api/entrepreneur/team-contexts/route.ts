import { NextRequest, NextResponse } from 'next/server'
import { requireRole } from '@/lib/server-auth'

type CohortRow = {
  cohort_id: string
  name: string
  description?: string | null
  evaluation_mode_policy?: 'entrepreneur_choice' | 'locked' | null
  locked_evaluation_mode?: 'ai' | 'human' | 'hybrid' | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
}

function normalizeMode(value: unknown): 'ai' | 'human' | 'hybrid' | null {
  return value === 'ai' || value === 'human' || value === 'hybrid' ? value : null
}

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, ['entrepreneur', 'team_admin', 'admin'])
  if ('response' in auth) return auth.response

  const memberRows = await auth.supabase
    .from('cohort_members')
    .select(`
      role,
      cohorts!inner(
        cohort_id,
        name,
        description,
        evaluation_mode_policy,
        locked_evaluation_mode,
        submission_opens_at,
        submission_closes_at
      )
    `)
    .eq('user_id', auth.user.id)
    .eq('role', 'entrepreneur')

  const adminRows = await auth.supabase
    .from('cohort_admins')
    .select(`
      cohorts!inner(
        cohort_id,
        name,
        description,
        evaluation_mode_policy,
        locked_evaluation_mode,
        submission_opens_at,
        submission_closes_at
      )
    `)
    .eq('user_id', auth.user.id)

  if (memberRows.error) {
    return NextResponse.json({ error: memberRows.error.message }, { status: 500 })
  }

  const byId = new Map<string, CohortRow>()
  for (const row of memberRows.data ?? []) {
    const cohort = Array.isArray(row.cohorts) ? row.cohorts[0] : row.cohorts
    if (cohort?.cohort_id) byId.set(cohort.cohort_id, cohort as CohortRow)
  }
  for (const row of adminRows.data ?? []) {
    const cohort = Array.isArray(row.cohorts) ? row.cohorts[0] : row.cohorts
    if (cohort?.cohort_id) byId.set(cohort.cohort_id, cohort as CohortRow)
  }

  const teams = Array.from(byId.values()).map((cohort) => ({
    team_id: cohort.cohort_id,
    name: cohort.name,
    description: cohort.description,
    evaluation_mode_policy: cohort.evaluation_mode_policy || 'entrepreneur_choice',
    locked_evaluation_mode: normalizeMode(cohort.locked_evaluation_mode),
    submission_opens_at: cohort.submission_opens_at,
    submission_closes_at: cohort.submission_closes_at,
  }))

  return NextResponse.json({ teams })
}

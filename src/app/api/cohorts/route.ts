import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { getAdminCohortIds } from '@/lib/workspace/cohort-utils'

// GET /api/cohorts — list all cohorts with member counts + admin profile
// super_admin: sees all cohorts; admin: RLS scopes to their own cohort automatically
export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  try {
    const { data: profile } = await auth.supabase
      .from('profiles')
      .select('role, is_active')
      .eq('user_id', auth.user.id)
      .maybeSingle()

    if (!profile?.is_active) {
      return NextResponse.json({ cohorts: [] })
    }

    const role = normalizeAppRole(profile.role)
    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status') ?? 'active'

  let query = auth.supabase
    .from('cohorts')
    .select(`
      cohort_id,
      name,
      description,
      program_type,
      status,
      created_by,
      admin_user_id,
      evaluation_mode_policy,
      locked_evaluation_mode,
      submission_opens_at,
      submission_closes_at,
      created_at,
      updated_at
    `)
    .order('created_at', { ascending: false })

  if (status !== 'all') {
    query = query.eq('status', status)
  }

  if (role !== 'super_admin') {
    const cohortIds = await getAdminCohortIds(auth.user.id, role, auth.supabase)
    if (!cohortIds?.length) {
      return NextResponse.json({ cohorts: [] })
    }
    query = query.in('cohort_id', cohortIds)
  }

  const { data, error } = await query

  if (error) {
    console.error('[GET /api/cohorts]', error)
    return NextResponse.json({ cohorts: [] })
  }

  const rows = data ?? []
  const cohortIds = rows.map((row) => row.cohort_id).filter(Boolean)
  const memberCounts = new Map<string, number>()

  if (cohortIds.length > 0) {
    const { data: members, error: membersError } = await auth.supabase
      .from('cohort_members')
      .select('cohort_id')
      .in('cohort_id', cohortIds)

    if (membersError) {
      console.error('[GET /api/cohorts member counts]', membersError)
    } else {
      for (const member of members ?? []) {
        memberCounts.set(member.cohort_id, (memberCounts.get(member.cohort_id) ?? 0) + 1)
      }
    }
  }

  const cohorts = rows.map((row) => ({
    ...row,
    member_count: memberCounts.get(row.cohort_id) ?? 0,
  }))

  return NextResponse.json({ cohorts })
  } catch (error) {
    console.error('[GET /api/cohorts]', error)
    return NextResponse.json({ cohorts: [] })
  }
}

// POST /api/cohorts — create a new cohort
export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  const { data: profile } = await auth.supabase
    .from('profiles')
    .select('role, is_active')
    .eq('user_id', auth.user.id)
    .maybeSingle()

  if (!profile?.is_active) {
    return NextResponse.json({ error: 'Forbidden: inactive account' }, { status: 403 })
  }

  const body = await request.json()
  const {
    name,
    description,
    program_type,
    admin_user_id,
    evaluation_mode_policy,
    locked_evaluation_mode,
    submission_opens_at,
    submission_closes_at,
  } = body

  if (!name?.trim()) {
    return NextResponse.json({ error: 'name is required' }, { status: 400 })
  }

  const role = normalizeAppRole(profile.role)
  const resolvedAdminUserId = role === 'super_admin'
    ? (admin_user_id ?? auth.user.id)
    : auth.user.id
  const writeDb = createServiceRoleClient()

  if (!writeDb) {
    return NextResponse.json(
      { error: 'Server is missing SUPABASE_SERVICE_ROLE_KEY for team creation' },
      { status: 500 }
    )
  }

  const { data, error } = await writeDb
    .from('cohorts')
    .insert({
      name: name.trim(),
      description: description?.trim() ?? null,
      program_type: program_type ?? null,
      admin_user_id: resolvedAdminUserId,
      created_by: auth.user.id,
      status: 'active',
      evaluation_mode_policy: evaluation_mode_policy === 'locked' ? 'locked' : 'entrepreneur_choice',
      locked_evaluation_mode: ['ai', 'human', 'hybrid'].includes(locked_evaluation_mode) ? locked_evaluation_mode : null,
      submission_opens_at: submission_opens_at || null,
      submission_closes_at: submission_closes_at || null,
    })
    .select()
    .single()

  if (error) {
    console.error('[POST /api/cohorts]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const { error: adminError } = await writeDb
    .from('cohort_admins')
    .insert({
      cohort_id: data.cohort_id,
      user_id: resolvedAdminUserId,
      created_by: auth.user.id,
    })

  if (adminError) {
    console.error('[POST /api/cohorts cohort_admins]', adminError)
    await writeDb.from('cohorts').delete().eq('cohort_id', data.cohort_id)
    return NextResponse.json({ error: adminError.message }, { status: 500 })
  }

  return NextResponse.json({ cohort: data }, { status: 201 })
}

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/workspace/cohort-utils'

type RouteParams = { params: Promise<{ id: string }> }
type MemberRole = 'entrepreneur' | 'evaluator'

function roleLabel(role: string): string {
  return role.charAt(0).toUpperCase() + role.slice(1)
}

// GET /api/cohorts/[id]/members
export async function GET(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id } = await params
  if (auth.role !== 'super_admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { searchParams } = new URL(request.url)
  const role = searchParams.get('role') // optional filter: 'entrepreneur' | 'evaluator'

  let query = auth.supabase
    .from('cohort_members')
    .select(`
      cohort_member_id,
      cohort_id,
      user_id,
      role,
      joined_at,
      profile:profiles!cohort_members_user_id_fkey(full_name, organization, expertise, user_id, role)
    `)
    .eq('cohort_id', id)
    .order('joined_at', { ascending: false })

  if (role) {
    query = query.eq('role', role)
  }

  const { data, error } = await query

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  const rows = data ?? []
  const emailById = new Map<string, string | null>()
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL

  if (serviceRoleKey && supabaseUrl && rows.length > 0) {
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: usersPayload } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 })
    for (const user of usersPayload?.users ?? []) {
      emailById.set(user.id, user.email ?? null)
    }
  }

  const members = rows.map((row) => {
    const profile = Array.isArray(row.profile) ? row.profile[0] : row.profile
    const roleMismatch =
      row.role === 'entrepreneur' || row.role === 'evaluator'
        ? profile?.role !== row.role
        : false

    return {
      member_id: row.cohort_member_id,
      cohort_member_id: row.cohort_member_id,
      cohort_id: row.cohort_id,
      user_id: row.user_id,
      role: row.role,
      joined_at: row.joined_at,
      profiles: {
        ...profile,
        email: emailById.get(row.user_id) ?? null,
      },
      profile,
      account_role: profile?.role ?? null,
      role_mismatch: roleMismatch,
    }
  })

  return NextResponse.json({ members })
}

// POST /api/cohorts/[id]/members — add a user to a cohort
export async function POST(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id } = await params
  if (auth.role !== 'super_admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await request.json()
  const { user_id, role } = body as { user_id?: string; role?: MemberRole }

  if (!user_id) {
    return NextResponse.json({ error: 'user_id is required' }, { status: 400 })
  }

  if (role !== 'entrepreneur' && role !== 'evaluator') {
    return NextResponse.json({ error: 'role must be entrepreneur or evaluator' }, { status: 400 })
  }

  const { data: profile, error: profileError } = await auth.supabase
    .from('profiles')
    .select('role')
    .eq('user_id', user_id)
    .maybeSingle()

  if (profileError || !profile) {
    return NextResponse.json({ error: 'User profile not found' }, { status: 404 })
  }

  if (profile.role !== role) {
    return NextResponse.json(
      {
        error: `Existing account is registered as ${roleLabel(profile.role as MemberRole)}, not ${roleLabel(role)}. Change the account role from User Management before adding it to this team role.`,
      },
      { status: 409 }
    )
  }

  // Check the cohort exists
  const { error: cohortError } = await auth.supabase
    .from('cohorts')
    .select('cohort_id')
    .eq('cohort_id', id)
    .single()

  if (cohortError) {
    return NextResponse.json({ error: 'Cohort not found' }, { status: 404 })
  }

  // Upsert to handle re-adding
  const { data, error } = await auth.supabase
    .from('cohort_members')
    .upsert(
      { cohort_id: id, user_id, role, joined_at: new Date().toISOString() },
      { onConflict: 'cohort_id,user_id,role' }
    )
    .select()
    .single()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ member: data }, { status: 201 })
}

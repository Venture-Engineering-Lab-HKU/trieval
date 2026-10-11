import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/workspace/cohort-utils'
import { profileCanJoinWorkspaceAs, readWorkspaceEmailDirectory } from '@/lib/workspace/membership'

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
      profile:profiles!cohort_members_user_id_fkey(full_name, organization, expertise, user_id, role, roles, is_active)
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
    try {
      const directory = await readWorkspaceEmailDirectory((page, perPage) => adminClient.auth.admin.listUsers({ page, perPage }))
      for (const [email, userId] of directory) emailById.set(userId, email)
    } catch {
      return NextResponse.json({ error: 'Member account details unavailable. Please retry.' }, { status: 503 })
    }
  }

  const members = rows.map((row) => {
    const profile = Array.isArray(row.profile) ? row.profile[0] : row.profile
    const roleMismatch =
      row.role === 'entrepreneur' || row.role === 'evaluator'
        ? !profile || !profileCanJoinWorkspaceAs(profile, row.role)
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

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) return NextResponse.json({ error: 'Member details must be an object' }, { status: 400 })
  const { user_id, role } = body as { user_id?: string; role?: MemberRole }

  if (typeof user_id !== 'string' || !user_id.trim()) {
    return NextResponse.json({ error: 'user_id is required' }, { status: 400 })
  }

  if (role !== 'entrepreneur' && role !== 'evaluator') {
    return NextResponse.json({ error: 'role must be entrepreneur or evaluator' }, { status: 400 })
  }

  const { data: profile, error: profileError } = await auth.supabase
    .rpc('workspace_cohort_profile_eligibility', { p_cohort_id: id, p_user_id: user_id })

  if (profileError) {
    return NextResponse.json({ error: 'Account permissions unavailable. Please retry.' }, { status: 503 })
  }
  if (!profile) {
    return NextResponse.json({ error: 'User profile not found' }, { status: 404 })
  }

  if (profile.is_active !== true) {
    return NextResponse.json({ error: 'Only active accounts can join a team.' }, { status: 409 })
  }
  if (!profileCanJoinWorkspaceAs(profile, role)) {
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
      { cohort_id: id, user_id, role },
      { onConflict: 'cohort_id,user_id,role' }
    )
    .select()
    .single()

  if (error || data?.cohort_id !== id || data?.user_id !== user_id || data?.role !== role) {
    return NextResponse.json({ error: 'Membership acknowledgement unavailable. Reload members before retrying.' }, { status: 503 })
  }

  return NextResponse.json({ member: data }, { status: 201 })
}

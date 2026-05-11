import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly, adminRoles } from '@/lib/server-auth'

// GET /api/cohorts — list all cohorts with member counts + admin profile
// super_admin: sees all cohorts; admin: RLS scopes to their own cohort automatically
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response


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
      created_at,
      updated_at,
      admin_profile:profiles!cohorts_admin_user_id_fkey(full_name, user_id),
      member_count:cohort_members(count)
    `)
    .order('created_at', { ascending: false })

  if (status !== 'all') {
    query = query.eq('status', status)
  }

  const { data, error } = await query

  if (error) {
    console.error('[GET /api/cohorts]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  // Flatten member count from Supabase count aggregate
  const cohorts = (data ?? []).map((row: Record<string, unknown>) => ({
    ...row,
    member_count: Array.isArray(row.member_count)
      ? (row.member_count[0] as { count: number } | undefined)?.count ?? 0
      : 0,
  }))

  return NextResponse.json({ cohorts })
}

// POST /api/cohorts — create a new cohort
export async function POST(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const body = await request.json()
  const { name, description, program_type, admin_user_id } = body

  if (!name?.trim()) {
    return NextResponse.json({ error: 'name is required' }, { status: 400 })
  }

  const { data, error } = await auth.supabase
    .from('cohorts')
    .insert({
      name: name.trim(),
      description: description?.trim() ?? null,
      program_type: program_type ?? null,
      admin_user_id: admin_user_id ?? null,
      created_by: auth.user.id,
      status: 'active',
    })
    .select()
    .single()

  if (error) {
    console.error('[POST /api/cohorts]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ cohort: data }, { status: 201 })
}

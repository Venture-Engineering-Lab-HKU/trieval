import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'

type RouteParams = { params: Promise<{ id: string }> }

// GET /api/cohorts/[id]/members
export async function GET(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const { id } = await params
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
      profile:profiles!cohort_members_user_id_fkey(full_name, organization, expertise, user_id)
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

  return NextResponse.json({ members: data ?? [] })
}

// POST /api/cohorts/[id]/members — add a user to a cohort
export async function POST(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const { id } = await params
  const body = await request.json()
  const { user_id, role } = body

  if (!user_id) {
    return NextResponse.json({ error: 'user_id is required' }, { status: 400 })
  }

  if (!['entrepreneur', 'evaluator'].includes(role)) {
    return NextResponse.json({ error: 'role must be entrepreneur or evaluator' }, { status: 400 })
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
      { onConflict: 'cohort_id,user_id' }
    )
    .select()
    .single()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ member: data }, { status: 201 })
}

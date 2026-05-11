import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'

type RouteParams = { params: Promise<{ id: string }> }

// GET /api/cohorts/[id]
export async function GET(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const { id } = await params

  const { data, error } = await auth.supabase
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
    .eq('cohort_id', id)
    .single()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: error.code === 'PGRST116' ? 404 : 500 })
  }

  const cohort = {
    ...data,
    member_count: Array.isArray((data as Record<string, unknown>).member_count)
      ? ((data as Record<string, unknown>).member_count as { count: number }[])[0]?.count ?? 0
      : 0,
  }

  return NextResponse.json({ cohort })
}

// PUT /api/cohorts/[id]
export async function PUT(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const { id } = await params
  const body = await request.json()
  const { name, description, program_type, admin_user_id, status } = body

  if (name !== undefined && !name?.trim()) {
    return NextResponse.json({ error: 'name cannot be empty' }, { status: 400 })
  }

  const updatePayload: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (name !== undefined) updatePayload.name = name.trim()
  if (description !== undefined) updatePayload.description = description?.trim() ?? null
  if (program_type !== undefined) updatePayload.program_type = program_type ?? null
  if (admin_user_id !== undefined) updatePayload.admin_user_id = admin_user_id ?? null
  if (status !== undefined) updatePayload.status = status

  const { data, error } = await auth.supabase
    .from('cohorts')
    .update(updatePayload)
    .eq('cohort_id', id)
    .select()
    .single()

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ cohort: data })
}

// DELETE /api/cohorts/[id] — archives (soft delete)
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const { id } = await params

  const { error } = await auth.supabase
    .from('cohorts')
    .update({ status: 'archived', updated_at: new Date().toISOString() })
    .eq('cohort_id', id)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}

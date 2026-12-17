import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth, requireRole } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { assertCohortOwnership, getCohortUserAccess } from '@/lib/workspace/cohort-utils'

type RouteParams = { params: Promise<{ id: string }> }

// GET /api/cohorts/[id]
export async function GET(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  const { id } = await params
  const { data: profile } = await auth.supabase
    .from('profiles')
    .select('role, is_active')
    .eq('user_id', auth.user.id)
    .maybeSingle()

  if (!profile?.is_active) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const role = normalizeAppRole(profile.role)
  const access = role === 'super_admin'
    ? { canRead: true, canManage: true, role: 'super_admin' as const }
    : await getCohortUserAccess(id, auth.user.id, auth.supabase)

  if (!access.canRead) {
    return NextResponse.json({ error: 'You do not have access to this team' }, { status: 403 })
  }

  const readDb = createServiceRoleClient() ?? auth.supabase
  const { data, error } = await readDb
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
      updated_at,
      admin_profile:profiles!cohorts_admin_user_id_fkey(full_name, user_id),
      member_count:cohort_members(count)
    `)
    .eq('cohort_id', id)
    .single()

  if (error) {
    const notFound = error.code === 'PGRST116'
    return NextResponse.json(
      { error: notFound ? 'Team not found' : 'Failed to load team' },
      { status: notFound ? 404 : 500 }
    )
  }

  const cohort = {
    ...data,
    member_count: Array.isArray((data as Record<string, unknown>).member_count)
      ? ((data as Record<string, unknown>).member_count as { count: number }[])[0]?.count ?? 0
      : 0,
    access_role: access.role,
    can_manage: access.canManage,
  }

  return NextResponse.json({ cohort })
}

// PUT /api/cohorts/[id]
export async function PUT(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  const { id } = await params
  const { data: profile } = await auth.supabase
    .from('profiles')
    .select('role, is_active')
    .eq('user_id', auth.user.id)
    .maybeSingle()

  if (!profile?.is_active) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const role = normalizeAppRole(profile.role)
  if (role !== 'super_admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await request.json()
  const {
    name,
    description,
    program_type,
    admin_user_id,
    status,
    evaluation_mode_policy,
    locked_evaluation_mode,
    submission_opens_at,
    submission_closes_at,
    decks_delete_after,
  } = body

  if (name !== undefined && !name?.trim()) {
    return NextResponse.json({ error: 'name cannot be empty' }, { status: 400 })
  }

  const updatePayload: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (name !== undefined) updatePayload.name = name.trim()
  if (description !== undefined) updatePayload.description = description?.trim() ?? null
  if (program_type !== undefined) updatePayload.program_type = program_type ?? null
  if (role === 'super_admin' && admin_user_id !== undefined) updatePayload.admin_user_id = admin_user_id ?? null
  if (role === 'super_admin' && status !== undefined) updatePayload.status = status
  if (evaluation_mode_policy !== undefined) {
    updatePayload.evaluation_mode_policy = evaluation_mode_policy === 'locked' ? 'locked' : 'entrepreneur_choice'
  }
  if (locked_evaluation_mode !== undefined) {
    updatePayload.locked_evaluation_mode = ['ai', 'human', 'hybrid'].includes(locked_evaluation_mode)
      ? locked_evaluation_mode
      : null
  }
  if (submission_opens_at !== undefined) updatePayload.submission_opens_at = submission_opens_at || null
  if (submission_closes_at !== undefined) updatePayload.submission_closes_at = submission_closes_at || null
  if (decks_delete_after !== undefined) {
    // Deck files and text are deleted on or after this time (migration 55).
    // Only a future time is accepted, so a typo cannot delete decks at once.
    if (decks_delete_after === null || decks_delete_after === '') {
      updatePayload.decks_delete_after = null
    } else {
      const deleteAt = typeof decks_delete_after === 'string' ? new Date(decks_delete_after) : null
      if (!deleteAt || Number.isNaN(deleteAt.getTime()) || deleteAt.getTime() <= Date.now()) {
        return NextResponse.json({ error: 'decks_delete_after must be a future date and time' }, { status: 400 })
      }
      updatePayload.decks_delete_after = deleteAt.toISOString()
    }
  }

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
  const auth = await requireRole(request, ['super_admin'])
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

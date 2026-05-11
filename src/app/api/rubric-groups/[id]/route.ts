import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import type { EvaluationMetric } from '@/lib/types'

type Params = { params: Promise<{ id: string }> }

/**
 * PUT /api/rubric-groups/[id]
 * Update a rubric group's name, description, metrics, or rejection_reasons.
 * If this group is currently active, its metrics are synced to admin_evaluation_settings.
 */
export async function PUT(request: NextRequest, { params }: Params) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response
  const db = auth.supabase

  const { id } = await params
  const body = await request.json().catch(() => ({}))
  const { name, description, metrics, rejection_reasons } = body

  const updates: Record<string, unknown> = { updated_at: new Date().toISOString() }

  if (name !== undefined) {
    if (typeof name !== 'string' || name.trim() === '') {
      return NextResponse.json({ error: 'Group name cannot be empty' }, { status: 400 })
    }
    updates.name = name.trim()
  }

  if (description !== undefined) {
    updates.description = description?.trim() || null
  }

  if (metrics !== undefined) {
    if (!Array.isArray(metrics)) {
      return NextResponse.json({ error: 'metrics must be an array' }, { status: 400 })
    }
    updates.metrics = metrics as EvaluationMetric[]
  }

  if (rejection_reasons !== undefined) {
    if (!Array.isArray(rejection_reasons)) {
      return NextResponse.json({ error: 'rejection_reasons must be an array' }, { status: 400 })
    }
    updates.rejection_reasons = rejection_reasons as string[]
  }

  const { data, error } = await db
    .from('rubric_groups')
    .update(updates)
    .eq('group_id', id)
    .select()
    .single()

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'A rubric group with this name already exists' }, { status: 409 })
    }
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  if (!data) {
    return NextResponse.json({ error: 'Rubric group not found' }, { status: 404 })
  }

  // If this group is active and metrics were updated, sync to admin_evaluation_settings
  if (data.is_active && metrics !== undefined) {
    await db
      .from('admin_evaluation_settings')
      .update({
        evaluation_metrics: metrics,
        updated_at: new Date().toISOString(),
      })
      .eq('settings_key', 'default')
  }

  return NextResponse.json({ group: data })
}

/**
 * DELETE /api/rubric-groups/[id]
 * Delete a rubric group. Cannot delete the active group.
 */
export async function DELETE(request: NextRequest, { params }: Params) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response
  const db = auth.supabase

  const { id } = await params

  // Fetch group first to check if active
  const { data: group, error: fetchError } = await db
    .from('rubric_groups')
    .select('group_id, is_active, name')
    .eq('group_id', id)
    .single()

  if (fetchError || !group) {
    return NextResponse.json({ error: 'Rubric group not found' }, { status: 404 })
  }

  if (group.is_active) {
    return NextResponse.json(
      { error: 'Cannot delete the active rubric group. Activate another group first.' },
      { status: 400 }
    )
  }

  const { error } = await db.from('rubric_groups').delete().eq('group_id', id)

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true })
}

import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/workspace/cohort-utils'
import { normalizeEvaluationMetrics, validateMetrics } from '@/lib/profiles/settings-manager'
import type { EvaluationMetric } from '@/lib/types'
import { workspaceCommand, workspaceWriteFailure } from '@/lib/workspace/write-command'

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

  const { data: existing, error: fetchError } = await db
    .from('rubric_groups')
    .select('group_id, cohort_id')
    .eq('group_id', id)
    .maybeSingle()

  if (fetchError || !existing) {
    return NextResponse.json({ error: 'Rubric group not found' }, { status: 404 })
  }

  const existingCohortId = (existing as { cohort_id: string | null }).cohort_id
  if (auth.role !== 'super_admin') {
    if (!existingCohortId) {
      return NextResponse.json(
        { error: 'System rubric groups are super-admin only' },
        { status: 403 }
      )
    }

    const owned = await assertCohortOwnership(existingCohortId, auth.user.id, db)
    if (!owned) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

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
    const normalizedMetrics = normalizeEvaluationMetrics(metrics as EvaluationMetric[])
    const validation = validateMetrics(normalizedMetrics)
    if (!validation.valid) {
      return NextResponse.json({ error: validation.errors.join(', ') }, { status: 400 })
    }
    updates.metrics = normalizedMetrics
  }

  if (rejection_reasons !== undefined) {
    if (!Array.isArray(rejection_reasons)) {
      return NextResponse.json({ error: 'rejection_reasons must be an array' }, { status: 400 })
    }
    updates.rejection_reasons = rejection_reasons as string[]
  }


  try {
    const result = await workspaceCommand(db, 'write_workspace_rubric', {
      p_command: { action: 'update', group_id: id, ...updates, activate: body.activate === true },
    }, 'group')
    return NextResponse.json({ group: result.group })
  } catch (error) {
    const failure = workspaceWriteFailure(error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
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
    .select('group_id, is_active, name, cohort_id')
    .eq('group_id', id)
    .single()

  if (fetchError || !group) {
    return NextResponse.json({ error: 'Rubric group not found' }, { status: 404 })
  }

  const groupCohortId = (group as { cohort_id: string | null }).cohort_id
  if (auth.role !== 'super_admin') {
    if (!groupCohortId) {
      return NextResponse.json(
        { error: 'System rubric groups are super-admin only' },
        { status: 403 }
      )
    }

    const owned = await assertCohortOwnership(groupCohortId, auth.user.id, db)
    if (!owned) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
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

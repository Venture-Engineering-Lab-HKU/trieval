import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'

type Params = { params: Promise<{ id: string }> }

/**
 * POST /api/rubric-groups/[id]/activate
 * Sets a SYSTEM rubric group as active (super_admin only).
 * For cohort-level rubric activation, use POST /api/cohorts/[id]/rubric-groups/[gid]/activate.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response
  const db = auth.supabase

  const { id } = await params

  // Fetch the target group
  const { data: group, error: fetchError } = await db
    .from('rubric_groups')
    .select('*')
    .eq('group_id', id)
    .single()

  if (fetchError || !group) {
    return NextResponse.json({ error: 'Rubric group not found' }, { status: 404 })
  }

  if ((group as { cohort_id?: string | null }).cohort_id) {
    return NextResponse.json(
      { error: 'Team-owned rubric groups cannot be activated as system defaults' },
      { status: 403 }
    )
  }

  // Deactivate system groups only. Team-owned active flags are cohort-local.
  const { error: deactivateError } = await db
    .from('rubric_groups')
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .is('cohort_id', null)
    .neq('group_id', id)

  if (deactivateError) {
    return NextResponse.json({ error: deactivateError.message }, { status: 500 })
  }

  // Activate the target group
  const { error: activateError } = await db
    .from('rubric_groups')
    .update({ is_active: true, updated_at: new Date().toISOString() })
    .eq('group_id', id)

  if (activateError) {
    return NextResponse.json({ error: activateError.message }, { status: 500 })
  }

  // Sync to admin_evaluation_settings
  const { error: settingsError } = await db
    .from('admin_evaluation_settings')
    .upsert(
      {
        settings_key: 'default',
        evaluation_metrics: group.metrics,
        active_rubric_group_id: id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'settings_key' }
    )

  if (settingsError) {
    return NextResponse.json({ error: settingsError.message }, { status: 500 })
  }

  return NextResponse.json({ success: true, group })
}

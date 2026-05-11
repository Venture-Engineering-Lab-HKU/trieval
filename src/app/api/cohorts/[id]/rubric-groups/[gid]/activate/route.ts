import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/cohort-utils'

type RouteParams = { params: Promise<{ id: string; gid: string }> }

/**
 * POST /api/cohorts/[id]/rubric-groups/[gid]/activate
 * Activates a rubric group for this cohort (sets it in cohort_evaluation_settings).
 * Also deactivates any other cohort-scoped groups for this cohort.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id, gid } = await params

  if (auth.role === 'admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) {
      return NextResponse.json({ error: 'Forbidden: cohort not assigned to you' }, { status: 403 })
    }
  }

  // Verify the rubric group belongs to this cohort or is a system group
  const { data: group, error: groupErr } = await auth.supabase
    .from('rubric_groups')
    .select('*')
    .eq('group_id', gid)
    .maybeSingle()

  if (groupErr || !group) {
    return NextResponse.json({ error: 'Rubric group not found' }, { status: 404 })
  }

  const groupCohortId = (group as Record<string, unknown>).cohort_id as string | null
  if (groupCohortId && groupCohortId !== id) {
    return NextResponse.json({ error: 'Rubric group belongs to a different cohort' }, { status: 403 })
  }

  // Upsert cohort_evaluation_settings with this as active rubric group
  const { error: settingsErr } = await auth.supabase
    .from('cohort_evaluation_settings')
    .upsert(
      {
        cohort_id: id,
        active_rubric_group_id: gid,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'cohort_id' }
    )

  if (settingsErr) {
    console.error('[POST /api/cohorts/[id]/rubric-groups/[gid]/activate]', settingsErr)
    return NextResponse.json({ error: settingsErr.message }, { status: 500 })
  }

  // Mark all cohort-owned groups is_active=false, then mark this one true
  await auth.supabase
    .from('rubric_groups')
    .update({ is_active: false })
    .eq('cohort_id', id)

  await auth.supabase
    .from('rubric_groups')
    .update({ is_active: true })
    .eq('group_id', gid)

  return NextResponse.json({ group, activated: true })
}

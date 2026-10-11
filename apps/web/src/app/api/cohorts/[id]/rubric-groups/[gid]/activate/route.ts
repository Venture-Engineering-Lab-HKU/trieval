import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/workspace/cohort-utils'
import { workspaceCommand, workspaceWriteFailure } from '@/lib/workspace/write-command'

type RouteParams = { params: Promise<{ id: string; gid: string }> }

/**
 * POST /api/cohorts/[id]/rubric-groups/[gid]/activate
 * Activates a team-owned rubric group for this cohort.
 * System-level comparison/default groups are managed only from super-admin settings.
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id, gid } = await params

  if (auth.role !== 'super_admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) {
      return NextResponse.json({ error: 'Forbidden: cohort not assigned to you' }, { status: 403 })
    }
  }

  // Verify the rubric group belongs to this cohort.
  const { data: group, error: groupErr } = await auth.supabase
    .from('rubric_groups')
    .select('*')
    .eq('group_id', gid)
    .maybeSingle()

  if (groupErr || !group) {
    return NextResponse.json({ error: 'Rubric group not found' }, { status: 404 })
  }

  const groupCohortId = (group as Record<string, unknown>).cohort_id as string | null
  if (groupCohortId !== id) {
    return NextResponse.json(
      { error: 'Only team-owned rubrics can be activated from team settings' },
      { status: 403 }
    )
  }


  try {
    const result = await workspaceCommand(auth.supabase, 'write_workspace_rubric', {
      p_command: { action: 'activate', cohort_id: id, group_id: gid },
    }, 'group')
    return NextResponse.json(result)
  } catch (error) {
    const failure = workspaceWriteFailure(error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
}

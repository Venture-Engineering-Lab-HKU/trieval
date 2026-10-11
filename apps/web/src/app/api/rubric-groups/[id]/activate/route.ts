import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'
import { workspaceCommand, workspaceWriteFailure } from '@/lib/workspace/write-command'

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

  try {
    const result = await workspaceCommand(db, 'write_workspace_rubric', {
      p_command: { action: 'activate', group_id: id, cohort_id: null },
    }, 'group')
    return NextResponse.json({ success: true, group: result.group })
  } catch (error) {
    const failure = workspaceWriteFailure(error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
}

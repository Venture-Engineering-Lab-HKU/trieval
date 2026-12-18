import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { getCohortUserAccess } from '@/lib/workspace/cohort-utils'
import { renameStartup, startupNameError } from '@/lib/workspace/startups/rename-startup'

type RouteParams = { params: Promise<{ id: string; teamId: string }> }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// PATCH /api/cohorts/[id]/startups/[teamId] { name }
// Renames one startup in the team. Team managers and system admins only.
export async function PATCH(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  const { id, teamId } = await params
  if (!UUID.test(id) || !UUID.test(teamId)) return NextResponse.json({ error: 'Startup not found in this team' }, { status: 404 })

  const { data: profile } = await auth.supabase.from('profiles').select('role, is_active').eq('user_id', auth.user.id).maybeSingle()
  if (!profile?.is_active) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const superAdmin = normalizeAppRole(profile.role) === 'super_admin'
  if (!superAdmin && !(await getCohortUserAccess(id, auth.user.id, auth.supabase)).canManage) {
    return NextResponse.json({ error: 'Only team managers can rename startups' }, { status: 403 })
  }

  const body = await request.json().catch(() => ({})) as { name?: unknown }
  const invalid = startupNameError(body.name)
  if (invalid) return NextResponse.json({ error: invalid }, { status: 400 })

  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Renaming is unavailable right now' }, { status: 503 })

  try {
    const result = await renameStartup(db, { cohortId: id, teamId, name: body.name as string, anyTeam: superAdmin })
    if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status })
    return NextResponse.json({ team_id: result.teamId, name: result.name })
  } catch (error) {
    console.error('[startup-rename] failed', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Could not rename the startup' }, { status: 500 })
  }
}

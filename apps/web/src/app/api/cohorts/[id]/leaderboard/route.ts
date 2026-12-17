import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { getCohortUserAccess } from '@/lib/workspace/cohort-utils'
import { readTeamLeaderboard } from '@/lib/workspace/leaderboard/read-server'

type RouteParams = { params: Promise<{ id: string }> }

// GET /api/cohorts/[id]/leaderboard: team managers only.
export async function GET(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  const { id } = await params
  const { data: profile } = await auth.supabase
    .from('profiles')
    .select('role, is_active')
    .eq('user_id', auth.user.id)
    .maybeSingle()
  if (!profile?.is_active) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    const canManage = normalizeAppRole(profile.role) === 'super_admin'
      || (await getCohortUserAccess(id, auth.user.id, auth.supabase)).canManage
    if (!canManage) return NextResponse.json({ error: 'Only team managers can see the leaderboard' }, { status: 403 })

    const leaderboard = await readTeamLeaderboard(createServiceRoleClient() ?? auth.supabase, id)
    return NextResponse.json({ leaderboard }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[leaderboard] read failed', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Failed to load leaderboard' }, { status: 500 })
  }
}

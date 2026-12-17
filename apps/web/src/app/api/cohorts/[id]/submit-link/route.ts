import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'
import { normalizeAppRole } from '@/lib/auth'
import { getCohortUserAccess } from '@/lib/workspace/cohort-utils'
import { cleanTracks, newToken } from '@/lib/workspace/competition/rules'

type RouteParams = { params: Promise<{ id: string }> }

// PUT { link: 'on' | 'off' | 'keep', tracks?: string[] | string }: team managers
// turn the founder submit link on (a new link each time) or off, and set tracks.
export async function PUT(request: NextRequest, { params }: RouteParams) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const { id } = await params
  const { data: profile } = await auth.supabase.from('profiles').select('role, is_active').eq('user_id', auth.user.id).maybeSingle()
  if (!profile?.is_active) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  try {
    const canManage = normalizeAppRole(profile.role) === 'super_admin' || (await getCohortUserAccess(id, auth.user.id, auth.supabase)).canManage
    if (!canManage) return NextResponse.json({ error: 'Only team managers can change the submit link' }, { status: 403 })

    const body = await request.json().catch(() => ({})) as Record<string, unknown>
    const update: Record<string, unknown> = {}
    if (body.link === 'on') update.submit_token = newToken()
    else if (body.link === 'off') update.submit_token = null
    if (body.tracks !== undefined) update.tracks = cleanTracks(body.tracks)
    if (!Object.keys(update).length) return NextResponse.json({ error: 'Nothing to change' }, { status: 400 })

    const db = createServiceRoleClient() ?? auth.supabase
    const { data, error } = await db.from('cohorts').update(update).eq('cohort_id', id).select('submit_token, tracks').single()
    if (error || !data) return NextResponse.json({ error: 'Failed to save the submit link' }, { status: 500 })
    return NextResponse.json({ submit_token: data.submit_token, tracks: data.tracks ?? [] })
  } catch (error) {
    console.error('[submit-link] manage', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Failed to save the submit link' }, { status: 500 })
  }
}

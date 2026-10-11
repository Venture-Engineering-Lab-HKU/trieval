import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { requireAuth } from '@/lib/server-auth'
import { workspaceCommand, workspaceWriteFailure } from '@/lib/workspace/write-command'

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return null
  return createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const db = serviceClient()
  if (!db) {
    return NextResponse.json({ error: 'Invitation lookup is not configured' }, { status: 500 })
  }

  const { token } = await params
  const { data, error } = await db
    .from('team_invitations')
    .select('email, invited_role, status, expires_at, cohorts(name)')
    .eq('invite_token', token)
    .maybeSingle()

  if (error || !data || data.status !== 'pending' || new Date(data.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: 'Invitation not found or expired' }, { status: 404 })
  }

  const cohort = Array.isArray(data.cohorts) ? data.cohorts[0] : data.cohorts
  return NextResponse.json({
    email: data.email,
    role: data.invited_role === 'admin' ? 'team_admin' : data.invited_role,
    team_name: cohort?.name ?? null,
  })
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  const { token } = await params
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(token)) {
    return NextResponse.json({ error: 'Invitation not found or expired' }, { status: 404 })
  }
  try {
    const result = await workspaceCommand(auth.supabase, 'accept_workspace_invitation', { p_token: token }, 'success')
    return NextResponse.json(result)
  } catch (error) {
    const failure = workspaceWriteFailure(error)
    return NextResponse.json(failure.body, { status: failure.status })
  }
}

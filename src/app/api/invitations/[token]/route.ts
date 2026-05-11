import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { requireAuth } from '@/lib/server-auth'
import { normalizeRoles } from '@/lib/auth'

function serviceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) return null
  return createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } })
}

function roleLabel(role: string): string {
  if (role === 'team_admin') return 'Team Admin'
  return role.charAt(0).toUpperCase() + role.slice(1)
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

  const db = serviceClient()
  if (!db) {
    return NextResponse.json({ error: 'Invitation acceptance is not configured' }, { status: 500 })
  }

  const { token } = await params
  const { data: userData } = await auth.supabase.auth.getUser(auth.token)
  const email = userData.user?.email?.toLowerCase()

  const { data: invitation, error } = await db
    .from('team_invitations')
    .select('invitation_id, cohort_id, email, invited_role, status, expires_at')
    .eq('invite_token', token)
    .maybeSingle()

  if (
    error ||
    !invitation ||
    invitation.status !== 'pending' ||
    new Date(invitation.expires_at).getTime() < Date.now() ||
    invitation.email.toLowerCase() !== email
  ) {
    return NextResponse.json({ error: 'Invitation not found or expired' }, { status: 404 })
  }

  const invitedRole = invitation.invited_role === 'admin' ? 'team_admin' : invitation.invited_role

  const { data: profile } = await db
    .from('profiles')
    .select('role, roles')
    .eq('user_id', auth.user.id)
    .maybeSingle()

  if (!profile) {
    return NextResponse.json({ error: 'Profile not found' }, { status: 404 })
  }

  const roles = normalizeRoles(profile.roles, profile.role)
  const canAcceptRole =
    roles.includes(invitedRole) ||
    (invitedRole === 'team_admin' && roles.includes('admin'))

  if (!canAcceptRole) {
    return NextResponse.json(
      {
        error: `This account is not registered as ${roleLabel(invitedRole)}. Ask a super admin to update the account role before accepting this invitation.`,
      },
      { status: 409 }
    )
  }

  if (invitedRole === 'team_admin') {
    await db
      .from('cohort_admins')
      .upsert({ cohort_id: invitation.cohort_id, user_id: auth.user.id }, { onConflict: 'cohort_id,user_id' })
  } else {
    await db
      .from('cohort_members')
      .upsert(
        { cohort_id: invitation.cohort_id, user_id: auth.user.id, role: invitedRole },
        { onConflict: 'cohort_id,user_id,role' }
      )
  }

  await db
    .from('team_invitations')
    .update({
      status: 'accepted',
      accepted_by: auth.user.id,
      accepted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('invitation_id', invitation.invitation_id)

  return NextResponse.json({ success: true, role: invitedRole, cohort_id: invitation.cohort_id })
}

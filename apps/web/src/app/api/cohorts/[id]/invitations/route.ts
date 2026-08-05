import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { assertCohortOwnership } from '@/lib/workspace/cohort-utils'
type InviteRole = 'entrepreneur' | 'evaluator' | 'team_admin'

function normalizeInviteRole(value: unknown): InviteRole | null {
  if (value === 'entrepreneur' || value === 'evaluator' || value === 'team_admin' || value === 'admin') {
    return value === 'admin' ? 'team_admin' : value
  }
  return null
}

function normalizeEmails(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : [value]
  return raw
    .filter((item): item is string => typeof item === 'string')
    .map((email) => email.trim().toLowerCase())
    .filter((email) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    .filter((email, index, list) => list.indexOf(email) === index)
}

function roleLabel(role: InviteRole): string {
  if (role === 'team_admin') return 'Team Admin'
  return role.charAt(0).toUpperCase() + role.slice(1)
}

function profileCanJoinAs(profile: { role: unknown }, invitedRole: InviteRole): boolean {
  if (invitedRole === 'team_admin') {
    return profile.role === 'team_admin' || profile.role === 'admin'
  }

  return profile.role === invitedRole
}

async function findUserIdByEmail(email: string): Promise<string | null> {
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!serviceRoleKey || !supabaseUrl) return null

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await adminClient.auth.admin.listUsers({ page: 1, perPage: 1000 })
  if (error) return null

  return data.users.find((user) => user.email?.toLowerCase() === email)?.id ?? null
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id } = await params
  if (auth.role !== 'super_admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { data, error } = await auth.supabase
    .from('team_invitations')
    .select('invitation_id, cohort_id, email, invited_role, invite_token, status, accepted_by, accepted_at, expires_at, created_at')
    .eq('cohort_id', id)
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ invitations: data ?? [] })
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) return auth.response

  const { id } = await params
  if (auth.role !== 'super_admin') {
    const owned = await assertCohortOwnership(id, auth.user.id, auth.supabase)
    if (!owned) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const body = await request.json().catch(() => ({}))
  const emails = normalizeEmails((body as { emails?: unknown; email?: unknown }).emails ?? (body as { email?: unknown }).email)
  const invitedRole = normalizeInviteRole((body as { role?: unknown; invited_role?: unknown }).role ?? (body as { invited_role?: unknown }).invited_role)

  if (emails.length === 0) {
    return NextResponse.json({ error: 'At least one valid email is required' }, { status: 400 })
  }

  if (!invitedRole) {
    return NextResponse.json({ error: 'role must be entrepreneur, evaluator, or team_admin' }, { status: 400 })
  }

  const results: Array<{
    email: string
    status: string
    invitation_id?: string
    user_id?: string
    signup_url?: string
    error?: string
  }> = []

  for (const email of emails) {
    const userId = await findUserIdByEmail(email)

    if (userId) {
      const { data: profile } = await auth.supabase
        .from('profiles')
        .select('role')
        .eq('user_id', userId)
        .maybeSingle()

      if (!profile || !profileCanJoinAs(profile, invitedRole)) {
        results.push({
          email,
          status: 'role_mismatch',
          user_id: userId,
          error: `Existing account is not registered as ${roleLabel(invitedRole)}. Change the account role from User Management before adding it to this team role.`,
        })
        continue
      }

      if (invitedRole === 'team_admin') {
        await auth.supabase
          .from('cohort_admins')
          .upsert({ cohort_id: id, user_id: userId, created_by: auth.user.id }, { onConflict: 'cohort_id,user_id' })
      } else {
        await auth.supabase
          .from('cohort_members')
          .upsert({ cohort_id: id, user_id: userId, role: invitedRole }, { onConflict: 'cohort_id,user_id,role' })
      }

      results.push({ email, status: 'joined', user_id: userId })
      continue
    }

    const { data: invitation, error } = await auth.supabase
      .from('team_invitations')
      .insert({
        cohort_id: id,
        email,
        invited_role: invitedRole,
        invited_by: auth.user.id,
      })
      .select('invitation_id, invite_token')
      .single()

    if (error || !invitation) {
      results.push({ email, status: 'failed' })
      continue
    }

    results.push({
      email,
      status: 'invited',
      invitation_id: invitation.invitation_id,
      signup_url: `/auth/signup?invite=${invitation.invite_token}&role=${invitedRole}`,
    })
  }

  return NextResponse.json({ results }, { status: 201 })
}

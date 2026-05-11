import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import { normalizeAppRole, normalizeRoles, profileHasRole, type AppRole, type Profile } from '@/lib/auth'

export async function PATCH(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  const body = await request.json().catch(() => ({}))
  const requestedRole = normalizeAppRole((body as { active_role?: unknown }).active_role)

  const { data: profile, error } = await auth.supabase
    .from('profiles')
    .select('user_id, role, roles, is_active')
    .eq('user_id', auth.user.id)
    .single()

  if (error || !profile?.is_active) {
    return NextResponse.json({ error: 'Profile not found or inactive' }, { status: 403 })
  }

  const roles = normalizeRoles(profile.roles, profile.role)
  const normalizedProfile: Pick<Profile, 'role' | 'roles'> = {
    role: normalizeAppRole(profile.role),
    roles,
  }

  if (!profileHasRole(normalizedProfile, requestedRole)) {
    return NextResponse.json({ error: 'Role is not available on this account' }, { status: 400 })
  }

  const legacyRole: AppRole = requestedRole === 'team_admin' ? 'admin' : requestedRole
  const { error: updateError } = await auth.supabase
    .from('profiles')
    .update({
      active_role: requestedRole,
      role: legacyRole,
    })
    .eq('user_id', auth.user.id)

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 })
  }

  return NextResponse.json({ success: true, active_role: requestedRole })
}

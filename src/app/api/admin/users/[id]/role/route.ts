import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'

const ALLOWED_ROLES = ['super_admin', 'team_admin', 'admin', 'evaluator', 'entrepreneur'] as const
type AllowedRole = typeof ALLOWED_ROLES[number]

function isAllowedRole(v: unknown): v is AllowedRole {
  return ALLOWED_ROLES.includes(v as AllowedRole)
}

// PATCH /api/admin/users/[id]/role — update a user's role (super_admin only)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const { id } = await params

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const role = (body as Record<string, unknown>)?.role

  if (!isAllowedRole(role)) {
    return NextResponse.json(
      { error: `role must be one of: ${ALLOWED_ROLES.join(', ')}` },
      { status: 400 }
    )
  }

  // Prevent a super_admin from demoting themselves
  if (id === auth.user.id && role !== 'super_admin') {
    return NextResponse.json(
      { error: 'You cannot change your own role' },
      { status: 400 }
    )
  }

  const { error } = await auth.supabase
    .from('profiles')
    .update({
      role: role === 'team_admin' ? 'admin' : role,
      roles: role === 'team_admin' || role === 'admin' ? ['team_admin', 'admin', 'entrepreneur'] : [role],
      active_role: role === 'admin' ? 'team_admin' : role,
    })
    .eq('user_id', id)

  if (error) {
    console.error('[PATCH /api/admin/users/[id]/role]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ success: true, role })
}

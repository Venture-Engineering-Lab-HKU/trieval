import { NextRequest, NextResponse } from 'next/server'
import { requireRole, superAdminOnly } from '@/lib/server-auth'
import { createClient } from '@supabase/supabase-js'
import { normalizeRoles } from '@/lib/auth'

// Service-role client — can read auth.users
function getServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !serviceKey) throw new Error('Missing Supabase env vars')
  return createClient(url, serviceKey, { auth: { persistSession: false } })
}

// GET /api/admin/users — list all profiles joined with auth email (super_admin only)
// Query params: ?role=admin|evaluator|entrepreneur|super_admin  (optional)
export async function GET(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response

  const { searchParams } = new URL(request.url)
  const roleFilter = searchParams.get('role')

  // 1. Fetch profiles
  const profileQuery = auth.supabase
    .from('profiles')
    .select('user_id, full_name, organization, expertise, role, roles, active_role, is_active, created_at')
    .order('created_at', { ascending: false })

  const { data: profiles, error: profilesError } = await profileQuery

  if (profilesError) {
    console.error('[GET /api/admin/users] profiles error:', profilesError)
    return NextResponse.json({ error: profilesError.message }, { status: 500 })
  }

  const filteredProfiles = (profiles ?? []).filter((profile) => {
    if (!roleFilter) return true
    if (roleFilter === 'team_admin') return profile.role === 'team_admin' || profile.role === 'admin'
    return profile.role === roleFilter
  })

  if (filteredProfiles.length === 0) {
    return NextResponse.json({ users: [] })
  }

  // 2. Fetch auth user emails via admin API (service role only)
  try {
    const serviceClient = getServiceClient()
    const { data: authData, error: authError } = await serviceClient.auth.admin.listUsers({
      perPage: 1000,
    })

    if (authError) {
      // Non-fatal: return profiles without email
      console.warn('[GET /api/admin/users] auth.admin.listUsers error:', authError)
      return NextResponse.json({
        users: filteredProfiles.map((p) => ({ ...p, roles: normalizeRoles(p.roles, p.role), email: null })),
      })
    }

    // Build email lookup map
    const emailMap = new Map<string, string>()
    for (const u of authData.users ?? []) {
      if (u.email) emailMap.set(u.id, u.email)
    }

    const users = filteredProfiles.map((p) => ({
      ...p,
      roles: normalizeRoles(p.roles, p.role),
      email: emailMap.get(p.user_id) ?? null,
    }))

    return NextResponse.json({ users })
  } catch (err) {
    console.error('[GET /api/admin/users] service client error:', err)
    // Fallback: return without email rather than 500
    return NextResponse.json({
      users: filteredProfiles.map((p) => ({ ...p, roles: normalizeRoles(p.roles, p.role), email: null })),
    })
  }
}

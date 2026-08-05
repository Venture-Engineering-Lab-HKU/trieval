import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { normalizeAppRole, normalizeRoles, profileHasRole, type AppRole, type Profile } from '@/lib/auth'

type AuthenticatedUser = {
  id: string
  email?: string
}

type AuthSuccess = {
  user: AuthenticatedUser
  token: string
  supabase: SupabaseClient
}

type RoleAuthSuccess = {
  user: AuthenticatedUser
  role: AppRole
  roles: AppRole[]
  activeRole: AppRole
  token: string
  supabase: SupabaseClient
}

type AuthFailure = {
  response: NextResponse
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

function createUserScopedClient(token: string): SupabaseClient | null {
  if (!supabaseUrl || !anonKey) {
    return null
  }

  return createClient(supabaseUrl, anonKey, {
    global: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

export function createServiceRoleClient(): SupabaseClient | null {
  if (!supabaseUrl || !serviceRoleKey) {
    return null
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  })
}

function getBearerToken(request: NextRequest): string | null {
  const authHeader = request.headers.get('authorization')
  if (!authHeader?.startsWith('Bearer ')) return null
  return authHeader.slice(7).trim() || null
}

export async function requireAuth(request: NextRequest): Promise<AuthSuccess | AuthFailure> {
  const token = getBearerToken(request)
  if (!token) {
    return {
      response: NextResponse.json({ error: 'Unauthorized: missing bearer token' }, { status: 401 }),
    }
  }

  const userClient = createUserScopedClient(token)
  if (!userClient) {
    return {
      response: NextResponse.json(
        { error: 'Server auth is not configured. Missing NEXT_PUBLIC_SUPABASE_* env vars.' },
        { status: 500 }
      ),
    }
  }

  // getClaims verifies the JWT against Supabase's cached JWKS when the project
  // uses asymmetric signing. Unlike getUser, it avoids an Auth server round trip
  // on every API request while retaining signature and expiry validation.
  const { data, error } = await userClient.auth.getClaims(token)
  if (error || !data?.claims?.sub) {
    return {
      response: NextResponse.json({ error: 'Unauthorized: invalid token' }, { status: 401 }),
    }
  }

  return {
    user: {
      id: data.claims.sub,
      email: typeof data.claims.email === 'string' ? data.claims.email : undefined,
    },
    token,
    supabase: userClient,
  }
}

export async function requireRole(
  request: NextRequest,
  allowedRoles: AppRole[]
): Promise<RoleAuthSuccess | AuthFailure> {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth

  if (!auth.supabase) {
    return {
      response: NextResponse.json(
        { error: 'Server auth is not configured. Missing NEXT_PUBLIC_SUPABASE_* env vars.' },
        { status: 500 }
      ),
    }
  }

  const { data: profile, error } = await auth.supabase
    .from('profiles')
    .select('user_id, role, roles, active_role, is_active')
    .eq('user_id', auth.user.id)
    .single()

  if (error || !profile) {
    return {
      response: NextResponse.json(
        { error: 'Forbidden: profile not found. Apply phase3 role/auth schema first.' },
        { status: 403 }
      ),
    }
  }

  if (!profile.is_active) {
    return {
      response: NextResponse.json({ error: 'Forbidden: account is inactive' }, { status: 403 }),
    }
  }

  const legacyRole = normalizeAppRole(profile.role)
  const roles = legacyRole === 'super_admin' || legacyRole === 'admin'
    ? ['super_admin' as const]
    : normalizeRoles(profile.roles, profile.role)
  const activeRole = legacyRole === 'super_admin' || legacyRole === 'admin'
    ? 'super_admin'
    : roles.includes(normalizeAppRole(profile.active_role))
      ? normalizeAppRole(profile.active_role)
      : roles[0]
  const normalizedProfile: Pick<Profile, 'role' | 'roles'> = {
    role: legacyRole,
    roles,
  }
  let allowedRole = allowedRoles.find((role) => profileHasRole(normalizedProfile, role))

  if (!allowedRole && allowedRoles.includes('team_admin')) {
    const { data: cohortAdmin } = await auth.supabase
      .from('cohort_admins')
      .select('cohort_admin_id')
      .eq('user_id', auth.user.id)
      .limit(1)
      .maybeSingle()

    if (cohortAdmin) {
      allowedRole = 'team_admin'
    }
  }

  if (!allowedRole) {
    return {
      response: NextResponse.json({ error: 'Forbidden: insufficient role permissions' }, { status: 403 }),
    }
  }

  return {
    user: auth.user,
    role: allowedRole,
    roles,
    activeRole,
    token: auth.token,
    supabase: auth.supabase,
  }
}

/**
 * Use in API routes accessible by BOTH super_admin and admin (program lead).
 * Example: uploading decks, running evaluations, human assignments.
 */
export function adminRoles(): AppRole[] {
  return ['super_admin', 'team_admin', 'admin']
}

/**
 * Use in API routes accessible ONLY by super_admin.
 * Example: global settings, system judges, creating cohorts.
 */
export function superAdminOnly(): AppRole[] {
  return ['super_admin']
}

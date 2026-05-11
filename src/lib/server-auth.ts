import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { AppRole } from '@/lib/auth'

type AuthSuccess = {
  user: User
  token: string
  supabase: SupabaseClient
}

type RoleAuthSuccess = {
  user: User
  role: AppRole
  token: string
  supabase: SupabaseClient
}

type AuthFailure = {
  response: NextResponse
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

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

  const { data, error } = await userClient.auth.getUser(token)
  if (error || !data?.user) {
    return {
      response: NextResponse.json({ error: 'Unauthorized: invalid token' }, { status: 401 }),
    }
  }

  return { user: data.user, token, supabase: userClient }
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
    .select('role, is_active')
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

  const role = profile.role as AppRole
  if (!allowedRoles.includes(role)) {
    return {
      response: NextResponse.json({ error: 'Forbidden: insufficient role permissions' }, { status: 403 }),
    }
  }

  return {
    user: auth.user,
    role,
    token: auth.token,
    supabase: auth.supabase,
  }
}

/**
 * Use in API routes accessible by BOTH super_admin and admin (program lead).
 * Example: uploading decks, running evaluations, human assignments.
 */
export function adminRoles(): AppRole[] {
  return ['super_admin', 'admin']
}

/**
 * Use in API routes accessible ONLY by super_admin.
 * Example: global settings, system judges, creating cohorts.
 */
export function superAdminOnly(): AppRole[] {
  return ['super_admin']
}

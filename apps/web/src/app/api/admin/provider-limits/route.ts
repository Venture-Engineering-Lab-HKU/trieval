import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createServiceRoleClient, requireRole, superAdminOnly } from '@/lib/server-auth'
import { safeProviderError } from '@/lib/provider-control-plane'

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response
  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Server Supabase configuration is incomplete' }, { status: 500 })
  try {
    const [{ data: profiles, error: profileError }, { data: limits, error: limitError }] = await Promise.all([
      db.from('profiles').select('user_id, full_name, role, is_active').order('created_at', { ascending: false }),
      db.from('user_provider_limits').select('user_id, provider, enabled, daily_token_limit, monthly_token_limit, daily_request_limit, monthly_request_limit, max_concurrent_jobs, max_job_duration_seconds, updated_at').order('updated_at', { ascending: false }),
    ])
    if (profileError) throw profileError
    if (limitError) throw limitError
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    if (!url || !key) throw new Error('Missing Supabase service credentials')
    const adminClient = createClient(url, key, { auth: { persistSession: false } })
    const { data: authUsers } = await adminClient.auth.admin.listUsers({ perPage: 1000 })
    const emails = new Map((authUsers?.users || []).map((user) => [user.id, user.email || null]))
    return NextResponse.json({
      users: (profiles || []).map((profile) => ({ ...profile, email: emails.get(profile.user_id) || null })),
      limits: limits || [],
    })
  } catch (error) {
    return NextResponse.json({ error: safeProviderError(error) }, { status: 500 })
  }
}

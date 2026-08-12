import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireAuth } from '@/lib/server-auth'

export async function GET(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response
  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Server Supabase configuration is incomplete' }, { status: 500 })
  const { data, error } = await db
    .from('usage_period_counters')
    .select('provider, period_type, period_start, reserved_tokens, consumed_tokens, reserved_requests, consumed_requests, active_jobs')
    .eq('user_id', auth.user.id)
    .order('period_start', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ usage: data || [] })
}

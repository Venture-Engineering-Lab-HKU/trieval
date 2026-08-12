import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, superAdminOnly } from '@/lib/server-auth'
import { safeProviderError } from '@/lib/provider-control-plane'

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response
  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Server Supabase configuration is incomplete' }, { status: 500 })
  try {
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
    const { data, error } = await db
      .from('provider_usage_events')
      .select('user_id, provider, model, input_tokens, output_tokens, total_tokens, duration_ms, usage_confidence, created_at')
      .gte('created_at', since)
      .order('created_at', { ascending: false })
      .limit(5000)
    if (error) throw error
    const rows = data || []
    const summary = rows.reduce<Record<string, { provider: string; requests: number; total_tokens: number; duration_ms: number }>>((acc, row) => {
      const key = `${row.provider}:${row.model || 'unknown'}`
      const entry = acc[key] || { provider: row.provider, requests: 0, total_tokens: 0, duration_ms: 0 }
      entry.requests += 1
      entry.total_tokens += Number(row.total_tokens || 0)
      entry.duration_ms += Number(row.duration_ms || 0)
      acc[key] = entry
      return acc
    }, {})
    return NextResponse.json({ usage: rows, summary: Object.values(summary), window_start: since })
  } catch (error) {
    return NextResponse.json({ error: safeProviderError(error) }, { status: 500 })
  }
}

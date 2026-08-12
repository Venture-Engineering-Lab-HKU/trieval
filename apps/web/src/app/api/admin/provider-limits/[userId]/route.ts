import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, superAdminOnly } from '@/lib/server-auth'
import { auditProviderAction, isProvider, safeProviderError } from '@/lib/provider-control-plane'

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ userId: string }> }
) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response
  const { userId } = await params
  const body = await request.json().catch(() => null) as Record<string, unknown> | null
  const provider = typeof body?.provider === 'string' ? body.provider : null
  if (!provider || !isProvider(provider)) return NextResponse.json({ error: 'A supported provider is required' }, { status: 400 })
  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Server Supabase configuration is incomplete' }, { status: 500 })
  const integerOrNull = (value: unknown) => value === null || value === '' || value === undefined ? null : Number.isInteger(Number(value)) && Number(value) >= 0 ? Number(value) : null
  try {
    const row = {
      user_id: userId,
      provider,
      enabled: body?.enabled !== false,
      daily_token_limit: integerOrNull(body?.daily_token_limit),
      monthly_token_limit: integerOrNull(body?.monthly_token_limit),
      daily_request_limit: integerOrNull(body?.daily_request_limit),
      monthly_request_limit: integerOrNull(body?.monthly_request_limit),
      max_concurrent_jobs: Math.max(1, Number(body?.max_concurrent_jobs || 1)),
      max_job_duration_seconds: Math.max(60, Number(body?.max_job_duration_seconds || 900)),
      updated_by_user_id: auth.user.id,
    }
    const { data, error } = await db.from('user_provider_limits').upsert(row).select().single()
    if (error) throw error
    await auditProviderAction({ db, actorUserId: auth.user.id, action: 'user_provider_limit_updated', provider, targetId: userId, metadata: { enabled: row.enabled } })
    return NextResponse.json({ limit: data })
  } catch (error) {
    return NextResponse.json({ error: safeProviderError(error) }, { status: 500 })
  }
}

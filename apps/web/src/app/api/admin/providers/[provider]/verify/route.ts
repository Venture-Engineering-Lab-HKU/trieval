import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, superAdminOnly } from '@/lib/server-auth'
import { auditProviderAction, isProvider, safeProviderError, workerRequest } from '@/lib/provider-control-plane'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> }
) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response
  const { provider } = await params
  if (!isProvider(provider)) return NextResponse.json({ error: 'Unsupported provider' }, { status: 400 })
  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Server Supabase configuration is incomplete' }, { status: 500 })

  try {
    const result = await workerRequest(`/verify/${provider}`, { method: 'POST', body: '{}' })
    const ready = Boolean(result.authenticated && result.installed && result.supported)
    await db.from('provider_connections').update({
      status: ready ? 'ready' : 'degraded',
      enabled: ready,
      auth_mode: result.auth_mode || undefined,
      account_label: result.account_label || null,
      default_model: result.default_model || null,
      allowed_models: result.available_models || [],
      last_verified_at: new Date().toISOString(),
      last_error_code: ready ? null : 'PROVIDER_NOT_READY',
      last_error_message: result.message || null,
    }).eq('provider', provider)
    await auditProviderAction({ db, actorUserId: auth.user.id, action: 'provider_connection_verified', provider, metadata: { ready } })
    return NextResponse.json({ connection: result, ready })
  } catch (error) {
    const message = safeProviderError(error)
    await db.from('provider_connections').update({ status: 'error', enabled: false, last_error_code: 'VERIFY_FAILED', last_error_message: message }).eq('provider', provider)
    await auditProviderAction({ db, actorUserId: auth.user.id, action: 'provider_connection_verification_failed', provider, metadata: { message } })
    return NextResponse.json({ error: message }, { status: 502 })
  }
}

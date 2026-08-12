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
    const { data: connection, error: connectionError } = await db
      .from('provider_connections')
      .select('connection_id')
      .eq('provider', provider)
      .single()
    if (connectionError || !connection) return NextResponse.json({ error: 'Provider connection is not seeded' }, { status: 404 })

    const codexChallenge = provider === 'codex'
      ? await workerRequest('/login/codex', { method: 'POST', body: '{}' })
      : null
    const providerMetadata = provider === 'codex'
      ? {
          mode: 'chatgpt_device_code',
          worker_login_id: codexChallenge.login_id,
          instructions: 'Open the verification URL and enter the code. When the login completes, click Verify connection.',
        }
      : {
          mode: 'manual_provisioning',
          instructions: provider === 'claude_code'
            ? 'Provision CLAUDE_CODE_OAUTH_TOKEN or the approved organization credential for the worker, then click Verify connection.'
            : provider === 'gemini_cli'
              ? 'Provision Vertex ADC or the approved Gemini credential for the worker, then click Verify connection.'
              : 'Verify that the Antigravity CLI has supported Linux headless credentials, then click Verify connection.',
        }
    const { data: session, error } = await db
      .from('provider_login_sessions')
      .insert({
        connection_id: connection.connection_id,
        provider,
        status: 'awaiting_user',
        display_url: codexChallenge?.verification_url || null,
        display_code: codexChallenge?.user_code || null,
        expires_at: codexChallenge?.expires_at || new Date(Date.now() + 15 * 60 * 1000).toISOString(),
        created_by_user_id: auth.user.id,
        provider_metadata: providerMetadata,
      })
      .select('login_session_id, provider, status, display_url, display_code, expires_at, provider_metadata')
      .single()
    if (error || !session) throw new Error(error?.message || 'Could not create provider login session')

    await db.from('provider_connections').update({ status: 'authenticating', last_error_code: null, last_error_message: null }).eq('provider', provider)
    await auditProviderAction({ db, actorUserId: auth.user.id, action: 'provider_authentication_started', provider, targetId: connection.connection_id })
    return NextResponse.json({ session })
  } catch (error) {
    return NextResponse.json({ error: safeProviderError(error) }, { status: 500 })
  }
}

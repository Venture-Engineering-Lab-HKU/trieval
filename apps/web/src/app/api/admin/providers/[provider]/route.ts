import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, superAdminOnly } from '@/lib/server-auth'
import { auditProviderAction, isProvider, safeProviderError } from '@/lib/provider-control-plane'

export async function PATCH(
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
    const body = await request.json().catch(() => ({})) as { default_model?: unknown }
    const defaultModel = typeof body.default_model === 'string' ? body.default_model.trim() : ''
    if (!defaultModel) return NextResponse.json({ error: 'A default model is required' }, { status: 400 })

    const { data: connection, error: connectionError } = await db
      .from('provider_connections')
      .select('connection_id, default_model, allowed_models')
      .eq('provider', provider)
      .maybeSingle()
    if (connectionError) throw connectionError
    if (!connection) return NextResponse.json({ error: 'Provider connection is not seeded' }, { status: 404 })

    const allowedModels = Array.isArray(connection.allowed_models)
      ? connection.allowed_models.filter((value): value is string => typeof value === 'string')
      : []
    if (!allowedModels.includes(defaultModel)) {
      return NextResponse.json({ error: 'The selected model is not available for this provider' }, { status: 400 })
    }

    const { data: updated, error: updateError } = await db
      .from('provider_connections')
      .update({ default_model: defaultModel })
      .eq('connection_id', connection.connection_id)
      .select('connection_id, provider, default_model, allowed_models')
      .single()
    if (updateError) throw updateError

    await auditProviderAction({
      db,
      actorUserId: auth.user.id,
      action: 'provider_default_model_changed',
      provider,
      targetId: connection.connection_id,
      metadata: { previous_model: connection.default_model, default_model: defaultModel },
    })

    return NextResponse.json({ connection: updated })
  } catch (error) {
    return NextResponse.json({ error: safeProviderError(error) }, { status: 500 })
  }
}

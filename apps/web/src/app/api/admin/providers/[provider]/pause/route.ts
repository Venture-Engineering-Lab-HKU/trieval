import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, superAdminOnly } from '@/lib/server-auth'
import { auditProviderAction, isProvider, safeProviderError } from '@/lib/provider-control-plane'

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
  const body = await request.json().catch(() => ({})) as { paused?: boolean }
  const paused = body.paused !== false
  try {
    const { error } = await db.from('provider_connections').update({
      status: paused ? 'paused' : 'ready',
      enabled: !paused,
    }).eq('provider', provider)
    if (error) throw error
    await auditProviderAction({ db, actorUserId: auth.user.id, action: paused ? 'provider_paused' : 'provider_resumed', provider })
    return NextResponse.json({ success: true, paused })
  } catch (error) {
    return NextResponse.json({ error: safeProviderError(error) }, { status: 500 })
  }
}

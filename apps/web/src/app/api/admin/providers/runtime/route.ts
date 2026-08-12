import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, superAdminOnly } from '@/lib/server-auth'
import { auditProviderAction, safeProviderError } from '@/lib/provider-control-plane'

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response
  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Server Supabase configuration is incomplete' }, { status: 500 })
  const body = await request.json().catch(() => ({})) as { global_kill_switch?: boolean; maintenance_message?: string | null }
  try {
    const { data, error } = await db.from('provider_runtime_settings').upsert({
      settings_id: true,
      global_kill_switch: Boolean(body.global_kill_switch),
      maintenance_message: body.maintenance_message || null,
      updated_by_user_id: auth.user.id,
    }).select('global_kill_switch, maintenance_message').single()
    if (error) throw error
    await auditProviderAction({ db, actorUserId: auth.user.id, action: data.global_kill_switch ? 'global_provider_kill_switch_enabled' : 'global_provider_kill_switch_disabled' })
    return NextResponse.json({ runtime: data })
  } catch (error) {
    return NextResponse.json({ error: safeProviderError(error) }, { status: 500 })
  }
}

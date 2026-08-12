import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, superAdminOnly } from '@/lib/server-auth'
import { loadProviderConnections, loadProviderWorkers, safeProviderError } from '@/lib/provider-control-plane'

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response
  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Server Supabase configuration is incomplete' }, { status: 500 })

  try {
    const [{ data: settings }, connections, workers] = await Promise.all([
      db.from('provider_runtime_settings').select('global_kill_switch, maintenance_message').eq('settings_id', true).maybeSingle(),
      loadProviderConnections(db),
      loadProviderWorkers(db),
    ])
    return NextResponse.json({
      connections,
      workers,
      runtime: settings || { global_kill_switch: false, maintenance_message: null },
    })
  } catch (error) {
    return NextResponse.json({ error: safeProviderError(error) }, { status: 500 })
  }
}

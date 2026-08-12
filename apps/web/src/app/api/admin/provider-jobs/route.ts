import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole, superAdminOnly } from '@/lib/server-auth'
import { auditProviderAction, isProvider, safeProviderError } from '@/lib/provider-control-plane'

export async function POST(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response
  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Server Supabase configuration is incomplete' }, { status: 500 })

  try {
    const body = await request.json().catch(() => ({})) as { provider?: string; model?: string; prompt?: string }
    if (!body.provider || !isProvider(body.provider)) {
      return NextResponse.json({ error: 'A supported provider is required' }, { status: 400 })
    }
    const prompt = typeof body.prompt === 'string' && body.prompt.trim()
      ? body.prompt.trim().slice(0, 4000)
      : 'Reply with exactly TRIEVAL_WORKER_TEST_OK.'
    const { data: connection, error: connectionError } = await db
      .from('provider_connections')
      .select('connection_id, default_model, status, enabled')
      .eq('provider', body.provider)
      .maybeSingle()
    if (connectionError) throw connectionError
    if (!connection?.enabled || connection.status !== 'ready') {
      return NextResponse.json({ error: 'Provider is not ready. Connect and verify it first.' }, { status: 409 })
    }

    const { data, error } = await db.rpc('admit_provider_job', {
      p_user_id: auth.user.id,
      p_provider: body.provider,
      p_connection_id: connection.connection_id,
      p_evaluation_job_id: null,
      p_model: typeof body.model === 'string' && body.model.trim() ? body.model.trim() : connection.default_model,
      p_estimated_tokens: 2048,
      p_idempotency_key: `admin-test:${auth.user.id}:${randomUUID()}`,
      p_input_reference: { kind: 'admin_test', prompt },
      p_metadata: { initiated_by: 'provider_control_dashboard' },
    })
    if (error) throw error
    const admission = Array.isArray(data) ? data[0] : data
    if (admission?.job_status !== 'queued') {
      return NextResponse.json({ error: admission?.error_code || 'Provider job was rejected' }, { status: 409 })
    }
    await auditProviderAction({
      db,
      actorUserId: auth.user.id,
      action: 'provider_test_job_queued',
      provider: body.provider,
      targetId: admission.provider_job_id,
      metadata: { prompt_length: prompt.length },
    })
    return NextResponse.json({ provider_job_id: admission.provider_job_id, status: admission.job_status }, { status: 202 })
  } catch (error) {
    return NextResponse.json({ error: safeProviderError(error) }, { status: 500 })
  }
}

export async function GET(request: NextRequest) {
  const auth = await requireRole(request, superAdminOnly())
  if ('response' in auth) return auth.response
  const db = createServiceRoleClient()
  if (!db) return NextResponse.json({ error: 'Server Supabase configuration is incomplete' }, { status: 500 })
  try {
    const limit = Math.min(Number(new URL(request.url).searchParams.get('limit') || 50), 200)
    const { data, error } = await db
      .from('provider_jobs')
      .select('provider_job_id, evaluation_job_id, requested_by_user_id, provider, model_requested, model_resolved, status, attempt_count, error_code, redacted_error_message, created_at, started_at, completed_at')
      .order('created_at', { ascending: false })
      .limit(limit)
    if (error) throw error
    return NextResponse.json({ jobs: data || [] })
  } catch (error) {
    return NextResponse.json({ error: safeProviderError(error) }, { status: 500 })
  }
}

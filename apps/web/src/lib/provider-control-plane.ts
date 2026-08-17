import type { SupabaseClient } from '@supabase/supabase-js'
import { PROVIDER_LABELS, PROVIDERS, type Provider, type ProviderStatus } from '@trieval/provider-contracts'

export type ProviderConnection = {
  connection_id: string
  provider: Provider
  display_name: string
  auth_mode: string
  status: ProviderStatus
  account_label: string | null
  plan_label: string | null
  default_model: string | null
  allowed_models: string[]
  enabled: boolean
  last_verified_at: string | null
  last_error_code: string | null
  last_error_message: string | null
  updated_at: string
}

export type ProviderWorker = {
  worker_id: string
  worker_name: string
  hostname: string | null
  version: string | null
  status: string
  supported_providers: Provider[]
  last_heartbeat_at: string | null
  active_job_count: number
}

export function isProvider(value: string): value is Provider {
  return (PROVIDERS as readonly string[]).includes(value)
}

export function providerLabel(provider: Provider) {
  return PROVIDER_LABELS[provider]
}

export async function loadProviderConnections(db: SupabaseClient): Promise<ProviderConnection[]> {
  const { data, error } = await db
    .from('provider_connections')
    .select('connection_id, provider, display_name, auth_mode, status, account_label, plan_label, default_model, allowed_models, enabled, last_verified_at, last_error_code, last_error_message, updated_at')
    .order('provider')
  if (error) throw new Error(error.message)
  return (data ?? []).map((row) => ({
    ...row,
    allowed_models: Array.isArray(row.allowed_models) ? row.allowed_models.filter((value): value is string => typeof value === 'string') : [],
  })) as ProviderConnection[]
}

export async function loadProviderWorkers(db: SupabaseClient): Promise<ProviderWorker[]> {
  const { data, error } = await db
    .from('provider_workers')
    .select('worker_id, worker_name, hostname, version, status, supported_providers, last_heartbeat_at, active_job_count')
    .order('last_heartbeat_at', { ascending: false })
  if (error) throw new Error(error.message)
  return (data ?? []).map((row) => ({
    ...row,
    supported_providers: Array.isArray(row.supported_providers)
      ? row.supported_providers.filter((value): value is Provider => typeof value === 'string' && isProvider(value))
      : [],
  })) as ProviderWorker[]
}

export async function workerRequest(path: string, init: RequestInit = {}) {
  const baseUrl = process.env.TRIEVAL_WORKER_CONTROL_URL
  const secret = process.env.TRIEVAL_WORKER_CONTROL_SECRET
  if (!baseUrl || !secret) {
    throw new Error('The Linux provider worker control endpoint is not configured.')
  }
  let response: Response
  try {
    response = await fetch(`${baseUrl.replace(/\/$/, '')}${path}`, {
      ...init,
      headers: {
        ...(init.headers || {}),
        Authorization: `Bearer ${secret}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store',
      signal: init.signal || AbortSignal.timeout(15_000),
    })
  } catch (error) {
    if (error instanceof Error && error.name === 'TimeoutError') {
      throw new Error('The Linux provider worker did not respond within 15 seconds.')
    }
    throw error
  }
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    throw new Error(typeof payload.error === 'string' ? payload.error : `Provider worker returned ${response.status}`)
  }
  return payload
}

export async function auditProviderAction(input: {
  db: SupabaseClient
  actorUserId: string
  action: string
  provider?: string | null
  targetId?: string | null
  metadata?: Record<string, unknown>
}) {
  const { error } = await input.db.from('provider_audit_events').insert({
    actor_user_id: input.actorUserId,
    action: input.action,
    provider: input.provider || null,
    target_id: input.targetId || null,
    metadata: input.metadata || {},
  })
  if (error) console.warn('[provider-control-plane] audit insert failed:', error.message)
}

export function safeProviderError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  return message
    .replace(/(?:sk|pk|rk)-[A-Za-z0-9_-]{12,}/g, '[redacted-key]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [redacted-token]')
    .slice(0, 2000)
}

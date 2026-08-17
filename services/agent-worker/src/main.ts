import http from 'node:http'
import os from 'node:os'
import { createClient } from '@supabase/supabase-js'
import type { Provider, ProviderCapabilities, WorkerJob } from '@trieval/provider-contracts'
import { config } from './config.ts'
import { CodexAppServer, executeCodex, verifyCodex } from './providers/codex.ts'
import { prepareRepresentationJob } from './representation-preparation.ts'

const db = createClient(config.supabaseUrl, config.serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

let stopping = false
let workerHeartbeatTimer: NodeJS.Timeout | null = null
const loginSessions = new Map<string, {
  session: CodexAppServer
  status: 'pending' | 'completed' | 'failed' | 'cancelled'
  error?: string
}>()

async function heartbeat(status: 'starting' | 'healthy' | 'draining' | 'unhealthy' | 'offline' = 'healthy') {
  const { count } = await db
    .from('provider_jobs')
    .select('provider_job_id', { count: 'exact', head: true })
    .eq('lease_owner', config.workerName)
    .in('status', ['leased', 'running'])
  await db.from('provider_workers').upsert({
    worker_name: config.workerName,
    hostname: os.hostname(),
    version: config.workerVersion,
    status,
    supported_providers: config.supportedProviders,
    active_job_count: count || 0,
    last_heartbeat_at: new Date().toISOString(),
  }, { onConflict: 'worker_name' })
}

async function capabilities(provider: Provider): Promise<ProviderCapabilities> {
  if (provider === 'codex') return verifyCodex()
  return {
    provider,
    installed: false,
    authenticated: false,
    supported: false,
    available_models: [],
    message: `${provider} worker adapter is not enabled on this worker yet.`,
  }
}

async function startCodexLogin() {
  const session = new CodexAppServer()
  try {
    await session.start()
    const result = await session.request('account/login/start', {
      type: 'chatgptDeviceCode',
    })
    const loginId = typeof result.loginId === 'string' ? result.loginId : null
    const verificationUrl = typeof result.verificationUrl === 'string' ? result.verificationUrl : null
    const userCode = typeof result.userCode === 'string' ? result.userCode : null
    if (!loginId || !verificationUrl || !userCode) throw new Error('Codex did not return a device-code login challenge')
    loginSessions.set(loginId, { session, status: 'pending' })
    void session.waitForMessage((message) => {
      const params = message.params && typeof message.params === 'object' ? message.params as Record<string, unknown> : {}
      return message.method === 'account/login/completed' && params.loginId === loginId
    }, 15 * 60 * 1000).then((message) => {
      const state = loginSessions.get(loginId)
      if (!state) return
      const params = message.params && typeof message.params === 'object' ? message.params as Record<string, unknown> : {}
      state.status = params.success === true ? 'completed' : 'failed'
      if (typeof params.error === 'string') state.error = params.error
      session.stop()
    }).catch((error) => {
      const state = loginSessions.get(loginId)
      if (!state) return
      state.status = 'failed'
      state.error = error instanceof Error ? error.message : 'Codex login timed out'
      session.stop()
    })
    return {
      login_id: loginId,
      verification_url: verificationUrl,
      user_code: userCode,
      expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
    }
  } catch (error) {
    session.stop()
    throw error
  }
}

async function cancelCodexLogin(loginId: string) {
  const state = loginSessions.get(loginId)
  if (!state) return false
  if (state.status === 'pending') {
    await state.session.request('account/login/cancel', { loginId }).catch(() => undefined)
    state.status = 'cancelled'
    state.session.stop()
  }
  return true
}

async function execute(job: WorkerJob) {
  if (job.provider === 'codex') return executeCodex(job)
  throw new Error(`${job.provider} is not enabled on this worker`)
}

async function processOneRepresentationJob() {
  const { data, error } = await db.rpc('claim_deck_representation_job', {
    p_worker_name: config.workerName,
    p_lease_seconds: config.leaseSeconds,
  })
  if (error) throw error
  const job = (data?.[0] || data) as {
    preparation_job_id?: string
    status?: string
  } | null
  if (!job?.preparation_job_id) return false

  const jobHeartbeatTimer = setInterval(() => {
    void db.rpc('heartbeat_deck_representation_job', {
      p_preparation_job_id: job.preparation_job_id,
      p_worker_name: config.workerName,
      p_lease_seconds: config.leaseSeconds,
    })
  }, Math.max(config.leaseSeconds * 500, 30_000))
  try {
    const artifactId = await prepareRepresentationJob(db, job.preparation_job_id)
    const { error: finalizeError } = await db.rpc('finalize_deck_representation_job', {
      p_preparation_job_id: job.preparation_job_id,
      p_worker_name: config.workerName,
      p_status: 'completed',
      p_artifact_id: artifactId,
      p_error_message: null,
    })
    if (finalizeError) throw finalizeError
  } catch (error) {
    await db.rpc('finalize_deck_representation_job', {
      p_preparation_job_id: job.preparation_job_id,
      p_worker_name: config.workerName,
      p_status: 'failed',
      p_artifact_id: null,
      p_error_message: error instanceof Error ? error.message : 'Representation preparation failed',
    })
  } finally {
    clearInterval(jobHeartbeatTimer)
  }
  return true
}

async function processOne() {
  const { data, error } = await db.rpc('claim_provider_job', {
    p_worker_name: config.workerName,
    p_supported_providers: config.supportedProviders,
    p_lease_seconds: config.leaseSeconds,
  })
  if (error) throw error
  const job = (data?.[0] || data) as WorkerJob | null
  if (!job?.provider_job_id) return false

  const inputReference = job.input_reference && typeof job.input_reference === 'object' ? job.input_reference : {}
  const typedJob = { ...job, input_reference: inputReference, metadata: job.metadata || {} } as WorkerJob
  const jobHeartbeatTimer = setInterval(() => {
    void db.rpc('heartbeat_provider_job', {
      p_provider_job_id: typedJob.provider_job_id,
      p_worker_name: config.workerName,
      p_lease_seconds: config.leaseSeconds,
    })
  }, Math.max(config.leaseSeconds * 500, 30_000))
  try {
    const result = await execute(typedJob)
    const { error: finalizeError } = await db.rpc('finalize_provider_job', {
      p_provider_job_id: typedJob.provider_job_id,
      p_worker_name: config.workerName,
      p_status: 'succeeded',
      p_model_resolved: result.model || null,
      p_error_code: null,
      p_error_message: null,
      p_usage: { ...result.usage, result: result.result || null },
    })
    if (finalizeError) throw finalizeError
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Provider job failed'
    await db.rpc('finalize_provider_job', {
      p_provider_job_id: typedJob.provider_job_id,
      p_worker_name: config.workerName,
      p_status: 'failed',
      p_model_resolved: null,
      p_error_code: 'WORKER_EXECUTION_ERROR',
      p_error_message: message.slice(0, 2000),
      p_usage: { usage_confidence: 'unavailable' },
    })
  } finally {
    clearInterval(jobHeartbeatTimer)
  }
  return true
}

async function processOneEvaluationOrchestrationJob() {
  if (!config.webBaseUrl || !config.controlSecret) return false

  const { data, error } = await db.rpc('claim_evaluation_orchestration_job', {
    p_worker_name: config.workerName,
    p_lease_seconds: config.leaseSeconds,
  })
  if (error) throw error
  const job = (data?.[0] || data) as { job_id?: string } | null
  if (!job?.job_id) return false

  const heartbeatTimer = setInterval(() => {
    void db.rpc('heartbeat_evaluation_orchestration_job', {
      p_job_id: job.job_id,
      p_worker_name: config.workerName,
      p_lease_seconds: config.leaseSeconds,
    }).then(({ error: heartbeatError }) => {
      if (heartbeatError) console.error('[agent-worker] evaluation heartbeat failed:', heartbeatError)
    })
  }, Math.max(config.leaseSeconds * 500, 30_000))

  try {
    const baseUrl = config.webBaseUrl.replace(/\/$/, '')
    const response = await fetch(`${baseUrl}/api/internal/evaluation-jobs/run`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${config.controlSecret}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ job_id: job.job_id }),
      signal: AbortSignal.timeout(config.evaluationRequestTimeoutMs),
    })
    const payload = await response.json().catch(() => ({})) as {
      status?: string
      error?: string
      retry_after_seconds?: number
      provider_job_ids?: string[]
    }
    if (response.status === 202 || payload.status === 'waiting_for_representation') {
      // A 202 is an expected durable wait for representation preparation,
      // provider capacity, or provider execution. Do not spend an
      // orchestration attempt for normal background progress.
      console.info('[agent-worker] evaluation deferred', {
        job_id: job.job_id,
        status: payload.status || 'accepted',
        provider_job_count: payload.provider_job_ids?.length || 0,
        retry_after_seconds: payload.retry_after_seconds || 10,
      })
      const { error: deferError } = await db.rpc('defer_evaluation_orchestration_job', {
        p_job_id: job.job_id,
        p_worker_name: config.workerName,
        p_error_message: payload.error || 'Waiting for controlled representation preparation',
        p_delay_seconds: payload.retry_after_seconds || 10,
      })
      if (deferError) throw deferError
    } else if (response.ok && ['completed', 'failed', 'partial'].includes(payload.status || '')) {
      await db.rpc('finalize_evaluation_orchestration_job', {
        p_job_id: job.job_id,
        p_worker_name: config.workerName,
        p_status: payload.status === 'failed' ? 'failed' : 'completed',
        p_error_message: payload.status === 'failed' ? payload.error || 'Evaluation failed' : null,
      })
    } else {
      await db.rpc('release_evaluation_orchestration_job', {
        p_job_id: job.job_id,
        p_worker_name: config.workerName,
        p_error_message: payload.error || `Evaluation endpoint returned HTTP ${response.status}`,
        p_delay_seconds: response.status === 409 ? 30 : 5,
      })
    }
  } catch (error) {
    // A timed-out Vercel attempt may have been killed while the provider job
    // remained durable. Release the parent for an idempotent retry; existing
    // provider idempotency keys prevent duplicate Codex work.
    await db.rpc('release_evaluation_orchestration_job', {
      p_job_id: job.job_id,
      p_worker_name: config.workerName,
      p_error_message: error instanceof Error ? error.message : 'Evaluation endpoint request failed',
      p_delay_seconds: 5,
    }).then(({ error: releaseError }) => {
      if (releaseError) console.error('[agent-worker] evaluation release failed:', releaseError)
    })
  } finally {
    clearInterval(heartbeatTimer)
  }
  return true
}

async function orchestrationLoop() {
  if (!config.webBaseUrl || !config.controlSecret) {
    console.warn('[agent-worker] durable evaluation orchestration disabled: TRIEVAL_WEB_BASE_URL and TRIEVAL_WORKER_CONTROL_SECRET are required')
    return
  }
  while (!stopping) {
    try {
      const processed = await processOneEvaluationOrchestrationJob()
      if (!processed) await new Promise((resolve) => setTimeout(resolve, config.pollMs))
    } catch (error) {
      console.error('[agent-worker] evaluation orchestration error:', error instanceof Error ? error.message : error)
      await new Promise((resolve) => setTimeout(resolve, Math.max(config.pollMs, 3000)))
    }
  }
}

async function loop() {
  await heartbeat('starting')
  await heartbeat('healthy')
  void orchestrationLoop()
  workerHeartbeatTimer = setInterval(() => {
    void heartbeat().catch((error) => console.error('[agent-worker] heartbeat failed:', error))
  }, 30_000)
  while (!stopping) {
    try {
      const processed = await processOneRepresentationJob() || await processOne()
      if (!processed) await new Promise((resolve) => setTimeout(resolve, config.pollMs))
    } catch (error) {
      console.error('[agent-worker]', error instanceof Error ? error.message : error)
      await heartbeat('unhealthy').catch(() => undefined)
      await new Promise((resolve) => setTimeout(resolve, Math.max(config.pollMs, 3000)))
    }
  }
  if (workerHeartbeatTimer) clearInterval(workerHeartbeatTimer)
  await heartbeat('offline').catch(() => undefined)
}

function authorized(request: http.IncomingMessage): boolean {
  if (!config.controlSecret) return false
  return request.headers.authorization === `Bearer ${config.controlSecret}`
}

function jsonResponse(response: http.ServerResponse, status: number, payload: unknown) {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' })
  response.end(JSON.stringify(payload))
}

const controlServer = http.createServer(async (request, response) => {
  if (!authorized(request)) return jsonResponse(response, 401, { error: 'Unauthorized' })
  if (request.method === 'GET' && request.url === '/health') {
    return jsonResponse(response, 200, { ok: true, worker: config.workerName, providers: config.supportedProviders })
  }
  if (request.method === 'POST' && request.url === '/login/codex') {
    if (!config.supportedProviders.includes('codex')) {
      return jsonResponse(response, 400, { error: 'Codex is not enabled on this worker' })
    }
    try {
      return jsonResponse(response, 200, await startCodexLogin())
    } catch (error) {
      return jsonResponse(response, 502, { error: error instanceof Error ? error.message : 'Codex login could not start' })
    }
  }
  if (request.method === 'GET' && request.url?.startsWith('/login/status/')) {
    const loginId = request.url.split('/').pop() || ''
    const state = loginSessions.get(loginId)
    if (!state) return jsonResponse(response, 404, { error: 'Login session not found' })
    return jsonResponse(response, 200, { login_id: loginId, status: state.status, error: state.error || null })
  }
  if (request.method === 'POST' && request.url?.startsWith('/login/cancel/')) {
    const loginId = request.url.split('/').pop() || ''
    if (!await cancelCodexLogin(loginId)) return jsonResponse(response, 404, { error: 'Login session not found' })
    return jsonResponse(response, 200, { login_id: loginId, status: 'cancelled' })
  }
  if (request.method === 'POST' && request.url?.startsWith('/verify/')) {
    const provider = request.url.split('/').pop() as Provider
    if (!config.supportedProviders.includes(provider)) {
      return jsonResponse(response, 400, { error: 'Provider is not enabled on this worker' })
    }
    try {
      return jsonResponse(response, 200, await capabilities(provider))
    } catch (error) {
      return jsonResponse(response, 502, { error: error instanceof Error ? error.message : 'Provider verification failed' })
    }
  }
  return jsonResponse(response, 404, { error: 'Not found' })
})

controlServer.listen(config.controlPort, config.controlHost)
void loop()

process.on('SIGTERM', () => { stopping = true })
process.on('SIGINT', () => { stopping = true })

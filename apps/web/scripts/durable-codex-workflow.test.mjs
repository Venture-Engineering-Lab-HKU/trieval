import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const files = {
  reviewer: new URL('../src/lib/evaluation-agent/codex-reviewer.ts', import.meta.url),
  route: new URL('../src/app/api/internal/evaluation-jobs/run/route.ts', import.meta.url),
  progress: new URL('../src/lib/evaluation-agent/progress.ts', import.meta.url),
  worker: new URL('../../../services/agent-worker/src/main.ts', import.meta.url),
  workerConfig: new URL('../../../services/agent-worker/src/config.ts', import.meta.url),
  migration: new URL('../../../infra/supabase/migrations/20260817050747_durable_codex_evaluation_workflow.sql', import.meta.url),
  waitMigration: new URL('../../../infra/supabase/migrations/20260817052536_distinguish_orchestration_waits_from_failures.sql', import.meta.url),
  legacyWaitMigration: new URL('../../../infra/supabase/migrations/20260817053156_recognize_legacy_worker_wait_messages.sql', import.meta.url),
  capacityMigration: new URL('../../../infra/supabase/migrations/20260817053433_reconcile_provider_capacity_on_admission.sql', import.meta.url),
}

async function source(name) {
  return readFile(files[name], 'utf8')
}

test('Vercel Codex reviewer performs a single durable status read without polling', async () => {
  const reviewer = await source('reviewer')
  assert.doesNotMatch(reviewer, /waitForCodexJob/)
  assert.doesNotMatch(reviewer, /for\s*\(\s*;\s*;\s*\)/)
  assert.doesNotMatch(reviewer, /setTimeout\s*\(/)
  assert.match(reviewer, /readCodexJobOnce/)
  assert.match(reviewer, /waiting_for_provider_capacity/)
  assert.match(reviewer, /waiting_for_provider/)
})

test('internal orchestration route is bounded and maps durable waits to HTTP 202', async () => {
  const route = await source('route')
  assert.match(route, /export const maxDuration = 60/)
  assert.match(route, /outcome\.status === 'waiting_for_representation'/)
  assert.match(route, /outcome\.status === 'waiting_for_provider_capacity'/)
  assert.match(route, /outcome\.status === 'waiting_for_provider'/)
  assert.match(route, /\{ status: 202 \}/)
})

test('progress updates cannot revive terminal evaluation jobs', async () => {
  const progress = await source('progress')
  assert.match(progress, /\.in\('status', \['queued', 'running'\]\)/)
  assert.match(progress, /if \(!updatedJob\) return false/)
})

test('provider admission resolves idempotency before capacity and reserves once', async () => {
  const migration = await source('migration')
  const idempotencyLock = migration.indexOf('pg_advisory_xact_lock')
  const existingLookup = migration.indexOf('WHERE idempotency_key = p_idempotency_key')
  const concurrencyCheck = migration.indexOf("'CONCURRENCY_LIMIT'")
  const providerInsert = migration.indexOf('INSERT INTO public.provider_jobs')
  const reservationUpdate = migration.indexOf('SET reserved_tokens = reserved_tokens + v_tokens')

  assert.ok(idempotencyLock >= 0)
  assert.ok(existingLookup > idempotencyLock)
  assert.ok(concurrencyCheck > existingLookup)
  assert.ok(providerInsert > concurrencyCheck)
  assert.ok(reservationUpdate > providerInsert)
  assert.doesNotMatch(migration, /ON CONFLICT \(idempotency_key\)/)
})

test('exhausted orchestration jobs fail explicitly instead of becoming unclaimable', async () => {
  const migration = await source('migration')
  assert.match(migration, /attempt_count >= q\.max_attempts/)
  assert.match(migration, /Evaluation orchestration exhausted its retry budget/)
  assert.match(migration, /SET status = 'failed',[\s\S]*current_step = 'failed'/)
})

test('worker treats HTTP 202 as durable progress and has a bounded request timeout', async () => {
  const [worker, config] = await Promise.all([source('worker'), source('workerConfig')])
  assert.match(worker, /response\.status === 202/)
  assert.match(worker, /defer_evaluation_orchestration_job/)
  assert.match(worker, /p_status: payload\.status === 'failed' \? 'failed' : 'completed'/)
  assert.match(config, /TRIEVAL_EVALUATION_REQUEST_TIMEOUT_MS \|\| 75_000/)
})

test('public evaluation routes enqueue work instead of running it in Vercel requests', async () => {
  const routePaths = [
    '../src/app/api/evaluations/generate/route.ts',
    '../src/app/api/user/branches/[id]/run/route.ts',
    '../src/app/api/comparison-groups/[id]/run/route.ts',
  ]
  const routes = await Promise.all(
    routePaths.map((path) => readFile(new URL(path, import.meta.url), 'utf8')),
  )
  for (const route of routes) {
    assert.doesNotMatch(route, /runEvaluationJob\s*\(/)
  }
})

test('normal asynchronous waits do not consume orchestration failure attempts', async () => {
  const [migration, legacyMigration] = await Promise.all([
    source('waitMigration'),
    source('legacyWaitMigration'),
  ])
  assert.match(migration, /HTTP\[\[:space:\]\]\+202/)
  assert.match(migration, /attempt_count = q\.attempt_count \+ 1/)
  assert.doesNotMatch(migration, /SET status = 'leased',[\s\S]{0,250}attempt_count/)
  assert.match(legacyMigration, /\^Waiting for /)
  assert.match(legacyMigration, /Codex reviewer job is queued or running/)
})

test('provider admission reconciles stale capacity from durable provider jobs', async () => {
  const migration = await source('capacityMigration')
  assert.match(migration, /v_actual_active_jobs/)
  assert.match(migration, /status IN \('queued', 'leased', 'running', 'cancel_requested'\)/)
  assert.match(migration, /v_daily\.active_jobs := v_actual_active_jobs/)
})

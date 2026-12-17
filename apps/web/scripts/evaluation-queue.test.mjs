import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { before, beforeEach, test } from 'node:test'
import { loadWebSource } from './test-support/load-web-source.mjs'

// The scoring queue (migration 54) on an in-process Postgres (PGlite) with the
// real queue.ts and a scripted stand-in for the job runner. No provider,
// network, live database, Supabase Vault/pg_cron or development server is
// used; the cron/net/vault parts are fixtures. PGlite has one connection, so
// cross-connection locking is not proven here.

const { PGlite } = await import(process.env.PROFILE_SQL_TEST_MODULE || '@electric-sql/pglite')
const migration = readFileSync(new URL('../../../infra/supabase/migrations/54_evaluation_queue.sql', import.meta.url), 'utf8')
const rollback = readFileSync(new URL('../../../infra/supabase/manual/evaluation_queue_rollback.sql', import.meta.url), 'utf8')
const CONFIG = { maxRunning: 5, maxAttempts: 3, retryDelaysSeconds: [0, 0], staleAfterMinutes: 10, startNewForSeconds: 60 }
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

let pg, abandoned
const one = async (query, params) => (await pg.query(query, params)).rows[0]
const all = async (query, params) => (await pg.query(query, params)).rows

/** The supabase-js calls queue.ts makes, translated to SQL on PGlite. */
function pgClient() {
  return {
    async rpc(name, args = {}) {
      const keys = Object.keys(args)
      try {
        const rows = await all(`SELECT * FROM public.${name}(${keys.map((key, i) => `${key} => $${i + 1}`).join(', ')})`, keys.map((key) => args[key]))
        const value = rows.length === 1 && Object.keys(rows[0]).length === 1 && name !== 'evaluation_queue_claim' && name !== 'evaluation_queue_recover'
          ? Object.values(rows[0])[0] : rows
        return { data: value, error: null }
      } catch (error) { return { data: null, error: { message: error.message } } }
    },
    from(table) {
      const where = [], params = []
      let action = null, payload = null, returning = null, single = false
      const chain = {
        update(values) { action = 'update'; payload = values; return chain },
        insert(values) { action = 'insert'; payload = values; return chain },
        delete() { action = 'delete'; return chain },
        select(columns) { if (!action) action = 'select'; returning = columns; return chain },
        eq(column, value) { params.push(value); where.push(`${column} = $${params.length}`); return chain },
        in(column, values) { params.push(values); where.push(`${column} = ANY($${params.length})`); return chain },
        maybeSingle() { single = true; return chain },
        single() { single = true; return chain },
        then(resolve, reject) { return run().then(resolve, reject) },
      }
      async function run() {
        try {
          let query
          const whereSql = where.length ? ` WHERE ${where.join(' AND ')}` : ''
          if (action === 'update') {
            const keys = Object.keys(payload)
            const sets = keys.map((key) => { params.push(payload[key]); return `${key} = $${params.length}` })
            query = `UPDATE public.${table} SET ${sets.join(', ')}${whereSql}${returning ? ` RETURNING ${returning}` : ''}`
          } else if (action === 'insert') {
            const keys = Object.keys(payload)
            query = `INSERT INTO public.${table} (${keys.join(', ')}) VALUES (${keys.map((_, i) => `$${i + 1}`).join(', ')})`
            params.splice(0, params.length, ...keys.map((key) => payload[key]))
          } else if (action === 'delete') {
            query = `DELETE FROM public.${table}${whereSql}`
          } else {
            query = `SELECT ${returning} FROM public.${table}${whereSql}`
          }
          const rows = await all(query, params)
          return { data: single ? rows[0] ?? null : rows, error: null }
        } catch (error) { return { data: null, error: { message: error.message } } }
      }
      return chain
    },
  }
}

let inFlight = 0, maxInFlight = 0, onRunStart = null
const plans = new Map()
/** Writes what the real runner writes for a claimed try; fails as planned. */
async function scriptedRunner({ db, jobId, claimed, resetArtifacts }) {
  assert.equal(claimed, true); assert.equal(resetArtifacts, true)
  const job = await one('SELECT deck_id, status, attempts FROM evaluation_jobs WHERE job_id = $1', [jobId])
  if (job.status !== 'running') return
  await db.from('evaluation_job_events').delete().eq('job_id', jobId)
  inFlight++; maxInFlight = Math.max(maxInFlight, inFlight)
  onRunStart?.()
  try {
    await sleep(1 + Math.random() * 5)
    const plan = plans.get(job.deck_id) || {}
    if (plan.failOn?.includes(job.attempts)) {
      await pg.query(`UPDATE decks SET status = 'failed' WHERE deck_id = $1`, [job.deck_id])
      await pg.query(`UPDATE evaluation_jobs SET status = 'failed', current_step = 'failed', error_message = $2, completed_at = now() WHERE job_id = $1`, [jobId, plan.message || 'Jev request failed (HTTP 503)'])
      throw Object.assign(new Error(plan.message || 'Jev request failed (HTTP 503)'), plan.error || {})
    }
    await pg.query(`UPDATE decks SET status = 'completed' WHERE deck_id = $1`, [job.deck_id])
    await pg.query(`UPDATE evaluation_jobs SET status = 'completed', current_step = 'completed', completed_at = now() WHERE job_id = $1`, [jobId])
  } finally { inFlight-- }
}
const queue = (config = CONFIG) => loadWebSource('lib/evaluation-agent/queue.ts', {
  './job-runner': { runEvaluationJob: scriptedRunner },
  './scoring-config': { EVALUATION_QUEUE_CONFIG: config },
})

const FIXTURE = `
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
  CREATE SCHEMA extensions;
  CREATE FUNCTION extensions.gen_random_bytes(n integer) RETURNS bytea LANGUAGE sql AS
    $$ SELECT decode(substr(md5(random()::text) || md5(random()::text) || md5(random()::text), 1, n * 2), 'hex') $$;
  CREATE SCHEMA vault;
  CREATE TABLE vault.secrets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text UNIQUE, secret text, description text);
  CREATE VIEW vault.decrypted_secrets AS SELECT id, name, secret AS decrypted_secret, description FROM vault.secrets;
  CREATE FUNCTION vault.create_secret(new_secret text, new_name text DEFAULT NULL, new_description text DEFAULT '') RETURNS uuid
    LANGUAGE sql AS $$ INSERT INTO vault.secrets(name, secret, description) VALUES (new_name, new_secret, new_description) RETURNING id $$;
  CREATE SCHEMA net; CREATE TABLE net.calls(url text, headers jsonb);
  CREATE FUNCTION net.http_post(url text, body jsonb, params jsonb DEFAULT '{}', headers jsonb DEFAULT '{}', timeout_milliseconds int DEFAULT 2000)
    RETURNS bigint LANGUAGE sql AS $$ INSERT INTO net.calls VALUES (url, headers); SELECT 1::bigint $$;
  CREATE TABLE public.decks (deck_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    status varchar NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded','assigned','evaluating','completed','failed')));
  CREATE TABLE public.comparison_groups (group_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    status varchar NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','running','completed','failed')),
    started_at timestamptz, completed_at timestamptz, updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.evaluation_jobs (job_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    deck_id uuid NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
    status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','completed','failed','partial')),
    current_step text NOT NULL DEFAULT 'preparing' CHECK (current_step IN ('preparing','reading_deck','researching','reviewing','building_report','completed','failed')),
    error_message text, started_at timestamptz, completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
  CREATE TABLE public.evaluation_job_events (event_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id uuid NOT NULL REFERENCES public.evaluation_jobs(job_id) ON DELETE CASCADE,
    step text NOT NULL CHECK (step IN ('preparing','reading_deck','researching','reviewing','building_report','completed','failed')),
    status text NOT NULL CHECK (status IN ('pending','running','completed','failed')), message text,
    created_at timestamptz NOT NULL DEFAULT now());`

before(async () => {
  pg = new PGlite()
  await pg.exec(FIXTURE)
  await pg.query(`INSERT INTO decks (deck_id, status) VALUES
    ('00000000-0000-4000-8000-000000000001', 'evaluating'), ('00000000-0000-4000-8000-000000000002', 'uploaded'),
    ('00000000-0000-4000-8000-000000000003', 'evaluating')`)
  await pg.query(`INSERT INTO evaluation_jobs (deck_id, status, updated_at) VALUES
    ('00000000-0000-4000-8000-000000000001', 'running', now() - interval '200 days'),
    ('00000000-0000-4000-8000-000000000002', 'queued', now() - interval '120 days'),
    ('00000000-0000-4000-8000-000000000003', 'running', now() - interval '5 minutes')`)
  await pg.exec(migration)
  abandoned = await all(`SELECT d.status AS deck, j.status AS job, j.last_error FROM decks d JOIN evaluation_jobs j USING (deck_id) ORDER BY d.deck_id`)
})

test('migration 54 closes jobs the old runner abandoned, without re-running them', async () => {
  const rows = abandoned
  assert.deepEqual(rows.map((row) => [row.deck, row.job]), [['failed', 'failed'], ['uploaded', 'failed'], ['evaluating', 'running']])
  assert.match(rows[0].last_error, /Left running by the old background runner/)
  assert.equal((await one(`SELECT count(*)::int AS n FROM vault.secrets WHERE name = 'evaluation_queue_token' AND length(secret) = 64`)).n, 1)
  await pg.exec(migration) // re-applying changes nothing
  assert.equal((await one(`SELECT count(*)::int AS n FROM vault.secrets`)).n, 1)
})

beforeEach(async () => {
  await pg.exec('DELETE FROM evaluation_jobs; DELETE FROM decks; DELETE FROM comparison_groups; DELETE FROM net.calls')
  plans.clear(); inFlight = 0; maxInFlight = 0; onRunStart = null
})

async function queued(count, groupId = null) {
  const created = []
  for (let i = 0; i < count; i++) {
    const { deck_id } = await one('INSERT INTO decks DEFAULT VALUES RETURNING deck_id')
    const { job_id } = await one('INSERT INTO evaluation_jobs (deck_id, comparison_group_id) VALUES ($1, $2) RETURNING job_id', [deck_id, groupId])
    created.push({ deckId: deck_id, jobId: job_id })
  }
  return created
}

test('claims never let more than maxRunning run, oldest first, and skip jobs not yet due', async () => {
  const jobs = await queued(7)
  await pg.query(`UPDATE evaluation_jobs SET next_attempt_at = now() + interval '1 hour' WHERE job_id = $1`, [jobs[0].jobId])
  const first = await all('SELECT * FROM evaluation_queue_claim(p_max_running => 5, p_limit => 3)')
  assert.deepEqual(first.map((row) => row.job_id), jobs.slice(1, 4).map((job) => job.jobId))
  assert.deepEqual(first.map((row) => row.attempts), [1, 1, 1])
  assert.equal((await all('SELECT * FROM evaluation_queue_claim(p_max_running => 5, p_limit => 5)')).length, 2)
  assert.equal((await all('SELECT * FROM evaluation_queue_claim(p_max_running => 5, p_limit => 5)')).length, 0)
  assert.equal((await one(`SELECT count(*)::int AS n FROM evaluation_jobs WHERE status = 'running'`)).n, 5)
})

test('50 decks queued at once all finish, five at a time, with retries and group runs closed', async () => {
  const groupOk = (await one(`INSERT INTO comparison_groups (status, started_at) VALUES ('running', now() - interval '1 minute') RETURNING group_id`)).group_id
  const groupBad = (await one(`INSERT INTO comparison_groups (status, started_at) VALUES ('running', now() - interval '1 minute') RETURNING group_id`)).group_id
  const decks = [...await queued(6, groupBad), ...await queued(10, groupOk), ...await queued(34)]
  plans.set(decks[0].deckId, { failOn: [1], message: 'The deck has no readable text or slides', error: { retryable: false } })
  plans.set(decks[1].deckId, { failOn: [1, 2, 3] })
  for (const deck of [...decks.slice(2, 6), ...decks.slice(16, 22)]) plans.set(deck.deckId, { failOn: [1] })
  plans.set(decks[22].deckId, { failOn: [1, 2] })
  plans.set(decks[23].deckId, { failOn: [1], message: 'One or more reviewers are unavailable', error: { statusCode: 400 } })

  const q = queue(), db = pgClient()
  await Promise.all(decks.map((deck) => q.markEvaluationQueued(db, deck)))
  assert.equal((await one(`SELECT count(*)::int AS n FROM decks WHERE status = 'evaluating'`)).n, 50)
  assert.equal((await one(`SELECT count(*)::int AS n FROM evaluation_job_events WHERE status = 'pending'`)).n, 50)
  // 50 requests each start a worker at once; later "cron minutes" start more.
  const runs = await Promise.all(decks.map(() => q.processEvaluationQueue({ db })))
  for (let minute = 0; minute < 5; minute++) runs.push(await q.processEvaluationQueue({ db }))

  const rows = await all(`SELECT j.job_id, j.status, j.attempts, d.status AS deck FROM evaluation_jobs j JOIN decks d USING (deck_id)`)
  const byJob = new Map(rows.map((row) => [row.job_id, `${row.status}:${row.attempts}:${row.deck}`]))
  assert.equal(byJob.get(decks[0].jobId), 'failed:1:failed', 'a failure that cannot change is not retried')
  assert.equal(byJob.get(decks[23].jobId), 'failed:1:failed', 'a client error is not retried')
  assert.equal(byJob.get(decks[1].jobId), 'failed:3:failed', 'three tries, then failed')
  for (const deck of [...decks.slice(2, 6), ...decks.slice(16, 22)]) assert.equal(byJob.get(deck.jobId), 'completed:2:completed')
  assert.equal(byJob.get(decks[22].jobId), 'completed:3:completed')
  assert.equal(rows.filter((row) => row.status === 'completed').length, 47)
  assert.equal(rows.filter((row) => row.status === 'queued' || row.status === 'running').length, 0)
  assert.ok(maxInFlight <= 5, `at most 5 at once, saw ${maxInFlight}`)
  assert.equal(maxInFlight, 5)
  assert.equal(runs.reduce((sum, run) => sum + run.started, 0), 50 + 10 + 2 + 2)
  assert.deepEqual(await all('SELECT status FROM comparison_groups ORDER BY group_id = $1 DESC', [groupOk]), [{ status: 'completed' }, { status: 'failed' }])
  const kept = await one('SELECT error_message, last_error FROM evaluation_jobs WHERE job_id = $1', [decks[1].jobId])
  assert.match(kept.error_message, /Jev request failed/); assert.match(kept.last_error, /Jev request failed/)
})

test('a retry waits its delay and tells the person it will try again', async () => {
  const [deck] = await queued(1)
  plans.set(deck.deckId, { failOn: [1] })
  const q = queue({ ...CONFIG, retryDelaysSeconds: [60, 300] }), db = pgClient()
  const run = await q.processEvaluationQueue({ db })
  assert.deepEqual([run.started, run.retrying], [1, 1])
  const job = await one(`SELECT status, error_message, extract(epoch FROM next_attempt_at - now())::int AS wait FROM evaluation_jobs`)
  assert.equal(job.status, 'queued'); assert.equal(job.error_message, null); assert.ok(job.wait > 50 && job.wait <= 60)
  assert.match((await one(`SELECT message FROM evaluation_job_events WHERE status = 'pending'`)).message, /^Try 1 of 3 failed \(Jev request failed.*Trying again in about a minute\.$/)
  assert.equal((await one('SELECT status FROM decks')).status, 'evaluating')
  assert.equal((await q.processEvaluationQueue({ db })).started, 0, 'not before the delay')
})

test('a killed try holds its slot until it is stale, then is retried; on the last try it fails', async () => {
  const dead = await queued(5)
  await pg.query(`UPDATE evaluation_jobs SET status = 'running', attempts = 1, updated_at = now() - interval '9 minutes'`)
  await pg.query(`UPDATE decks SET status = 'evaluating'`)
  const waiting = await queued(1)
  const q = queue(), db = pgClient()
  assert.deepEqual(await q.processEvaluationQueue({ db }), { recovered: 0, started: 0, completed: 0, retrying: 0, failed: 0 })
  await pg.query(`UPDATE evaluation_jobs SET updated_at = now() - interval '11 minutes' WHERE status = 'running'`)
  await pg.query(`UPDATE evaluation_jobs SET attempts = 3 WHERE job_id = $1`, [dead[4].jobId])
  const run = await q.processEvaluationQueue({ db })
  assert.equal(run.recovered, 5)
  for (const deck of dead.slice(0, 4)) assert.equal((await one('SELECT status, attempts FROM evaluation_jobs WHERE job_id = $1', [deck.jobId])).attempts, 2)
  assert.deepEqual(await one(`SELECT j.status, j.error_message IS NOT NULL AS has_error, d.status AS deck FROM evaluation_jobs j JOIN decks d USING (deck_id) WHERE job_id = $1`, [dead[4].jobId]), { status: 'failed', has_error: true, deck: 'failed' })
  assert.equal((await one('SELECT status FROM evaluation_jobs WHERE job_id = $1', [waiting[0].jobId])).status, 'completed')
  assert.equal((await one(`SELECT count(*)::int AS n FROM evaluation_jobs WHERE status = 'completed'`)).n, 5)
})

test("a person's retry gives a failed job fresh tries, once", async () => {
  const [deck] = await queued(1)
  await pg.query(`UPDATE evaluation_jobs SET status = 'failed', attempts = 3, error_message = 'x', completed_at = now()`)
  await pg.query(`UPDATE decks SET status = 'failed'`)
  const q = queue(), db = pgClient()
  assert.equal(await q.requeueFailedEvaluationJob(db, deck.jobId), true)
  assert.equal(await q.requeueFailedEvaluationJob(db, deck.jobId), false)
  assert.deepEqual(await one('SELECT j.status, j.attempts, j.error_message, d.status AS deck FROM evaluation_jobs j JOIN decks d USING (deck_id)'), { status: 'queued', attempts: 0, error_message: null, deck: 'evaluating' })
  await q.processEvaluationQueue({ db })
  assert.deepEqual(await one('SELECT status, attempts FROM evaluation_jobs'), { status: 'completed', attempts: 1 })
})

test('a worker stops starting new jobs after its start window and still waits for running ones', async () => {
  await queued(8)
  let clock = 0
  onRunStart = () => { clock = 5_000 } // the start window closes once the first jobs run
  const q = queue({ ...CONFIG, startNewForSeconds: 1 }), db = pgClient()
  const summary = await q.processEvaluationQueue({ db, now: () => clock })
  assert.equal(summary.started, 5); assert.equal(summary.completed, 5)
  assert.equal((await one(`SELECT count(*)::int AS n FROM evaluation_jobs WHERE status = 'queued'`)).n, 3)
})

test('pg_cron wake-up posts to the worker only with work and a URL, using the Vault token', async () => {
  assert.equal((await one('SELECT evaluation_queue_wake() AS id')).id, null)
  await queued(1)
  assert.equal((await one('SELECT evaluation_queue_wake() AS id')).id, null)
  await pg.query(`SELECT vault.create_secret('https://trieval.invalid/api/evaluations/queue', 'evaluation_queue_url')`)
  assert.equal(Number((await one('SELECT evaluation_queue_wake() AS id')).id), 1)
  const token = (await one(`SELECT secret FROM vault.secrets WHERE name = 'evaluation_queue_token'`)).secret
  assert.deepEqual(await one('SELECT url, headers->>$1 AS auth FROM net.calls', ['Authorization']), { url: 'https://trieval.invalid/api/evaluations/queue', auth: 'Bearer ' + token })
  await pg.query(`DELETE FROM vault.secrets WHERE name = 'evaluation_queue_url'`)
})

test('the worker endpoint starts a run only for the Vault token', async () => {
  const token = (await one(`SELECT secret FROM vault.secrets WHERE name = 'evaluation_queue_token'`)).secret
  let kicks = 0
  const route = loadWebSource('app/api/evaluations/queue/route.ts', {
    '@/lib/server-auth': { createServiceRoleClient: () => pgClient() },
    '@/lib/evaluation-agent/dispatch': { kickEvaluationQueue: () => { kicks++ } },
  })
  const call = (authorization) => route.POST(new Request('https://app.invalid/api/evaluations/queue', { method: 'POST', headers: authorization ? { authorization } : {} }))
  for (const bad of [null, 'Bearer ', 'Bearer ' + 'f'.repeat(64), 'Bearer ' + token.slice(0, 31), token]) assert.equal((await call(bad)).status, 401)
  assert.equal(kicks, 0)
  assert.equal((await call('Bearer ' + token)).status, 202)
  assert.equal(kicks, 1)
  const unconfigured = loadWebSource('app/api/evaluations/queue/route.ts', {
    '@/lib/server-auth': { createServiceRoleClient: () => null },
    '@/lib/evaluation-agent/dispatch': { kickEvaluationQueue: () => { kicks++ } },
  })
  assert.equal((await unconfigured.POST(new Request('https://app.invalid/x', { method: 'POST', headers: { authorization: 'Bearer ' + token } }))).status, 503)
})

test('only the service role may call the queue functions', async () => {
  for (const fn of ['evaluation_queue_claim(integer,integer)', 'evaluation_queue_recover(integer,integer,integer)', 'evaluation_queue_finish_groups()', 'evaluation_queue_token_matches(text)']) {
    for (const role of ['anon', 'authenticated']) assert.equal((await one(`SELECT has_function_privilege($1, $2, 'EXECUTE') AS ok`, [role, 'public.' + fn])).ok, false, role + ' ' + fn)
    assert.equal((await one(`SELECT has_function_privilege('service_role', $1, 'EXECUTE') AS ok`, ['public.' + fn])).ok, true)
  }
  assert.equal((await one(`SELECT has_function_privilege('service_role', 'public.evaluation_queue_wake()', 'EXECUTE') AS ok`)).ok, false)
})

test('failures are retried unless they say they cannot change', () => {
  const q = queue()
  assert.equal(q.isRetryableFailure(new Error('fetch failed')), true)
  assert.equal(q.isRetryableFailure(Object.assign(new Error('x'), { retryable: false })), false)
  assert.equal(q.isRetryableFailure(Object.assign(new Error('x'), { retryable: true, statusCode: 400 })), true)
  assert.equal(q.isRetryableFailure(Object.assign(new Error('x'), { statusCode: 400 })), false)
  assert.equal(q.isRetryableFailure(Object.assign(new Error('x'), { statusCode: 429 })), true)
  assert.equal(q.isRetryableFailure(Object.assign(new Error('x'), { statusCode: 500 })), true)
  assert.deepEqual([1, 2, 3, 9].map((attempt) => queue({ ...CONFIG, retryDelaysSeconds: [60, 300] }).retryDelaySeconds(attempt)), [60, 300, 300, 300])
})

test('the rollback removes the queue', async () => {
  await pg.exec(rollback)
  assert.equal((await one(`SELECT count(*)::int AS n FROM pg_proc WHERE proname LIKE 'evaluation_queue_%'`)).n, 0)
  assert.equal((await one(`SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'evaluation_jobs' AND column_name IN ('attempts', 'next_attempt_at', 'last_error', 'comparison_group_id')`)).n, 0)
  await pg.exec(migration)
})

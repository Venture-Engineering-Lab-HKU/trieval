import assert from 'node:assert/strict'
import test from 'node:test'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { scriptedDatabase } from './test-support/scripted-database.mjs'

// SDK responses are explicit doubles; conditional query tests are NOT live
// database atomicity/RLS/JWT verification or proof of durable worker execution.
const request = (suffix = '', init) => new Request('https://app.invalid/api/test' + suffix, init)
const activeProfile = { user_id: 'actor', role: 'user', roles: ['user'], active_role: 'user', is_active: true }
function authModule(fixture, claims = { sub: 'actor', email: 'actor@example.invalid' }) {
  const names = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY'], saved = names.map(name => process.env[name])
  process.env[names[0]] = 'https://supabase.invalid'; process.env[names[1]] = 'offline-anon-key'
  fixture.db.auth = { getClaims: async () => ({ data: { claims }, error: null }) }
  try { return loadWebSource('lib/server-auth.ts', { '@supabase/supabase-js': { createClient: () => fixture.db } }) }
  finally { names.forEach((name, i) => { if (saved[i] === undefined) delete process.env[name]; else process.env[name] = saved[i] }) }
}
const bearer = () => request('', { headers: { authorization: 'Bearer offline-token' } })
for (const [label, step, status] of [
  ['inactive', { data: { ...activeProfile, is_active: false } }, 403], ['missing', { data: null }, 403],
  ['missing active flag', { data: { ...activeProfile, is_active: undefined } }, 403], ['profile failure', { error: { message: 'Database denied' } }, 503],
]) test('every authenticated route fails closed for ' + label, async () => {
  const f = scriptedDatabase([{ table: 'profiles', ...step }]), auth = authModule(f)
  const result = await auth.requireAuth(bearer()); assert.equal(result.response.status, status); f.done()
})
test('missing bearer and invalid claims do not attempt profile or permission reads', async () => {
  const f = scriptedDatabase(), auth = authModule(f, {})
  assert.equal((await auth.requireAuth(request())).response.status, 401)
  assert.equal((await auth.requireAuth(bearer())).response.status, 401); f.done()
})
test('rejected SDK auth/profile reads return unavailable rather than escaping the auth gate', async () => {
  const f = scriptedDatabase([{ table: 'profiles', reject: new Error('Offline') }]), auth = authModule(f)
  assert.equal((await auth.requireAuth(bearer())).response.status, 503); f.done()
})
test('role authorization reuses the verified active profile without a second read', async () => {
  const f = scriptedDatabase([{ table: 'profiles', data: activeProfile }]), auth = authModule(f)
  assert.equal((await auth.requireRole(bearer(), ['user'])).user.id, 'actor'); assert.equal(f.queries.length, 1); f.done()
})
test('legacy admin compatibility remains aligned with the repository migration policy', async () => {
  const f = scriptedDatabase([{ table: 'profiles', data: { ...activeProfile, role: 'admin', roles: ['admin'], active_role: 'admin' } }]), auth = authModule(f)
  assert.equal((await auth.requireRole(bearer(), ['super_admin'])).role, 'super_admin'); f.done()
})
test('cohort-role resolution failure is unavailable, never a successful or silently denied permission read', async () => {
  const f = scriptedDatabase([{ table: 'profiles', data: activeProfile }, { table: 'cohort_admins', error: { message: 'Offline' } }]), auth = authModule(f)
  assert.equal((await auth.requireRole(bearer(), ['team_admin'])).response.status, 503); f.done()
})
function cohortModule() {
  return loadWebSource('lib/workspace/cohort-utils.ts', { '@/lib/profiles/settings-manager': { getDefaultSettings: () => ({}), resolveEvaluationMetrics: value => value, isLegacyEvaluationMetrics: () => false } })
}
test('cohort discovery never converts a failed owned/admin-membership read into an empty scope', async () => {
  for (const bad of [0, 1]) {
    const f = scriptedDatabase([{ table: 'cohorts', data: [], error: bad === 0 ? { message: 'Unavailable' } : null }, { table: 'cohort_admins', data: [], error: bad === 1 ? { message: 'Unavailable' } : null }])
    await assert.rejects(cohortModule().getAdminCohortIds('actor', 'team_admin', f.db), /permissions unavailable/); f.done()
  }
})
test('ownership read failures stop access resolution without consulting fallback grants', async () => {
  const f = scriptedDatabase([{ table: 'cohorts', error: { message: 'Unavailable' } }])
  await assert.rejects(cohortModule().assertCohortOwnership('c', 'actor', f.db), /permissions unavailable/); f.done()
})
test('a successful absent ownership/membership is still a genuine denied result', async () => {
  const f = scriptedDatabase([{ table: 'cohorts' }, { table: 'cohort_admins' }])
  assert.equal(await cohortModule().assertCohortOwnership('c', 'actor', f.db), false); f.done()
})

function analytics(f, role = 'super_admin', scope = {}) {
  return loadWebSource('app/api/admin/analytics/route.ts', {
    '@/lib/server-auth': { adminRoles: () => ['super_admin', 'team_admin'], requireRole: async () => ({ role, user: { id: 'actor' }, supabase: f.db }) },
    '@/lib/workspace/cohort-utils': { assertCohortOwnership: async () => true, getAdminCohortIds: async () => scope.ids ?? [] },
  })
}
const counts = () => ['decks', 'evaluation_jobs', 'assignments'].map(table => ({ table, count: 0 }))
for (const index of [0, 1, 2]) for (const failure of ['error', 'unknown count']) test('admin analytics returns 503, not successful zeros, for count ' + index + '/' + failure, async () => {
  const steps = counts(); steps[index] = { table: steps[index].table, ...(failure === 'error' ? { count: 0, error: { message: 'Denied' } } : {}) }
  const f = scriptedDatabase(steps); assert.equal((await analytics(f).GET(request('?compact=1'))).status, 503); f.done()
})
test('genuine successful zero counts/rows retain a successful empty analytics result', async () => {
  const f = scriptedDatabase([...counts(), { table: 'evaluation_reports', data: [], count: 0 }, { table: 'decks', data: [] }])
  const response = await analytics(f).GET(request('?compact=1')), data = await response.json()
  assert.equal(response.status, 200); assert.equal(data.totalDecks, 0); assert.equal(data.averageScore, null); f.done()
})
for (const table of ['evaluation_reports', 'decks']) test('report/activity source errors never produce empty analytics: ' + table, async () => {
  const steps = [...counts(), { table: 'evaluation_reports', data: [], count: 0, error: table === 'evaluation_reports' ? { message: 'Offline' } : null }]
  if (table === 'decks') steps.push({ table: 'decks', error: { message: 'Offline' } })
  const f = scriptedDatabase(steps); assert.equal((await analytics(f).GET(request('?compact=1'))).status, 503); f.done()
})
test('an administrator with genuinely no managed cohorts retains valid empty scope without global reads', async () => {
  const f = scriptedDatabase(); assert.equal((await analytics(f, 'team_admin').GET(request())).status, 200); f.done()
})
test('shared submission/report summaries surface both SDK source errors instead of silently dropping scores', async () => {
  for (const table of ['evaluation_reports', 'evaluations']) {
    const f = scriptedDatabase([{ table: 'evaluation_reports', data: [], error: table === 'evaluation_reports' ? { message: 'Denied' } : null }, { table: 'evaluations', data: [], error: table === 'evaluations' ? { message: 'Denied' } : null }])
    const { fetchAdminDeckEvaluationSummaries } = loadWebSource('lib/evaluation/admin-evaluation-results.ts')
    await assert.rejects(fetchAdminDeckEvaluationSummaries(f.db, ['deck']), /summaries unavailable/)
    assert.ok(f.queries[0].steps.some(step => step[0] === 'in' && step[1] === 'evaluation_jobs.status')); f.done()
  }
})

const persistenceOverrides = {
  './gemini-direct-pdf-lab': { resolveGeminiDirectModel: () => 'offline' }, './openai-direct-pdf-lab': {},
  './reviewer-engine': { resolveProductionReviewerEngine: () => 'offline' }, './reviewer-model': {},
}
const persistence = () => loadWebSource('lib/evaluation-agent/persistence.ts', persistenceOverrides)
for (const status of ['queued', 'failed']) test('job claim is conditional on the expected status and resets stale attempt timestamps: ' + status, async () => {
  const f = scriptedDatabase([{ table: 'evaluation_jobs', data: { job_id: 'job' } }])
  assert.equal(await persistence().claimEvaluationJob(f.db, 'job', status), true)
  assert.ok(f.queries[0].steps.some(step => step[0] === 'eq' && step[1] === 'status' && step[2] === status))
  const payload = f.queries[0].steps.find(step => step[0] === 'update')[1]
  assert.equal(payload.completed_at, null); assert.equal(payload.error_message, null); assert.equal(payload.status, 'running'); f.done()
})
test('lost/failed job claims cannot start destructive retry cleanup', async () => {
  for (const step of [{ data: null }, { error: { message: 'Offline' } }]) {
    const f = scriptedDatabase([{ table: 'evaluation_jobs', ...step }])
    if (step.error) await assert.rejects(persistence().claimEvaluationJob(f.db, 'job', 'failed'), /claim/)
    else assert.equal(await persistence().claimEvaluationJob(f.db, 'job', 'failed'), false)
    f.done()
  }
})
const artifacts = ['reviewer_rubric_evaluations', 'reviewer_evaluations', 'evaluation_reports', 'evaluation_evidence', 'evaluation_job_events']
for (const index of [0, 1, 2, 3, 4]) test('retry artifact cleanup stops at the first failed delete: ' + artifacts[index], async () => {
  const f = scriptedDatabase(artifacts.slice(0, index + 1).map((table, i) => ({ table, error: i === index ? { message: 'Denied' } : null })))
  await assert.rejects(persistence().clearEvaluationJobArtifacts(f.db, 'job'), /Failed to clear/)
  for (const query of f.queries) assert.ok(query.steps.some(step => step[0] === 'eq' && step[1] === 'job_id' && step[2] === 'job')); f.done()
})
for (const index of [0, 1, 2]) test('progress read/update/event failures are explicit and stop subsequent writes: ' + index, async () => {
  const steps = [{ table: 'evaluation_jobs', data: { started_at: 'already-started' } }, { table: 'evaluation_jobs', data: { job_id: 'job' } }, { table: 'evaluation_job_events' }].slice(0, index + 1)
  steps[index].error = { message: 'Denied' }; const f = scriptedDatabase(steps)
  await assert.rejects(loadWebSource('lib/evaluation-agent/progress.ts').updateJobProgress({ db: f.db, jobId: 'job', step: 'preparing' }), /Unable to/); f.done()
})
const job = (status = 'failed') => ({ job_id: 'job', deck_id: 'deck', created_by_user_id: 'actor', status })
const deck = { deck_id: 'deck', submitted_by_user_id: 'actor' }
const auth = db => ({ supabase: db, user: { id: 'actor' }, profile: activeProfile })
function retryRoute(f, allowed = true, requeued = true) {
  const dispatched = [], requeues = []
  const route = loadWebSource('app/api/user/evaluation-jobs/[jobId]/retry/route.ts', {
    '@/lib/server-auth': { requireAuth: async () => auth(f.db), createServiceRoleClient: () => null }, '@/lib/workspace/cohort-utils': { canAccessDeck: async () => allowed },
    '@/lib/evaluation-agent/dispatch': { kickEvaluationQueue: db => { dispatched.push(db) } },
    '@/lib/evaluation-agent/queue': { requeueFailedEvaluationJob: async (db, jobId) => { requeues.push(jobId); return requeued } },
  })
  return { route, dispatched, requeues }
}
for (const status of ['queued', 'running', 'completed', 'partial']) test('retry refuses non-failed jobs without re-queueing them: ' + status, async () => {
  const f = scriptedDatabase([{ table: 'evaluation_jobs', data: job(status) }, { table: 'decks', data: deck }]), r = retryRoute(f)
  assert.equal((await r.route.POST(request(), { params: Promise.resolve({ jobId: 'job' }) })).status, 409); assert.equal(r.requeues.length, 0); assert.equal(r.dispatched.length, 0); f.done()
})
test('successful retry acknowledges only after re-queueing; a job already re-queued returns conflict with no worker run', async () => {
  for (const requeued of [true, false]) {
    const f = scriptedDatabase([{ table: 'evaluation_jobs', data: job() }, { table: 'decks', data: deck }]), r = retryRoute(f, true, requeued)
    assert.equal((await r.route.POST(request(), { params: Promise.resolve({ jobId: 'job' }) })).status, requeued ? 202 : 409)
    assert.deepEqual(r.requeues, ['job']); assert.equal(r.dispatched.length, requeued ? 1 : 0); f.done()
  }
})
test('cross-actor retry access is denied before re-queueing a job', async () => {
  const f = scriptedDatabase([{ table: 'evaluation_jobs', data: job() }, { table: 'decks', data: deck }]), r = retryRoute(f, false)
  assert.equal((await r.route.POST(request(), { params: Promise.resolve({ jobId: 'job' }) })).status, 403); assert.equal(r.requeues.length, 0); assert.equal(r.dispatched.length, 0); f.done()
})
test('job polling hides uncommitted/failed report headers and rejects missing completed results', async () => {
  for (const status of ['running', 'failed', 'completed']) {
    const f = scriptedDatabase([{ table: 'evaluation_jobs', data: job(status) }, { table: 'decks', data: deck }, { table: 'evaluation_job_events', data: [] }, { table: 'evaluation_reports', data: status === 'completed' ? null : { report_id: 'uncommitted' } }])
    const route = loadWebSource('app/api/user/evaluation-jobs/[jobId]/route.ts', { '@/lib/server-auth': { requireAuth: async () => auth(f.db) }, '@/lib/workspace/cohort-utils': { canAccessDeck: async () => true } })
    const response = await route.GET(request(), { params: Promise.resolve({ jobId: 'job' }) })
    assert.equal(response.status, status === 'completed' ? 503 : 200)
    if (status !== 'completed') assert.equal((await response.json()).report, null); f.done()
  }
})

for (const name of ['evaluations/generate', 'evaluations/re-evaluate', 'user/team-versions/[versionId]/evaluate']) test('evaluation endpoint checks deck access before privileged job creation: ' + name, async () => {
  const f = scriptedDatabase([{ table: 'decks', data: { ...deck, team_id: 'team', status: 'uploaded', requested_evaluation_mode: 'ai' } }]); let started = 0
  const route = loadWebSource('app/api/' + name + '/route.ts', {
    '@/lib/server-auth': { requireRole: async () => ({ ...auth(f.db), role: 'team_admin' }), createServiceRoleClient: () => null, adminRoles: () => ['team_admin'] },
    '@/lib/workspace/cohort-utils': { canAccessDeck: async () => false },
    '@/lib/evaluation-agent/job-runner': { startEvaluationJob: async () => { started++; return 'job' } },
    '@/lib/evaluation-agent/persistence': { normalizeEvaluationDepth: () => 'fast' },
    '@/lib/evaluation-agent/reviewer-engine': {}, '@/lib/profiles/evaluation-profiles': {},
    '@/lib/evaluation-agent/dispatch': { queueEvaluation: () => { throw new Error('Must not queue unauthorized work') } },
  })
  const res = await route.POST(request('', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deck_id: 'deck' }) }), { params: Promise.resolve({ versionId: 'deck' }) })
  assert.equal(res.status, 403); assert.equal(started, 0); f.done()
})
test('queueing marks the job waiting and starts a worker run only after the response', async () => {
  const pending = [], events = [], errors = [], db = { name: 'db' }
  const dispatch = loadWebSource('lib/evaluation-agent/dispatch.ts', {
    'next/server': { after: callback => pending.push(callback) },
    './queue': {
      markEvaluationQueued: async (_, input) => { events.push('marked ' + input.jobId); if (input.jobId === 'bad') throw new Error('Offline') },
      processEvaluationQueue: async input => { events.push('worker'); assert.equal(input.db, db); throw new Error('Worker failed') },
    },
  })
  const savedError = console.error; console.error = (...args) => errors.push(args)
  try {
    await dispatch.queueEvaluation(db, { jobId: 'job', deckId: 'deck' })
    assert.deepEqual(events, ['marked job']); assert.equal(pending.length, 1)
    await pending[0](); assert.deepEqual(events, ['marked job', 'worker']); assert.equal(errors.length, 1)
    await dispatch.queueEvaluation(db, { jobId: 'bad', deckId: 'deck' })
    assert.equal(pending.length, 2, 'a job that could not be marked still gets a worker run'); assert.equal(errors.length, 2)
  } finally { console.error = savedError }
})
for (const failure of ['reviewers', 'evidence', 'incomplete panel']) test('version report details are unavailable, not a ready partial report: ' + failure, async () => {
  const f = scriptedDatabase([{ table: 'decks', data: deck }, { table: 'evaluation_reports', data: { report_id: 'r', job_id: 'j', reviewer_count: 1 } }, { table: 'reviewer_evaluations', data: failure === 'incomplete panel' ? [] : [{ reviewer_evaluation_id: 'v' }], error: failure === 'reviewers' ? { message: 'Denied' } : null }, { table: 'evaluation_evidence', error: failure === 'evidence' ? { message: 'Denied' } : null }])
  const route = loadWebSource('app/api/user/versions/[versionId]/report/route.ts', { '@/lib/server-auth': { requireAuth: async () => auth(f.db) }, '@/lib/workspace/cohort-utils': { canAccessDeck: async () => true } })
  assert.equal((await route.GET(request(), { params: Promise.resolve({ versionId: 'deck' }) })).status, 503)
  assert.ok(f.queries[1].steps.some(step => step[0] === 'in' && step[1] === 'evaluation_jobs.status')); f.done()
})

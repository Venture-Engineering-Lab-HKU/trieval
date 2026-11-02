import assert from 'node:assert/strict'
import test from 'node:test'
import { createClient } from '@supabase/supabase-js'
import { loadWebSource } from './test-support/load-web-source.mjs'

const sessionId = '10000000-0000-4000-8000-000000000001'
const request = { id: 'approval_10000000-0000-4000-8000-000000000002', title: 'Review rubric', summary: 'One proposal', status: 'pending', createdAt: '2026-11-01T00:00:00Z', toolCall: { id: 'tool-1', name: 'update_rubric', arguments: { metrics: [{ id: 'proof', name: 'Proof', weight: 100 }] } } }
const context = { surface: 'profile-editor', mode: 'create_profile', visibleState: { metrics: [], rubricName: '', rubricDescription: '', rejectionReasons: '' } }
const decision = { requestId: request.id, request, decision: 'approve' }
const storageModule = loadWebSource('lib/assistant/approvals/storage-persistence.ts')

function fixture({ publicBucket = false, missingError, duplicateError } = {}) {
  const objects = new Map(), operations = []
  let failure = null
  const error = (statusCode, message) => ({ data: null, error: { statusCode, message } })
  const files = {
    async download(path, _options, parameters) {
      assert.equal(parameters?.cache, 'no-store')
      operations.push(['download', path])
      if (failure === 'read') return error('500', 'Unavailable')
      return objects.has(path) ? { data: new Blob([objects.get(path)]), error: null } : missingError ? { data: null, error: missingError } : error('404', 'Object not found')
    },
    async upload(path, body, options) {
      operations.push(['upload', path])
      assert.equal(options.upsert, false)
      assert.equal(options.contentType, 'application/json')
      assert.equal(options.cacheControl, '0')
      if (failure === 'write' || (failure === 'result' && path.startsWith('v1/results/'))) return error('500', 'Unavailable')
      if (objects.has(path)) return duplicateError ? { data: null, error: duplicateError } : error('409', 'The resource already exists')
      objects.set(path, body)
      return { data: { path }, error: null }
    },
    async remove(paths) {
      if (failure === 'delete') return error('500', 'Unavailable')
      paths.forEach(path => objects.delete(path))
      return { data: paths.map(name => ({ name })), error: null }
    },
  }
  const db = { storage: { getBucket: async () => ({ data: { public: publicBucket }, error: null }), from: bucket => { assert.equal(bucket, 'scout-private'); return files } } }
  return { db, objects, operations, fail: value => { failure = value }, store: owner => storageModule.createStorageApprovalStore(db, owner) }
}

async function pending() {
  const f = fixture(), store = await f.store('owner')
  await store.ensureSession(sessionId)
  await store.persistPending(sessionId, context, [request])
  return { ...f, store }
}

test('storage refuses public buckets before accessing any object', async () => {
  const f = fixture({ publicBucket: true })
  await assert.rejects(f.store('owner'), error => error.status === 503)
  assert.deepEqual(f.operations, [])
})

test('concurrent session creation preserves a single owner and rejects foreign access', async () => {
  const f = fixture(), owner = await f.store('owner'), other = await f.store('other')
  const results = await Promise.allSettled([owner.ensureSession(sessionId), other.ensureSession(sessionId)])
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1)
  assert.equal(results.find(r => r.status === 'rejected').reason.status, 403)
  assert.equal(f.objects.size, 1)
  await assert.rejects(other.persistPending(sessionId, context, [request]), error => error.status === 403)
})

test('missing approval session is never created by an approval request', async () => {
  const f = fixture(), store = await f.store('owner')
  await assert.rejects(store.ensureSession(sessionId, false), error => error.status === 404)
  await assert.rejects(store.claim(sessionId, context, decision), error => error.status === 404)
  assert.equal(f.objects.size, 0)
})

test('real Supabase SDK missing-object response permits a fresh session', async () => {
  const sdk = createClient('https://storage.invalid', 'fixture-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async () => new Response(JSON.stringify({ statusCode: '404', error: 'not_found', message: 'Object not found', code: 'NoSuchKey' }), { status: 400, headers: { 'Content-Type': 'application/json' } }) },
  })
  const { error } = await sdk.storage.from('fixture').download('absent.json')
  assert.equal(error.name, 'StorageUnknownError')
  const f = fixture({ missingError: error }), store = await f.store('owner')
  await store.ensureSession(sessionId)
  assert.equal(f.objects.size, 1)
})

for (const duplicateError of [
  { status: 400, statusCode: '400', message: 'Asset Already Exists' },
  { status: 409, statusCode: 'ResourceAlreadyExists', message: 'Duplicate' },
  { status: 409, statusCode: 'KeyAlreadyExists', message: 'Duplicate' },
]) test('SDK storage error formats preserve session creation and one-time claims: ' + duplicateError.statusCode, async () => {
  const f = fixture({ missingError: { status: 404, statusCode: 'NoSuchKey', message: 'The specified key does not exist' }, duplicateError })
  const store = await f.store('owner')
  await store.ensureSession(sessionId)
  await store.persistPending(sessionId, context, [request])
  await store.claim(sessionId, context, decision)
  await assert.rejects(store.claim(sessionId, context, decision), error => error.status === 409)
})

test('invalid session identifiers cannot escape the owned storage namespace', async () => {
  const f = fixture(), store = await f.store('owner')
  await assert.rejects(store.ensureSession('../other'), error => error.status === 400)
  assert.equal(f.operations.length, 0)
})

test('client changes to a canonical proposal fail before claiming it', async () => {
  const f = await pending()
  const changed = { ...decision, request: { ...request, toolCall: { ...request.toolCall, arguments: { metrics: [] } } } }
  await assert.rejects(f.store.claim(sessionId, context, changed), /proposal was changed/)
  assert.ok(![...f.objects.keys()].some(key => key.startsWith('v1/claims/')))
})

test('approval remains bound to the owner, surface and current draft', async () => {
  const f = await pending(), other = await storageModule.createStorageApprovalStore(f.db, 'other')
  await assert.rejects(other.claim(sessionId, context, decision), error => error.status === 403)
  await assert.rejects(f.store.claim(sessionId, { ...context, surface: 'dashboard' }, decision), error => error.status === 409)
  await assert.rejects(f.store.claim(sessionId, { ...context, visibleState: { ...context.visibleState, metrics: [{ id: 'changed' }] } }, decision), /draft changed/)
})

test('concurrent approvals execute only one canonical proposal and cannot replay after a restart', async () => {
  const f = await pending()
  const attempts = await Promise.allSettled([f.store.claim(sessionId, context, decision), f.store.claim(sessionId, context, decision)])
  assert.equal(attempts.filter(result => result.status === 'fulfilled').length, 1)
  assert.equal(attempts.find(result => result.status === 'rejected').reason.status, 409)
  const claimed = attempts.find(result => result.status === 'fulfilled').value
  assert.deepEqual(claimed, decision)
  await f.store.finish(sessionId, claimed, true)
  const restarted = await storageModule.createStorageApprovalStore(f.db, 'owner')
  await assert.rejects(restarted.claim(sessionId, context, decision), /already been claimed/)
})

test('validation failure permits retry; successful finalization remains single use', async () => {
  const f = await pending(), claimed = await f.store.claim(sessionId, context, decision)
  await f.store.finish(sessionId, claimed, false)
  const retry = await f.store.claim(sessionId, context, decision)
  await f.store.finish(sessionId, retry, true)
  await assert.rejects(f.store.finish(sessionId, retry, true), /already been completed/)
})

test('rejection survives draft edits and consumes the proposal', async () => {
  const f = await pending()
  const rejected = await f.store.claim(sessionId, { ...context, visibleState: {} }, { ...decision, decision: 'reject' })
  await f.store.finish(sessionId, rejected, false)
  await assert.rejects(f.store.claim(sessionId, context, decision), /already been claimed/)
})

test('expired proposals cannot be applied', async () => {
  const f = await pending(), path = [...f.objects.keys()].find(key => key.startsWith('v1/proposals/'))
  const stored = JSON.parse(f.objects.get(path)); stored.expiresAt = Date.now() - 1; f.objects.set(path, JSON.stringify(stored))
  await assert.rejects(f.store.claim(sessionId, context, decision), /expired/)
})

test('storage outages fail closed and do not expose an approved patch', async () => {
  const f = await pending()
  f.fail('read'); await assert.rejects(f.store.claim(sessionId, context, decision), error => error.status === 503)
  f.fail('write'); await assert.rejects(f.store.claim(sessionId, context, decision), error => error.status === 503)
  f.fail(null); const claimed = await f.store.claim(sessionId, context, decision)
  f.fail('result'); await assert.rejects(f.store.finish(sessionId, claimed, true), error => error.status === 503)
  f.fail(null); await assert.rejects(f.store.claim(sessionId, context, decision), /already been claimed/)
})

test('template approval audit and conversation records stay in the owned session', async () => {
  const f = await pending()
  const id = await f.store.recordApproval(sessionId, 'Create this template', 'fixture-profile')
  assert.match(id, /^[0-9a-f-]{36}$/)
  await f.store.recordRun(sessionId, { userMessage: 'Fixture message' })
  const audit = JSON.parse(f.objects.get(`v1/approvals/${sessionId}/${id}.json`))
  assert.equal(audit.ownerUserId, 'owner')
  assert.equal(audit.resultRef, 'fixture-profile')
})

test('storage-backed API prepares and applies a proposal without querying missing agent tables', async t => {
  const previous = process.env.SCOUT_PERSISTENCE_BACKEND
  process.env.SCOUT_PERSISTENCE_BACKEND = 'storage'
  t.after(() => { if (previous === undefined) delete process.env.SCOUT_PERSISTENCE_BACKEND; else process.env.SCOUT_PERSISTENCE_BACKEND = previous })
  const f = fixture()
  f.db.from = () => { throw new Error('Agent SQL tables must not be required by storage mode') }
  let calls = 0
  const route = loadWebSource('app/api/user/evaluation-profile-assistant/route.ts', {
    '@/lib/server-auth': { requireRole: async () => ({ user: { id: 'owner' }, supabase: f.db }), createServiceRoleClient: () => f.db },
    '@/lib/observability/opik': { withOpikTrace: async (_config, run) => run(), withOpikSpan: async (_config, run) => run() },
    '@/lib/assistant/runtime/runner': { runAssistant: async input => {
      calls++
      return { session_id: sessionId, messages: [{ id: 'm', role: 'assistant', content: 'Review this rubric.' }], tool_events: [], sources: [], status: input.approvalDecision ? 'Applied' : 'Needs approval', approval_requests: input.approvalDecision ? [] : [request], applied_patch: input.approvalDecision ? { metrics: request.toolCall.arguments.metrics } : null }
    } },
  })
  const post = approval => {
    const body = new FormData()
    body.set('session_id', sessionId); body.set('surface_context', JSON.stringify(context)); body.set('message', approval ? '' : 'Create this rubric')
    if (approval) body.set('approval_decision', JSON.stringify(decision))
    return route.POST(new Request('https://app.invalid/api/user/evaluation-profile-assistant', { method: 'POST', body }))
  }
  const proposed = await post(false)
  assert.equal(proposed.status, 200)
  assert.deepEqual((await proposed.json()).approval_requests, [request])
  const applied = await post(true)
  assert.equal(applied.status, 200)
  assert.deepEqual((await applied.json()).applied_patch.metrics, request.toolCall.arguments.metrics)
  assert.equal((await post(true)).status, 409)
  assert.equal(calls, 2)
})

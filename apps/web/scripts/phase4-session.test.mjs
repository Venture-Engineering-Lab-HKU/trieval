import assert from 'node:assert/strict'
import test from 'node:test'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Offline commands and deliberately reordered promises, not browser/React
// concurrency, JWT validation, RLS, or a live auth-provider integration.
const tick = () => new Promise(resolve => setImmediate(resolve))
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const session = id => ({ access_token: 'token-' + id, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id, email: id + '@example.invalid' } })
function client(getSession = () => { throw new Error('Unexpected session read') }) {
  return loadWebSource('lib/api-client.ts', { '@/lib/supabase': { supabase: { auth: { getSession } } } })
}
async function withFetch(fetch, run) {
  const original = globalThis.fetch
  globalThis.fetch = fetch
  try { await run() } finally { globalThis.fetch = original }
}

test('authenticated GETs deduplicate and provide independently readable response clones', async () => {
  const api = client(); api.primeAuthSession(session('a')); let calls = 0
  await withFetch(async (_url, init) => { calls++; assert.equal(init.headers.get('authorization'), 'Bearer token-a'); return Response.json({ n: calls }) }, async () => {
    const [a, b] = await Promise.all([api.authFetch('/api/cohorts'), api.authFetch('/api/cohorts')])
    assert.deepEqual(await a.json(), { n: 1 }); assert.deepEqual(await b.json(), { n: 1 }); assert.equal(calls, 1)
  })
})
test('actor changes reject in-flight private responses and never reuse their cache', async () => {
  const api = client(), read = deferred(); api.primeAuthSession(session('a')); const tokens = []
  await withFetch(async (_url, init) => { tokens.push(init.headers.get('authorization')); return tokens.length === 1 ? read.promise : Response.json({ actor: 'b' }) }, async () => {
    const first = api.authFetch('/api/cohorts'); const failed = assert.rejects(first, /session changed/)
    await tick(); api.primeAuthSession(session('b')); read.resolve(Response.json({ actor: 'a' })); await failed
    assert.deepEqual(await (await api.authFetch('/api/cohorts')).json(), { actor: 'b' })
    assert.deepEqual(tokens, ['Bearer token-a', 'Bearer token-b'])
  })
})
test('an older session lookup cannot resurrect a primed logout or send a write as a new actor', async () => {
  for (const next of [null, session('b')]) {
    const read = deferred(), api = client(() => read.promise)
    await withFetch(() => { throw new Error('Must not send request') }, async () => {
      const pending = api.authFetch('/api/cohorts', { method: 'POST' }); const failed = assert.rejects(pending, /session changed/)
      await tick(); api.primeAuthSession(next); read.resolve({ data: { session: session('a') }, error: null }); await failed
    })
  }
})
test('known logout never reads a stale session and anonymous errors are not cached', async () => {
  const api = client(); api.primeAuthSession(null); let calls = 0
  await withFetch(async (_url, init) => { calls++; assert.equal(init.headers.has('authorization'), false); return new Response(null, { status: 401 }) }, async () => {
    await api.authFetch('/api/cohorts'); await api.authFetch('/api/cohorts'); assert.equal(calls, 2)
  })
})
test('SDK session errors are explicit rather than retrying into an unauthenticated mutation', async () => {
  const api = client(async () => ({ data: { session: null }, error: { message: 'Unavailable' } }))
  await withFetch(() => { throw new Error('Unexpected network') }, () => assert.rejects(api.authFetch('/api/cohorts', { method: 'POST' }), /resolve authentication/))
})
test('reads made during a pending write cannot survive the write completion in cache', async () => {
  const api = client(), write = deferred(); api.primeAuthSession(session('a')); let reads = 0
  await withFetch(async (_url, init) => init.method === 'POST' ? write.promise : Response.json({ n: ++reads }), async () => {
    await api.authFetch('/api/cohorts'); const pending = api.authFetch('/api/cohorts', { method: 'POST' }); await tick()
    assert.deepEqual(await (await api.authFetch('/api/cohorts')).json(), { n: 2 })
    write.resolve(Response.json({ ok: true })); await pending
    assert.deepEqual(await (await api.authFetch('/api/cohorts')).json(), { n: 3 })
  })
})
test('failed writes also evict reads made while their partial outcome was unknown', async () => {
  const api = client(), write = deferred(); api.primeAuthSession(session('a')); let reads = 0
  await withFetch(async (_url, init) => init.method === 'POST' ? write.promise : Response.json({ n: ++reads }), async () => {
    const pending = api.authFetch('/api/cohorts', { method: 'POST' }); const failed = assert.rejects(pending, /Offline/); await tick()
    await api.authFetch('/api/cohorts'); write.reject(new Error('Offline')); await failed
    await api.authFetch('/api/cohorts'); assert.equal(reads, 2)
  })
})
test('explicit no-store recovery evicts a previously successful cache entry', async () => {
  const api = client(); api.primeAuthSession(session('a')); let reads = 0
  await withFetch(async () => Response.json({ n: ++reads }), async () => {
    await api.authFetch('/api/cohorts'); await api.authFetch('/api/cohorts', { cache: 'no-store' }); await api.authFetch('/api/cohorts'); assert.equal(reads, 3)
  })
})
test('an old failed fetch does not evict a newer same-session cache entry', async () => {
  const api = client(), old = deferred(); api.primeAuthSession(session('a')); let reads = 0
  await withFetch(async () => ++reads === 1 ? old.promise : Response.json({ current: true }), async () => {
    const pending = api.authFetch('/api/cohorts'); await tick(); api.primeAuthSession(session('a'))
    await api.authFetch('/api/cohorts'); old.resolve(new Response(null, { status: 503 })); await pending
    assert.deepEqual(await (await api.authFetch('/api/cohorts')).json(), { current: true }); assert.equal(reads, 2)
  })
})
test('Request input preserves its method and headers while adding current authentication', async () => {
  const originalWindow = globalThis.window
  globalThis.window = { location: { origin: 'https://app.invalid' } }
  try {
    const api = client(); api.primeAuthSession(session('a'))
    await withFetch(async (input, init) => { assert.equal(input.method, 'POST'); assert.equal(init.headers.get('content-type'), 'application/json'); assert.equal(init.headers.get('x-request-id'), 'request-1'); assert.equal(init.headers.get('authorization'), 'Bearer token-a'); return Response.json({ ok: true }) }, () => api.authFetch(new Request('https://app.invalid/api/cohorts', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Request-Id': 'request-1' }, body: '{}' })))
  } finally { if (originalWindow === undefined) delete globalThis.window; else globalThis.window = originalWindow }
})
for (const target of ['https://external.invalid/api/cohorts', '//external.invalid/api/cohorts', '/auth/login']) test('bearer token is never attached to an untrusted request: ' + target, async () => {
  const api = client(); api.primeAuthSession(session('a'))
  await withFetch(() => { throw new Error('Unexpected network') }, () => assert.rejects(api.authFetch(target), /same-origin API/))
})

function providerFixture() {
  const initial = deferred(), profiles = [], notifications = []; let listener, unsubscribed = 0
  const supabase = {
    auth: { getSession: () => initial.promise, onAuthStateChange: callback => { listener = callback; return { data: { subscription: { unsubscribe: () => unsubscribed++ } } } } },
    from(table) { assert.equal(table, 'profiles'); const read = deferred(), query = { id: null, read }; profiles.push(query)
      const builder = { select: () => builder, eq: (_field, id) => { query.id = id; return builder }, maybeSingle: () => read.promise }; return builder },
  }
  const fixture = hookCommandFixture('components/layout/auth-provider.tsx', 'AuthProvider', { children: null }, {
    '@/lib/supabase': { supabase }, '@/lib/api-client': { primeAuthSession: next => notifications.push(next?.user.id ?? null) },
  })
  const profile = (id, name = id) => ({ data: { user_id: id, role: 'user', roles: ['user'], active_role: 'user', is_active: true, full_name: name }, error: null })
  return { fixture, initial, profiles, notifications, profile, event: next => listener('SIGNED_IN', next), get unsubscribed() { return unsubscribed } }
}
test('auth initialization cannot overwrite a newer auth event', async () => {
  const f = providerFixture(); await f.fixture.settle(); f.event(session('b')); await tick(); f.profiles[0].read.resolve(f.profile('b'))
  f.initial.resolve({ data: { session: session('a') } }); await tick(); const value = f.fixture.render().props.value
  assert.equal(value.user.id, 'b'); assert.equal(value.profile.user_id, 'b'); assert.deepEqual(f.notifications, ['b']); f.fixture.unmount(); assert.equal(f.unsubscribed, 1)
})
test('A-to-B-to-A reordered profile reads cannot expose the first A profile again', async () => {
  const f = providerFixture(); f.initial.resolve({ data: { session: null } }); await f.fixture.settle()
  f.event(session('a')); f.event(session('b')); f.event(session('a')); await tick()
  f.profiles[2].read.resolve(f.profile('a', 'Newest A')); await tick()
  f.profiles[0].read.resolve(f.profile('a', 'Obsolete A')); f.profiles[1].read.resolve(f.profile('b')); await tick()
  assert.equal(f.fixture.render().props.value.profile.full_name, 'Newest A'); f.fixture.unmount()
})
test('logout immediately clears private profile data and masks a pending refresh', async () => {
  const f = providerFixture(); f.initial.resolve({ data: { session: session('a') } }); await f.fixture.settle(); f.profiles[0].read.resolve(f.profile('a')); await tick()
  const old = f.fixture.render().props.value; const pending = old.refreshProfile(); f.event(null)
  f.profiles[1].read.resolve(f.profile('a', 'Stale refresh')); await pending
  const value = f.fixture.render().props.value; assert.equal(value.user, null); assert.equal(value.profile, null); f.fixture.unmount()
})
test('rejected profile reads produce an explicit permissions error and no stale profile', async () => {
  const f = providerFixture(); f.initial.resolve({ data: { session: session('a') } }); await f.fixture.settle(); f.profiles[0].read.reject(new Error('Offline')); await tick()
  const value = f.fixture.render().props.value; assert.equal(value.profile, null); assert.match(value.profileError, /permissions/); f.fixture.unmount()
})
test('inactive/mismatched profiles are unavailable to every client role gate', async () => {
  for (const patch of [{ is_active: false }, { user_id: 'other-actor' }]) {
    const f = providerFixture(); f.initial.resolve({ data: { session: session('a') } }); await f.fixture.settle()
    const result = f.profile('a'); result.data = { ...result.data, ...patch }; f.profiles[0].read.resolve(result); await tick()
    const value = f.fixture.render().props.value; assert.equal(value.profile, null); assert.match(value.profileError, /permissions/); f.fixture.unmount()
  }
})

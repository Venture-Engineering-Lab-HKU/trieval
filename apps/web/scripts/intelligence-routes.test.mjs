import assert from 'node:assert/strict'
import test from 'node:test'
import { NextRequest, NextResponse } from 'next/server.js'
import { loadWebSource } from './test-support/load-web-source.mjs'

const A = '11111111-1111-4111-8111-111111111111', V = '22222222-2222-4222-8222-222222222222', R = '33333333-3333-4333-8333-333333333333', S = '44444444-4444-4444-8444-444444444444'
const query = 'Scheduling software for independent clinics', T = new Date().toISOString()
const state = (patch = {}) => ({ snapshot: null, attempt: null, recentRequests: [], ...patch })
const snapshot = { requestId: S, kind: 'companies', query, checkedAt: T, companies: [], programs: [], notices: [], consumedTokens: null }
const { IntelligenceError } = loadWebSource('lib/workspace/submissions/intelligence/errors.ts')
const { GrowthError, growthBody } = loadWebSource('lib/workspace/submissions/growth/server.ts')
const { claimedState } = loadWebSource('lib/workspace/submissions/intelligence/persistence.ts', { './errors': { IntelligenceError } })

function fixture({ initial = state(), denied = false, connected = true, provider, save, read, source, loseFinalAck = false, configured = true } = {}) {
  let current = initial, revision = 0, providers = 0, saves = 0, cookieWrites = 0, refreshes = 0, connectionReads = 0
  const usedProviders = []
  const scopes = []
  const route = loadWebSource('app/api/user/versions/[versionId]/intelligence/[kind]/route.ts', {
    '@/lib/workspace/submissions/growth/server': { GrowthError, growthBody, growthAccess: async (_request, id) => { scopes.push(id); return denied ? { response: NextResponse.json({ error: 'Forbidden' }, { status: 403 }) } : { user: { id: A }, supabase: {} } } },
    '@/lib/workspace/submissions/intelligence/errors': { IntelligenceError },
    './errors': { IntelligenceError },
    '@/lib/workspace/submissions/growth/submission-context': { readSubmissionSource: source || (async () => ({ context: { description: query } })) },
    '@/lib/workspace/submissions/intelligence/crunchbase-oauth': { readConnection: () => { connectionReads++; return connected ? { userId: A, accessToken: 'fixture' } : null },
      usableConnection: async value => { refreshes++; return value }, writeConnection: () => { cookieWrites++ } },
    '@/lib/workspace/submissions/intelligence/persistence': {
      claimedState,
      readDiscovery: async (_db, id, kind) => { assert.equal(id, V); read?.(kind); return { state: structuredClone(current), document: {}, revision } },
      saveDiscovery: async (_db, id, kind, previous, next) => { saves++; assert.equal(id, V); await save?.(saves, next); if (previous.revision !== revision) throw new GrowthError('conflict', 409); current = structuredClone(next); revision++; if (loseFinalAck && saves === 2) throw new GrowthError('Lost acknowledgement', 503, 'unknown') },
    },
    '@/lib/workspace/submissions/intelligence/companies': { findCompanies: async (...args) => { providers++; usedProviders.push('crunchbase'); return provider ? provider(...args) : { companies: [], notices: [], consumedTokens: 0 } } },
    '@/lib/workspace/submissions/intelligence/web-companies': { webCompanySearchAvailable: () => configured, findWebCompanies: async (...args) => { providers++; usedProviders.push('web'); return provider ? provider(...args) : { companies: [], notices: [], consumedTokens: null } } },
    '@/lib/workspace/submissions/intelligence/programs': { findPrograms: async (...args) => { providers++; return provider ? provider(...args) : { programs: [], notices: [] } } },
  })
  const request = (kind = 'companies', body = { requestId: R, query }) => new NextRequest(`https://trieval.example.com/api/user/versions/${V}/intelligence/${kind}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return { route, request, context: kind => ({ params: Promise.resolve({ versionId: V, kind: kind || 'companies' }) }), get current() { return current }, get providers() { return providers }, get saves() { return saves }, get cookieWrites() { return cookieWrites }, get refreshes() { return refreshes }, get connectionReads() { return connectionReads }, scopes, usedProviders }
}
test('both research routes enforce canonical submission permissions before reading or spending', async () => {
  const f = fixture({ denied: true })
  assert.equal((await f.route.GET(f.request(), f.context())).status, 403)
  assert.equal((await f.route.POST(f.request(), f.context())).status, 403)
  assert.equal(f.providers, 0); assert.equal(f.saves, 0); assert.deepEqual(f.scopes, [V, V])
})
test('GET loads independent saved state and a brief without running providers', async () => {
  const f = fixture()
  const result = await f.route.GET(f.request(), f.context())
  const data = await result.json()
  assert.equal(result.status, 200); assert.equal(data.query, query); assert.equal(data.connected, true)
  assert.equal(f.providers, 0); assert.equal(f.saves, 0)
  assert.equal(result.headers.get('cache-control'), 'private, no-store')
})
test('saved-state errors fail closed, while missing pitch text permits entering a brief', async () => {
  const broken = fixture({ read: () => { throw new IntelligenceError('Saved research unavailable') } })
  assert.equal((await broken.route.GET(broken.request(), broken.context())).status, 503)
  const noText = fixture({ source: async () => { throw Error('No readable source') } })
  const result = await noText.route.GET(noText.request(), noText.context())
  assert.equal(result.status, 200); assert.equal((await result.json()).query, '')
})
test('company web research works without a Crunchbase account or cookie', async () => {
  const f = fixture({ connected: false })
  const result = await f.route.POST(f.request(), f.context())
  assert.equal(result.status, 200); assert.equal(f.current.snapshot.provider, 'web')
  assert.deepEqual(f.usedProviders, ['web']); assert.equal(f.connectionReads, 0); assert.equal(f.cookieWrites, 0)
})
test('an explicit Crunchbase search requires a connection and does not fall back or charge web research', async () => {
  const f = fixture({ connected: false })
  const result = await f.route.POST(f.request('companies', { requestId: R, query, provider: 'crunchbase' }), f.context())
  assert.equal(result.status, 409); assert.equal((await result.json()).code, 'reconnect')
  assert.equal(f.saves, 0); assert.equal(f.providers, 0)
  assert.equal(f.cookieWrites, 1, 'an invalid connection is cleared so reload does not pretend it is connected')
})
test('completed company requests are saved once and duplicate request IDs never spend again', async () => {
  const f = fixture()
  const result = await f.route.POST(f.request(), f.context())
  assert.equal(result.status, 200); assert.equal(f.current.attempt.status, 'completed')
  assert.equal(f.current.snapshot.requestId, R); assert.equal(f.providers, 1); assert.equal(f.saves, 2)
  const duplicate = await f.route.POST(f.request(), f.context())
  assert.equal(duplicate.status, 200); assert.equal(f.providers, 1); assert.equal(f.saves, 2)
  assert.equal(f.cookieWrites, 0); assert.deepEqual(f.usedProviders, ['web'])
})
test('optional Crunchbase search is explicit, claimed before refresh, and duplicate IDs do not refresh credentials', async () => {
  const f = fixture({ save: count => { if (count === 1) assert.equal(f.refreshes, 0) } })
  const request = () => f.request('companies', { requestId: R, query, provider: 'crunchbase' })
  assert.equal((await f.route.POST(request(), f.context())).status, 200)
  assert.equal(f.current.snapshot.provider, 'crunchbase'); assert.deepEqual(f.usedProviders, ['crunchbase'])
  assert.equal((await f.route.POST(request(), f.context())).status, 200)
  assert.equal(f.refreshes, 1); assert.equal(f.cookieWrites, 1)
})
test('missing web configuration is explicit before a claim even with a connected Crunchbase account', async () => {
  const f = fixture({ configured: false })
  const data = await (await f.route.GET(f.request(), f.context())).json()
  assert.equal(data.available, false); assert.equal(data.connected, true)
  const result = await f.route.POST(f.request(), f.context())
  assert.equal(result.status, 503); assert.equal((await result.json()).code, 'configuration')
  assert.equal(f.saves, 0); assert.equal(f.providers, 0)
})
test('program searches work without a Crunchbase connection', async () => {
  const old = process.env.TAVILY_API_KEY; process.env.TAVILY_API_KEY = 'offline-key'
  try {
    const f = fixture({ connected: false })
    const result = await f.route.POST(f.request('programs'), f.context('programs'))
    assert.equal(result.status, 200); assert.equal(f.current.snapshot.kind, 'programs'); assert.equal(f.providers, 1)
  } finally { if (old === undefined) delete process.env.TAVILY_API_KEY; else process.env.TAVILY_API_KEY = old }
})
test('provider errors preserve earlier results and expose no upstream HTML or diagnostics', async () => {
  const f = fixture({ initial: state({ snapshot }), provider: async () => { throw Error('<!DOCTYPE html> secret provider response') } })
  const result = await f.route.POST(f.request(), f.context()), data = await result.json()
  assert.equal(result.status, 503); assert.doesNotMatch(data.error, /DOCTYPE|secret|Unexpected/)
  assert.equal(f.current.snapshot.requestId, S); assert.equal(f.current.attempt.status, 'failed')
})
test('a concurrent research request is rejected before the provider and never overwrites another claim', async () => {
  let release
  const f = fixture({ provider: () => new Promise(resolve => { release = () => resolve({ companies: [], notices: [], consumedTokens: 0 }) }) })
  const pending = f.route.POST(f.request(), f.context())
  await new Promise(resolve => setImmediate(resolve))
  const second = await f.route.POST(f.request('companies', { requestId: S, query }), f.context())
  assert.equal(second.status, 409); assert.equal(f.providers, 1)
  release(); assert.equal((await pending).status, 200); assert.equal(f.current.snapshot.requestId, R)
})
test('a failed claim does not call the provider', async () => {
  const f = fixture({ save: async count => { if (count === 1) throw new GrowthError('conflict', 409) } })
  assert.equal((await f.route.POST(f.request(), f.context())).status, 409)
  assert.equal(f.providers, 0)
})
test('invalid kind, legacy query and provider values are rejected before research', async () => {
  const f = fixture()
  assert.equal((await f.route.POST(f.request('unknown'), f.context('unknown'))).status, 400)
  assert.equal((await f.route.POST(f.request('companies', { requestId: R, query: 'x' }), f.context())).status, 400)
  assert.equal((await f.route.POST(f.request('companies', { requestId: R, query, provider: 'other' }), f.context())).status, 400)
  assert.equal((await f.route.POST(f.request('programs', { requestId: R, query, provider: 'crunchbase' }), f.context('programs'))).status, 400)
  assert.equal(f.providers, 0)
})
test('research accepts no client query and always uses this authorized submission context', async () => {
  let received
  const f = fixture({ provider: async value => { received = value; return { companies: [], notices: [], consumedTokens: null } } })
  assert.equal((await f.route.POST(f.request('companies', { requestId: R, provider: 'web' }), f.context())).status, 200)
  assert.equal(received, query); assert.equal(f.current.snapshot.query, query)
  assert.equal((await f.route.POST(f.request('companies', { requestId: S, query: 'Unrelated company supplied by an old client', provider: 'web' }), f.context())).status, 200)
  assert.equal(received, query)
})
test('old edited snapshots cannot replace current submission context on read', async () => {
  const f = fixture({ initial: state({ snapshot: { ...snapshot, query: 'An old manually edited market description' } }) })
  const data = await (await f.route.GET(f.request(), f.context())).json()
  assert.equal(data.query, query)
  assert.equal(data.state.snapshot.query, 'An old manually edited market description', 'historical evidence is preserved')
})
test('missing submission context retains saved results and does not send an invented brief to providers', async () => {
  const f = fixture({ initial: state({ snapshot }), source: async () => ({ context: { description: '' } }) })
  const result = await f.route.POST(f.request('companies', { requestId: R }), f.context())
  assert.equal(result.status, 422); assert.equal((await result.json()).code, 'context')
  assert.equal(f.providers, 0); assert.equal(f.current.snapshot.requestId, S)
  assert.equal(f.current.attempt.status, 'failed'); assert.match(f.current.attempt.error, /saved pitch or transcript/)
})
test('a failed claim prevents material preparation and a duplicate completed request does not reread material', async () => {
  let reads = 0
  const source = async () => { reads++; throw Error('must not run') }
  const blocked = fixture({ source, save: () => { throw new GrowthError('conflict', 409) } })
  assert.equal((await blocked.route.POST(blocked.request(), blocked.context())).status, 409)
  const duplicate = fixture({ source, initial: state({ snapshot, attempt: { requestId: R, actorId: A, status: 'completed', startedAt: T, error: null } }) })
  assert.equal((await duplicate.route.POST(duplicate.request(), duplicate.context())).status, 200)
  assert.equal(reads, 0)
})
test('OAuth callback rejects forged state before exchanging credentials', async () => {
  let exchanged = false
  const route = loadWebSource('app/api/user/integrations/crunchbase/callback/route.ts', {
    '@/lib/server-auth': { createServiceRoleClient: () => { throw Error('must not query') } },
    '@/lib/workspace/submissions/intelligence/crunchbase-oauth': { publicOrigin: () => 'https://trieval.example.com', OAUTH_COOKIE: 'state', readPending: () => { throw Error('bad state') }, tokenRequest: () => { exchanged = true }, writeConnection() {} },
  })
  const result = await route.GET(new NextRequest('https://trieval.example.com/api/user/integrations/crunchbase/callback?code=secret&state=forged'))
  assert.equal(result.status, 303); assert.equal(exchanged, false)
  const destination = new URL(result.headers.get('location'))
  assert.equal(destination.pathname, '/user/submissions'); assert.equal(destination.searchParams.get('crunchbase'), 'failed')
  assert.match(destination.searchParams.get('crunchbase_reference'), /^[\da-f-]{36}$/i)
  assert.doesNotMatch(result.headers.get('location'), /secret|forged/)
})
test('OAuth callback distinguishes provider rejection from user cancellation and never logs sensitive query values', async t => {
  const { CrunchbaseOAuthError, oauthFailureCode } = loadWebSource('lib/workspace/submissions/intelligence/crunchbase-errors.ts')
  const messages = []; t.mock.method(console, 'error', (...args) => messages.push(args))
  const route = loadWebSource('app/api/user/integrations/crunchbase/callback/route.ts', {
    '@/lib/server-auth': { createServiceRoleClient: () => { throw Error('must not query') } },
    '@/lib/workspace/submissions/intelligence/crunchbase-errors': { CrunchbaseOAuthError, oauthFailureCode },
    '@/lib/workspace/submissions/intelligence/crunchbase-oauth': { publicOrigin: () => 'https://trieval.example.com', OAUTH_COOKIE: 'state', readPending: () => ({ userId: A, returnTo: '/user/submissions', origin: 'https://trieval.example.com' }), writeConnection() {} },
  })
  for (const [error, outcome] of [['invalid_client', 'invalid_client'], ['access_denied', 'cancelled'], ['invalid_scope', 'invalid_scope']]) {
    const result = await route.GET(new NextRequest(`https://trieval.example.com/api/user/integrations/crunchbase/callback?error=${error}&error_description=secret-account-information&code=secret-code&state=secret-state`))
    assert.equal(new URL(result.headers.get('location')).searchParams.get('crunchbase'), outcome)
  }
  assert.doesNotMatch(JSON.stringify(messages), /secret-/)
  assert.equal(messages[0][1].stage, 'authorization')
})
test('OAuth callback saves a valid grant even when the provider does not declare its expiry', async () => {
  let saved
  const route = loadWebSource('app/api/user/integrations/crunchbase/callback/route.ts', {
    '@/lib/server-auth': { createServiceRoleClient: () => ({ from() { const chain = { select() { return chain }, eq() { return chain }, async maybeSingle() { return { data: { user_id: A, is_active: true }, error: null } } }; return chain } }) },
    '@/lib/workspace/submissions/intelligence/crunchbase-oauth': { publicOrigin: () => 'https://trieval.example.com', OAUTH_COOKIE: 'state', CALLBACK_PATH: '/callback', CLIENT_PATH: '/client', MCP_URL: 'https://mcp.crunchbase.com',
      readPending: () => ({ userId: A, returnTo: '/user/submissions', verifier: 'fixture', origin: 'https://trieval.example.com' }),
      tokenRequest: async () => ({ access_token: 'secret-access', token_type: 'Bearer', refresh_token: 'secret-refresh' }), writeConnection: (_response, value) => { saved = value } },
  })
  const result = await route.GET(new NextRequest('https://trieval.example.com/api/user/integrations/crunchbase/callback?code=fixture&state=fixture'))
  assert.equal(new URL(result.headers.get('location')).searchParams.get('crunchbase'), 'connected')
  assert.equal(saved.userId, A); assert.equal(saved.expiresAt, null)
  assert.doesNotMatch(result.headers.get('location'), /secret-/)
})
test('a lost save acknowledgement is resolved by GET without overwriting success or charging again', async () => {
  const f = fixture({ loseFinalAck: true })
  assert.equal((await f.route.POST(f.request(), f.context())).status, 503)
  assert.equal(f.current.attempt.status, 'completed')
  const recovered = await (await f.route.GET(f.request(), f.context())).json()
  assert.equal(recovered.state.snapshot.requestId, R)
  assert.equal((await f.route.POST(f.request(), f.context())).status, 200)
  assert.equal(f.providers, 1)
})
test('bookmark API writes preserve discovery claims and snapshots rather than trusting client replacements', async () => {
  const growth = loadWebSource('lib/workspace/submissions/growth/contracts.ts')
  const original = { ...growth.emptySection('competitors'), discovery: state({ snapshot }) }
  let written
  const db = { from() { const chain = { select() { return chain }, eq() { return chain }, async maybeSingle() { return { data: { data: original, revision: 1 }, error: null } } }; return chain } }
  const actual = loadWebSource('lib/workspace/submissions/growth/server.ts')
  const route = loadWebSource('app/api/user/versions/[versionId]/growth/[section]/route.ts', {
    '@/lib/workspace/submissions/growth/server': { ...actual, growthAccess: async () => ({ user: { id: A }, supabase: db }),
      growthCommand: async (_db, _command, args) => { written = args.p_data; return { data: written, deck_id: V, section: 'competitors', revision: 2, updated_at: T, write_committed: true } } },
  })
  const request = new NextRequest(`https://trieval.example.com/api/user/versions/${V}/growth/competitors`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision: 1, data: { ...original, discovery: state() } }) })
  const result = await route.PATCH(request, { params: Promise.resolve({ versionId: V, section: 'competitors' }) })
  assert.equal(result.status, 200); assert.equal(written.discovery.snapshot.requestId, S)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { NextRequest, NextResponse } from 'next/server.js'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222', R = '33333333-3333-4333-8333-333333333333'
const origin = 'https://trieval.example.com', query = 'Scheduling software for independent healthcare clinics'
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })
const contracts = loadWebSource('lib/workspace/submissions/intelligence/contracts.ts')
const oauth = loadWebSource('lib/workspace/submissions/intelligence/crunchbase-oauth.ts')
const mcp = loadWebSource('lib/workspace/submissions/intelligence/crunchbase-mcp.ts')
const companies = loadWebSource('lib/workspace/submissions/intelligence/companies.ts')
const programs = loadWebSource('lib/workspace/submissions/intelligence/programs.ts')
const persistence = loadWebSource('lib/workspace/submissions/intelligence/persistence.ts')
const company = { id: A, name: 'Clinic Tool', description: 'Clinic scheduling software.', website: 'https://clinic.example.com', sourceUrl: 'https://www.crunchbase.com/organization/clinic-tool', facts: [] }
const snapshot = (kind = 'companies') => ({ requestId: R, kind, query, checkedAt: new Date().toISOString(), companies: kind === 'companies' ? [company] : [], programs: [], notices: [], consumedTokens: 12 })
const state = (patch = {}) => ({ snapshot: null, attempt: null, recentRequests: [], ...patch })
const response = (patch = {}) => ({ state: state(), query, connected: true, available: true, ...patch })

test('OAuth uses an HTTPS client metadata URL and PKCE rather than a REST key', () => {
  const old = process.env.SUPABASE_SERVICE_ROLE_KEY; process.env.SUPABASE_SERVICE_ROLE_KEY = 'offline-fixture-secret'
  try {
    const start = oauth.startAuthorization(A, origin, '/user/submissions/one?tab=report')
    const url = new URL(start.url)
    assert.equal(url.origin, 'https://www.crunchbase.com')
    assert.equal(url.searchParams.get('code_challenge_method'), 'S256')
    assert.equal(url.searchParams.get('client_id'), `${origin}${oauth.CLIENT_PATH}`)
    assert.equal(url.searchParams.get('resource'), 'https://mcp.crunchbase.com')
    assert.equal(oauth.readPending(start.cookie, start.pending.state, origin).userId, A)
    assert.throws(() => oauth.readPending(start.cookie, 'forged-state', origin))
    assert.throws(() => oauth.readPending(start.cookie, start.pending.state, 'https://attacker.example.com'))
    const expired = oauth.seal({ ...start.pending, expiresAt: 1 }, 'oauth')
    assert.throws(() => oauth.readPending(expired, start.pending.state, origin))
    assert.throws(() => oauth.unseal(start.cookie, 'connection'))
    assert.throws(() => oauth.unseal(start.cookie.slice(0, 25) + 'tampered', 'oauth'))
    assert.equal(oauth.safeReturnTo('https://attacker.example.com'), '/user/submissions')
    assert.equal(oauth.safeReturnTo('//attacker.example.com'), '/user/submissions')
    assert.equal(oauth.safeReturnTo('/user/\\evil'), '/user/submissions')
    assert.equal(oauth.clientMetadata(origin).token_endpoint_auth_method, 'none')
  } finally { if (old === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = old }
})

test('encrypted connection cookies are isolated to the signed-in actor and origin', () => {
  const old = process.env.SUPABASE_SERVICE_ROLE_KEY; process.env.SUPABASE_SERVICE_ROLE_KEY = 'offline-fixture-secret'
  try {
    const token = { userId: A, origin, accessToken: 'secret-access', refreshToken: 'secret-refresh', expiresAt: Date.now() + 999999, connectedAt: new Date().toISOString() }
    const reply = NextResponse.json({ ok: true }); oauth.writeConnection(reply, token)
    assert.doesNotMatch(reply.headers.get('set-cookie'), /secret-access|secret-refresh/)
    assert.match(reply.headers.get('set-cookie'), /HttpOnly/)
    const cookie = reply.cookies.getAll().filter(item => item.value).map(item => `${item.name}=${item.value}`).join('; ')
    const request = new NextRequest(`${origin}/api/user/versions/${B}/intelligence/companies`, { headers: { cookie } })
    assert.deepEqual(oauth.readConnection(request, A), token)
    assert.equal(oauth.readConnection(request, B), null)
    assert.equal(oauth.readConnection(new NextRequest('https://other.example.com/api/user/x', { headers: { cookie } }), A), null)
    oauth.writeConnection(reply, null)
    assert.equal(reply.cookies.get('trieval_cb_connection').value, '0')
  } finally { if (old === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY; else process.env.SUPABASE_SERVICE_ROLE_KEY = old }
})

test('token refresh preserves refresh credentials only when the provider omits a replacement', async () => {
  const existing = { userId: A, origin, accessToken: 'old', refreshToken: 'refresh-old', expiresAt: 1, connectedAt: new Date().toISOString() }
  const calls = []
  const refreshed = await oauth.usableConnection(existing, async (url, init) => { calls.push([url, init]); return json({ access_token: 'new', token_type: 'Bearer', expires_in: 3600 }) })
  assert.equal(refreshed.refreshToken, 'refresh-old'); assert.equal(refreshed.accessToken, 'new')
  assert.equal(calls[0][0], 'https://oauth.crunchbase.com/token')
  assert.equal(calls[0][1].body.get('grant_type'), 'refresh_token')
  assert.equal(calls[0][1].redirect, 'error')
  await assert.rejects(oauth.usableConnection(existing, async () => json({ error: 'secret-provider-message' }, 401)), error => error.code === 'reconnect' && !error.message.includes('secret-provider-message'))
  await assert.rejects(oauth.tokenRequest({}, async () => new Response('<html>secret</html>')), /incomplete sign-in credentials/i)
  await assert.rejects(oauth.usableConnection({ ...existing, refreshToken: null }), /Connect your Crunchbase/)
})
test('OAuth accepts an omitted lifetime without inventing one and preserves safe failure categories', async () => {
  const token = await oauth.tokenRequest({}, async () => json({ access_token: 'fixture', token_type: 'Bearer', refresh_token: 'refresh' }))
  assert.equal(token.expires_in, undefined)
  const refreshed = await oauth.usableConnection({ userId: A, origin, accessToken: 'old', refreshToken: 'refresh', expiresAt: null, connectedAt: new Date().toISOString() },
    async () => json({ access_token: 'fresh', token_type: 'Bearer', refresh_token: 'new-refresh' }))
  assert.equal(refreshed.expiresAt, null); assert.equal(refreshed.accessToken, 'fresh')
  await assert.rejects(oauth.tokenRequest({}, async () => json({ error: 'invalid_client', error_description: 'secret diagnostic' }, 400)), error => error.reason === 'invalid_client' && !error.message.includes('secret'))
  await assert.rejects(oauth.tokenRequest({}, async () => json({ error: 'invalid_grant' }, 400)), error => error.reason === 'invalid_grant')
  await assert.rejects(oauth.tokenRequest({}, async () => json({ access_token: 'fixture', token_type: 'Basic' })), error => error.reason === 'token_invalid')
  const { crunchbaseFailureMessage } = loadWebSource('lib/workspace/submissions/intelligence/crunchbase-status.ts')
  assert.match(crunchbaseFailureMessage('invalid_client'), /did not recognize/)
  assert.equal(crunchbaseFailureMessage('<script>secret</script>'), null)
})

test('MCP JSON and SSE responses validate IDs and never parse HTML as JSON', async () => {
  assert.equal((await mcp.readRpcResponse(json({ jsonrpc: '2.0', id: R, result: { ok: true } }), R)).result.ok, true)
  const encoded = new TextEncoder().encode(`: ping\n\nevent: message\ndata: {"jsonrpc":"2.0","id":"${R}","result":{"ok":true}}\n\n`)
  let cancelled = false
  const body = new ReadableStream({ start(controller) { controller.enqueue(encoded.slice(0, 17)); controller.enqueue(encoded.slice(17)) }, cancel() { cancelled = true } })
  assert.equal((await mcp.readRpcResponse(new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }), R)).result.ok, true)
  assert.equal(cancelled, true)
  await assert.rejects(mcp.readRpcResponse(new Response('<!DOCTYPE html>', { headers: { 'Content-Type': 'text/html' } }), R), /unreadable response/)
  await assert.rejects(mcp.readRpcResponse(json({ id: B, result: {} }), R), /did not finish/)
  await assert.rejects(mcp.readRpcResponse(json({ id: R, result: 'x'.repeat(1_500_000) }), R), /too much data/)
})

function mcpFixture(overrides = {}) {
  const calls = []
  const results = {
    cb_metering_get_state: { meters: [{ meter_id: 'data_mcp_tokens', status: 'available', available: 1000 }] },
    cb_expert_build_search: { title: 'Clinic software', search: { collection_id: 'organization.companies', query: [{ type: 'predicate', field_id: 'categories', operator_id: 'includes', values: ['health-care'] }] } },
    cb_search_query: { entities: [{ uuid: A, url: company.sourceUrl, properties: { identifier: { uuid: A, value: company.name }, short_description: company.description, website_url: company.website, categories: [{ value: 'Healthcare' }] } }] },
    ...overrides,
  }
  const fetcher = async (url, init) => {
    assert.equal(url, 'https://mcp.crunchbase.com'); assert.equal(init.redirect, 'error')
    assert.equal(init.headers.Authorization, 'Bearer fixture-token')
    if (init.method === 'DELETE') return new Response(null, { status: 204 })
    const body = JSON.parse(init.body); calls.push(body)
    if (body.method === 'notifications/initialized') return new Response(null, { status: 202 })
    const result = body.method === 'initialize' ? { protocolVersion: '2025-06-18', capabilities: {} }
      : body.method === 'tools/list' ? { tools: Object.keys(results).map(name => ({ name, inputSchema: { type: 'object', required: [] } })) }
      : { structuredContent: results[body.params.name], _meta: { 'cb/data_tokens': { consumed: 6, exhausted: false } } }
    return json({ jsonrpc: '2.0', id: body.id, result }, 200, { 'mcp-session-id': 'fixture-session' })
  }
  return { fetcher, calls }
}
test('company search discovers live tools, checks metering, compiles a search and requests bounded structured results', async () => {
  const f = mcpFixture(); const result = await companies.findCompanies(query, 'fixture-token', f.fetcher)
  assert.equal(result.companies[0].name, company.name); assert.equal(result.consumedTokens, 12)
  const tools = f.calls.filter(call => call.method === 'tools/call')
  assert.deepEqual(tools.map(call => call.params.name), ['cb_metering_get_state', 'cb_expert_build_search', 'cb_search_query'])
  assert.equal(tools[2].params.arguments.limit, 12)
  assert.equal(tools[2].params.arguments.query[0].field_id, 'categories')
  assert.ok(!f.calls.some(call => /list_create|feedback/.test(call.params?.name || '')))
})
test('exhausted accounts never trigger a charged search', async () => {
  const f = mcpFixture({ cb_metering_get_state: { meters: [{ meter_id: 'data_mcp_tokens', status: 'exhausted', available: 0 }] } })
  await assert.rejects(companies.findCompanies(query, 'fixture-token', f.fetcher), /allowance is exhausted/)
  assert.equal(f.calls.filter(call => call.method === 'tools/call').length, 1)
})
test('provider failures and unusable company records never become successful empty lists', async () => {
  const f = mcpFixture({ cb_search_query: { error: { code: 'DATABASE_TIMEOUT', message: 'sensitive-provider-diagnostic' } } })
  await assert.rejects(companies.findCompanies(query, 'fixture-token', f.fetcher), /could not complete/)
  assert.throws(() => companies.companiesFromSearch({ entities: [{ name: 'Unverified', url: 'https://evil.example.com' }] }), /without usable source/)
  assert.deepEqual(companies.companiesFromSearch({ entities: [] }), [])
  assert.throws(() => companies.companiesFromSearch({}), /unsupported/)
  const g = mcpFixture({ cb_expert_build_search: { search: { collection_id: 'people', query: [] } } })
  await assert.rejects(companies.findCompanies(query, 'fixture-token', g.fetcher), /focused company search/)
})
test('company results preserve source identity and deduplicate, while refusing unsafe source URLs', () => {
  const row = { uuid: A, url: company.sourceUrl, identifier: { uuid: A, value: company.name }, short_description: company.description, website_url: 'javascript:alert(1)' }
  const rows = companies.companiesFromSearch({ entities: [row, row, { ...row, uuid: B, url: 'https://crunchbase.com.attacker.example.com/company' }] })
  assert.equal(rows.length, 1); assert.equal(rows[0].website, null)
})
test('program discovery uses organizer pages and keeps programs without a confirmed deadline', () => {
  const result = programs.programsFromSearch({ results: [
    { title: 'Startup accelerator applications', url: 'https://www.techstars.com/accelerators?utm_source=fixture', content: 'Applications are accepted on a rolling basis.' },
    { title: 'Apply to Y Combinator', url: 'https://www.ycombinator.com/apply', content: 'Apply for our startup accelerator. Check the next cohort.' },
    { title: 'Untrusted roundup', url: 'https://techstars.com.evil.example.com/accelerators', content: 'Apply now.' },
    { title: 'Old announcement', url: 'https://www.techstars.com/blog/old', content: 'Applications close in 2019.' },
  ] })
  assert.equal(result.length, 2)
  assert.equal(result[0].applicationStatus, 'Rolling applications')
  assert.equal(result[0].sourceUrl, 'https://www.techstars.com/accelerators')
  assert.equal(result[1].applicationStatus, 'Check application dates')
  assert.throws(() => programs.programsFromSearch({ error: 'failed' }), /incomplete response/)
  assert.deepEqual(programs.programsFromSearch({ results: [] }), [])
})
test('discovery claims protect concurrent work and cap daily requests without a rerun cooldown', () => {
  const now = Date.now(), initial = state({ snapshot: snapshot() })
  const claimed = persistence.claimedState(initial, R, A, now)
  assert.equal(claimed.snapshot.requestId, R)
  assert.throws(() => persistence.claimedState(claimed, B, A, now), /already running/)
  const failed = { ...claimed, attempt: { ...claimed.attempt, status: 'failed' } }
  assert.equal(persistence.claimedState(failed, B, A, now + 1).attempt.requestId, B)
  assert.equal(persistence.claimedState(claimed, B, A, now + contracts.ATTEMPT_LIFETIME_MS + 1).attempt.requestId, B)
  assert.throws(() => persistence.claimedState(state({ recentRequests: Array.from({ length: 10 }, () => ({ actorId: A, at: new Date(now).toISOString() })) }), R, A, now), /daily search allowance/)
})
test('program dates require an explicit application deadline, year and valid calendar date', () => {
  assert.equal(programs.publishedDeadline('Applications close November 18, 2026.').date, '2026-11-18')
  assert.equal(programs.publishedDeadline('Apply by 18 November 2026.').date, '2026-11-18')
  assert.equal(programs.publishedDeadline('Application deadline: 2026-11-18.').date, '2026-11-18')
  assert.equal(programs.publishedDeadline('Applications open November 18, 2026.'), null)
  assert.equal(programs.publishedDeadline('Applications close November 18.'), null)
  assert.equal(programs.publishedDeadline('Applications close February 30, 2026.'), null)
})
test('bookmark contracts read historical documents and validate new source-backed snapshots', () => {
  const growth = loadWebSource('lib/workspace/submissions/growth/contracts.ts')
  const old = growth.emptySection('competitors')
  assert.deepEqual(growth.parseSection('competitors', old).discovery, state())
  const current = growth.parseSection('competitors', { ...old, savedCompanies: [company], discovery: state({ snapshot: snapshot() }) })
  assert.equal(current.savedCompanies[0].name, company.name)
  assert.throws(() => growth.parseSection('competitors', { ...old, savedCompanies: [company, company] }))
})

test('client replaces HTML gateway/login responses with a useful error', async () => {
  const { discoveryRequest } = loadWebSource('lib/workspace/submissions/intelligence/client.ts', { '@/lib/api-client': { authFetch: async () => new Response('<!DOCTYPE html><h1>gateway</h1>', { status: 502, headers: { 'Content-Type': 'text/html' } }) } })
  await assert.rejects(discoveryRequest('/api/user/test'), error => { assert.doesNotMatch(error.message, /Unexpected token|DOCTYPE|gateway/); assert.match(error.message, /usable response/); return true })
})
function hook(fetcher, props = [A, B, 'companies']) {
  return hookCommandFixture('lib/workspace/submissions/intelligence/use-discovery.ts', 'useDiscovery', props, { '@/lib/api-client': { authFetch: fetcher } }, { spreadArguments: true })
}
test('opening research only loads saved results; searches are explicit and duplicate clicks are latched', async t => {
  let posts = 0, release
  const f = hook(async (_url, init) => {
    if (init.method !== 'POST') return json(response())
    posts++; await new Promise(resolve => { release = resolve })
    return json({ state: state({ snapshot: snapshot(), attempt: { requestId: R, actorId: A, status: 'completed', startedAt: new Date().toISOString(), error: null } }) })
  }); t.after(() => f.unmount())
  let resource = await f.settle(); assert.equal(posts, 0); assert.equal(resource.data.query, query)
  const command = resource.run(); await new Promise(resolve => setImmediate(resolve))
  assert.equal(await resource.run(), false); assert.equal(posts, 1)
  release(); assert.equal(await command, true)
  resource = f.render(); assert.equal(resource.data.state.snapshot.companies.length, 1)
})
test('late company search results cannot enter another actor/version workspace', async t => {
  let release
  const f = hook(async (_url, init) => init.method === 'POST' ? new Promise(resolve => { release = () => resolve(json({ state: state({ snapshot: snapshot() }) })) }) : json(response()))
  t.after(() => f.unmount())
  const first = await f.settle(), pending = first.run(); await new Promise(resolve => setImmediate(resolve))
  await f.settle([B, A, 'companies']); release(); await pending
  assert.equal(f.render().data.state.snapshot, null)
  assert.equal(await first.run(), false)
})
test('reload uses server context and a failed refresh retains previous results', async t => {
  const f = hook(async (_url, init) => init.method === 'POST' ? json({ error: 'Source temporarily unavailable' }, 503) : json(response({ state: state({ snapshot: snapshot() }) })))
  t.after(() => f.unmount())
  let resource = await f.settle(); assert.equal(resource.setQuery, undefined)
  await resource.reload(); resource = f.render(); assert.equal(resource.data.query, query)
  await resource.run(); resource = f.render(); assert.equal(resource.data.state.snapshot.companies[0].name, company.name); assert.match(resource.error, /Source temporarily/)
})
test('callbacks from an earlier A-to-B-to-A visit or an unmounted workspace cannot start research', async () => {
  let posts = 0
  const f = hook(async (_url, init) => { if (init.method === 'POST') posts++; return json(response()) })
  const first = await f.settle()
  await f.settle([B, A, 'companies']); await f.settle([A, B, 'companies'])
  assert.equal(await first.run(), false)
  const last = f.render(); f.unmount()
  assert.equal(await last.run(), false); assert.equal(posts, 0)
})
test('a successful HTTP response without a saved state is not accepted as search completion', async t => {
  const f = hook(async (_url, init) => init.method === 'POST' ? json({ ok: true }) : json(response()))
  t.after(() => f.unmount())
  const resource = await f.settle()
  assert.equal(await resource.run(), false); assert.match(f.render().error, /completion could not be confirmed/)
})
test('new results render source links and separate incomplete/error states from empty results', () => {
  const views = loadWebSource('components/submissions/intelligence-results.tsx')
  const html = renderToStaticMarkup(React.createElement(views.CompanyResults, { companies: [company], savedIds: [], disabled: false, onSave() {} }))
  assert.match(html, /<ul aria-label="Competitors"/); assert.match(html, /Crunchbase/); assert.match(html, /Save Clinic Tool/)
  assert.doesNotMatch(html, /Available in|cooldown/)
  const { ResearchFeedback } = loadWebSource('components/submissions/submission-intelligence-workspace.tsx')
  const failure = renderToStaticMarkup(React.createElement(ResearchFeedback, { controller: { data: response(), error: 'Search failed', running: false, loading: false, reload() {} } }))
  assert.match(failure, /role="alert"/); assert.doesNotMatch(failure, /Research for your business|No companies/)
})
test('a failed refresh of a previously empty snapshot does not display a successful no-matches message', () => {
  const growth = loadWebSource('lib/workspace/submissions/growth/contracts.ts')
  const { SubmissionIntelligenceWorkspace } = loadWebSource('components/submissions/submission-intelligence-workspace.tsx', {
    '@/lib/workspace/submissions/intelligence/use-discovery': { useDiscovery: (_actor, _version, kind) => ({ data: response({ state: state({ snapshot: { ...snapshot(kind), companies: [] } }) }), query, error: 'Provider unavailable', loading: false, running: false, reload() {}, setQuery() {}, run() {} }) },
    '@/lib/workspace/submissions/growth/use-growth-section': { useGrowthSection: ({ section }) => ({ data: growth.emptySection(section), ready: true, loading: false, saving: false, error: null, updatedAt: null, reload() {}, save() {} }) },
  })
  const html = renderToStaticMarkup(React.createElement(SubmissionIntelligenceWorkspace, { actorId: A, versionId: B, addAction: async () => true }))
  assert.match(html, /Provider unavailable/)
  assert.doesNotMatch(html, /No source-backed competitors|No suitable organizer pages|Research for your business/)
})

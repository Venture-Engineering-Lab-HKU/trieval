import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Static React semantics, actual models/read adapters, and explicit command
// doubles. No live authorization, database, browser or React concurrency proof.
const noop = () => {}, mounted = []
const tick = () => new Promise(resolve => setImmediate(resolve))
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props))
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!React.isValidElement(value)) return []
  return [value, ...['children', 'actions', 'action'].flatMap(key => nodes(value.props[key]))]
}
function text(value) {
  if (value == null || typeof value === 'boolean') return ''
  if (Array.isArray(value)) return value.map(text).join('')
  return React.isValidElement(value) ? text(value.props.children) : String(value)
}
function button(tree, label) {
  const node = nodes(tree).find(node => node.type?.name === 'Button' && text(node) === label)
  assert.ok(node, 'Missing button: ' + label); return node.props
}
function field(tree, label) {
  const node = nodes(tree).find(node => node.type?.name === 'Field' && node.props.label === label)
  assert.ok(node, 'Missing field: ' + label); return node.props.children({ id: 'fixture-control' })
}
function associations(html) {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id)
  assert.equal(new Set(ids).size, ids.length)
  for (const control of html.match(/<(?:input|select)\b[^>]*>/g) || []) {
    const id = control.match(/\bid="([^"]+)"/)?.[1]; assert.ok(id); assert.ok(html.includes(`for="${id}"`))
  }
  for (const [, values] of html.matchAll(/aria-(?:describedby|labelledby)="([^"]+)"/g))
    for (const id of values.split(' ')) assert.ok(ids.includes(id), 'Missing association: ' + id)
}
const branch = (id = 'b1', patch = {}) => ({ branch_id: id, branch_name: 'Version ' + id, branch_order: 1, status: 'uploaded', latest_score: null, created_at: '2026-10-01T12:00:00Z', ...patch })
const submission = (id = 's1', patch = {}) => ({ submission_id: id, title: 'My pitch ' + id, track: 'Climate', latest_status: 'uploaded', latest_score: null, updated_at: '2026-10-01T12:00:00Z', branches: [branch()], team_context: null, ...patch })
const deck = (id = 'd1', patch = {}) => ({ deck_id: id, cohort_id: 'c1', version: 'before', branch_name: 'Pitch version', status: 'uploaded', requested_evaluation_mode: 'ai', created_at: '2026-10-01T12:00:00Z', cohort_name: 'Cohort one', team_name: 'My pitch', teams: { team_name: 'Joined pitch' }, average_score: null, ...patch })
const model = loadWebSource('lib/workspace/submissions/personal-directory-model.ts')
const Own = loadWebSource('components/submissions/personal/personal-submission-directory-screen.tsx').PersonalSubmissionDirectoryScreen
const Accessible = loadWebSource('components/submissions/personal/accessible-submission-directory-screen.tsx').AccessibleSubmissionDirectoryScreen
const DeckCard = loadWebSource('components/submissions/personal/accessible-deck-card.tsx').AccessibleDeckCard
const ownProps = (patch = {}) => ({ rows: [submission()], stats: { submissions: 1, versions: 1, readyReports: 0 }, readState: 'ready', loadError: null, onRetry: noop, ...patch })
const accessibleProps = (patch = {}) => ({ filtered: [deck()], summary: { total: 1, completed: 0, inReview: 0 }, readState: 'ready', query: '', statusFilter: 'all', onQueryChange: noop, onStatusChange: noop, onRetry: noop, ...patch })

for (const state of ['loading', 'unavailable', 'empty', 'populated']) test('personal directory distinguishes failed/empty reads and shares page/section/list semantics: ' + state, () => {
  const html = render(Own, ownProps({ readState: ['loading', 'unavailable'].includes(state) ? state : 'ready', rows: state === 'empty' ? [] : [submission()], loadError: 'Read failed' }))
  associations(html); assert.equal((html.match(/<h1\b/g) || []).length, 1); assert.match(html, /<h2[^>]*>Your submissions/)
  assert.equal(html.includes('Try again'), state === 'unavailable'); assert.equal(html.includes('No decks yet'), state === 'empty')
  assert.equal(html.includes('aria-label="Loading submissions"'), state === 'loading'); assert.equal(html.includes('<table'), state === 'populated')
  assert.equal(html.includes('/user/submissions/s1'), state === 'populated'); assert.equal(html.includes('My pitch s1'), state === 'populated')
  if (state === 'unavailable') assert.match(html, /Read failed/)
  assert.match(html, /href="\/user\/new-submission"/); assert.doesNotMatch(html, /<a[^>]*><button|<button[^>]*><a/)
  assert.doesNotMatch(html.replace(/<style>[\s\S]*?<\/style>/g, ''), /#[a-f0-9]{6}|<main|truncate|1440px/)
})
for (const state of ['loading', 'unavailable', 'empty', 'no-matches', 'populated']) test('accessible directory truthful scope, associated filters and distinct read/match states: ' + state, () => {
  const html = render(Accessible, accessibleProps({ readState: ['loading', 'unavailable'].includes(state) ? state : 'ready', filtered: ['empty', 'no-matches'].includes(state) ? [] : [deck()], summary: { total: state === 'empty' ? 0 : 1, completed: 0, inReview: 0 }, query: state === 'no-matches' ? 'Missing' : '' }))
  associations(html); assert.equal((html.match(/<h1\b/g) || []).length, 1); assert.match(html, /Accessible materials/)
  assert.match(html, /Materials from teams you can access and your own submissions/); assert.doesNotMatch(html, /All teams/)
  assert.equal(html.includes('Try again'), state === 'unavailable'); assert.equal(html.includes('data-state="empty"'), state === 'empty'); assert.equal(html.includes('data-state="no-matches"'), state === 'no-matches')
  assert.equal(html.includes('/user/teams/c1/submissions/d1'), state === 'populated')
  assert.match(html, />Versions</); assert.match(html, />Completed</); assert.doesNotMatch(html, /<a[^>]*><button|<button[^>]*><a/)
  assert.doesNotMatch(html.replace(/<style>[\s\S]*?<\/style>/g, ''), /#[a-f0-9]{6}|<main|truncate|1440px/)
})
for (const status of ['uploaded', 'assigned', 'evaluating', 'completed', 'failed', 'legacy']) for (const mode of ['ai', 'human', 'hybrid']) test('per-deck card preserves status/mode/score facts with named contextual report link: ' + status + '/' + mode, () => {
  const html = render(DeckCard, { deck: deck('d1', { status, requested_evaluation_mode: mode, average_score: 0, team_name: 'Long pitch '.repeat(20), cohort_name: 'Long team '.repeat(15) }) })
  associations(html); assert.match(html, /href="\/user\/teams\/c1\/submissions\/d1"/); assert.match(html, /<dl/)
  assert.ok(html.includes(status.charAt(0).toUpperCase() + status.slice(1))); assert.ok(html.includes(model.modeLabel(mode)))
  assert.match(html, />0\.0</); assert.match(html, /Long pitch/); assert.match(html, /Long team/)
  assert.doesNotMatch(html, /truncate|#[a-f0-9]{6}|1 version|Latest version|<button/)
})
for (const cohortId of [null, undefined, '']) test('per-deck card preserves standalone report target and clarifies independent context: ' + cohortId, () => {
  const html = render(DeckCard, { deck: deck('d1', { cohort_id: cohortId, cohort_name: null }) })
  assert.match(html, /href="\/user\/team-submissions\/d1"/); assert.match(html, /Independent/); assert.doesNotMatch(html, /Unknown team/)
})
test('per-deck card retains missing-team fallback and unique associations for repeated titles', () => {
  const html = renderToStaticMarkup(React.createElement('ul', {}, ...['d1', 'd2'].map(id => React.createElement('li', { key: id }, React.createElement(DeckCard, { deck: deck(id, { cohort_name: null }) })))))
  associations(html); assert.equal((html.match(/Unknown team/g) || []).length, 2)
})
test('personal cards retain latest listed branch, score precision, team context, grouped identity and received order', () => {
  const rows = [submission('second', { latest_score: 0, branches: [branch('higher', { branch_order: 3 }), branch('last', { branch_order: 1 })], team_context: { name: 'Managed cohort' } }), submission('first')]
  const html = render(Own, ownProps({ rows }))
  assert.match(html, /Version last · 2 versions · Climate/); assert.match(html, />0\.0</); assert.match(html, />Managed cohort</); assert.match(html, />Just you</); assert.match(html, />Ready</)
  assert.ok(html.indexOf('/user/submissions/second') < html.indexOf('/user/submissions/first'))
  assert.doesNotMatch(html, /Version higher/)
})
test('directory views forward raw controls and read-only retry', () => {
  const events = [], tree = Accessible(accessibleProps({ onQueryChange: value => events.push(value), onStatusChange: value => events.push(value) }))
  field(tree, 'Search accessible submissions').props.children[1].props.onChange({ target: { value: '  raw  ' } })
  field(tree, 'Submission status').props.onChange({ target: { value: 'failed' } })
  button(Own(ownProps({ readState: 'unavailable', onRetry: () => events.push('own-retry') })), 'Try again').onClick()
  button(Accessible(accessibleProps({ readState: 'unavailable', onRetry: () => events.push('accessible-retry') })), 'Try again').onClick()
  assert.deepEqual(events, ['  raw  ', 'failed', 'own-retry', 'accessible-retry'])
})

test('personal statistics preserve branch counts and non-null scores including zero, not status-based reports', () => {
  assert.deepEqual(model.summarizeOwnSubmissions([submission('one', { latest_status: 'uploaded', latest_score: 0, branches: [branch('a'), branch('b')] }), submission('two', { latest_status: 'completed', latest_score: null })]), { submissions: 2, versions: 3, readyReports: 1 })
})
test('personal submission filter counts preserve source truth and group only explicit evaluation states', () => {
  const rows = [
    submission('uploaded', { latest_status: 'uploaded' }),
    submission('assigned', { latest_status: 'assigned' }),
    submission('evaluating', { latest_status: 'evaluating' }),
    submission('completed', { latest_status: 'completed' }),
    submission('failed', { latest_status: 'failed' }),
  ]
  assert.deepEqual(model.summarizeOwnSubmissionFilters(rows), { all: 5, evaluating: 2, completed: 1, failed: 1 })
  assert.deepEqual(model.filterOwnSubmissions(rows, '', 'evaluating').map(row => row.submission_id), ['assigned', 'evaluating'])
})
test('personal submission search is normalized, conjunctive with status and preserves source order', () => {
  const rows = [
    submission('first', { title: 'Alpha pitch', latest_status: 'completed' }),
    submission('second', { title: 'Beta pitch', latest_status: 'completed', team_context: { name: 'Alpha team' } }),
    submission('third', { title: 'Alpha later', latest_status: 'failed' }),
  ]
  assert.deepEqual(model.filterOwnSubmissions(rows, '  alpha  ', 'completed').map(row => row.submission_id), ['first', 'second'])
  assert.deepEqual(model.filterOwnSubmissions(rows, '', 'all'), rows)
})
test('personal submission pagination clamps invalid pages and reports truthful item bounds', () => {
  const rows = Array.from({ length: 12 }, (_, index) => submission(`s${index + 1}`))
  assert.deepEqual(model.paginateOwnSubmissions(rows, 1, 10), {
    rows: rows.slice(10), currentPage: 1, totalPages: 2, firstItem: 11, lastItem: 12, totalItems: 12,
  })
  assert.equal(model.paginateOwnSubmissions(rows, 99, 10).currentPage, 1)
  assert.deepEqual(model.paginateOwnSubmissions([], -4, 10), {
    rows: [], currentPage: 0, totalPages: 1, firstItem: 0, lastItem: 0, totalItems: 0,
  })
})
test('accessible summary counts deck records and status completion/in-review independently of scores', () => {
  assert.deepEqual(model.summarizeAccessibleDecks(['uploaded', 'assigned', 'evaluating', 'completed', 'failed', 'legacy'].map((status, index) => deck('d' + index, { status, average_score: status === 'uploaded' ? 5 : null }))), { total: 6, completed: 1, inReview: 2 })
})
for (const key of ['joined', 'cohort_name', 'team_name', 'version', 'branch_name', 'deck_id']) test('accessible search retains all original fields, normalization and received order: ' + key, () => {
  const patch = key === 'joined' ? { teams: { team_name: 'UNIQUE' } } : { [key]: 'UNIQUE' }
  const rows = [deck('one'), deck('two', patch), deck('three', patch)]
  assert.deepEqual(model.filterAccessibleDecks(rows, '  unique  ', 'all').map(row => row.deck_id), key === 'deck_id' ? ['UNIQUE', 'UNIQUE'] : ['two', 'three'])
  assert.deepEqual(model.filterAccessibleDecks(rows, ' ', 'all'), rows)
})
for (const status of ['uploaded', 'assigned', 'evaluating', 'completed', 'failed', 'legacy']) test('accessible status filter retains exact value, conjunctive query and no grouping: ' + status, () => {
  const rows = [deck('one', { status }), deck('two', { status, team_name: 'Match' })]
  assert.deepEqual(model.filterAccessibleDecks(rows, '', status), rows); assert.equal(model.filterAccessibleDecks(rows, 'Match', status).length, 1)
  assert.equal(model.filterAccessibleDecks(rows, 'missing', status).length, 0); assert.equal(model.filterAccessibleDecks(rows, '', 'other').length, 0)
})
for (const [patch, expected] of [[{}, 'My pitch'], [{ team_name: null }, 'Joined pitch'], [{ team_name: null, teams: null }, 'Pitch version'], [{ team_name: null, teams: null, branch_name: null }, 'before'], [{ team_name: null, teams: null, branch_name: null, version: null }, 'Untitled submission']]) test('per-deck title retains original fallback chain: ' + expected, () => assert.equal(model.getSubmissionName(deck('d1', patch)), expected))

function readers(request) { return loadWebSource('lib/workspace/submissions/personal-directory-read.ts', { '@/lib/api-client': { authFetch: request } }) }
const method = kind => kind === 'own' ? 'readOwnSubmissionDirectory' : 'readAccessibleDeckDirectory'
const envelope = (kind, rows) => kind === 'own' ? { data: rows } : rows
const sample = kind => kind === 'own' ? submission() : deck()
for (const kind of ['own', 'accessible']) for (const fresh of [false, true]) test('reader preserves endpoint, default cache and explicit recovery bypass: ' + kind + '/' + fresh, async () => {
  const calls = [], rows = [sample(kind)], api = readers(async (...args) => { calls.push(args); return response(envelope(kind, rows)) })
  const result = await api[method(kind)](fresh)
  assert.deepEqual(result, rows); assert.deepEqual(calls, [fresh ? [kind === 'own' ? '/api/user/submissions' : '/api/decks', { cache: 'no-store' }] : [kind === 'own' ? '/api/user/submissions' : '/api/decks']])
})
for (const kind of ['own', 'accessible']) for (const failure of ['HTTP', 'network', 'JSON', 'envelope', 'row']) test('reader rejects failed/malformed source without silently reporting successful empty: ' + kind + '/' + failure, async () => {
  const api = readers(async () => {
    if (failure === 'network') throw new Error('Offline')
    if (failure === 'JSON') return { ok: true, json: async () => { throw new Error('Bad JSON') } }
    return response(failure === 'envelope' ? {} : failure === 'row' ? envelope(kind, [null]) : envelope(kind, []), failure === 'HTTP' ? 403 : 200)
  })
  await assert.rejects(() => api[method(kind)]())
})
test('personal reader keeps valid server error messages but rejects malformed success data', async () => {
  await assert.rejects(() => readers(async () => response({ error: 'Access denied' }, 403)).readOwnSubmissionDirectory(), /Access denied/)
  await assert.rejects(() => readers(async () => ({ ok: false, json: async () => { throw new Error('Bad error JSON') } })).readOwnSubmissionDirectory(), /Failed to load submissions/)
  await assert.rejects(() => readers(async () => response({ data: null })).readOwnSubmissionDirectory())
})
for (const patch of [{ submission_id: null }, { title: {} }, { track: [] }, { latest_status: 4 }, { latest_score: undefined }, { latest_score: Infinity }, { updated_at: null }, { branches: null }, { team_context: [] }, { team_context: { name: 4 } }, ...[{ branch_id: null }, { branch_name: [] }, { branch_order: '1' }, { status: {} }, { latest_score: undefined }, { created_at: null }].map(value => ({ branches: [branch('b1', value)] }))]) test('personal reader checks consumed grouped/branch display fields: ' + JSON.stringify(patch), async () => {
  await assert.rejects(() => readers(async () => response({ data: [submission('s1', patch)] })).readOwnSubmissionDirectory())
})
for (const patch of [{ deck_id: null }, { status: [] }, { created_at: {} }, { cohort_id: 4 }, { version: [] }, { branch_name: {} }, { requested_evaluation_mode: 3 }, { team_name: [] }, { cohort_name: {} }, { teams: { team_name: 3 } }, { average_score: '4' }, { average_score: NaN }]) test('accessible reader checks consumed per-deck display fields: ' + JSON.stringify(patch), async () => {
  await assert.rejects(() => readers(async () => response([deck('d1', patch)])).readAccessibleDeckDirectory())
})
test('personal reader preserves empty branches, nullable context/track, zero score and extra server metadata', async () => {
  const row = submission('s1', { branches: [], track: null, team_context: { name: null, team_id: 'c1' }, latest_score: 0, latest_score_at: '2026-10-02' })
  assert.deepEqual(await readers(async () => response({ data: [row] })).readOwnSubmissionDirectory(), [row])
  assert.deepEqual(await readers(async () => response({ data: [] })).readOwnSubmissionDirectory(), [])
})
for (const shape of ['array', 'envelope']) test('accessible reader retains both response envelopes and first-array join normalization: ' + shape, async () => {
  const rows = [deck('d1', { teams: [{ team_name: 'First' }, { team_name: 'Unused' }], requested_evaluation_mode: 'legacy' }), deck('d2', { teams: [], version: null, average_score: undefined })]
  const result = await readers(async () => response(shape === 'array' ? rows : { data: rows })).readAccessibleDeckDirectory()
  assert.deepEqual(result[0].teams, { team_name: 'First' }); assert.equal(result[0].requested_evaluation_mode, 'legacy'); assert.equal(result[1].teams, null)
  assert.deepEqual(await readers(async () => response(shape === 'array' ? [] : { data: [] })).readAccessibleDeckDirectory(), [])
})
for (const kind of ['own', 'accessible']) test('real authenticated client recovery evicts an unusable cached success: ' + kind, async t => {
  const calls = []
  t.mock.method(global, 'fetch', async (url, options) => {
    calls.push([url, options]); return new Response(JSON.stringify(calls.length === 1 ? {} : envelope(kind, [sample(kind)])), { status: 200, headers: { 'Content-Type': 'application/json' } })
  })
  const api = loadWebSource('lib/workspace/submissions/personal-directory-read.ts', { '@/lib/supabase': { supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'fixture-token', expires_at: Math.floor(Date.now() / 1000) + 3600 } } }) } } } })
  await assert.rejects(() => api[method(kind)]()); await assert.rejects(() => api[method(kind)]())
  assert.equal(calls.length, 1)
  assert.deepEqual(await api[method(kind)](true), [sample(kind)]); assert.equal(calls.length, 2)
  assert.equal(calls[1][1].cache, 'no-store'); assert.equal(calls[1][1].headers.get('Authorization'), 'Bearer fixture-token')
  // Phase 4: a later default read must not resurrect the unusable old entry.
  assert.deepEqual(await api[method(kind)](), [sample(kind)]); assert.equal(calls.length, 3)
})

test.afterEach(() => { for (const fixture of mounted.splice(0)) fixture.unmount() })
function commandFixture(kind, config = {}) {
  const calls = [], redirects = [], alerts = [], auth = config.auth ?? { loading: false, user: { id: 'actor-a' } }
  const router = { replace: href => redirects.push(href) }
  const fixture = hookCommandFixture(kind === 'own' ? 'app/user/submissions/page.tsx' : 'app/user/team-submissions/page.tsx', 'default', undefined, {
    '@/components/layout/auth-provider': { useAuth: () => auth }, 'next/navigation': { useRouter: () => router },
    '@/lib/api-client': { authFetch: async (...args) => { calls.push(args); return config.request?.(...args, calls.length) ?? response(envelope(kind, config.rows ?? [sample(kind)])) } },
    sonner: { toast: { error: message => alerts.push(message) } },
  })
  mounted.push(fixture)
  return { fixture, calls, redirects, alerts, auth, config, props: () => fixture.render().props }
}
for (const kind of ['own', 'accessible']) for (const loading of [false, true]) test('auth hydration and anonymous state perform no data IO; preserve distinct redirect behavior: ' + kind + '/' + loading, async () => {
  const c = commandFixture(kind, { auth: { loading, user: null } }); const tree = await c.fixture.settle()
  assert.equal(c.calls.length, 0); assert.deepEqual(c.redirects, !loading && kind === 'own' ? ['/auth/login'] : [])
  // Own submissions keep the page shape while the account loads; the accessible list keeps its loader.
  if (loading && kind === 'own') assert.equal(tree.props.readState, 'loading'); else if (loading) assert.equal(tree.props.label, 'Opening submissions'); else if (kind === 'own') assert.equal(tree, null); else {
    const html = renderToStaticMarkup(tree); assert.match(html, /Sign in to view submissions/); assert.match(html, /href="\/auth\/login"/); assert.match(html, /data-state="forbidden"/)
  }
})
for (const kind of ['own', 'accessible']) test('signed-in route reads only original source and retains projection shape: ' + kind, async () => {
  const c = commandFixture(kind); await c.fixture.settle(); assert.equal(c.props().readState, 'ready'); assert.deepEqual(c.calls, [[kind === 'own' ? '/api/user/submissions' : '/api/decks']])
  assert.deepEqual(kind === 'own' ? c.props().stats : c.props().summary, kind === 'own' ? { submissions: 1, versions: 1, readyReports: 0 } : { total: 1, completed: 0, inReview: 0 })
  assert.equal(c.redirects.length + c.alerts.length, 0)
})
for (const kind of ['own', 'accessible']) test('same-actor auth object changes do not refetch or discard ready rows', async () => {
  const c = commandFixture(kind); await c.fixture.settle(); c.auth.user = { id: 'actor-a', email: 'changed@example.test' }; await c.fixture.settle()
  assert.equal(c.calls.length, 1); assert.equal(c.props().readState, 'ready')
})
for (const kind of ['own', 'accessible']) for (const failure of ['HTTP', 'network', 'JSON', 'shape']) test('failed current read is unavailable with no stale rows/counts and distinct original feedback: ' + kind + '/' + failure, async () => {
  const c = commandFixture(kind, { request: () => failure === 'network' ? Promise.reject(new Error('Offline')) : failure === 'JSON' ? { ok: true, json: async () => { throw new Error('Bad JSON') } } : response(failure === 'shape' ? {} : { error: 'Denied' }, failure === 'HTTP' ? 403 : 200) })
  await c.fixture.settle(); assert.equal(c.props().readState, 'unavailable'); assert.equal((kind === 'own' ? c.props().rows : c.props().filtered).length, 0)
  assert.deepEqual(c.alerts, kind === 'own' ? [] : ['Failed to load submissions']); if (kind === 'own' && failure === 'HTTP') assert.equal(c.props().loadError, 'Denied')
})
for (const kind of ['own', 'accessible']) test('explicit retry bypasses cache and recovers without changing source or filters: ' + kind, async () => {
  let fail = true
  const c = commandFixture(kind, { request: () => fail ? response({}, 500) : undefined }); await c.fixture.settle()
  if (kind === 'accessible') { c.props().onQueryChange('  Keep  '); c.props().onStatusChange('completed'); await c.fixture.settle() }
  fail = false; c.props().onRetry(); await c.fixture.settle(); assert.equal(c.props().readState, 'ready')
  assert.deepEqual(c.calls[1], [kind === 'own' ? '/api/user/submissions' : '/api/decks', { cache: 'no-store' }])
  if (kind === 'accessible') { assert.equal(c.props().query, '  Keep  '); assert.equal(c.props().statusFilter, 'completed') }
})
test('accessible filters remain local and counts stay unfiltered, without grouping separate versions', async () => {
  const c = commandFixture('accessible', { rows: [deck('d1', { status: 'completed' }), deck('d2', { status: 'assigned' })] }); await c.fixture.settle()
  c.props().onStatusChange('completed'); await c.fixture.settle(); assert.equal(c.props().filtered.length, 1); assert.equal(c.props().summary.total, 2)
  c.props().onQueryChange('missing'); await c.fixture.settle(); assert.equal(c.props().filtered.length, 0); assert.equal(c.props().summary.completed, 1); assert.equal(c.calls.length, 1)
})
for (const kind of ['own', 'accessible']) for (const failure of [false, true]) test('actor change masks cached rows/counts before effects and ignores obsolete read: ' + kind + '/' + failure, async () => {
  const pending = deferred(), c = commandFixture(kind, { request: (_url, index) => index === 1 ? pending.promise : response(envelope(kind, [kind === 'own' ? submission('actor-b') : deck('actor-b')])) }); await c.fixture.settle()
  c.auth.user = { id: 'actor-b' }; assert.equal(c.props().readState, 'loading'); assert.equal((kind === 'own' ? c.props().rows : c.props().filtered).length, 0)
  await c.fixture.settle(); assert.equal(c.props().readState, 'ready')
  if (failure) pending.reject(new Error('Old actor')); else pending.resolve(response(envelope(kind, [kind === 'own' ? submission('obsolete') : deck('obsolete')])))
  await tick(); await c.fixture.settle(); assert.equal(c.props().readState, 'ready'); assert.equal(c.alerts.length, 0)
  assert.equal(kind === 'own' ? c.props().rows[0].submission_id : c.props().filtered[0].deck_id, 'actor-b')
})
for (const kind of ['own', 'accessible']) test('actor change from ready data masks old count before replacement read starts: ' + kind, async () => {
  const pending = deferred(), c = commandFixture(kind, { request: (_url, index) => index === 2 ? pending.promise : undefined }); await c.fixture.settle()
  c.auth.user = { id: 'actor-b' }; assert.equal(c.props().readState, 'loading'); assert.equal(kind === 'own' ? c.props().stats.submissions : c.props().summary.total, 0)
  await c.fixture.settle(); assert.equal(c.props().readState, 'loading'); pending.resolve(response(envelope(kind, []))); await tick(); await c.fixture.settle(); assert.equal(c.props().readState, 'ready')
})
for (const kind of ['own', 'accessible']) for (const failure of [false, true]) test('overlapping retry commits only latest output and suppresses obsolete errors: ' + kind + '/' + failure, async () => {
  const pending = deferred(), c = commandFixture(kind, { request: (_url, options, index) => options?.cache === 'no-store' && index === 2 ? pending.promise : undefined }); await c.fixture.settle()
  c.props().onRetry(); await c.fixture.settle(); assert.equal(c.props().readState, 'loading'); c.props().onRetry(); await c.fixture.settle(); assert.equal(c.props().readState, 'ready')
  if (failure) pending.reject(new Error('Obsolete')); else pending.resolve(response(envelope(kind, [kind === 'own' ? submission('obsolete') : deck('obsolete')])))
  await tick(); await c.fixture.settle(); assert.equal(c.props().readState, 'ready'); assert.equal(c.alerts.length, 0)
  assert.equal(kind === 'own' ? c.props().rows[0].submission_id : c.props().filtered[0].deck_id, kind === 'own' ? 's1' : 'd1')
})
for (const kind of ['own', 'accessible']) for (const cleanup of ['unmount', 'signout', 'loading']) for (const failure of [false, true]) test('cleanup/hydration suppresses late success/error and prevents stale retry: ' + kind + '/' + cleanup + '/' + failure, async () => {
  const pending = deferred(), c = commandFixture(kind, { request: () => pending.promise }); await c.fixture.settle(); const retry = c.props().onRetry
  if (cleanup === 'unmount') c.fixture.unmount(); else { if (cleanup === 'signout') c.auth.user = null; else c.auth.loading = true; await c.fixture.settle() }
  retry(); assert.equal(c.calls.length, 1)
  if (failure) pending.reject(new Error('Late')); else pending.resolve(response(envelope(kind, [sample(kind)])))
  await tick(); assert.equal(c.alerts.length, 0); if (cleanup === 'unmount') assert.equal(c.props().readState, 'loading')
})
for (const kind of ['own', 'accessible']) test('hydration and sign-in resume original source only after a current actor exists: ' + kind, async () => {
  const c = commandFixture(kind, { auth: { loading: true, user: { id: 'actor-a' } } }); await c.fixture.settle(); assert.equal(c.calls.length, 0)
  c.auth.loading = false; await c.fixture.settle(); assert.equal(c.calls.length, 1); assert.equal(c.props().readState, 'ready')
  c.auth.user = null; await c.fixture.settle(); c.auth.user = { id: 'actor-b' }; await c.fixture.settle(); assert.equal(c.calls.length, 2); assert.equal(c.props().readState, 'ready')
})
for (const kind of ['own', 'accessible']) for (const pause of ['signout', 'loading']) test('same-actor reactivation cannot re-expose previous ready rows before fresh activation: ' + kind + '/' + pause, async () => {
  const pending = deferred(), c = commandFixture(kind, { request: (_url, index) => index === 2 ? pending.promise : undefined }); await c.fixture.settle()
  if (pause === 'signout') c.auth.user = null; else c.auth.loading = true
  await c.fixture.settle(); c.auth.user = { id: 'actor-a' }; c.auth.loading = false
  assert.equal(c.props().readState, 'loading'); assert.equal((kind === 'own' ? c.props().rows : c.props().filtered).length, 0)
  await c.fixture.settle(); pending.resolve(response(envelope(kind, []))); await tick(); await c.fixture.settle(); assert.equal(c.props().readState, 'ready')
})
test('pure views/models own no session, role, network, effects or download commands', () => {
  for (const file of ['components/submissions/personal/personal-submission-directory-screen.tsx', 'components/submissions/personal/accessible-submission-directory-screen.tsx', 'components/submissions/personal/accessible-deck-card.tsx', 'components/submissions/directory/submission-directory-row.tsx', 'lib/workspace/submissions/personal-directory-model.ts'])
    assert.doesNotMatch(readFileSync(path.resolve(import.meta.dirname, '../src', file), 'utf8'), /supabase|authFetch|fetch\(|useAuth|useEffect|useState|useRouter|createObjectURL/)
})
test('new directory presentation stays in Tailwind/CVA components rather than global component selectors', () => {
  const globals = readFileSync(path.resolve(import.meta.dirname, '../src/app/globals.css'), 'utf8')
  assert.doesNotMatch(globals, /\.trieval-(?:directory|data-list|submission-row|segmented-filter)/)
  for (const file of ['components/layout/directory-toolbar.tsx', 'components/ui/data-list.tsx', 'components/ui/segmented-filter.tsx', 'components/submissions/directory/submission-directory-row.tsx']) {
    const implementation = readFileSync(path.resolve(import.meta.dirname, '../src', file), 'utf8')
    assert.doesNotMatch(implementation, /\.module\.css|styled-components|style=\{\{/)
  }
  for (const file of ['components/ui/data-list.tsx', 'components/ui/segmented-filter.tsx'])
    assert.match(readFileSync(path.resolve(import.meta.dirname, '../src', file), 'utf8'), /\bcva\(/)
})
test('personal pane queries and shared semantic tones compile without a parallel palette', async () => {
  const source = ['components/submissions/personal/personal-submission-directory-screen.tsx', 'components/submissions/personal/accessible-submission-directory-screen.tsx', 'components/submissions/personal/accessible-deck-card.tsx', 'lib/workspace/submissions/personal-directory-model.ts'].map(file => readFileSync(path.resolve(import.meta.dirname, '../src', file), 'utf8')).join('\n')
  assert.doesNotMatch(source, /#[a-f0-9]{6}|bg-white|text-white|truncate|1440px/)
  const candidates = [...source.matchAll(/[\w@:[\]().%#/,\-]+/g)].map(match => match[0])
  const compiler = await compile('@theme { --container-sm: 24rem; --container-xl: 36rem; --container-3xl: 48rem; --color-success-surface: #dcfce7; --color-success: #14532d; --color-warning: #fff7d6; --color-danger-surface: #fde8e8; --color-border: #eeeeee; --radius-panel: 1rem; } @tailwind utilities;')
  const css = compiler.build(candidates)
  for (const width of ['24rem', '36rem', '48rem']) assert.match(css, new RegExp('@container[^}]*' + width))
  for (const token of ['success-surface', 'warning', 'danger-surface']) assert.ok(css.includes('background-color: var(--color-' + token + ')'))
})

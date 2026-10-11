import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Actual projections/adapters and static React semantics; command doubles are
// not React's concurrent scheduler, a browser, live authorization or providers.
const noop = () => {}, mounted = []
const tick = () => new Promise(resolve => setImmediate(resolve))
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const response = (payload, status = 200) => ({ ok: status >= 200 && status < 300, json: async () => payload })
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props))
const contracts = loadWebSource('lib/workspace/dashboard/dashboard-contracts.ts')
const model = loadWebSource('lib/workspace/dashboard/dashboard-model.ts')
const Screen = loadWebSource('components/layout/dashboard/dashboard-workspace-screen.tsx').DashboardWorkspaceScreen
const Cards = loadWebSource('components/layout/dashboard/dashboard-cards.tsx')
const sources = contracts.dashboardSources
const endpoints = {
  submissions: ['/api/user/submissions', 'data'], reviews: ['/api/user/review-assignments?limit=6', 'data'],
  managedTeams: ['/api/cohorts?status=active', 'cohorts'], memberships: ['/api/user/team-contexts', 'teams'],
  pendingRequests: ['/api/human-assignment-requests?status=pending', 'data'], analytics: ['/api/admin/analytics?compact=1', null],
}
const branch = (id = 'b1', patch = {}) => ({ branch_id: id, branch_name: 'Version ' + id, branch_order: 1, status: 'uploaded', latest_score: null, created_at: '2026-10-01T12:00:00Z', ...patch })
const submission = (id = 's1', patch = {}) => ({ submission_id: id, title: 'Pitch ' + id, track: 'Climate', latest_status: 'uploaded', latest_score: null, updated_at: '2026-10-01T12:00:00Z', branches: [branch()], ...patch })
const review = (id = 'r1', patch = {}) => ({ assignment_id: id, panel_name: 'Pitch panel', status: 'pending', assigned_at: '2026-10-01T12:00:00Z', decks: { teams: { team_name: 'Review pitch ' + id } }, ...patch })
const team = (id = 'c1', patch = {}) => ({ cohort_id: id, name: 'Team ' + id, member_count: 3, evaluation_mode_policy: 'locked', locked_evaluation_mode: 'hybrid', ...patch })
const membership = (id = 'm1', patch = {}) => ({ team_id: id, name: 'Member team ' + id, evaluation_mode_policy: 'entrepreneur_choice', locked_evaluation_mode: null, ...patch })
const request = (id = 'q1', patch = {}) => ({ request_id: id, status: 'pending', ...patch })
const activity = (id = 'd1', patch = {}) => ({ deck_id: id, team_name: 'Activity pitch ' + id, version: 'v1', status: 'completed', created_at: '2026-10-01T12:00:00Z', ...patch })
const samples = { submissions: () => submission(), reviews: () => review(), managedTeams: () => team(), memberships: () => membership(), pendingRequests: () => request(), analytics: () => activity() }
const value = source => source === 'analytics' ? { recentActivity: [activity()] } : [samples[source]()]
const envelope = (source, rows = value(source)) => source === 'analytics' ? rows : { [endpoints[source][1]]: rows }
function readyReads(patch = {}) { return { ...Object.fromEntries(sources.map(source => [source, { state: 'ready', value: value(source), error: null }])), ...patch } }
function screenProps(reads = readyReads(), patch = {}) { const data = model.dashboardDataFromReads(reads); return { data, reads, stats: model.summarizeDashboard(data), onRetrySource: noop, onAskScout: noop, scout: null, ...patch } }
function associations(html) {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id)
  assert.equal(new Set(ids).size, ids.length)
  for (const [, values] of html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)) for (const id of values.split(' ')) assert.ok(ids.includes(id), 'Missing association: ' + id)
}
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!React.isValidElement(value)) return []
  return [value, ...['children', 'actions', 'action'].flatMap(key => nodes(value.props[key]))]
}

test('dashboard common frame, hierarchy, lists and single-anchor actions preserve navigation and card facts', () => {
  const html = render(Screen, screenProps())
  associations(html); assert.equal((html.match(/<h1\b/g) || []).length, 1); assert.doesNotMatch(html, /<main|<a[^>]*><button|<button[^>]*><a/)
  for (const title of ['Workspace shortcuts', 'Recent submissions', 'Assigned reviews', 'Teams', 'Team operations']) assert.ok(html.includes('>' + title + '</h2>'))
  for (const href of ['/user/new-submission', '/user/submissions', '/user/reviews', '/user/teams', '/user/evaluation-profiles', '/user/human-review', '/user/submissions/s1', '/user/reviews/r1', '/user/teams/c1', '/user/team-submissions/d1']) assert.ok(html.includes('href="' + href + '"'), href)
  for (const label of ['Recent submissions', 'Assigned reviews', 'Managed teams', 'Recent team activity']) assert.ok(html.includes('<ul aria-label="' + label + '"'))
  assert.match(html, /3 members \/ Locked to HYBRID/); assert.match(html, /Pitch panel \/ /); assert.match(html, /Start review/); assert.match(html, /Not scored/)
  assert.match(html, /Open reviews \(latest 6\)/); assert.doesNotMatch(html, /Member team m1/)
})
for (const source of sources) for (const state of ['loading', 'unavailable']) test('independent source has truthful count/state and recovery without suppressing unrelated sections: ' + source + '/' + state, () => {
  const reads = readyReads({ [source]: { state, value: null, error: 'Fixture source unavailable' } })
  const html = render(Screen, screenProps(reads)); associations(html)
  assert.ok(html.includes(contracts.dashboardSourceLabels[source] + ' ' + state)); assert.ok(html.includes('data-state="' + state + '"'))
  assert.equal(html.includes('Try again: ' + contracts.dashboardSourceLabels[source]), state === 'unavailable')
  assert.doesNotMatch(html, /No submissions yet|No review assignments|No team context yet|No recent completed activity/)
  for (const other of ['submissions', 'reviews', 'managedTeams', 'analytics'].filter(other => other !== source)) assert.ok(html.includes(other === 'submissions' ? 'Pitch s1' : other === 'reviews' ? 'Review pitch r1' : other === 'managedTeams' ? 'Team c1' : 'Activity pitch d1'))
  if (source === 'submissions' || source === 'reviews' || source === 'managedTeams' || source === 'pendingRequests') assert.ok(html.includes(state === 'loading' ? '>Loading<' : '>Unavailable<'))
})
test('successful empty sources show distinct empty sections and real zero counts, not unavailable', () => {
  const reads = readyReads(Object.fromEntries(sources.map(source => [source, { state: 'ready', value: source === 'analytics' ? { recentActivity: [] } : [], error: null }])))
  const html = render(Screen, screenProps(reads))
  for (const label of ['No submissions yet', 'No review assignments', 'No team context yet', 'No recent completed activity']) assert.ok(html.includes(label))
  assert.doesNotMatch(html, /Try again|Unavailable|Loading/); assert.match(html, />0</)
})
test('each rendered recovery control forwards only its own source; Scout action is independent', () => {
  const retried = [], reads = readyReads(Object.fromEntries(sources.map(source => [source, { state: 'unavailable', value: null, error: null }])))
  const tree = Screen(screenProps(reads, { onRetrySource: source => retried.push(source), onAskScout: () => retried.push('scout') }))
  for (const feedback of nodes(tree).filter(node => node.type?.name === 'ReadFeedback')) {
    const interior = feedback.type(feedback.props)
    assert.equal(interior.props.action.props['aria-label'], 'Try again: ' + contracts.dashboardSourceLabels[feedback.props.source])
    interior.props.action.props.onClick()
  }
  assert.deepEqual(retried, sources)
  nodes(tree).find(node => node.type?.name === 'Button' && node.props.onClick)?.props.onClick()
  assert.deepEqual(retried, [...sources, 'scout'])
})
test('all pending sources present named loading counts and source states, not a false zero/empty workspace', () => {
  const html = render(Screen, screenProps(contracts.initialDashboardReads(true)))
  assert.equal((html.match(/data-state="loading"/g) || []).length, 6)
  assert.doesNotMatch(html, /No submissions yet|No review assignments|No team context yet|No recent completed activity|>0<|Try again/)
  assert.match(html, /Ask Scout/); assert.match(html, /href="\/user\/new-submission"/)
})
test('non-admin analytics is explicitly not requested rather than empty or forbidden; no retry or recent-activity link', () => {
  const html = render(Screen, screenProps(readyReads({ analytics: { state: 'not-requested', value: null, error: null } })))
  assert.match(html, /Recent team activity is available to team administrators/); assert.doesNotMatch(html, /No recent completed activity|Try again|Activity pitch d1/)
})
for (const managedState of ['loading', 'unavailable', 'ready']) for (const memberState of ['loading', 'unavailable', 'ready']) test('team source failures remain independent, manager preference applies only to available rows: ' + managedState + '/' + memberState, () => {
  const reads = readyReads({ managedTeams: { state: managedState, value: managedState === 'ready' ? [team()] : null, error: null }, memberships: { state: memberState, value: memberState === 'ready' ? [membership()] : null, error: null } })
  const html = render(Screen, screenProps(reads))
  assert.equal(html.includes('Team c1'), managedState === 'ready')
  assert.equal(html.includes('Member team m1'), managedState !== 'ready' && memberState === 'ready')
  assert.doesNotMatch(html, /No team context yet/)
})
test('membership-only navigation and modes keep original New submission target and three-item cap', () => {
  const reads = readyReads({ managedTeams: { state: 'ready', value: [], error: null }, memberships: { state: 'ready', value: ['one', 'two', 'three', 'four'].map(id => membership(id)), error: null } })
  const html = render(Screen, screenProps(reads)); assert.match(html, /Member team one/); assert.doesNotMatch(html, /Member team four/)
  assert.match(html, /Flexible evaluation/); assert.match(html, /<ul aria-label="Team memberships"/); assert.match(html, /href="\/user\/new-submission"/)
})
test('received order, latest listed branch, two-decimal zero score and original four-item previews remain', () => {
  const reads = readyReads({ submissions: { state: 'ready', value: ['z', 'a', 'b', 'c', 'hidden'].map(id => submission(id, { latest_score: 0, branches: [branch('higher', { branch_order: 3 }), branch('last', { branch_order: 1 })] })), error: null }, reviews: { state: 'ready', value: ['z', 'a', 'b', 'c', 'hidden', 'sixth'].map(id => review(id)), error: null } })
  const html = render(Screen, screenProps(reads))
  assert.match(html, /Latest version: Version last/); assert.doesNotMatch(html, /Latest version: Version higher|Pitch hidden|Review pitch hidden/); assert.match(html, />0\.00</)
  assert.ok(html.indexOf('/user/submissions/z') < html.indexOf('/user/submissions/a')); assert.ok(html.indexOf('/user/reviews/z') < html.indexOf('/user/reviews/a'))
})
for (const status of ['completed', 'evaluating', 'pending', 'failed', 'legacy']) test('review action fallback preserves status semantics: ' + status, () => {
  assert.equal(model.reviewActionLabel(status), status === 'completed' ? 'View review' : status === 'evaluating' ? 'Continue' : 'Start review')
})
for (const decks of [null, undefined, [], {}, { teams: null }, [{ teams: [] }], [{ teams: [{ team_name: 'First' }, { team_name: 'Ignored' }] }, { teams: { team_name: 'Ignored deck' } }]]) test('review joined-name normalization preserves only first deck/team: ' + JSON.stringify(decks), () => {
  assert.equal(model.teamNameFromReview(review('r1', { decks })), Array.isArray(decks) && decks[0]?.teams?.[0]?.team_name ? 'First' : 'Assigned submission')
})
test('dashboard statistics retain score-not-status reports, every branch, noncompleted reviews including failed, and member totals', () => {
  const data = { submissions: [submission('one', { latest_score: 0, branches: [branch('a'), branch('b')] }), submission('two', { latest_status: 'completed' })], reviews: ['completed', 'pending', 'evaluating', 'failed', 'legacy'].map(status => review(status, { status })), managedTeams: [team('one'), team('two', { member_count: null }), team('three', { member_count: 2 })], memberships: [membership()], pendingRequests: [request()], analytics: null }
  assert.deepEqual(model.summarizeDashboard(data), { versions: 3, reports: 1, openReviews: 4, managedPeople: 5 })
})
test('assistant preserves existing context keys, preview limits and manager/member roles, not capability grants', () => {
  const data = model.dashboardDataFromReads(readyReads({ submissions: { state: 'ready', value: Array.from({ length: 6 }, (_, i) => submission('s' + i)), error: null }, managedTeams: { state: 'ready', value: Array.from({ length: 5 }, (_, i) => team('c' + i)), error: null }, memberships: { state: 'ready', value: Array.from({ length: 5 }, (_, i) => membership('m' + i)), error: null } }))
  const context = model.dashboardAssistantVisibleState(data, model.summarizeDashboard(data))
  assert.deepEqual(Object.keys(context), ['counts', 'recentSubmissions', 'assignedReviews', 'teams'])
  assert.deepEqual(context.counts, { submissions: 6, versions: 6, reportsReady: 0, openReviews: 1, managedTeams: 5, teamMemberships: 5, pendingReviewRequests: 1 })
  assert.equal(context.recentSubmissions.length, 4); assert.equal(context.teams.length, 6)
  assert.deepEqual(context.teams.map(row => row.role), ['manager', 'manager', 'manager', 'member', 'member', 'member'])
  assert.equal(context.teams[0].href, '/user/teams/c0'); assert.equal(context.teams[3].href, '/user/new-submission')
})
test('unique named cards, definition associations, complete long text and decorative hidden icons', () => {
  const html = renderToStaticMarkup(React.createElement('div', {}, ...[0, 1].map(i => React.createElement(Cards.DashboardWorkItem, { key: i, title: 'Very long title '.repeat(40), detail: 'Detail '.repeat(40), href: '/user/reviews/r' + i, status: 'VeryLongStatus'.repeat(40) })), React.createElement(Cards.DashboardNavigationCard, { title: 'Navigation', description: 'Description', href: '/user/teams', icon: React.createElement('svg') })))
  associations(html); assert.match(html, /aria-hidden="true"/); assert.ok(html.includes('VeryLongStatus'.repeat(40))); assert.doesNotMatch(html, /truncate|<button/)
})

function readers(fetch) { return loadWebSource('lib/workspace/dashboard/dashboard-read.ts', { '@/lib/api-client': { authFetch: fetch } }).dashboardReaders }
for (const source of sources) for (const fresh of [false, true]) test('exact original endpoint/envelope/cache policy with source-only recovery: ' + source + '/' + fresh, async () => {
  const calls = [], api = readers(async (...args) => { calls.push(args); return response(envelope(source)) })
  assert.deepEqual(await api[source](fresh), value(source)); assert.deepEqual(calls, [fresh ? [endpoints[source][0], { cache: 'no-store' }] : [endpoints[source][0]]])
})
for (const source of sources) for (const failure of ['HTTP', 'network', 'JSON', 'envelope', 'row']) test('source rejects failure/malformed success rather than returning fallback empty: ' + source + '/' + failure, async () => {
  const api = readers(async () => {
    if (failure === 'network') throw new Error('Offline')
    if (failure === 'JSON') return { ok: true, json: async () => { throw new Error('Invalid JSON') } }
    return response(failure === 'envelope' ? {} : failure === 'row' ? envelope(source, source === 'analytics' ? { recentActivity: [null] } : [null]) : { error: 'Forbidden' }, failure === 'HTTP' ? 403 : 200)
  })
  await assert.rejects(() => api[source]())
})
for (const source of sources) test('valid empty and extra metadata retain source shape and order: ' + source, async () => {
  const empty = source === 'analytics' ? { recentActivity: [], extra: 'metadata' } : []
  assert.deepEqual(await readers(async () => response(envelope(source, empty)))[source](), empty)
  const rows = [samples[source](), { ...samples[source](), extra: 'retained' }].reverse()
  const result = source === 'analytics' ? { recentActivity: rows, extra: true } : rows
  assert.deepEqual(await readers(async () => response(envelope(source, result)))[source](), result)
})
for (const [source, patch] of [['reviews', { assignment_id: null }], ['reviews', { status: 42 }], ['reviews', { assigned_at: {} }], ['reviews', { panel_name: {} }], ['reviews', { decks: [{ teams: [{ team_name: {} }] }] }], ['reviews', { decks: 42 }], ['managedTeams', { cohort_id: null }], ['managedTeams', { name: [] }], ['managedTeams', { member_count: '3' }], ['managedTeams', { member_count: Infinity }], ['managedTeams', { locked_evaluation_mode: 42 }], ['memberships', { team_id: null }], ['memberships', { name: null }], ['memberships', { evaluation_mode_policy: [] }], ['pendingRequests', { request_id: null }], ['pendingRequests', { status: null }], ['analytics', { deck_id: null }], ['analytics', { team_name: {} }], ['analytics', { created_at: {} }], ['analytics', { version: undefined }]]) test('consumed malformed field invalidates entire source, never silently drops rows: ' + source + '/' + Object.keys(patch).join(','), async () => {
  const rows = [samples[source](), { ...samples[source](), ...patch }]
  await assert.rejects(() => readers(async () => response(envelope(source, source === 'analytics' ? { recentActivity: rows } : rows)))[source]())
})
test('nullable/empty joins, null members and unknown legacy status/mode preserve display fallbacks', async () => {
  for (const decks of [undefined, null, [], {}, { teams: [] }, [{ teams: [null, { team_name: 42 }] }, 42]]) {
    const row = review('r1', { decks, status: 'legacy', panel_name: null, assigned_at: null })
    assert.deepEqual(await readers(async () => response({ data: [row] })).reviews(), [row])
  }
  const row = team('c1', { member_count: null, evaluation_mode_policy: 'legacy', locked_evaluation_mode: 'legacy' })
  assert.deepEqual(await readers(async () => response({ cohorts: [row] })).managedTeams(), [row])
  assert.deepEqual(await readers(async () => response({ recentActivity: [activity('d1', { version: null })] })).analytics(), { recentActivity: [activity('d1', { version: null })] })
})
for (const source of sources) test('actual transport cache: explicit recovery evicts a malformed cached success: ' + source, async t => {
  const calls = [], session = { access_token: 'fixture-token', expires_at: Math.floor(Date.now() / 1000) + 3600 }
  t.mock.method(globalThis, 'fetch', async (...args) => { calls.push(args); return new Response(JSON.stringify(calls.length === 1 ? {} : envelope(source)), { status: 200, headers: { 'Content-Type': 'application/json' } }) })
  const api = loadWebSource('lib/workspace/dashboard/dashboard-read.ts', { '@/lib/supabase': { supabase: { auth: { getSession: async () => ({ data: { session } }) } } } }).dashboardReaders
  await assert.rejects(() => api[source]()); await assert.rejects(() => api[source]()); assert.equal(calls.length, 1)
  assert.deepEqual(await api[source](true), value(source)); assert.equal(calls.length, 2); assert.equal(calls[1][1].cache, 'no-store'); assert.equal(calls[1][1].headers.get('Authorization'), 'Bearer fixture-token')
  assert.deepEqual(await api[source](), value(source)); assert.equal(calls.length, 3)
})

test.afterEach(() => { for (const fixture of mounted.splice(0)) fixture.unmount() })
function command(config = {}) {
  const calls = [], auth = config.auth ?? { loading: false, user: { id: 'actor-a' }, profile: { role: 'admin', roles: ['admin'] } }, redirects = []
  const table = Object.fromEntries(sources.map(source => [source, async fresh => { calls.push({ source, fresh, actor: auth.user?.id }); return config.read?.(source, fresh, calls.length) ?? value(source) }]))
  const router = { replace: href => redirects.push(href) }
  const fixture = hookCommandFixture('app/user/page.tsx', 'default', undefined, {
    '@/components/layout/auth-provider': { useAuth: () => auth }, 'next/navigation': { useRouter: () => router }, '../dashboard-read': { dashboardReaders: table },
    // Scout is composed but never run in command fixtures. Fail any unexpected
    // transport call instead of instantiating the live Supabase environment.
    '@/lib/api-client': { authFetch: () => { throw new Error('Unexpected command-fixture HTTP') } },
  })
  mounted.push(fixture); return { fixture, auth, calls, redirects, config, props: () => fixture.render()?.props }
}
for (const loading of [true, false]) test('anonymous/hydrating actor performs no data IO and keeps existing login boundary: ' + loading, async () => {
  const c = command({ auth: { loading, user: null, profile: null } }); const tree = await c.fixture.settle()
  assert.equal(c.calls.length, 0); assert.deepEqual(c.redirects, loading ? [] : ['/auth/login']); if (loading) assert.equal(tree.props.label, 'Opening workspace'); else assert.equal(tree, null)
})
for (const profile of [null, { role: 'user', roles: ['user'] }, { role: 'entrepreneur', roles: ['entrepreneur'] }, { role: 'evaluator', roles: ['evaluator'] }, { role: 'team_admin', roles: ['team_admin'] }, { role: 'admin', roles: ['admin'] }, { role: 'super_admin', roles: ['super_admin'] }, { role: 'user', roles: ['user', 'admin'] }, { role: 'user', roles: ['team_admin'] }, { role: 'admin', roles: ['admin'], active_role: 'user', is_active: false }]) test('analytics uses original primary-or-any-role admin-tier predicate: ' + JSON.stringify(profile), async () => {
  const c = command({ auth: { loading: false, user: { id: 'actor-a' }, profile } }); await c.fixture.settle()
  const admin = profile && ['team_admin', 'admin', 'super_admin'].some(role => profile.role === role || profile.roles.includes(role))
  assert.deepEqual(c.calls.map(call => call.source), sources.filter(source => source !== 'analytics' || admin))
  assert.equal(c.props().reads.analytics.state, admin ? 'ready' : 'not-requested'); assert.ok(c.calls.every(call => call.fresh === false))
  assert.equal(c.props().scout.props.visibleState.readAvailability.sources.analytics, admin ? 'ready' : 'not-requested')
  if (!admin) { c.props().onRetrySource('analytics'); await c.fixture.settle(); assert.equal(c.calls.length, 5) }
})
for (const source of sources) test('one indefinitely pending source does not delay any of the other five: ' + source, async () => {
  const pending = deferred(), c = command({ read: requested => requested === source ? pending.promise : undefined }); await c.fixture.settle()
  assert.equal(c.calls.length, 6); assert.equal(c.props().reads[source].state, 'loading')
  for (const other of sources.filter(other => other !== source)) assert.equal(c.props().reads[other].state, 'ready')
  assert.equal(c.props().scout.props.visibleState.readAvailability.sources[source], 'loading')
  pending.resolve(value(source)); await tick(); await c.fixture.settle(); assert.equal(c.props().reads[source].state, 'ready')
})
for (const source of sources) test('one failed source remains isolated; source-only fresh retry preserves other ready values: ' + source, async () => {
  let fail = true
  const c = command({ read: requested => requested === source && fail ? Promise.reject(new Error('Fixture private error')) : undefined }); await c.fixture.settle()
  assert.equal(c.props().reads[source].state, 'unavailable'); assert.doesNotMatch(c.props().reads[source].error, /private/)
  const others = sources.filter(other => other !== source).map(other => c.props().reads[other])
  fail = false; c.props().onRetrySource(source); await c.fixture.settle(); assert.equal(c.props().reads[source].state, 'ready')
  assert.equal(c.calls.length, 7); assert.deepEqual(c.calls[6], { source, fresh: true, actor: 'actor-a' })
  assert.deepEqual(sources.filter(other => other !== source).map(other => c.props().reads[other]), others)
})
for (const source of sources) for (const failure of [true, false]) test('new actor masks ready data immediately and ignores obsolete source completion: ' + source + '/' + failure, async () => {
  const pending = deferred(), c = command({ read: (requested, _fresh, index) => requested === source && index <= 6 ? pending.promise : undefined }); await c.fixture.settle()
  c.auth.user = { id: 'actor-b' }; const beforeEffects = c.props()
  assert.ok(sources.every(other => beforeEffects.reads[other].state === 'loading')); assert.deepEqual(beforeEffects.data.submissions, [])
  assert.equal(beforeEffects.scout.props.open, false); await c.fixture.settle(); assert.ok(sources.every(other => c.props().reads[other].state === 'ready'))
  if (failure) pending.reject(new Error('Old actor')); else pending.resolve(source === 'analytics' ? { recentActivity: [] } : [])
  await tick(); await c.fixture.settle(); assert.deepEqual(c.props().reads[source].value, value(source)); assert.equal(c.calls.length, 12)
})
for (const source of sources) for (const failure of [true, false]) test('overlapping source retries allow only newest completion, not old success/error: ' + source + '/' + failure, async () => {
  const pending = deferred(), c = command({ read: (requested, fresh, index) => requested === source && fresh && index === 7 ? pending.promise : undefined }); await c.fixture.settle()
  c.props().onRetrySource(source); await c.fixture.settle(); assert.equal(c.props().reads[source].state, 'loading'); assert.equal(c.props().reads[source].value, null)
  c.props().onRetrySource(source); await c.fixture.settle(); assert.equal(c.props().reads[source].state, 'ready')
  if (failure) pending.reject(new Error('Obsolete retry')); else pending.resolve(source === 'analytics' ? { recentActivity: [] } : [])
  await tick(); await c.fixture.settle(); assert.deepEqual(c.props().reads[source].value, value(source)); assert.equal(c.calls.length, 8)
})
for (const cleanup of ['unmount', 'signout', 'loading']) for (const source of sources) for (const failure of [true, false]) test('cleanup/hydration prevents stale read callbacks and late source writes: ' + cleanup + '/' + source + '/' + failure, async () => {
  const pending = deferred(), c = command({ read: requested => requested === source ? pending.promise : undefined }); await c.fixture.settle(); const retry = c.props().onRetrySource
  if (cleanup === 'unmount') c.fixture.unmount(); else { if (cleanup === 'signout') c.auth.user = null; else c.auth.loading = true; await c.fixture.settle() }
  retry(source); assert.equal(c.calls.length, 6)
  if (failure) pending.reject(new Error('Late source')); else pending.resolve(value(source))
  await tick(); if (cleanup === 'unmount') assert.equal(c.props().reads[source].state, 'loading'); else assert.equal(c.props()?.reads, undefined)
})
test('simultaneous retries of different sources do not invalidate one another or any successful source', async () => {
  const submissions = deferred(), reviews = deferred(), c = command({ read: (source, fresh) => fresh ? source === 'submissions' ? submissions.promise : source === 'reviews' ? reviews.promise : undefined : undefined }); await c.fixture.settle()
  c.props().onRetrySource('submissions'); c.props().onRetrySource('reviews'); await c.fixture.settle()
  assert.equal(c.props().reads.submissions.state, 'loading'); assert.equal(c.props().reads.reviews.state, 'loading'); assert.equal(c.props().reads.memberships.state, 'ready')
  reviews.resolve([review('new-review')]); await tick(); await c.fixture.settle(); assert.equal(c.props().reads.reviews.value[0].assignment_id, 'new-review'); assert.equal(c.props().reads.submissions.state, 'loading')
  submissions.resolve([submission('new-submission')]); await tick(); await c.fixture.settle(); assert.equal(c.props().reads.submissions.value[0].submission_id, 'new-submission'); assert.equal(c.props().reads.reviews.value[0].assignment_id, 'new-review')
})
test('same-actor object changes keep reads and conversation, but admin-tier changes immediately mask and remount both', async () => {
  const c = command(); await c.fixture.settle(); c.props().onAskScout(); await c.fixture.settle(); const key = c.props().scout.key
  assert.equal(c.props().scout.props.open, true); c.auth.user = { id: 'actor-a', email: 'updated@example.test' }; await c.fixture.settle(); assert.equal(c.calls.length, 6); assert.equal(c.props().scout.key, key); assert.equal(c.props().scout.props.open, true)
  c.auth.profile = { role: 'user', roles: ['user'] }; assert.equal(c.props().reads.analytics.state, 'not-requested'); assert.equal(c.props().scout.props.open, false); assert.notEqual(c.props().scout.key, key)
  await c.fixture.settle(); assert.equal(c.calls.length, 11); assert.equal(c.props().data.analytics, null)
})
for (const pause of ['signout', 'loading']) test('same actor reactivation forgets old reads and conversation before replacement effects: ' + pause, async () => {
  const pending = deferred(), c = command({ read: (_source, _fresh, index) => index > 6 ? pending.promise : undefined }); await c.fixture.settle(); c.props().onAskScout(); await c.fixture.settle(); const key = c.props().scout.key
  if (pause === 'signout') c.auth.user = null; else c.auth.loading = true
  await c.fixture.settle(); c.auth.user = { id: 'actor-a' }; c.auth.loading = false
  assert.ok(sources.every(source => c.props().reads[source].state === 'loading')); assert.equal(c.props().scout.props.open, false); assert.notEqual(c.props().scout.key, key)
  await c.fixture.settle(); assert.equal(c.calls.length, 12); pending.reject(new Error('Paused')); await tick(); await c.fixture.settle(); assert.ok(sources.every(source => c.props().reads[source].state === 'unavailable'))
})
test('actor A to B to A before replacement effects cannot re-expose actor A stored ready data', async () => {
  const c = command(); await c.fixture.settle(); c.auth.user = { id: 'actor-b' }; c.props(); c.auth.user = { id: 'actor-a' }
  assert.ok(sources.every(source => c.props().reads[source].state === 'loading')); assert.deepEqual(c.props().data.submissions, [])
})
test('scout close/open callbacks remain local, read-only, and availability supplements rather than replaces existing context', async () => {
  const c = command(); await c.fixture.settle(); assert.equal(c.props().scout.props.open, false); c.props().onAskScout(); await c.fixture.settle(); assert.equal(c.props().scout.props.open, true)
  c.props().scout.props.onClose(); await c.fixture.settle(); assert.equal(c.props().scout.props.open, false); assert.equal(c.calls.length, 6)
  const context = c.props().scout.props.visibleState; assert.deepEqual(Object.keys(context), ['counts', 'recentSubmissions', 'assignedReviews', 'teams', 'readAvailability'])
  assert.match(context.readAvailability.note, /placeholders, not known zeros/); assert.ok(sources.every(source => context.readAvailability.sources[source] === 'ready'))
})
test('actual Scout command keeps endpoint, history, help surface, no attachments/tools, and forwards availability metadata', async () => {
  const calls = [], visibleState = { counts: { submissions: 0 }, readAvailability: { sources: { submissions: 'unavailable' } } }
  function ScoutPanel() { return null }
  const fixture = hookCommandFixture('components/assistant/surfaces/dashboard/dashboard-scout-panel.tsx', 'DashboardScoutPanel', { open: true, visibleState, onClose: noop }, {
    '@/components/assistant/scout-panel': { ScoutPanel },
    '@/lib/api-client': { authFetch: async (...args) => { calls.push(args); return response({ session_id: 'fixture-session', messages: [{ id: 'answer', role: 'assistant', content: 'Open /user/submissions' }] }) } },
  })
  mounted.push(fixture)
  let tree = await fixture.settle(); assert.equal(calls.length, 0)
  const panel = () => nodes(tree).find(node => node.type === ScoutPanel).props
  assert.equal(panel().attachmentsEnabled, false); assert.deepEqual(panel().attachedFiles, [])
  panel().onInputChange('  Where are reports?  '); tree = await fixture.settle(); await panel().onSubmit(); tree = await fixture.settle()
  assert.equal(calls.length, 1); assert.equal(calls[0][0], '/api/user/dashboard-assistant'); assert.equal(calls[0][1].method, 'POST')
  const payload = JSON.parse(calls[0][1].body)
  assert.equal(payload.message, 'Where are reports?'); assert.deepEqual(payload.history, [{ role: 'user', content: 'Where are reports?' }])
  assert.deepEqual(payload.surface_context, { surface: 'dashboard', mode: 'help', visibleState, allowedTools: [] })
  assert.equal(panel().messages[1].content, 'Open /user/submissions'); assert.equal(panel().running, false)
})
test('dashboard projection/view owners contain no session, permissions, IO, effect or mutation commands', () => {
  for (const file of ['lib/workspace/dashboard/dashboard-model.ts', 'components/layout/dashboard/dashboard-cards.tsx', 'components/layout/dashboard/dashboard-workspace-screen.tsx']) assert.doesNotMatch(readFileSync(path.resolve(import.meta.dirname, '../src', file), 'utf8'), /supabase|authFetch|fetch\(|useAuth|useEffect|useState|useRouter|createObjectURL/)
})
test('dashboard pane queries, wrapping content, theme tokens and focus controls compile without another palette', async () => {
  const source = ['components/layout/dashboard/dashboard-cards.tsx', 'components/layout/dashboard/dashboard-workspace-screen.tsx'].map(file => readFileSync(path.resolve(import.meta.dirname, '../src', file), 'utf8')).join('\n')
  assert.doesNotMatch(source, /#[a-f0-9]{6}|bg-white|text-white|truncate|360px|1720px/)
  const candidates = [...source.matchAll(/[\w@:[\]().%#/,\-]+/g)].map(match => match[0])
  const compiler = await compile('@theme { --container-sm: 24rem; --container-lg: 32rem; --container-3xl: 48rem; --container-5xl: 64rem; --color-primary: #163300; --color-ring: #163300; --color-card: #ffffff; --color-border: #eeeeee; --radius-panel: 1rem; } @tailwind utilities;')
  const css = compiler.build(candidates)
  for (const width of ['24rem', '32rem', '48rem', '64rem']) assert.match(css, new RegExp('@container[^}]*' + width))
  for (const token of ['card', 'border', 'ring']) assert.ok(css.includes('var(--color-' + token + ')'))
  assert.ok(css.includes('minmax(0,1.15fr)')); assert.ok(css.includes('minmax(0,0.85fr)')); assert.ok(css.includes('minmax(0,0.45fr)'))
})

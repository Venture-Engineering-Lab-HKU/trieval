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
const NOW = new Date(2026, 9, 2, 9, 0, 0)
const leaderRow = (id, patch = {}) => ({ rank: 1, tied: false, startupId: id, startup: 'Startup ' + id, track: null, deckId: 'deck-' + id, reportId: 'report-' + id, panelScore: 7.9, backers: 7, judges: 10, parts: {}, lowestJudge: 5, highestJudge: 9, scoredAt: '2026-10-01T12:00:00Z', founderName: null, founderEmail: null, ...patch })
const spotlightValue = (patch = {}) => ({ cohort: { cohort_id: 'c1', name: 'Team c1', submit_token: 'link-token', submission_closes_at: new Date(NOW.getTime() + 3 * 86400000 - 60000).toISOString(), ...patch.cohort }, leaderboard: { parts: [], rows: [leaderRow('a'), leaderRow('b', { rank: 2, panelScore: 6.4 })], notRanked: [{ startupId: 'n', startup: 'Failed startup', track: null, deckId: 'deck-n', reason: 'failed', submittedAt: '2026-10-01T12:00:00Z', founderName: null, founderEmail: null }], tracks: [], ...patch.leaderboard } })
function screenProps(reads = readyReads(), patch = {}) {
  const data = model.dashboardDataFromReads(reads)
  const spotlightTeam = reads.managedTeams.state === 'ready' ? model.pickSpotlightTeam(data.managedTeams, NOW) : null
  return { data, reads, stats: model.summarizeDashboard(data), onRetrySource: noop, name: 'Dana', now: NOW, spotlightTeam,
    spotlight: spotlightTeam ? { state: 'ready', value: spotlightValue() } : { state: 'idle', value: null }, onRetrySpotlight: noop, ...patch }
}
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

const HOME_SOURCES = ['submissions', 'reviews', 'managedTeams', 'memberships', 'pendingRequests']
test('home leads with the managed team, one place to score a deck, what needs you, then teams and reports', () => {
  const html = render(Screen, screenProps())
  associations(html); assert.equal((html.match(/<h1\b/g) || []).length, 1); assert.doesNotMatch(html, /<main|<a[^>]*><button|<button[^>]*><a/)
  assert.match(html, /Good morning, Dana/)
  for (const title of ['Team c1', 'Needs you', 'Latest reports']) assert.ok(html.includes('>' + title + '</h2>'), title)
  for (const href of ['/user/new-submission', '/user/teams/c1/leaderboard', '/user/reviews', '/user/human-review', '/user/submissions/s1', '/user/submissions', '/user/teams']) assert.ok(html.includes('href="' + href + '"'), href)
  assert.match(html, /Open · closes in 3 days/); assert.match(html, /You manage this team/); assert.match(html, /Copy submit link/)
  assert.match(html, /aria-label="2 of 3 decks scored"/); assert.match(html, /Startup a/); assert.match(html, />7\.9</)
  assert.doesNotMatch(html, /Ask Scout|Average score by month|Submission status/)
})
for (const source of HOME_SOURCES) for (const state of ['loading', 'unavailable']) test('a source that is loading or failed says so and never shows a false empty or zero: ' + source + '/' + state, () => {
  const reads = readyReads({ [source]: { state, value: null, error: 'Fixture source unavailable' } })
  const html = render(Screen, screenProps(reads)); associations(html)
  assert.equal(html.includes('Try again: ' + contracts.dashboardSourceLabels[source]), state === 'unavailable')
  if (state === 'loading') assert.match(html, /role="status"/)
  assert.doesNotMatch(html, /No reports yet|Nothing needs you right now/)
  if (source !== 'submissions') assert.ok(html.includes('Pitch s1'))
  if (source !== 'managedTeams') assert.ok(html.includes('Team c1'))
  if (source === 'managedTeams') assert.doesNotMatch(html, /Run a competition/)
})
test('successful empty sources show the first steps, not unavailable or loading', () => {
  const reads = readyReads(Object.fromEntries(sources.map(source => [source, { state: 'ready', value: source === 'analytics' ? { recentActivity: [] } : [], error: null }])))
  const html = render(Screen, screenProps(reads))
  for (const label of ['Run a competition', 'Nothing needs you right now', 'No reports yet', 'Score a deck']) assert.ok(html.includes(label), label)
  assert.ok(html.includes('href="/user/teams/new"')); assert.doesNotMatch(html, /Try again|role="status"|Your other teams|Your teams/)
})
test('each recovery control forwards only its own source', () => {
  const retried = [], reads = readyReads(Object.fromEntries(sources.map(source => [source, { state: 'unavailable', value: null, error: null }])))
  const tree = Screen(screenProps(reads, { onRetrySource: source => retried.push(source) }))
  const top = nodes(tree), needs = top.filter(node => node.type?.name === 'NeedsYou').flatMap(node => nodes(node.type(node.props)))
  for (const feedback of [...top, ...needs].filter(node => node.type?.name === 'Unavailable')) {
    const button = nodes(feedback.type(feedback.props)).find(node => node.props.onClick)
    assert.equal(button.props['aria-label'], 'Try again: ' + contracts.dashboardSourceLabels[feedback.props.source]); button.props.onClick()
  }
  assert.deepEqual([...new Set(retried)].sort(), [...HOME_SOURCES].sort())
})
test('all pending sources show the page shape, not a false empty workspace', () => {
  const html = render(Screen, screenProps(contracts.initialDashboardReads(false)))
  assert.ok((html.match(/role="status"/g) || []).length >= 3)
  assert.doesNotMatch(html, /No reports yet|Nothing needs you right now|Run a competition|Try again/); assert.match(html, /Score a deck/)
})
test('before the browser mounts the page shows no date or greeting from the server', () => {
  const html = render(Screen, screenProps(contracts.initialDashboardReads(false), { now: null, name: '' }))
  assert.match(html, /<h1[^>]*>Home<\/h1>/); assert.doesNotMatch(html, /Good (morning|afternoon|evening)/)
})
for (const state of ['loading', 'unavailable', 'no-decks', 'no-link']) test('the featured team is truthful in every state: ' + state, () => {
  const retried = []
  const spotlight = state === 'loading' || state === 'unavailable' ? { state, value: null }
    : { state: 'ready', value: spotlightValue(state === 'no-decks' ? { leaderboard: { rows: [], notRanked: [] } } : { cohort: { submit_token: null } }) }
  const html = render(Screen, screenProps(readyReads(), { spotlight, onRetrySpotlight: () => retried.push('spotlight') }))
  assert.match(html, /Team c1/)
  if (state === 'loading') { assert.match(html, /aria-label="Loading your team"/); assert.doesNotMatch(html, /decks in|Open leaderboard/) }
  if (state === 'unavailable') { assert.match(html, /Could not load this team&#x27;s leaderboard/); assert.doesNotMatch(html, /decks in/) }
  if (state === 'no-decks') { assert.match(html, /No decks yet/); assert.doesNotMatch(html, /decks in|Leading now/) }
  if (state === 'no-link') { assert.match(html, /Set up the submit link/); assert.doesNotMatch(html, /Copy submit link/) }
})
test('needs you counts failed decks, open reviews, waiting requests and the days left, each with one action', () => {
  const reads = readyReads({ submissions: { state: 'ready', value: [submission('ok'), submission('bad', { latest_status: 'failed' })], error: null }, reviews: { state: 'ready', value: [review('done', { status: 'completed' }), review('open')], error: null } })
  const html = render(Screen, screenProps(reads))
  for (const label of ['Deck failed to score', 'Pitch bad', 'Deck failed in your team', 'Failed startup', 'Deck waiting for your score', 'Review pitch open', 'Review request waiting', 'Days until submissions close', 'Copy link']) assert.ok(html.includes(label), label)
  assert.ok(html.includes('href="/user/submissions/bad"')); assert.doesNotMatch(html, /Nothing needs you right now|Review pitch done/)
})
test('other teams list managers then members once each, without the featured team, capped at four', () => {
  const reads = readyReads({ managedTeams: { state: 'ready', value: [team('c1'), team('c2')], error: null }, memberships: { state: 'ready', value: [membership('c2'), ...['one', 'two', 'three', 'four'].map(id => membership(id))], error: null } })
  const html = render(Screen, screenProps(reads))
  const list = html.slice(html.indexOf('Your other teams'), html.indexOf('Latest reports'))
  assert.match(list, /Team c2/); assert.match(list, /Manager/); assert.match(list, /Member team one/); assert.match(list, /3 people/)
  assert.doesNotMatch(list, /Team c1|Member team c2|Member team four/); assert.ok(list.includes('href="/user/teams/one"'))
})
test('received order, latest listed branch, one-decimal score and four-item report preview remain', () => {
  const reads = readyReads({ submissions: { state: 'ready', value: ['z', 'a', 'b', 'c', 'hidden'].map(id => submission(id, { latest_score: 0, branches: [branch('higher', { branch_order: 3 }), branch('last', { branch_order: 1 })] })), error: null } })
  const html = render(Screen, screenProps(reads))
  assert.match(html, /Latest version: Version last/); assert.doesNotMatch(html, /Latest version: Version higher|Pitch hidden/); assert.match(html, />0\.0</)
  assert.ok(html.indexOf('/user/submissions/z') < html.indexOf('/user/submissions/a'))
})
test('team window, featured team, greeting and time-ago projections', () => {
  const at = days => new Date(NOW.getTime() + days * 86400000).toISOString()
  assert.deepEqual(model.teamWindow({}, NOW), { state: 'open', label: 'Open', daysLeft: null })
  assert.equal(model.teamWindow({ submission_closes_at: at(-1) }, NOW).label, 'Closed')
  assert.equal(model.teamWindow({ submission_closes_at: at(0.2) }, NOW).label, 'Open · closes today')
  assert.equal(model.teamWindow({ submission_closes_at: at(2.5) }, NOW).label, 'Open · closes in 3 days')
  assert.equal(model.teamWindow({ submission_opens_at: at(2), submission_closes_at: at(9) }, NOW).state, 'not-open')
  assert.equal(model.pickSpotlightTeam([], NOW), null)
  const teams = [team('closed', { submission_closes_at: at(-3) }), team('open'), team('later', { submission_closes_at: at(9) }), team('soon', { submission_closes_at: at(2) })]
  assert.equal(model.pickSpotlightTeam(teams, NOW).cohort_id, 'soon'); assert.equal(model.pickSpotlightTeam(teams.slice(0, 2), NOW).cohort_id, 'open'); assert.equal(model.pickSpotlightTeam(teams.slice(0, 1), NOW).cohort_id, 'closed')
  assert.equal(model.greetingFor(new Date(2026, 0, 1, 8)), 'Good morning'); assert.equal(model.greetingFor(new Date(2026, 0, 1, 13)), 'Good afternoon'); assert.equal(model.greetingFor(new Date(2026, 0, 1, 20)), 'Good evening')
  assert.equal(model.firstName('  Dana Lee '), 'Dana'); assert.equal(model.firstName(null), '')
  assert.equal(model.timeAgo(at(-0.001), NOW), '1 min ago'); assert.equal(model.timeAgo(at(-0.25), NOW), '6 hours ago'); assert.equal(model.timeAgo(at(-2), NOW), '2 days ago'); assert.equal(model.timeAgo(null, NOW), '')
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
test('unique named rows, complete long text and decorative hidden icons', () => {
  const html = renderToStaticMarkup(React.createElement('div', {}, ...[0, 1].map(i => React.createElement(Cards.HomeRowLink, { key: i, title: 'Very long title '.repeat(40), detail: 'Detail '.repeat(40), href: '/user/submissions/r' + i, right: 'VeryLongStatus'.repeat(40) })), React.createElement(Cards.ScoreDeckCard)))
  associations(html); assert.match(html, /aria-hidden="true"/); assert.ok(html.includes('VeryLongStatus'.repeat(40))); assert.doesNotMatch(html, /truncate|<button/)
  assert.ok(html.includes('href="/user/new-submission"'))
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
  const calls = [], spotlightIds = [], auth = config.auth ?? { loading: false, user: { id: 'actor-a' }, profile: { role: 'admin', roles: ['admin'] } }, redirects = []
  const table = Object.fromEntries(sources.map(source => [source, async fresh => { calls.push({ source, fresh, actor: auth.user?.id }); return config.read?.(source, fresh, calls.length) ?? value(source) }]))
  const router = { replace: href => redirects.push(href) }
  const fixture = hookCommandFixture('app/user/page.tsx', 'default', undefined, {
    '@/components/layout/auth-provider': { useAuth: () => auth }, 'next/navigation': { useRouter: () => router }, '../dashboard-read': { dashboardReaders: table },
    // Scout is composed but never run in command fixtures. Fail any unexpected
    // transport call instead of instantiating the live Supabase environment.
    '@/lib/api-client': { authFetch: () => { throw new Error('Unexpected command-fixture HTTP') } },
    '@/lib/workspace/dashboard/client/use-team-spotlight': { useTeamSpotlight: teamId => { spotlightIds.push(teamId); return { read: { state: 'idle', value: null }, retry: noop } } },
  })
  mounted.push(fixture); return { fixture, auth, calls, spotlightIds, redirects, config, props: () => fixture.render()?.props }
}
// Home requests five sources; team activity (analytics) is no longer on the page.
const requested = sources.filter(source => source !== 'analytics')
for (const loading of [true, false]) test('anonymous/hydrating actor performs no data IO and keeps existing login boundary: ' + loading, async () => {
  const c = command({ auth: { loading, user: null, profile: null } }); const tree = await c.fixture.settle()
  assert.equal(c.calls.length, 0); assert.deepEqual(c.redirects, loading ? [] : ['/auth/login'])
  if (loading) assert.ok(requested.every(source => tree.props.reads[source].state === 'loading')); else assert.equal(tree, null)
})
for (const profile of [null, { role: 'user', roles: ['user'] }, { role: 'team_admin', roles: ['team_admin'] }, { role: 'super_admin', roles: ['super_admin'] }]) test('home reads the same five sources for every role and never team analytics: ' + JSON.stringify(profile), async () => {
  const c = command({ auth: { loading: false, user: { id: 'actor-a' }, profile } }); await c.fixture.settle()
  assert.deepEqual(c.calls.map(call => call.source), requested); assert.equal(c.props().reads.analytics.state, 'not-requested'); assert.ok(c.calls.every(call => call.fresh === false))
  c.props().onRetrySource('analytics'); await c.fixture.settle(); assert.equal(c.calls.length, 5)
  assert.equal(c.props().spotlightTeam.cohort_id, 'c1'); assert.equal(c.spotlightIds.at(-1), 'c1')
})
for (const source of requested) test('one indefinitely pending source does not delay any of the others: ' + source, async () => {
  const pending = deferred(), c = command({ read: requested => requested === source ? pending.promise : undefined }); await c.fixture.settle()
  assert.equal(c.calls.length, 5); assert.equal(c.props().reads[source].state, 'loading')
  for (const other of requested.filter(other => other !== source)) assert.equal(c.props().reads[other].state, 'ready')
  pending.resolve(value(source)); await tick(); await c.fixture.settle(); assert.equal(c.props().reads[source].state, 'ready')
})
for (const source of requested) test('one failed source remains isolated; source-only fresh retry preserves other ready values: ' + source, async () => {
  let fail = true
  const c = command({ read: requested => requested === source && fail ? Promise.reject(new Error('Fixture private error')) : undefined }); await c.fixture.settle()
  assert.equal(c.props().reads[source].state, 'unavailable'); assert.doesNotMatch(c.props().reads[source].error, /private/)
  const others = requested.filter(other => other !== source).map(other => c.props().reads[other])
  fail = false; c.props().onRetrySource(source); await c.fixture.settle(); assert.equal(c.props().reads[source].state, 'ready')
  assert.equal(c.calls.length, 6); assert.deepEqual(c.calls[5], { source, fresh: true, actor: 'actor-a' })
  assert.deepEqual(requested.filter(other => other !== source).map(other => c.props().reads[other]), others)
})
for (const source of requested) for (const failure of [true, false]) test('new actor masks ready data immediately and ignores obsolete source completion: ' + source + '/' + failure, async () => {
  const pending = deferred(), c = command({ read: (wanted, _fresh, index) => wanted === source && index <= 5 ? pending.promise : undefined }); await c.fixture.settle()
  c.auth.user = { id: 'actor-b' }; const beforeEffects = c.props()
  assert.ok(requested.every(other => beforeEffects.reads[other].state === 'loading')); assert.deepEqual(beforeEffects.data.submissions, []); assert.equal(beforeEffects.spotlightTeam, null)
  await c.fixture.settle(); assert.ok(requested.every(other => c.props().reads[other].state === 'ready'))
  if (failure) pending.reject(new Error('Old actor')); else pending.resolve([])
  await tick(); await c.fixture.settle(); assert.deepEqual(c.props().reads[source].value, value(source)); assert.equal(c.calls.length, 10)
})
for (const source of requested) for (const failure of [true, false]) test('overlapping source retries allow only newest completion, not old success/error: ' + source + '/' + failure, async () => {
  const pending = deferred(), c = command({ read: (wanted, fresh, index) => wanted === source && fresh && index === 6 ? pending.promise : undefined }); await c.fixture.settle()
  c.props().onRetrySource(source); await c.fixture.settle(); assert.equal(c.props().reads[source].state, 'loading'); assert.equal(c.props().reads[source].value, null)
  c.props().onRetrySource(source); await c.fixture.settle(); assert.equal(c.props().reads[source].state, 'ready')
  if (failure) pending.reject(new Error('Obsolete retry')); else pending.resolve([])
  await tick(); await c.fixture.settle(); assert.deepEqual(c.props().reads[source].value, value(source)); assert.equal(c.calls.length, 7)
})
for (const cleanup of ['unmount', 'signout', 'loading']) for (const source of requested) for (const failure of [true, false]) test('cleanup/hydration prevents stale read callbacks and late source writes: ' + cleanup + '/' + source + '/' + failure, async () => {
  const pending = deferred(), c = command({ read: wanted => wanted === source ? pending.promise : undefined }); await c.fixture.settle(); const retry = c.props().onRetrySource
  if (cleanup === 'unmount') c.fixture.unmount(); else { if (cleanup === 'signout') c.auth.user = null; else c.auth.loading = true; await c.fixture.settle() }
  retry(source); assert.equal(c.calls.length, 5)
  if (failure) pending.reject(new Error('Late source')); else pending.resolve(value(source))
  await tick(); if (cleanup === 'signout') assert.equal(c.props()?.reads, undefined); else assert.equal(c.props().reads[source].state, 'loading')
})
test('simultaneous retries of different sources do not invalidate one another or any successful source', async () => {
  const submissions = deferred(), reviews = deferred(), c = command({ read: (source, fresh) => fresh ? source === 'submissions' ? submissions.promise : source === 'reviews' ? reviews.promise : undefined : undefined }); await c.fixture.settle()
  c.props().onRetrySource('submissions'); c.props().onRetrySource('reviews'); await c.fixture.settle()
  assert.equal(c.props().reads.submissions.state, 'loading'); assert.equal(c.props().reads.reviews.state, 'loading'); assert.equal(c.props().reads.memberships.state, 'ready')
  reviews.resolve([review('new-review')]); await tick(); await c.fixture.settle(); assert.equal(c.props().reads.reviews.value[0].assignment_id, 'new-review'); assert.equal(c.props().reads.submissions.state, 'loading')
  submissions.resolve([submission('new-submission')]); await tick(); await c.fixture.settle(); assert.equal(c.props().reads.submissions.value[0].submission_id, 'new-submission'); assert.equal(c.props().reads.reviews.value[0].assignment_id, 'new-review')
})
test('same-actor object and role changes keep the reads; nothing is fetched again', async () => {
  const c = command(); await c.fixture.settle()
  c.auth.user = { id: 'actor-a', email: 'updated@example.test' }; await c.fixture.settle(); assert.equal(c.calls.length, 5)
  c.auth.profile = { role: 'user', roles: ['user'] }; await c.fixture.settle(); assert.equal(c.calls.length, 5); assert.ok(requested.every(source => c.props().reads[source].state === 'ready'))
})
for (const pause of ['signout', 'loading']) test('same actor reactivation forgets old reads before replacement effects: ' + pause, async () => {
  const pending = deferred(), c = command({ read: (_source, _fresh, index) => index > 5 ? pending.promise : undefined }); await c.fixture.settle()
  if (pause === 'signout') c.auth.user = null; else c.auth.loading = true
  await c.fixture.settle(); c.auth.user = { id: 'actor-a' }; c.auth.loading = false
  assert.ok(requested.every(source => c.props().reads[source].state === 'loading'))
  await c.fixture.settle(); assert.equal(c.calls.length, 10); pending.reject(new Error('Paused')); await tick(); await c.fixture.settle(); assert.ok(requested.every(source => c.props().reads[source].state === 'unavailable'))
})
test('actor A to B to A before replacement effects cannot re-expose actor A stored ready data', async () => {
  const c = command(); await c.fixture.settle(); c.auth.user = { id: 'actor-b' }; c.props(); c.auth.user = { id: 'actor-a' }
  assert.ok(requested.every(source => c.props().reads[source].state === 'loading')); assert.deepEqual(c.props().data.submissions, [])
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
  for (const token of ['card', 'border', 'ring']) assert.ok(css.includes('var(--color-' + token + ')'))
  assert.ok(css.includes('minmax(0,1fr)')); assert.ok(source.includes('2.5rem'))
})

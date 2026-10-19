import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Real React static semantics, pure models and explicit command/query doubles.
// No browser, live database, authorization proof or concurrent React scheduler.
const noop = () => {}, mounted = []
const tick = () => new Promise(resolve => setImmediate(resolve))
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, json: async () => data, blob: async () => new Blob(['server-csv']) })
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
    const id = control.match(/\bid="([^"]+)"/)?.[1]
    assert.ok(id); assert.ok(html.includes(`for="${id}"`))
  }
  for (const [, values] of html.matchAll(/aria-(?:describedby|labelledby)="([^"]+)"/g))
    for (const id of values.split(' ')) assert.ok(ids.includes(id), 'Missing association: ' + id)
}
const deck = (id = 'd1', patch = {}) => ({ deck_id: id, team_id: 'submission1', cohort_id: null, version: 'before', status: 'uploaded', created_at: '2026-10-01T12:00:00Z', branch_order: 1, branch_name: 'Initial pitch', teams: { team_name: 'Pitch team' }, cohorts: { name: 'Competition' }, ...patch })
const shortlistRow = (patch = {}) => ({ team_id: 't1', team_name: 'Pitch team', track: 'Climate', deck_id: 'd1', deck_version: 'before', yes_votes: 3, no_votes: 0, total_votes: 3, average_score: 6.25, evaluations_count: 4, tier: 1, selected: true, rank: 1, ...patch })
const shortlist = (patch = {}) => ({ quota: 30, track: null, rows: [shortlistRow()], totals: { applications: 1, tier1: 1, tier2: 0, tier3: 0, selected: 1 }, ...patch })
const model = loadWebSource('lib/workspace/submissions/directory-model.ts')
const Admin = loadWebSource('components/submissions/admin-submission-directory-screen.tsx', { '@/lib/supabase': { supabase: {} } }).AdminSubmissionDirectoryScreen
const Shortlist = loadWebSource('components/admin/shortlist/shortlist-directory-screen.tsx').ShortlistDirectoryScreen
const Shared = loadWebSource('components/submissions/submissions-overview.tsx')
const adminProps = (patch = {}) => ({ readState: 'ready', rows: model.toSubmissionRows([deck()]), filteredDecks: [deck()], filteredCount: 1, summary: { submissions: 1, versions: 1, readyReports: 0 }, query: '', statusFilter: 'all', modeFilter: 'all', cohortFilter: null, exporting: false, currentPage: 1, pageSize: 20, totalPages: 1, firstItem: 1, lastItem: 1, onQueryChange: noop, onStatusChange: noop, onModeChange: noop, onCohortChange: noop, onPageSizeChange: noop, onPrevious: noop, onNext: noop, onExport: noop, onRetry: noop, ...patch })
const shortProps = (patch = {}) => ({ readState: 'ready', data: shortlist(), selectedCount: 1, quotaInput: '30', trackInput: '', onQuotaChange: noop, onTrackChange: noop, onRecompute: noop, onExport: noop, ...patch })

for (const state of ['loading', 'unavailable', 'empty', 'no-matches', 'populated']) test('submission directory common page, associated controls and explicit state: ' + state, () => {
  const empty = state === 'empty', hasRows = state === 'populated'
  const props = adminProps({ readState: ['loading', 'unavailable'].includes(state) ? state : 'ready', rows: hasRows ? model.toSubmissionRows([deck()]) : [], filteredCount: hasRows ? 1 : 0, summary: { submissions: empty ? 0 : 1, versions: empty ? 0 : 1, readyReports: 0 } })
  const html = render(Admin, props); associations(html)
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.equal(html.includes('data-state="empty"'), empty); assert.equal(html.includes('data-state="no-matches"'), state === 'no-matches')
  assert.equal(html.includes('Retry submissions'), state === 'unavailable'); assert.equal(html.includes('Submission pagination'), hasRows)
  assert.equal(html.includes('/admin/decks/d1/results'), hasRows); assert.match(html, /Exports all accessible evaluations, not this filtered list/)
  assert.match(html, /href="\/admin\/new-submission"/); assert.doesNotMatch(html, /<a[^>]*><button|<button[^>]*><a/)
  assert.doesNotMatch(html.replace(/<style>[\s\S]*?<\/style>/g, ''), /#[a-f0-9]{6}|<main|1440px|truncate/)
})
for (const state of ['loading', 'unavailable', 'empty', 'populated']) test('shortlist common controls and safe current-output export: ' + state, () => {
  const props = shortProps({ readState: ['loading', 'unavailable'].includes(state) ? state : 'ready', data: state === 'empty' ? shortlist({ rows: [] }) : shortlist() })
  const html = render(Shortlist, props), tree = Shortlist(props); associations(html)
  assert.equal((html.match(/<h1\b/g) || []).length, 1); assert.equal(html.includes('data-state="empty"'), state === 'empty')
  assert.equal(html.includes('Retry shortlist'), state === 'unavailable'); assert.equal(html.includes('<table'), state === 'populated')
  assert.equal(button(tree, 'Export CSV').disabled, state !== 'populated')
  assert.match(html, /Changes regenerate the shortlist automatically/); assert.equal(button(tree, 'Recompute').disabled, undefined)
  assert.doesNotMatch(html.replace(/<style>[\s\S]*?<\/style>/g, ''), /#[a-f0-9]{6}|<main|bg-emerald|<div[^>]*overflow-hidden[^>]*><table/)
})
for (const tier of [0, 1, 2, 3]) for (const selected of [false, true]) test('shortlist table retains all ranked row facts and semantic headings: ' + tier + '/' + selected, () => {
  const row = shortlistRow({ tier, selected, rank: selected ? 2 : null, team_name: 'Long team '.repeat(25), deck_version: 'after' })
  const html = render(Shortlist, shortProps({ data: shortlist({ quota: 2, track: 'Climate', rows: [row] }) }))
  assert.match(html, /<caption/); assert.match(html, /role="region"[^>]*tabindex="0"/); assert.equal((html.match(/scope="col"/g) || []).length, 8)
  assert.match(html, /scope="row"/); assert.match(html, /3Y \/ 0N/); assert.match(html, /6\.25/)
  assert.ok(html.includes(row.team_name)); assert.ok(html.includes(tier === 0 ? 'Not Qualified' : 'Tier ' + tier))
  assert.ok(html.includes(selected ? 'aria-label="Selected"' : 'aria-label="Not selected"')); assert.match(html, /Generated quota: 2\. Track: Climate/)
})
for (const audience of ['user', 'admin']) test('shared submission card readable facts, unique link IDs and unchanged audience target: ' + audience, () => {
  const props = { href: `/${audience}/submissions/x`, title: 'Long title '.repeat(30), track: 'Long track '.repeat(20), versionCount: 2, latestVersionLabel: 'Version 2', statusLabel: 'Report ready', scoreLabel: '5.5/10', updatedAt: 'October 1', contextLabel: 'Independent' }
  const html = renderToStaticMarkup(React.createElement('div', {}, React.createElement(Shared.SubmissionCard, props), React.createElement(Shared.EntrepreneurSubmissionCard, props)))
  associations(html); assert.match(html, /<dl/); assert.equal((html.match(/<dt/g) || []).length, 6)
  for (const fact of [props.title, props.track, '2 versions', 'Latest version: Version 2', 'Report ready', '5.5/10', 'October 1', 'Independent']) assert.ok(html.includes(fact))
  assert.equal((html.match(new RegExp(`href="/${audience}/submissions/x"`, 'g')) || []).length, 2)
  assert.doesNotMatch(html, /truncate|minmax\(330px|minmax\(420px|#[a-f0-9]{6}|<button/)
})
test('shared submission section/empty adapter preserves content and actions without extra page landmarks', () => {
  const html = render(Shared.SubmissionsSection, { title: 'Recent submissions', description: 'Details', actions: React.createElement('a', { href: '/user/submissions' }, 'View all'), children: React.createElement(Shared.SubmissionsEmptyState, { title: 'No submissions yet', description: 'Add materials', action: React.createElement('a', { href: '/user/new-submission' }, 'New submission') }) })
  for (const value of ['Recent submissions', 'Details', 'View all', 'No submissions yet', 'Add materials', 'New submission']) assert.ok(html.includes(value))
  assert.match(html, /<h2/); assert.match(html, /<h3/); assert.doesNotMatch(html, /<h1|<main|#[a-f0-9]{6}/)
})
test('directory views forward raw fields, scope, pagination, export and retry callbacks', () => {
  const events = [], record = value => events.push(value)
  const tree = Admin(adminProps({ onQueryChange: record, onStatusChange: record, onModeChange: record, onCohortChange: record, onPageSizeChange: record, onPrevious: () => record('previous'), onNext: () => record('next'), onExport: () => record('export') }))
  field(tree, 'Search submissions').props.children[1].props.onChange({ target: { value: '  raw query  ' } })
  field(tree, 'Submission status').props.onChange({ target: { value: 'failed' } }); field(tree, 'Review type').props.onChange({ target: { value: 'hybrid' } })
  field(tree, 'Team').props.onChange('c1'); field(tree, 'Rows per page').props.onChange({ target: { value: '50' } })
  button(tree, 'Previous').onClick(); button(tree, 'Next').onClick(); button(tree, 'Export CSV').onClick()
  button(Admin(adminProps({ readState: 'unavailable', onRetry: () => record('retry') })), 'Retry submissions').onClick()
  const short = Shortlist(shortProps({ onQuotaChange: record, onTrackChange: record, onRecompute: () => record('recompute'), onExport: () => record('short-export') }))
  field(short, 'Selection quota').props.onChange({ target: { value: '' } }); field(short, 'Track (optional)').props.onChange({ target: { value: '  raw track  ' } })
  button(short, 'Recompute').onClick(); button(short, 'Export CSV').onClick()
  assert.deepEqual(events, ['  raw query  ', 'failed', 'hybrid', 'c1', 50, 'previous', 'next', 'export', 'retry', '', '  raw track  ', 'recompute', 'short-export'])
})

test('directory grouping retains team-first/root fallback and branch-order-before-timestamp latest choice', () => {
  const rows = [deck('higher', { branch_order: 2, branch_name: 'branch 2', created_at: '2026-09-01', average_score: 5 }), deck('newer', { created_at: '2026-10-05' }), deck('root', { team_id: null, branch_created_from_deck_id: 'root' }), deck('revision', { team_id: null, branch_created_from_deck_id: 'root', branch_order: 2 }), deck('independent', { team_id: null })]
  const grouped = model.toSubmissionRows(rows), team = grouped.find(row => row.submission_id === 'submission1')
  assert.equal(grouped.length, 3); assert.equal(team.latest_deck_id, 'higher'); assert.equal(team.latest_score, 5)
  assert.deepEqual(team.branches.map(row => row.branch_id), ['newer', 'higher']); assert.equal(team.branches[1].branch_name, 'Version 2')
  assert.equal(grouped.find(row => row.submission_id === 'root').branches.length, 2)
  assert.deepEqual(rows.map(row => row.deck_id), ['higher', 'newer', 'root', 'revision', 'independent'])
})
for (const [patch, title, track] of [[{ teams: null, cohorts: null, branch_name: null }, 'Untitled submission', 'Independent'], [{ teams: { team_name: '  Team  ' } }, 'Team', 'Competition'], [{ teams: null, branch_name: '  Named  ', cohorts: { name: '  Track  ' } }, 'Named', 'Track']]) test('directory model retains existing display fallbacks: ' + title, () => {
  const row = model.toSubmissionRows([deck('d1', patch)])[0]; assert.equal(row.title, title); assert.equal(row.track, track)
})
for (const [patch, label] of [[{}, '—'], [{ average_score: 0 }, '0.0'], [{ average_score: 6.2, scale_max: 10 }, '6.2'], [{ average_score: 5, scale_max: 0 }, '5.0'], [{ average_score: 56.1, scale_max: 100 }, '5.6']]) test('directory score text uses the reference ten-point display: ' + label, () => assert.equal(model.scoreLabel(deck('d1', patch)), label))

function readHarness(config = {}) {
  const queries = [], summaryCalls = []
  const db = { from(table) {
    const entry = { table, scope: null, conditions: [] }; queries.push(entry)
    const chain = {
      select(value) { entry.select = value; return chain }, order(key, options) { entry.order = [key, options]; return chain },
      eq(key, value) { entry.conditions.push([key, value]); if (key === 'cohort_id') entry.scope = value; return chain },
      then(resolve, reject) {
        const result = config.read?.(entry.scope, queries.length) ?? { data: config.rows ?? [deck('d1', { cohort_id: entry.scope })], error: config.error ?? null }
        return Promise.resolve(result).then(resolve, reject)
      },
    }
    return chain
  } }
  const summaryModule = { fetchAdminDeckEvaluationSummaries: async (client, ids) => {
    summaryCalls.push([client, ids]); if (config.summaryError) throw new Error('Summary failure')
    return config.summaries ?? new Map([['d1', { average_score: 6.25, pass_rate: '3/4', scale_max: 10 }]])
  } }
  return { db, queries, summaryCalls, summaryModule, readers: loadWebSource('lib/workspace/submissions/directory-read.ts', { '@/lib/evaluation/admin-evaluation-results': summaryModule }) }
}
test('admin reader preserves deck select/order/cohort predicate and joined-score normalization', async () => {
  const h = readHarness({ rows: [deck('d1', { cohort_id: 'c1', teams: [{ team_name: 'Joined team' }], cohorts: [{ name: 'Joined track' }] })] })
  const rows = await h.readers.readAdminSubmissionDirectory(h.db, 'c1')
  assert.deepEqual(h.queries[0].conditions, [['cohort_id', 'c1']]); assert.deepEqual(h.queries[0].order, ['created_at', { ascending: false }])
  assert.equal(h.queries[0].table, 'decks'); for (const value of ['deck_id', 'team_id', 'cohort_id', 'version', 'branch_name', 'branch_created_from_deck_id', 'branch_order', 'status', 'requested_evaluation_mode', 'content_type', 'source_type', 'file_url', 'created_at', 'teams', 'team_name', 'cohorts', 'name']) assert.ok(h.queries[0].select.includes(value))
  assert.deepEqual(h.summaryCalls, [[h.db, ['d1']]]); assert.deepEqual(rows[0].teams, { team_name: 'Joined team' }); assert.deepEqual(rows[0].cohorts, { name: 'Joined track' })
  assert.equal(rows[0].average_score, 6.25); assert.equal(rows[0].pass_rate, '3/4'); assert.equal(rows[0].scale_max, 10)
})
for (const source of [[], null]) test('admin reader retains successful empty/null database result: ' + source, async () => {
  const h = readHarness({ read: () => ({ data: source, error: null }) }); assert.deepEqual(await h.readers.readAdminSubmissionDirectory(h.db, null), [])
  assert.deepEqual(h.queries[0].conditions, []); assert.deepEqual(h.summaryCalls[0][1], [])
})
for (const patch of [{ deck_id: null }, { status: 4 }, { created_at: {} }, { branch_name: [] }, { branch_order: '2' }, { requested_evaluation_mode: {} }, { teams: { team_name: 4 } }, { cohorts: { name: [] } }, { cohort_id: 3 }]) test('admin reader rejects malformed consumed identity/display fields: ' + JSON.stringify(patch), async () => {
  const h = readHarness({ rows: [deck('d1', patch)] }); await assert.rejects(() => h.readers.readAdminSubmissionDirectory(h.db, null))
})
test('admin reader rejects wrong cohort, non-finite summary and required read failures', async () => {
  for (const config of [{ rows: [deck()] }, { summaries: new Map([['d1', { average_score: Infinity }]]) }, { error: new Error('Denied') }, { summaryError: true }, { read: () => Promise.reject(new Error('Offline')) }]) {
    const h = readHarness(config); await assert.rejects(() => h.readers.readAdminSubmissionDirectory(h.db, 'c1'))
  }
})
test('admin reader keeps legacy statuses, nullable/array joins and absent scores', async () => {
  const h = readHarness({ rows: [deck('d1', { status: 'legacy', branch_name: null, branch_order: null, teams: [], cohorts: null })], summaries: new Map() })
  const [row] = await h.readers.readAdminSubmissionDirectory(h.db, null)
  assert.equal(row.status, 'legacy'); assert.equal(row.average_score, undefined); assert.equal(row.teams, undefined); assert.equal(row.cohorts, null)
})
for (const [quota, track, url] of [['', '', '/api/shortlist?quota=30'], ['0', '  Climate  ', '/api/shortlist?quota=30&track=Climate'], ['-4', 'Track & one', '/api/shortlist?quota=1&track=Track+%26+one'], ['2.5', '', '/api/shortlist?quota=2.5'], ['oops', '', '/api/shortlist?quota=30']]) test('shortlist reader preserves raw-input normalization and exact GET URL: ' + quota + '/' + track, async () => {
  const h = readHarness(), calls = [], payload = shortlist()
  assert.equal(await h.readers.readShortlistDirectory(async value => { calls.push(value); return response(payload) }, quota, track), payload)
  assert.deepEqual(calls, [url])
})
for (const failure of ['HTTP', 'network', 'JSON', 'envelope']) test('shortlist reader rejects failed/malformed source: ' + failure, async () => {
  const h = readHarness()
  await assert.rejects(() => h.readers.readShortlistDirectory(async () => {
    if (failure === 'network') throw new Error('Offline')
    if (failure === 'JSON') return { ok: true, json: async () => { throw new Error('Bad JSON') } }
    return response(failure === 'envelope' ? {} : shortlist(), failure === 'HTTP' ? 403 : 200)
  }, '30', ''))
})
for (const patch of [{ quota: null }, { track: 4 }, { totals: {} }, { rows: null }, ...[{ deck_id: null }, { team_name: {} }, { track: 4 }, { deck_version: 'bad' }, { tier: 4 }, { selected: 'Y' }, { rank: '1' }, { average_score: Infinity }, { total_votes: null }, { evaluations_count: '4' }].map(row => ({ rows: [shortlistRow(row)] }))]) test('shortlist reader rejects malformed consumed fields: ' + JSON.stringify(patch), async () => {
  const h = readHarness(); await assert.rejects(() => h.readers.readShortlistDirectory(async () => response(shortlist(patch)), '30', ''))
})
test('shortlist reader preserves valid empty response, optional track and extra server metadata without reranking', async () => {
  const h = readHarness(), payload = shortlist({ rows: [], track: undefined, rule_summary: ['Original rule'] })
  assert.equal(await h.readers.readShortlistDirectory(async () => response(payload), '30', ''), payload)
})

test.afterEach(() => { for (const fixture of mounted.splice(0)) fixture.unmount() })
function commandFixture(t, kind, config = {}) {
  const h = readHarness(config), requests = [], alerts = []
  t.mock.method(console, 'error', noop)
  const overrides = {
    '@/lib/supabase': { supabase: h.db }, '@/lib/evaluation/admin-evaluation-results': h.summaryModule,
    sonner: { toast: { error: value => alerts.push(['error', value]), success: value => alerts.push(['success', value]) } },
    '@/hooks/use-require-role': { useRequireRole: roles => { config.roles = roles; return { checking: config.checking ?? false, authorized: config.authorized ?? true } } },
    '@/lib/api-client': { authFetch: async (...args) => { requests.push(args); return config.request?.(...args, requests.length) ?? response(shortlist()) } },
  }
  const fixture = hookCommandFixture(kind === 'admin' ? 'app/admin/submissions/page.tsx' : 'app/admin/shortlist/page.tsx', 'default', undefined, overrides)
  mounted.push(fixture)
  return { ...h, fixture, requests, alerts, config, props: () => fixture.render().props }
}
for (const kind of ['admin', 'shortlist']) for (const checking of [false, true]) test('directory retains role gate and performs no unauthorized IO: ' + kind + '/' + checking, async t => {
  const c = commandFixture(t, kind, { authorized: false, checking }); const result = await c.fixture.settle()
  assert.deepEqual(c.config.roles, kind === 'admin' ? ['super_admin'] : ['super_admin', 'admin'])
  assert.equal(c.queries.length + c.requests.length, 0); if (!checking) assert.equal(result, null); else assert.equal(result.props.label, kind === 'admin' ? 'Opening submissions' : 'Opening shortlist')
})
test('admin filtering stays deck-first, normalized query and missing-mode AI, with original grouped pagination', async t => {
  const rows = [deck('d1', { branch_order: 1, status: 'completed', average_score: 7 }), deck('d2', { branch_order: 2, requested_evaluation_mode: 'human', branch_name: 'Unique version', status: 'uploaded' }), deck('d3', { team_id: 'other', teams: { team_name: 'Other' }, requested_evaluation_mode: 'hybrid' })]
  const c = commandFixture(t, 'admin', { rows }); await c.fixture.settle()
  assert.equal(c.props().summary.submissions, 2); assert.equal(c.props().summary.versions, 3)
  c.props().onModeChange('ai'); await c.fixture.settle(); assert.equal(c.props().filteredCount, 1); assert.equal(c.props().rows[0].latest_deck_id, 'd1')
  c.props().onModeChange('all'); c.props().onQueryChange('  UNIQUE VERSION  '); await c.fixture.settle(); assert.equal(c.props().rows[0].latest_deck_id, 'd2')
  c.props().onQueryChange(''); c.props().onStatusChange('completed'); await c.fixture.settle(); assert.equal(c.props().rows[0].latest_deck_id, 'd1')
  c.props().onStatusChange('all'); c.props().onQueryChange(' d3 '); await c.fixture.settle(); assert.equal(c.props().rows[0].latest_deck_id, 'd3')
  assert.equal(c.queries.length, 1); assert.equal(c.requests.length, 0)
})
test('admin pagination retains 20 default, 10/50 sizes, bounds, filter reset and exact displayed ranges', async t => {
  const c = commandFixture(t, 'admin', { rows: Array.from({ length: 23 }, (_, index) => deck('d' + index, { team_id: 's' + index })) }); await c.fixture.settle()
  assert.equal(c.props().pageSize, 20); assert.equal(c.props().rows.length, 20); assert.equal(c.props().totalPages, 2)
  c.props().onNext(); await c.fixture.settle(); assert.equal(c.props().rows.length, 3); assert.equal(c.props().firstItem, 21); assert.equal(c.props().lastItem, 23)
  c.props().onNext(); await c.fixture.settle(); assert.equal(c.props().currentPage, 2)
  c.props().onPageSizeChange(10); await c.fixture.settle(); assert.equal(c.props().currentPage, 1); assert.equal(c.props().rows.length, 10)
  c.props().onPrevious(); await c.fixture.settle(); assert.equal(c.props().currentPage, 1)
  c.props().onNext(); await c.fixture.settle(); c.props().onQueryChange('no matches'); await c.fixture.settle(); assert.equal(c.props().currentPage, 1); assert.equal(c.props().firstItem, 0); assert.equal(c.props().lastItem, 0)
  c.props().onQueryChange(''); c.props().onPageSizeChange(50); await c.fixture.settle(); assert.equal(c.props().rows.length, 23)
})
for (const kind of ['admin', 'shortlist']) test('failed read is unavailable and retry keeps controls and recovers, not successful empty: ' + kind, async t => {
  let fail = true
  const c = commandFixture(t, kind, { read: scope => ({ data: [deck('d1', { cohort_id: scope })], error: fail ? new Error('Denied') : null }), request: () => response(shortlist(), fail ? 403 : 200) })
  await c.fixture.settle(); assert.equal(c.props().readState, 'unavailable')
  if (kind === 'admin') c.props().onQueryChange('Keep'); else { c.props().onTrackChange('Keep'); await c.fixture.settle() }
  fail = false; c.props()[kind === 'admin' ? 'onRetry' : 'onRecompute'](); await c.fixture.settle()
  assert.equal(c.props().readState, 'ready'); assert.equal(c.props()[kind === 'admin' ? 'query' : 'trackInput'], 'Keep')
})
test('shortlist retains automatic reads on raw control edits and explicit recompute without persistent selection writes', async t => {
  const c = commandFixture(t, 'shortlist'); await c.fixture.settle()
  c.props().onQuotaChange('2'); await c.fixture.settle(); c.props().onTrackChange('  Climate  '); await c.fixture.settle(); c.props().onRecompute(); await c.fixture.settle()
  assert.deepEqual(c.requests, [['/api/shortlist?quota=30'], ['/api/shortlist?quota=2'], ['/api/shortlist?quota=2&track=Climate'], ['/api/shortlist?quota=2&track=Climate']])
  assert.equal(c.props().selectedCount, 1)
})
for (const kind of ['admin', 'shortlist']) for (const failure of [false, true]) test('changed read scope masks old output immediately and ignores obsolete completion: ' + kind + '/' + failure, async t => {
  const pending = deferred()
  const c = commandFixture(t, kind, { read: (_scope, index) => index === 1 ? pending.promise : undefined, request: (_url, index) => index === 1 ? pending.promise : undefined })
  await c.fixture.settle()
  c.props()[kind === 'admin' ? 'onCohortChange' : 'onTrackChange']('new')
  assert.equal(c.props().readState, 'loading'); assert.equal(kind === 'admin' ? c.props().rows.length : c.props().data, kind === 'admin' ? 0 : null)
  await c.fixture.settle(); assert.equal(c.props().readState, 'ready')
  if (failure) pending.reject(new Error('Obsolete')); else pending.resolve(kind === 'admin' ? { data: [deck('obsolete')], error: null } : response(shortlist({ rows: [shortlistRow({ deck_id: 'obsolete' })] })))
  await tick(); await c.fixture.settle(); assert.equal(c.props().readState, 'ready'); assert.equal(c.alerts.length, 0)
  assert.equal(kind === 'admin' ? c.props().rows[0].latest_deck_id : c.props().data.rows[0].deck_id, 'd1')
})
for (const kind of ['admin', 'shortlist']) for (const failure of [false, true]) test('overlapping same-scope retries commit only newest result: ' + kind + '/' + failure, async t => {
  const pending = deferred()
  const c = commandFixture(t, kind, { read: (_scope, index) => index === 2 ? pending.promise : undefined, request: (_url, index) => index === 2 ? pending.promise : undefined }); await c.fixture.settle()
  c.props()[kind === 'admin' ? 'onRetry' : 'onRecompute'](); await c.fixture.settle(); assert.equal(c.props().readState, 'loading')
  c.props()[kind === 'admin' ? 'onRetry' : 'onRecompute'](); await c.fixture.settle(); assert.equal(c.props().readState, 'ready')
  if (failure) pending.reject(new Error('Obsolete')); else pending.resolve(kind === 'admin' ? { data: [deck('obsolete')], error: null } : response(shortlist({ rows: [shortlistRow({ deck_id: 'obsolete' })] })))
  await tick(); await c.fixture.settle(); assert.equal(c.props().readState, 'ready'); assert.equal(c.alerts.length, 0)
  assert.equal(kind === 'admin' ? c.props().rows[0].latest_deck_id : c.props().data.rows[0].deck_id, 'd1')
})
for (const kind of ['admin', 'shortlist']) for (const cleanup of ['unmount', 'authorization']) for (const failure of [false, true]) test('cleanup prevents late read/toast and stale callback read starts: ' + kind + '/' + cleanup + '/' + failure, async t => {
  const pending = deferred(), c = commandFixture(t, kind, { read: () => pending.promise, request: () => pending.promise }); await c.fixture.settle()
  const retry = c.props()[kind === 'admin' ? 'onRetry' : 'onRecompute']
  if (cleanup === 'unmount') c.fixture.unmount(); else { c.config.authorized = false; assert.equal(await c.fixture.settle(), null) }
  const count = c.queries.length + c.requests.length; retry(); assert.equal(c.queries.length + c.requests.length, count)
  if (failure) pending.reject(new Error('Late failure')); else pending.resolve(kind === 'admin' ? { data: [deck('late')], error: null } : response(shortlist()))
  await tick(); assert.equal(c.alerts.length, 0); if (cleanup === 'unmount') assert.equal(c.props().readState, 'loading')
})

function downloadFixture(t) {
  const blobs = [], downloads = [], revoked = [], tags = []
  t.mock.method(URL, 'createObjectURL', blob => { blobs.push(blob); return 'blob:fixture' }); t.mock.method(URL, 'revokeObjectURL', url => revoked.push(url))
  for (const [name, value] of [['window', { URL }], ['document', { createElement: tag => { tags.push(tag); const anchor = { click: () => downloads.push({ href: anchor.href, download: anchor.download }) }; return anchor } }]]) {
    const previous = Object.getOwnPropertyDescriptor(global, name); Object.defineProperty(global, name, { configurable: true, value })
    t.after(() => { if (previous) Object.defineProperty(global, name, previous); else delete global[name] })
  }
  return { blobs, downloads, revoked, tags }
}
test('bulk evaluation export retains unfiltered URL, server blob, filename, feedback and finally unlock', async t => {
  const d = downloadFixture(t), pending = deferred(), c = commandFixture(t, 'admin', { request: () => pending.promise }); await c.fixture.settle()
  c.props().onQueryChange('filtered'); c.props().onStatusChange('failed'); c.props().onCohortChange('c1'); await c.fixture.settle()
  const save = c.props().onExport(); assert.equal(c.props().exporting, true)
  pending.resolve(response({})); await save
  assert.deepEqual(c.requests, [['/api/exports/evaluations']]); assert.equal(await d.blobs[0].text(), 'server-csv')
  assert.match(d.downloads[0].download, /^bulk-evaluations-\d{4}-\d{2}-\d{2}\.csv$/); assert.deepEqual(d.revoked, ['blob:fixture']); assert.deepEqual(d.tags, ['a'])
  assert.deepEqual(c.alerts, [['success', 'Bulk export downloaded']]); assert.equal(c.props().exporting, false)
})
for (const failure of ['HTTP', 'network', 'blob']) test('bulk export retains caught failure feedback/finally with no automatic retry: ' + failure, async t => {
  const d = downloadFixture(t), c = commandFixture(t, 'admin', { request: () => failure === 'network' ? Promise.reject(new Error('Offline')) : failure === 'HTTP' ? response({}, 403) : { ok: true, blob: async () => { throw new Error('Bad blob') } } }); await c.fixture.settle(); await c.props().onExport()
  assert.equal(c.requests.length, 1); assert.equal(c.props().exporting, false); assert.equal(d.downloads.length, 0); assert.deepEqual(c.alerts, [['error', 'Bulk export failed']])
})
test('shortlist CSV retains every header/cell, quoting, all rows, filename and neutralized formula-string behavior', async t => {
  const d = downloadFixture(t), row = shortlistRow({ team_name: 'Team,"quoted"\nline', track: '=1+1', tier: 0, selected: false, rank: null, average_score: 0 }), c = commandFixture(t, 'shortlist', { request: () => response(shortlist({ rows: [row] })) }); await c.fixture.settle(); c.props().onExport()
  const csv = await d.blobs[0].text()
  assert.equal(csv, 'Rank,Selected,Team,Track,Deck ID,Deck Version,Tier,Yes Votes,No Votes,Total Votes,Average Score,Evaluations Count\n"","N","Team,""quoted""\nline","\'=1+1","d1","before","Not Qualified","3","0","3","0","4"')
  assert.equal(d.blobs[0].type, 'text/csv;charset=utf-8;'); assert.match(d.downloads[0].download, /^shortlist-\d{4}-\d{2}-\d{2}\.csv$/)
  assert.deepEqual(d.revoked, ['blob:fixture']); assert.equal(c.requests.length, 1); assert.equal(c.alerts.length, 0)
})
for (const state of ['empty', 'loading', 'unavailable']) test('shortlist export cannot silently download stale/absent output: ' + state, async t => {
  const d = downloadFixture(t), pending = deferred(); let count = 0
  const c = commandFixture(t, 'shortlist', { request: () => ++count === 1 ? response(shortlist({ rows: state === 'empty' ? [] : [shortlistRow()] })) : state === 'loading' ? pending.promise : response({}, 403) }); await c.fixture.settle()
  if (state !== 'empty') { c.props().onTrackChange('new'); await c.fixture.settle() }
  c.props().onExport(); assert.equal(d.downloads.length, 0)
  if (state === 'loading') { pending.resolve(response(shortlist())); await tick() }
})
test('view owners have no data, auth, effect, grouping or download responsibility', () => {
  for (const file of ['components/submissions/admin-submission-directory-screen.tsx', 'components/admin/shortlist/shortlist-directory-screen.tsx'])
    assert.doesNotMatch(readFileSync(path.resolve(import.meta.dirname, '../src', file), 'utf8'), /supabase|fetch\(|authFetch|useEffect|useState|useRequireRole|createObjectURL|toSubmissionRows/)
})
test('submission/shortlist pane queries and semantic presentation tokens compile', async () => {
  const source = ['components/submissions/admin-submission-directory-screen.tsx', 'components/admin/shortlist/shortlist-directory-screen.tsx', 'components/submissions/submissions-overview.tsx'].map(file => readFileSync(path.resolve(import.meta.dirname, '../src', file), 'utf8')).join('\n')
  const candidates = [...source.matchAll(/[\w@:[\]().%#/,\-]+/g)].map(match => match[0])
  const compiler = await compile('@theme { --container-sm: 24rem; --container-xl: 36rem; --container-3xl: 48rem; --container-6xl: 72rem; --color-success-surface: #dcfce7; --color-success: #14532d; --color-card: #ffffff; --color-border: #eeeeee; --radius-panel: 1rem; --radius-control: .75rem; } @tailwind utilities;')
  const css = compiler.build(candidates)
  for (const width of ['24rem', '36rem', '48rem', '72rem']) assert.match(css, new RegExp('@container[^}]*' + width))
  assert.match(css, /background-color: var\(--color-success-surface\)/); assert.match(css, /border-radius: var\(--radius-panel\)/)
})

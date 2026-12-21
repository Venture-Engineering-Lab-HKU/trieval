import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Real SSR plus an explicit command scheduler, not a browser/React concurrency,
// database authorization, transaction or provider integration certification.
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
function nodeText(value) {
  if (value == null || typeof value === 'boolean') return ''
  if (Array.isArray(value)) return value.map(nodeText).join('')
  return React.isValidElement(value) ? nodeText(value.props.children) : String(value)
}
const find = (tree, name) => nodes(tree).find(node => node.type?.name === name)
function button(tree, label) { const result = nodes(tree).find(node => node.type?.name === 'Button' && nodeText(node.props.children) === label); assert.ok(result, 'Missing button: ' + label); return result.props }
function field(tree, label) { const result = nodes(tree).find(node => node.type?.name === 'Field' && node.props.label === label); assert.ok(result, 'Missing field: ' + label); return result.props.children({ id: 'fixture-field' }) }
function labeled(html) {
  for (const [, id] of html.matchAll(/<(?:input|textarea|select)\b[^>]*id="([^"]+)"[^>]*>/g)) assert.ok(html.includes('for="' + id + '"'), 'Missing label for ' + id)
  assert.doesNotMatch(html, /<(?:input|textarea|select)\b(?![^>]*\bid=")[^>]*>/)
}
const deck = (patch = {}) => ({ deck_id: 'd1', team_id: 't1', version: 'before', status: 'uploaded', teams: { team_name: 'Team One' }, requested_evaluation_mode: 'ai', ...patch })
const judge = (id, workload = 0, patch = {}) => ({ judge_id: id, name: 'Judge ' + id, current_workload: workload, traits: { strictness: 4, risk_tolerance: 2, industry_focus: ['AI', 'Health', 'Fintech', 'Extra'], experience_level: 3 }, ...patch })
const user = (patch = {}) => ({ user_id: 'u1', full_name: 'Example User', email: 'fixture@example.invalid', organization: 'Example Org', role: 'user', created_at: '2026-10-01', ...patch })
const team = (patch = {}) => ({ cohort_id: 't1', name: 'Team One', description: 'Description', program_type: 'competition', admin_user_id: 'lead1', admin_profile: { user_id: 'lead1', full_name: 'Current Lead' }, status: 'active', created_at: '2026-10-01', member_count: 2, ...patch })
const assignment = loadWebSource('components/admin/assignment/assignment-screen.tsx').AssignmentScreen
const directory = loadWebSource('components/admin/users/user-directory-screen.tsx').UserDirectoryScreen
const metadata = loadWebSource('components/teams/admin/team-metadata-form.tsx').TeamMetadataForm
const assignmentProps = (patch = {}) => ({ deck: deck(), judges: [judge('J1')], selectedJudges: [], selectedJudgeRows: [], requiredAiCount: 1, existingAiCount: 1, existingHumanCount: 1, availablePanels: ['Panel 2', 'Panel 3'], assigning: false, canAssign: false, onAutoSelect: noop, onToggleJudge: noop, onAssign: noop, onBack: noop, ...patch })
const directoryProps = (patch = {}) => ({ users: [user()], filtered: [user()], counts: { total: 1, super_admin: 0, admin: 0, user: 1 }, readState: 'ready', search: '', roleFilter: 'all', updatingId: null, onSearchChange: noop, onRoleFilterChange: noop, onRefresh: noop, onRoleChange: noop, ...patch })
const metadataProps = (patch = {}) => ({ name: 'Team', description: 'Notes', programType: 'competition', adminUserId: 'lead1', currentLeadName: 'Current Lead', adminUsers: [{ user_id: 'lead1', full_name: 'Current Lead' }], leadsState: 'ready', archived: false, saving: false, onNameChange: noop, onDescriptionChange: noop, onProgramTypeChange: noop, onAdminUserIdChange: noop, onSave: noop, onRetryLeads: noop, ...patch })

for (const mode of ['ai', 'human', 'hybrid']) test('assignment shared hierarchy and mode: ' + mode, () => {
  const html = render(assignment, assignmentProps({ deck: deck({ requested_evaluation_mode: mode }) }))
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.match(html, /<h2[^>]*>Choose reviewers/)
  assert.match(html, /<dl\b/); assert.match(html, /aria-label="Evaluation panel reviewers"/)
  assert.match(html, /@3xl:grid-cols-2/); assert.doesNotMatch(html, /#[a-f0-9]{6}|<main|fixed inset/)
  assert.match(html, new RegExp(mode === 'human' ? 'human review' : mode === 'hybrid' ? 'ai and human review' : 'ai evaluation'))
})
for (const count of [0, 1, 3]) for (const assigning of [false, true]) test('assignment count and busy guard: ' + count + '/' + assigning, () => {
  const props = assignmentProps({ requiredAiCount: count, canAssign: count === 0, assigning })
  const tree = assignment(props)
  assert.equal(button(tree, assigning ? 'Assigning judges' : count ? 'Assign judges and continue' : 'Continue to results').disabled, assigning || count > 0)
  assert.equal(render(assignment, props).includes('Auto-select judges'), count > 0)
})
test('assignment shares reviewer selection, retains deselection at capacity, workload and trait facts', () => {
  const events = [], chosen = judge('J1', 4)
  const props = assignmentProps({ judges: [chosen, judge('J2', 1)], selectedJudges: ['J1'], selectedJudgeRows: [chosen], canAssign: true, onToggleJudge: id => events.push(id), onAutoSelect: () => events.push('auto'), onAssign: () => events.push('assign'), onBack: () => events.push('back') })
  const tree = assignment(props), cards = nodes(tree).filter(node => node.type?.name === 'SubmissionJudgeCard')
  assert.equal(cards[0].props.disabled, false); assert.equal(cards[1].props.disabled, true)
  cards[0].props.onToggle(); button(tree, 'Auto-select judges').onClick(); button(tree, 'Assign judges and continue').onClick(); button(tree, 'Back to submissions').onClick()
  assert.deepEqual(events, ['J1', 'auto', 'assign', 'back'])
  const html = render(assignment, props)
  assert.match(html, /aria-pressed="true"/); assert.match(html, /Heavy workload/); assert.match(html, /4\/5/); assert.match(html, /Panel 2: Judge J1/)
  const descriptions = [...html.matchAll(/aria-describedby="([^"]+)"/g)].flatMap(([, ids]) => ids.split(' '))
  assert.equal(descriptions.length, 4); assert.equal(new Set(descriptions).size, 4)
  for (const id of descriptions) assert.ok(html.includes('id="' + id + '"'), 'Unassociated reviewer fact: ' + id)
  assert.doesNotMatch(html, />Extra</); assert.doesNotMatch(html, /<button[^>]*>[\s\S]*<h4/)
})
test('assignment valid empty has judge-management destination, never a failed-read claim', () => {
  const html = render(assignment, assignmentProps({ judges: [] }))
  assert.match(html, /data-state="empty"/); assert.match(html, /href="\/admin\/judges"/); assert.match(html, /No available judges/)
})
test('assignment card retains fallback focus, metrics, panel naming and description', () => {
  const j = judge('J1', 2, { traits: null, expertise: '', personality: '', investment_strategy: 'Strategy' })
  const html = render(assignment, assignmentProps({ judges: [j], selectedJudges: ['J1'], selectedJudgeRows: [j], availablePanels: [], existingAiCount: 2 }))
  assert.match(html, /Generalist/); assert.match(html, /3\/5/); assert.match(html, /Moderate workload/); assert.match(html, /Strategy/); assert.match(html, /Panel 3: Judge J1/)
})
for (const state of ['loading', 'unavailable', 'empty', 'no-matches', 'populated']) test('directory semantic read state: ' + state, () => {
  const props = directoryProps({ readState: ['loading', 'unavailable'].includes(state) ? state : 'ready', users: state === 'empty' ? [] : [user()], filtered: ['empty', 'no-matches'].includes(state) ? [] : [user()] })
  const html = render(directory, props)
  labeled(html); assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.equal(html.includes('aria-label="Loading users"'), state === 'loading'); assert.equal(html.includes('Try again'), state === 'unavailable')
  assert.equal(html.includes('role="alert"'), state === 'unavailable')
  assert.equal(html.includes('No one has an account yet.'), state === 'empty'); assert.equal(html.includes('No users match this search or filter.'), state === 'no-matches')
  assert.equal(html.includes('<table'), state === 'populated'); assert.match(html, /aria-label="Filter users by role"/)
  // Counts are shown only for a finished read; a failed or pending read never shows a zero.
  assert.equal(/people have an account|person has an account/.test(html), !['loading', 'unavailable'].includes(state))
  assert.doesNotMatch(html, /#[a-f0-9]{6}|<main/)
})
for (const role of ['super_admin', 'admin', 'user', 'team_admin', 'evaluator', 'entrepreneur']) test('directory shows admin as a switch on the account, and names any other role: ' + role, () => {
  const row = user({ role }), html = render(directory, directoryProps({ users: [row], filtered: [row] }))
  labeled(html); assert.match(html, /scope="row"/); assert.match(html, /<caption/); assert.match(html, /role="region"[^>]*tabindex="0"/)
  const toggle = html.match(/<button[^>]*role="switch"[^>]*>/)[0]
  assert.equal(toggle.includes('aria-checked="true"'), role === 'super_admin'); assert.match(toggle, /aria-label="Admin: Example User"/)
  const other = { admin: 'Program lead', team_admin: 'Team manager', evaluator: 'Judge', entrepreneur: 'Submitter' }[role]
  for (const label of ['Program lead', 'Team manager', 'Judge', 'Submitter']) assert.equal(html.includes('>' + label + '<'), label === other)
  assert.doesNotMatch(html, /<select\b/)
})
test('directory forwards raw search, filters, retry and the admin switch (after a confirmation) without owning IO', t => {
  const events = [], asked = []
  let answer = false
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', { configurable: true, writable: true, value: { confirm: question => { asked.push(question); return answer } } })
  t.after(() => { if (previous) Object.defineProperty(globalThis, 'window', previous); else delete globalThis.window })
  const callbacks = { onSearchChange: value => events.push(value), onRoleFilterChange: value => events.push(value), onRefresh: () => events.push('refresh'), onRoleChange: (...args) => events.push(args) }
  const tree = directory(directoryProps(callbacks))
  nodes(tree).find(node => node.type?.name === 'SearchBox').props.onChange('  Raw  ')
  const filter = nodes(tree).find(node => node.type?.name === 'PillFilter')
  assert.deepEqual(filter.props.options.map(option => option.value), ['all', 'super_admin']); filter.props.onChange('super_admin')
  const toggle = () => nodes(directory(directoryProps(callbacks))).find(node => node.type?.name === 'Toggle')
  toggle().props.onChange(true)
  assert.deepEqual(events, ['  Raw  ', 'super_admin'])
  answer = true; toggle().props.onChange(true)
  assert.match(asked[1], /Make Example User an admin\?/)
  const admin = user({ role: 'super_admin' })
  nodes(directory(directoryProps({ ...callbacks, users: [admin], filtered: [admin] }))).find(node => node.type?.name === 'Toggle').props.onChange(false)
  assert.match(asked[2], /Stop Example User being an admin\?/)
  button(directory(directoryProps({ ...callbacks, readState: 'unavailable' })), 'Try again').onClick()
  assert.deepEqual(events, ['  Raw  ', 'super_admin', ['u1', 'super_admin'], ['u1', 'user'], 'refresh'])
})
for (const updating of [null, 'u1', 'other']) test('directory retains per-row busy lock: ' + updating, () => {
  const tree = directory(directoryProps({ updatingId: updating }))
  assert.equal(nodes(tree).find(node => node.type?.name === 'Toggle').props.disabled, updating === 'u1')
})
for (const leadsState of ['loading', 'ready', 'unavailable']) for (const archived of [false, true]) test('team metadata independent lead read and archived guard: ' + leadsState + '/' + archived, () => {
  const props = metadataProps({ leadsState, archived }), tree = metadata(props), html = render(metadata, props)
  labeled(html); assert.equal(field(tree, 'Program lead').props.disabled, archived || leadsState !== 'ready')
  for (const label of ['Team name', 'Program type', 'Description']) assert.equal(field(tree, label).props.disabled, archived)
  assert.equal(html.includes('Retry program leads'), leadsState === 'unavailable')
  assert.equal(html.includes('Save settings'), !archived); assert.equal(html.includes('Settings are read-only'), archived)
  assert.match(html, /@3xl:grid-cols-2/); assert.doesNotMatch(html.replace(/<style>[\s\S]*?<\/style>/g, ''), /#[a-f0-9]{6}|<h1|datetime-local|<form/)
})
test('team metadata retains an absent current lead and six program choices', () => {
  const html = render(metadata, metadataProps({ adminUsers: [], leadsState: 'unavailable' }))
  assert.match(html, /value="lead1"[^>]*selected=""[^>]*>Current Lead \(current\)/)
  assert.equal((html.match(/<option/g) || []).length, 8)
  assert.match(html, /Other metadata can still be saved/)
})
test('team metadata forwards raw draft fields and distinct save/read retry actions', () => {
  const events = [], props = metadataProps({ leadsState: 'unavailable', onNameChange: value => events.push(value), onDescriptionChange: value => events.push(value), onProgramTypeChange: value => events.push(value), onAdminUserIdChange: value => events.push(value), onSave: () => events.push('save'), onRetryLeads: () => events.push('retry') })
  const tree = metadata(props)
  for (const label of ['Team name', 'Description', 'Program type', 'Program lead']) field(tree, label).props.onChange({ target: { value: '  Raw  ' } })
  button(tree, 'Save settings').onClick(); button(tree, 'Retry program leads').onClick()
  assert.deepEqual(events, ['  Raw  ', '  Raw  ', '  Raw  ', '  Raw  ', 'save', 'retry'])
  assert.equal(button(metadata(metadataProps({ saving: true })), 'Saving…').disabled, true)
})

test.beforeEach(t => { t.mock.method(console, 'error', noop) })
test.afterEach(() => { for (const fixture of mounted.splice(0)) fixture.unmount() })
function mount(...args) { const fixture = hookCommandFixture(...args); mounted.push(fixture); return fixture }
function auth(config) { return { useRequireRole: roles => { assert.deepEqual(roles, ['super_admin']); return { checking: !!config.checking, authorized: config.authorized !== false } } } }
function notices() { const events = []; return { events, module: { toast: { error: value => events.push(['error', value]), success: value => events.push(['success', value]), message: value => events.push(['message', value]) } } } }
function assignmentFixture(config = {}) {
  const calls = [], navigation = [], alerts = notices(), router = { push: url => navigation.push(url) }
  const supabase = { from(table) {
    const query = { table, operations: [], kind: 'read' }, chain = {}
    for (const method of ['select', 'eq', 'neq', 'single', 'order', 'insert', 'update']) chain[method] = (...args) => {
      query.operations.push([method, ...args]); if (method === 'insert' || method === 'update') { query.kind = 'write'; query.payload = args[0] } return chain
    }
    chain.then = (resolve, reject) => {
      calls.push(query)
      const custom = config.query?.(query, calls)
      const data = query.kind === 'write' ? null : table === 'decks' ? deck() : table === 'judges' ? config.judges ?? [judge('J1', 3), judge('J2', 0), judge('J3', 1), judge('J4', 2)]
        : query.operations.some(([method]) => method === 'neq') ? config.conflicts ?? [] : config.assignments ?? []
      return Promise.resolve(custom === undefined ? { data, error: null } : custom).then(resolve, reject)
    }
    return chain
  } }
  const fixture = mount('app/admin/decks/[id]/assign/page.tsx', 'default', { params: { id: 'd1' } }, {
    '@/hooks/use-require-role': auth(config), '@/lib/supabase': { supabase }, 'next/navigation': { useRouter: () => router }, sonner: alerts.module,
  }, { useResource: value => value })
  return { fixture, calls, navigation, alerts: alerts.events }
}
function httpFixture(t, kind, config = {}) {
  const calls = [], alerts = notices(), params = { get: key => key === 'tab' ? config.tab ?? 'settings' : null }
  t.mock.method(global, 'fetch', async (url, options) => {
    const call = { url, options, body: options?.body && JSON.parse(options.body) }; calls.push(call)
    const custom = config.fetch?.(url, options, calls)
    if (custom !== undefined) return custom
    if (options?.method) return response({})
    if (url.startsWith('/api/cohorts/')) return response({ cohort: team({ cohort_id: url.split('/').at(-1) }) })
    if (url === '/api/admin/users?role=admin') return response({ users: [{ user_id: 'lead1', full_name: 'Current Lead' }] })
    if (url === '/api/admin/users') return response({ users: config.users ?? [user(), user({ user_id: 'u2', role: 'admin', organization: 'Different' })] })
    assert.fail('Unexpected request: ' + url)
  })
  const fixture = mount(kind === 'users' ? 'app/admin/users/page.tsx' : 'app/admin/teams/[id]/page.tsx', 'default', kind === 'users' ? undefined : { params: { id: 't1' } }, {
    '@/hooks/use-require-role': auth(config), '@/lib/supabase': { supabase: { auth: { getSession: async () => ({ data: { session: { access_token: config.token ?? 'fixture-token' } } }) } } },
    'next/navigation': { useSearchParams: () => params }, sonner: alerts.module,
    '@/components/teams/cohort-member-table': { CohortMemberTable: () => null }, '@/components/teams/team-settings-panel': { TeamSettingsPanel: () => null },
  }, { useResource: value => value })
  return { fixture, calls, alerts: alerts.events }
}
for (const route of ['assignment', 'users', 'team']) for (const checking of [false, true]) test('administration keeps role gate and no unauthorized IO: ' + route + '/' + checking, async t => {
  const config = { authorized: false, checking }, c = route === 'assignment' ? assignmentFixture(config) : httpFixture(t, route, config)
  const tree = await c.fixture.settle(); assert.equal(c.calls.length, 0); assert.equal(tree === null, !checking)
})
test('assignment preserves failed exclusion, legacy AI counting, human seats, used panels and conflicts', async () => {
  const c = assignmentFixture({ assignments: [{ assignment_id: 'a1', judge_id: 'J1', panel_name: 'Panel 2', status: 'pending' }, { assignment_id: 'h1', assignment_type: 'human', status: 'completed' }, { assignment_id: 'f1', judge_id: 'J3', status: 'failed' }], conflicts: [{ judge_id: 'J2' }] })
  const props = find(await c.fixture.settle(), 'AssignmentScreen').props
  assert.deepEqual([props.existingAiCount, props.existingHumanCount, props.requiredAiCount], [1, 1, 1])
  assert.deepEqual(props.availablePanels, ['Panel 1', 'Panel 3']); assert.deepEqual(props.judges.map(judge => judge.judge_id), ['J3', 'J4'])
  assert.equal(c.calls.length, 4); assert.ok(c.calls.every(call => call.kind === 'read'))
})
test('assignment auto-selection uses workload while display uses ID, and manual exact-count guard remains', async () => {
  const c = assignmentFixture(); let props = find(await c.fixture.settle(), 'AssignmentScreen').props
  assert.deepEqual(props.judges.map(judge => judge.judge_id), ['J1', 'J2', 'J3', 'J4'])
  await props.onAssign(); assert.equal(c.calls.filter(call => call.kind === 'write').length, 0)
  props.onAutoSelect(); props = find(c.fixture.render(), 'AssignmentScreen').props
  assert.deepEqual(props.selectedJudges, ['J2', 'J3', 'J4']); assert.equal(props.canAssign, true)
  props.onToggleJudge('J1'); assert.deepEqual(find(c.fixture.render(), 'AssignmentScreen').props.selectedJudges, ['J2', 'J3', 'J4'])
  props.onToggleJudge('J2'); props = find(c.fixture.render(), 'AssignmentScreen').props
  assert.deepEqual(props.selectedJudges, ['J3', 'J4']); assert.equal(props.canAssign, false)
})
test('assignment retains insufficient-reviewer guard and zero-seat navigation without writes', async () => {
  const c = assignmentFixture({ judges: [judge('J1')] }); find(await c.fixture.settle(), 'AssignmentScreen').props.onAutoSelect()
  assert.ok(c.alerts.some(([, message]) => message.includes('Not enough')))
  const covered = assignmentFixture({ assignments: Array.from({ length: 3 }, (_, index) => ({ assignment_id: 'h' + index, assignment_type: 'human', status: 'completed' })) })
  const props = find(await covered.fixture.settle(), 'AssignmentScreen').props
  props.onAutoSelect(); await props.onAssign(); assert.deepEqual(covered.navigation, ['/admin/decks/d1/results'])
  assert.ok(covered.calls.every(call => call.kind === 'read'))
})
test('assignment writes original insert, sequential workloads, status and navigation contracts', async () => {
  const c = assignmentFixture(); find(await c.fixture.settle(), 'AssignmentScreen').props.onAutoSelect()
  const command = find(c.fixture.render(), 'AssignmentScreen').props.onAssign(), busy = find(c.fixture.render(), 'AssignmentScreen').props.assigning
  assert.equal(busy, true); await command
  const writes = c.calls.filter(call => call.kind === 'write')
  assert.deepEqual(writes.map(call => [call.table, call.payload]), [
    ['assignments', ['J2', 'J3', 'J4'].map((id, index) => ({ deck_id: 'd1', judge_id: id, panel_name: 'Panel ' + (index + 1), status: 'pending' }))],
    ['judges', { current_workload: 1 }], ['judges', { current_workload: 2 }], ['judges', { current_workload: 3 }], ['decks', { status: 'assigned' }],
  ])
  assert.deepEqual(writes.slice(1).map(call => call.operations.at(-1)), [['eq', 'judge_id', 'J2'], ['eq', 'judge_id', 'J3'], ['eq', 'judge_id', 'J4'], ['eq', 'deck_id', 'd1']])
  assert.deepEqual(c.navigation, ['/admin/decks/d1/results']); assert.equal(find(c.fixture.render(), 'AssignmentScreen').props.assigning, false)
})
for (const failedTable of ['assignments', 'judges', 'decks']) test('assignment retains original mutation-failure policy, without retry: ' + failedTable, async () => {
  const c = assignmentFixture({ query: query => query.kind === 'write' && query.table === failedTable ? { error: { message: 'Denied' } } : undefined })
  find(await c.fixture.settle(), 'AssignmentScreen').props.onAutoSelect(); await find(c.fixture.render(), 'AssignmentScreen').props.onAssign()
  const writes = c.calls.filter(call => call.kind === 'write')
  assert.equal(writes.length, failedTable === 'assignments' ? 1 : 5)
  assert.equal(c.navigation.length, failedTable === 'assignments' ? 0 : 1) // Existing non-atomic workload/status behavior, not an endorsement.
  assert.equal(find(c.fixture.render(), 'AssignmentScreen').props.assigning, false)
})
for (const step of [0, 1, 2, 3]) test('every required assignment read blocks selection and supports read-only retry: ' + step, async () => {
  let failed = false
  const c = assignmentFixture({ query: (_query, calls) => !failed && calls.length === step + 1 ? (failed = true, { data: null, error: { message: 'Unavailable' } }) : undefined })
  let tree = await c.fixture.settle(); assert.equal(tree.props.kind, 'error'); assert.equal(find(tree, 'AssignmentScreen'), undefined)
  button(tree, 'Retry judge setup').onClick(); tree = await c.fixture.settle(); assert.ok(find(tree, 'AssignmentScreen'))
  assert.ok(c.calls.every(call => call.kind === 'read'))
})
test('assignment distinguishes missing submission and missing team relationship from a valid judge list', async () => {
  for (const result of [{ data: null, error: { code: 'PGRST116' } }, { data: deck({ teams: null }), error: null }]) {
    const c = assignmentFixture({ query: query => query.table === 'decks' ? result : undefined }), tree = await c.fixture.settle()
    assert.equal(tree.props.kind, result.error ? 'empty' : 'error'); assert.equal(c.calls.length, 1)
  }
})
for (const failure of [false, true]) test('assignment route-ID change ignores obsolete read ' + (failure ? 'failure' : 'success'), async () => {
  const pending = deferred(); let count = 0
  const c = assignmentFixture({ query: query => query.table === 'decks' && ++count === 1 ? pending.promise : undefined })
  await c.fixture.settle(); let props = find(await c.fixture.settle({ params: { id: 'd2' } }), 'AssignmentScreen').props
  if (failure) pending.reject(new Error('Old failure')); else pending.resolve({ data: deck({ teams: { team_name: 'Obsolete' } }), error: null })
  await tick(); props = find(await c.fixture.settle(), 'AssignmentScreen').props
  assert.equal(props.deck.teams.team_name, 'Team One'); assert.equal(c.calls.length, 5)
})

for (const route of ['assignment', 'users', 'team']) for (const failure of [false, true]) test('authorized administration cleanup ignores obsolete read: ' + route + '/' + failure, async t => {
  const pending = deferred(), config = { authorized: true }; let count = 0
  if (route === 'assignment') config.query = query => query.table === 'decks' && ++count === 1 ? pending.promise : undefined
  else config.fetch = url => url === (route === 'users' ? '/api/admin/users' : '/api/cohorts/t1') && ++count === 1 ? pending.promise : undefined
  const c = route === 'assignment' ? assignmentFixture(config) : httpFixture(t, route, config)
  await c.fixture.settle(); config.authorized = false; assert.equal(await c.fixture.settle(), null); config.authorized = true; await c.fixture.settle()
  if (failure) pending.reject(new Error('Obsolete failure'))
  else pending.resolve(route === 'assignment' ? { data: deck({ teams: { team_name: 'Obsolete' } }), error: null } : response(route === 'users' ? { users: [] } : { cohort: team({ name: 'Obsolete' }) }))
  await tick(); const tree = await c.fixture.settle()
  if (route === 'assignment') assert.equal(find(tree, 'AssignmentScreen').props.deck.teams.team_name, 'Team One')
  else if (route === 'users') { assert.equal(find(tree, 'UserDirectoryScreen').props.readState, 'ready'); assert.equal(find(tree, 'UserDirectoryScreen').props.users.length, 2) }
  else assert.equal(find(tree, 'TeamMetadataForm').props.name, 'Team One')
  assert.equal(c.alerts.length, 0)
})
for (const route of ['assignment', 'users', 'team']) for (const failure of [false, true]) test('unmounted administration fixture ignores pending read: ' + route + '/' + failure, async t => {
  const pending = deferred(), config = {}
  if (route === 'assignment') config.query = () => pending.promise
  else config.fetch = url => url === (route === 'users' ? '/api/admin/users' : '/api/cohorts/t1') ? pending.promise : undefined
  const c = route === 'assignment' ? assignmentFixture(config) : httpFixture(t, route, config)
  await c.fixture.settle(); c.fixture.unmount(); const callsBefore = c.calls.length
  if (failure) pending.reject(new Error('Late failure'))
  else pending.resolve(route === 'assignment' ? { data: deck(), error: null } : response(route === 'users' ? { users: [] } : { cohort: team() }))
  await tick(); const tree = c.fixture.render() // Inspect the explicit double's slots only, not mounting real React again.
  assert.equal(c.calls.length, callsBefore); assert.equal(c.alerts.length, 0)
  if (route === 'users') assert.equal(find(tree, 'UserDirectoryScreen').props.readState, 'loading')
  else assert.equal(tree.type.name, 'PageLoader')
})
test('assignment transport rejection is recoverable and valid empty judges remain distinct', async () => {
  let failed = false
  const c = assignmentFixture({ query: () => !failed ? (failed = true, Promise.reject(new Error('Offline'))) : undefined })
  const tree = await c.fixture.settle(); assert.equal(tree.props.kind, 'error'); button(tree, 'Retry judge setup').onClick()
  assert.ok(find(await c.fixture.settle(), 'AssignmentScreen')); assert.ok(c.calls.every(call => call.kind === 'read'))
  const empty = assignmentFixture({ judges: [] }); assert.deepEqual(find(await empty.fixture.settle(), 'AssignmentScreen').props.judges, [])
})
test('team missing session blocks required editing and optional lead lookup without fetch', async t => {
  const c = httpFixture(t, 'team', { token: '' }), tree = await c.fixture.settle()
  assert.equal(tree.props.kind, 'error'); assert.equal(c.calls.length, 0)
})
test('directory preserves case-insensitive name/email/organization search, role filter and counts', async t => {
  const c = httpFixture(t, 'users'); let props = find(await c.fixture.settle(), 'UserDirectoryScreen').props
  assert.deepEqual(props.counts, { total: 2, super_admin: 0, admin: 1, user: 1 })
  props.onSearchChange('DIFFERENT'); props = find(c.fixture.render(), 'UserDirectoryScreen').props; assert.deepEqual(props.filtered.map(user => user.user_id), ['u2'])
  props.onRoleFilterChange('user'); props = find(c.fixture.render(), 'UserDirectoryScreen').props; assert.deepEqual(props.filtered, [])
  props.onSearchChange('FIXTURE@'); props = find(c.fixture.render(), 'UserDirectoryScreen').props; assert.deepEqual(props.filtered.map(user => user.user_id), ['u1'])
})
for (const newRole of ['super_admin', 'admin', 'user']) test('directory retains PATCH payload, token, local success and unlock: ' + newRole, async t => {
  const c = httpFixture(t, 'users'), props = find(await c.fixture.settle(), 'UserDirectoryScreen').props
  const command = props.onRoleChange('u1', newRole); assert.equal(find(c.fixture.render(), 'UserDirectoryScreen').props.updatingId, 'u1'); await command
  const write = c.calls.find(call => call.options?.method)
  assert.equal(write.url, '/api/admin/users/u1/role'); assert.equal(write.options.method, 'PATCH'); assert.equal(write.options.headers.Authorization, 'Bearer fixture-token'); assert.deepEqual(write.body, { role: newRole })
  assert.equal(find(c.fixture.render(), 'UserDirectoryScreen').props.users[0].role, newRole); assert.equal(find(c.fixture.render(), 'UserDirectoryScreen').props.updatingId, null)
})
test('directory mutation HTTP failure retains role and makes no automatic write retry', async t => {
  const c = httpFixture(t, 'users', { fetch: (_url, options) => options?.method ? response({ error: 'Cannot change own role' }, 400) : undefined })
  await find(await c.fixture.settle(), 'UserDirectoryScreen').props.onRoleChange('u1', 'admin')
  const props = find(c.fixture.render(), 'UserDirectoryScreen').props
  assert.equal(props.users[0].role, 'user'); assert.equal(props.updatingId, null); assert.equal(c.calls.filter(call => call.options?.method).length, 1)
})
for (const failure of ['HTTP', 'network', 'JSON', 'missing', 'bad-role', 'bad-name']) test('directory ' + failure + ' read cannot become empty and retry keeps filters', async t => {
  let count = 0
  const c = httpFixture(t, 'users', { fetch: () => {
    if (++count > 1) return
    if (failure === 'network') return Promise.reject(new Error('Offline'))
    if (failure === 'JSON') return { ok: true, json: async () => { throw new SyntaxError('Invalid JSON') } }
    return response(failure === 'missing' ? {} : { users: failure === 'bad-role' ? [user({ role: 'unknown' })] : failure === 'bad-name' ? [user({ full_name: 42 })] : [] }, failure === 'HTTP' ? 500 : 200)
  } })
  let props = find(await c.fixture.settle(), 'UserDirectoryScreen').props; assert.equal(props.readState, 'unavailable')
  props.onSearchChange('Keep'); props.onRoleFilterChange('admin'); props.onRefresh()
  props = find(await c.fixture.settle(), 'UserDirectoryScreen').props
  assert.equal(props.readState, 'ready'); assert.equal(props.search, 'Keep'); assert.equal(props.roleFilter, 'admin'); assert.equal(count, 2)
  assert.ok(c.calls.every(call => !call.options?.method))
})
test('directory missing session is unavailable, no fetch, and valid empty is ready', async t => {
  const c = httpFixture(t, 'users', { token: '' }); assert.equal(find(await c.fixture.settle(), 'UserDirectoryScreen').props.readState, 'unavailable'); assert.equal(c.calls.length, 0)
  const empty = httpFixture(t, 'users', { users: [] }), props = find(await empty.fixture.settle(), 'UserDirectoryScreen').props
  assert.equal(props.readState, 'ready'); assert.deepEqual(props.users, [])
})
for (const failure of [false, true]) test('directory overlapping refresh ignores obsolete ' + (failure ? 'failure' : 'success'), async t => {
  const pending = deferred(); let count = 0
  const c = httpFixture(t, 'users', { fetch: () => ++count === 1 ? pending.promise : undefined })
  find(await c.fixture.settle(), 'UserDirectoryScreen').props.onRefresh()
  assert.equal(find(await c.fixture.settle(), 'UserDirectoryScreen').props.readState, 'ready')
  if (failure) pending.reject(new Error('Old failure')); else pending.resolve(response({ users: [] }))
  await tick(); const props = find(await c.fixture.settle(), 'UserDirectoryScreen').props
  assert.equal(props.readState, 'ready'); assert.equal(props.users.length, 2)
})

test('team metadata save preserves trims/nulls, ownership-only payload and required refresh', async t => {
  const c = httpFixture(t, 'team'); let props = find(await c.fixture.settle(), 'TeamMetadataForm').props
  props.onNameChange('  Renamed  '); props.onDescriptionChange('  '); props.onProgramTypeChange(''); props.onAdminUserIdChange('')
  const command = find(c.fixture.render(), 'TeamMetadataForm').props.onSave(); assert.equal(find(c.fixture.render(), 'TeamMetadataForm').props.saving, true); await command
  const write = c.calls.find(call => call.options?.method)
  assert.equal(write.url, '/api/cohorts/t1'); assert.equal(write.options.method, 'PUT'); assert.equal(write.options.headers.Authorization, 'Bearer fixture-token')
  assert.deepEqual(write.body, { name: 'Renamed', description: null, program_type: null, admin_user_id: null })
  assert.equal(c.calls.filter(call => call.url === '/api/cohorts/t1' && !call.options?.method).length, 2)
  assert.equal(find(c.fixture.render(), 'TeamMetadataForm').props.saving, false)
})
test('team blank-name validation and HTTP save failure preserve drafts and do not retry mutation', async t => {
  const c = httpFixture(t, 'team', { fetch: (_url, options) => options?.method ? response({ error: 'Denied' }, 403) : undefined })
  let props = find(await c.fixture.settle(), 'TeamMetadataForm').props
  props.onNameChange(' '); await find(c.fixture.render(), 'TeamMetadataForm').props.onSave(); assert.equal(c.calls.filter(call => call.options?.method).length, 0)
  props.onNameChange('Keep'); await find(c.fixture.render(), 'TeamMetadataForm').props.onSave(); props = find(c.fixture.render(), 'TeamMetadataForm').props
  assert.equal(props.name, 'Keep'); assert.equal(props.saving, false); assert.equal(c.calls.filter(call => call.options?.method).length, 1)
})
for (const failure of ['HTTP', 'network', 'JSON', 'missing', 'invalid']) test('team required ' + failure + ' read blocks editing and has read-only retry', async t => {
  let count = 0
  const c = httpFixture(t, 'team', { fetch: url => {
    if (!url.startsWith('/api/cohorts/') || ++count > 1) return
    if (failure === 'network') return Promise.reject(new Error('Offline'))
    if (failure === 'JSON') return { ok: true, json: async () => { throw new SyntaxError('Invalid JSON') } }
    return response({ cohort: failure === 'missing' ? null : failure === 'invalid' ? team({ name: 42 }) : team() }, failure === 'HTTP' ? 500 : 200)
  } })
  let tree = await c.fixture.settle(); assert.equal(tree.props.kind, 'error'); assert.equal(find(tree, 'TeamMetadataForm'), undefined)
  button(tree, 'Retry team').onClick(); tree = await c.fixture.settle(); assert.ok(find(tree, 'TeamMetadataForm')); assert.ok(c.calls.every(call => !call.options?.method))
})
test('team confirmed 404 is distinct from inaccessible/read failure', async t => {
  const c = httpFixture(t, 'team', { fetch: url => url.startsWith('/api/cohorts/') ? response({}, 404) : undefined })
  const tree = await c.fixture.settle(); assert.equal(tree.props.kind, 'empty'); assert.equal(tree.props.title, 'Team not found')
})
for (const failure of ['HTTP', 'network', 'JSON', 'missing']) test('program leads ' + failure + ' retry preserves every unsaved metadata field', async t => {
  let count = 0
  const c = httpFixture(t, 'team', { fetch: url => {
    if (url !== '/api/admin/users?role=admin' || ++count > 1) return
    if (failure === 'network') return Promise.reject(new Error('Offline'))
    if (failure === 'JSON') return { ok: true, json: async () => { throw new SyntaxError('Invalid JSON') } }
    return response(failure === 'missing' ? {} : {}, failure === 'HTTP' ? 500 : 200)
  } })
  let props = find(await c.fixture.settle(), 'TeamMetadataForm').props; assert.equal(props.leadsState, 'unavailable'); assert.equal(props.adminUserId, 'lead1')
  props.onNameChange('Keep'); props.onDescriptionChange('Keep description'); props.onProgramTypeChange('course'); props.onRetryLeads()
  props = find(await c.fixture.settle(), 'TeamMetadataForm').props
  assert.deepEqual([props.name, props.description, props.programType, props.adminUserId, props.leadsState], ['Keep', 'Keep description', 'course', 'lead1', 'ready'])
  assert.equal(c.calls.filter(call => call.url.startsWith('/api/cohorts/')).length, 1); assert.ok(c.calls.every(call => !call.options?.method))
})
for (const failure of [false, true]) test('team obsolete route read ignores ' + (failure ? 'failure' : 'success'), async t => {
  const pending = deferred(), c = httpFixture(t, 'team', { fetch: url => url === '/api/cohorts/t1' ? pending.promise : undefined })
  await c.fixture.settle(); assert.equal(find(await c.fixture.settle({ params: { id: 't2' } }), 'TeamMetadataForm').props.name, 'Team One')
  if (failure) pending.reject(new Error('Old failure')); else pending.resolve(response({ cohort: team({ name: 'Obsolete' }) }))
  await tick(); const props = find(await c.fixture.settle(), 'TeamMetadataForm').props; assert.equal(props.name, 'Team One')
})
test('program-lead overlapping retry ignores an obsolete response independently of team metadata', async t => {
  const pending = deferred(); let count = 0
  const c = httpFixture(t, 'team', { fetch: url => url === '/api/admin/users?role=admin' && ++count === 1 ? pending.promise : undefined })
  find(await c.fixture.settle(), 'TeamMetadataForm').props.onRetryLeads(); await c.fixture.settle()
  pending.resolve(response({ users: [] })); await tick()
  const props = find(await c.fixture.settle(), 'TeamMetadataForm').props; assert.equal(props.leadsState, 'ready'); assert.equal(props.adminUsers.length, 1)
})
for (const tab of ['overview', 'people', 'setup', 'settings', 'activity']) test('admin team URL-selected section remains: ' + tab, async t => {
  const c = httpFixture(t, 'team', { tab }), tree = await c.fixture.settle()
  const sections = nodes(tree).filter(node => node.type?.name === 'Button' && node.props['aria-pressed'] === true)
  assert.equal(sections.length, 1); assert.equal(nodeText(sections[0].props.children).toLowerCase(), tab)
  assert.equal(!!find(tree, 'TeamMetadataForm'), tab === 'settings')
  if (tab === 'setup') assert.ok(nodes(tree).some(node => node.props.activeTab === 'workflow' && node.props.hideTabs))
})
test('archived metadata remains visible but read-only', async t => {
  const c = httpFixture(t, 'team', { fetch: url => url.startsWith('/api/cohorts/') ? response({ cohort: team({ status: 'archived' }) }) : undefined })
  const props = find(await c.fixture.settle(), 'TeamMetadataForm').props; assert.equal(props.archived, true)
  assert.doesNotMatch(render(metadata, props), /Save settings/); assert.ok(c.calls.every(call => !call.options?.method))
})
test('presentation modules use shared fields/actions and perform no IO or role evaluation', () => {
  for (const file of ['components/admin/assignment/assignment-screen.tsx', 'components/admin/users/user-directory-screen.tsx', 'components/teams/admin/team-metadata-form.tsx']) {
    const source = readFileSync(path.resolve(import.meta.dirname, '../src', file), 'utf8')
    assert.doesNotMatch(source, /supabase|authFetch|fetch\(|useRequireRole|<button\b|<select\b|#[a-f0-9]{6}/)
  }
})
test('shared admin/team adapters render common headings and labeled stats including warning contrast', () => {
  for (const [file, prefix] of [['components/admin/admin-operations.tsx', 'AdminOperations'], ['components/teams/team-management.tsx', 'TeamManagement']]) {
    const components = loadWebSource(file)
    const html = render(components[prefix + 'Section'], { title: 'Section', description: 'Description', actions: React.createElement('button', null, 'Action'), children: 'Body' })
    assert.match(html, /<h2/); assert.match(html, /@container/); assert.doesNotMatch(html, /#[a-f0-9]{6}/)
    assert.match(render(components[prefix + 'Stats'], { items: [{ label: 'Count', value: 3, tone: 'success' }] }), /<dt[^>]*>Count<\/dt><dd[^>]*>3<\/dd>/)
  }
  const stats = loadWebSource('components/layout/user-page-header.tsx').UserPageHeaderStats
  for (const tone of ['light', 'dark']) {
    const html = render(stats, { tone, items: [{ label: 'Warning', value: 3, tone: 'warning' }] })
    assert.match(html, /bg-warning text-warning-foreground/); assert.doesNotMatch(html, /bg-muted|text-background|text-muted-foreground/)
  }
})
test('Tailwind compiles pane-sized administration grids and semantic colors', async () => {
  const compiler = await compile('@theme { --container-3xl: 48rem; --container-6xl: 72rem; --color-warning: #ffd11a; --color-warning-foreground: #0e0f0c; --color-card: #fff; } @tailwind utilities;')
  const css = compiler.build(['@container', '@3xl:grid-cols-2', '@6xl:grid-cols-3', 'bg-warning', 'text-warning-foreground'])
  assert.match(css, /container-type: inline-size/); assert.match(css, /@container/); assert.match(css, /grid-template-columns/); assert.match(css, /color: var\(--color-warning-foreground\)/)
})

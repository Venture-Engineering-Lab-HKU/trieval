import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Static React semantics and explicit command doubles. No browser, real React
// effect/concurrency scheduler, live authorization or database certification.
const noop = () => {}, mounted = []
const tick = () => new Promise(resolve => setImmediate(resolve))
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props))
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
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
  const node = nodes(tree).find(node => node.type?.name === 'Button' && (node.props['aria-label'] === label || text(node) === label))
  assert.ok(node, 'Missing button: ' + label); return node.props
}
function field(tree, label) {
  const node = nodes(tree).find(node => node.type?.name === 'Field' && node.props.label === label)
  assert.ok(node, 'Missing field: ' + label); return node.props.children({ id: 'fixture-control' })
}
function labeled(html) {
  const ids = [...html.matchAll(/<input\b[^>]*id="([^"]+)"[^>]*>/g)].map(([, id]) => id)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) assert.ok(html.includes('for="' + id + '"'), 'Missing label: ' + id)
  assert.doesNotMatch(html, /<input\b(?![^>]*\bid=")[^>]*>/)
  for (const [, ids] of html.matchAll(/aria-describedby="([^"]+)"/g))
    for (const id of ids.split(' ')) assert.ok(html.includes('id="' + id + '"'), 'Missing help: ' + id)
}
const Directory = loadWebSource('components/teams/admin/team-directory-screen.tsx').TeamDirectoryScreen
const Members = loadWebSource('components/teams/admin/team-member-management-screen.tsx').TeamMemberManagementScreen
const team = (id = 't1', patch = {}) => ({ cohort_id: id, name: 'Team ' + id, description: 'Description', program_type: 'competition', status: 'active', member_count: 2, admin_user_id: 'lead1', admin_profile: { user_id: 'lead1', full_name: 'Current Lead' }, ...patch })
const member = (id = 'm1', patch = {}) => ({ cohort_member_id: id, cohort_id: 't1', user_id: 'u-' + id, role: 'entrepreneur', joined_at: '2026-10-01', profile: { full_name: 'Member ' + id, organization: 'Member Org', expertise: 'Expertise', role: 'entrepreneur' }, ...patch })
const candidate = (id = 'u1', role = 'entrepreneur', patch = {}) => ({ user_id: id, full_name: 'User ' + id, organization: 'Candidate Org', role, ...patch })
const directoryProps = (patch = {}) => ({ cohorts: [team()], filteredCohorts: [team()], stats: { total: 1, active: 1, totalMembers: 2, types: 1 }, readState: 'ready', search: '', statusFilter: 'active', archiving: null, onSearchChange: noop, onStatusFilterChange: noop, onArchive: noop, onRetry: noop, ...patch })
const memberProps = (patch = {}) => ({ activeTab: 'entrepreneur', members: [member()], tabMembers: [member()], eligibleUsers: [candidate()], membersState: 'ready', usersState: 'ready', memberSearch: '', userSearch: '', showAddPanel: true, addingUserId: null, removingId: null, onTabChange: noop, onToggleAddPanel: noop, onMemberSearchChange: noop, onUserSearchChange: noop, onAdd: noop, onRemove: noop, onRetryMembers: noop, onRetryUsers: noop, ...patch })

for (const state of ['loading', 'unavailable', 'empty', 'no-matches', 'populated']) test('team directory explicit read/empty states and single common page: ' + state, () => {
  const props = directoryProps({ readState: ['loading', 'unavailable'].includes(state) ? state : 'ready', cohorts: state === 'empty' ? [] : [team()], filteredCohorts: ['empty', 'no-matches'].includes(state) ? [] : [team()], search: state === 'no-matches' ? 'Missing' : '' })
  const html = render(Directory, props); labeled(html)
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.equal(html.includes('Retry teams'), state === 'unavailable'); assert.equal(html.includes('data-state="empty"'), state === 'empty')
  assert.equal(html.includes('data-state="no-matches"'), state === 'no-matches'); assert.equal(html.includes('<table'), state === 'populated')
  assert.match(html, /aria-label="Filter teams by status"/); assert.match(html, /aria-pressed="true"/)
  assert.match(html, /href="\/admin\/teams\/new"/); assert.doesNotMatch(html, /<a[^>]*><button|<button[^>]*><a/)
  assert.doesNotMatch(html.replace(/<style>[\s\S]*?<\/style>/g, ''), /#[a-f0-9]{6}|<main|fixed inset|1760px/)
})
for (const status of ['active', 'archived']) for (const archiving of [null, 't1', 'other']) test('team directory retains active-only archive and per-row busy: ' + status + '/' + archiving, () => {
  const row = team('t1', { status }), props = directoryProps({ cohorts: [row], filteredCohorts: [row], archiving }), tree = Directory(props), html = render(Directory, props)
  assert.equal(html.includes('aria-label="Archive Team t1"'), status === 'active')
  if (status === 'active') assert.equal(button(tree, 'Archive Team t1').disabled, archiving === 't1')
  assert.match(html, /href="\/admin\/teams\/t1"/); assert.match(html, /scope="row"/); assert.match(html, /scope="col"/)
  assert.match(html, /<caption/); assert.match(html, /role="region"[^>]*tabindex="0"/)
  assert.equal(html.includes('aria-busy="true"'), archiving === 't1')
})
for (const type of ['incubator', 'course', 'accelerator', 'competition', 'other', 'legacy', 'constructor', '__proto__', null]) test('team program label remains visible without a parallel hard-coded palette: ' + type, () => {
  const row = team('t1', { program_type: type }), html = render(Directory, directoryProps({ cohorts: [row], filteredCohorts: [row] }))
  const known = ['incubator', 'course', 'accelerator', 'competition', 'other'].includes(type)
  assert.ok(html.includes(known ? type.charAt(0).toUpperCase() + type.slice(1) : type ?? '—'))
  assert.doesNotMatch(html, /bg-(?:blue|purple|orange|pink)-50/)
})
test('team lead display distinguishes missing joined details from no assigned ID', () => {
  for (const [row, expected] of [[team('t1', { admin_profile: null }), 'Lead details unavailable'], [team('t1', { admin_profile: null, admin_user_id: null }), 'Unassigned'], [team('t1'), 'Current Lead']]) {
    const html = render(Directory, directoryProps({ cohorts: [row], filteredCohorts: [row] }))
    assert.ok(html.includes(expected))
  }
})
test('team directory forwards raw search/status/archive and read-only retry', () => {
  const events = [], props = directoryProps({ onSearchChange: value => events.push(value), onStatusFilterChange: value => events.push(value), onArchive: (...args) => events.push(args), onRetry: () => events.push('retry') })
  const tree = Directory(props)
  field(tree, 'Search teams').props.children[1].props.onChange({ target: { value: '  raw  ' } })
  for (const control of nodes(tree).filter(node => node.props['aria-pressed'] !== undefined)) control.props.onClick()
  button(tree, 'Archive Team t1').onClick(); button(Directory({ ...props, readState: 'unavailable' }), 'Retry teams').onClick()
  assert.deepEqual(events, ['  raw  ', 'active', 'archived', 'all', ['t1', 'Team t1'], 'retry'])
})
for (const role of ['entrepreneur', 'evaluator']) for (const owner of ['members', 'users']) for (const state of ['loading', 'ready', 'unavailable']) test('membership role-specific read states, visible search and safe actions: ' + role + '/' + owner + '/' + state, () => {
  const props = memberProps({ activeTab: role, [owner + 'State']: state }), html = render(Members, props), tree = Members(props)
  labeled(html); assert.match(html, /aria-label="Choose membership role"/); assert.match(html, /aria-pressed="true"/)
  assert.doesNotMatch(html, /<h1|<main|fixed inset/)
  assert.equal(html.includes('Retry eligible users'), owner === 'users' && state === 'unavailable')
  assert.equal(html.includes('Retry members'), owner === 'members' && state === 'unavailable')
  assert.equal(html.includes('Search team members'), true)
  assert.equal(html.includes('aria-label="Add User u1 as ' + role + '"'), state === 'ready')
  if (state === 'ready') assert.equal(button(tree, 'Add User u1 as ' + role).disabled, false)
  assert.doesNotMatch(html.replace(/<style>[\s\S]*?<\/style>/g, ''), /#[a-f0-9]{6}|max-h-48|truncate/)
})
test('membership empty and filtered-empty states never claim every platform user is already a member', () => {
  const empty = render(Members, memberProps({ members: [], tabMembers: [], eligibleUsers: [] }))
  assert.match(empty, /No entrepreneurs in this team yet/); assert.match(empty, /No eligible users outside the current team roster/); assert.doesNotMatch(empty, /All eligible users are already members/)
  const filtered = render(Members, memberProps({ tabMembers: [], eligibleUsers: [], memberSearch: 'missing', userSearch: 'missing' }))
  assert.equal((filtered.match(/data-state="no-matches"/g) || []).length, 2); assert.match(filtered, /Search team members/)
})
test('membership mismatch, joined-profile fallback, org/expertise and role remain inspectable', () => {
  const props = memberProps({ tabMembers: [member('m1', { role_mismatch: true, account_role: 'user' }), member('m2', { profile: null })] }), html = render(Members, props)
  for (const value of ['Account role is user', 'remove this mismatched membership', 'Member Org', 'Expertise', 'u-m2', 'Remove u-m2']) assert.ok(html.includes(value))
  assert.match(html, /<ul/); assert.match(html, /<li/); assert.match(html, /aria-hidden="true"/)
})
for (const addingUserId of [null, 'u1', 'other']) for (const removingId of [null, 'm1', 'other']) test('membership preserves independent per-row command busy: ' + addingUserId + '/' + removingId, () => {
  const tree = Members(memberProps({ addingUserId, removingId }))
  assert.equal(button(tree, 'Add User u1 as entrepreneur').disabled, addingUserId === 'u1')
  assert.equal(button(tree, 'Remove Member m1').disabled, removingId === 'm1')
})
test('membership view forwards every original action and raw search without owning IO', () => {
  const events = [], props = memberProps({ onTabChange: value => events.push(value), onToggleAddPanel: () => events.push('toggle'), onMemberSearchChange: value => events.push(value), onUserSearchChange: value => events.push(value), onAdd: (...args) => events.push(args), onRemove: id => events.push(id), onRetryMembers: () => events.push('members'), onRetryUsers: () => events.push('users') }), tree = Members(props)
  for (const control of nodes(tree).filter(node => node.props['aria-pressed'] !== undefined)) control.props.onClick()
  button(tree, 'Add Entrepreneur').onClick()
  field(tree, 'Search team members').props.children[1].props.onChange({ target: { value: ' Member ' } })
  field(tree, 'Search eligible users').props.children[1].props.onChange({ target: { value: ' Candidate ' } })
  button(tree, 'Add User u1 as entrepreneur').onClick(); button(tree, 'Remove Member m1').onClick()
  button(Members({ ...props, membersState: 'unavailable' }), 'Retry members').onClick()
  button(Members({ ...props, usersState: 'unavailable' }), 'Retry eligible users').onClick()
  assert.deepEqual(events, ['entrepreneur', 'evaluator', 'toggle', ' Member ', ' Candidate ', ['u1', 'entrepreneur'], 'm1', 'members', 'users'])
})

test.afterEach(() => { for (const fixture of mounted.splice(0)) fixture.unmount() })
function notices() { const events = []; return { events, module: { toast: { success: message => events.push(['success', message]), error: message => events.push(['error', message]) } } } }
function commandFixture(t, kind, config = {}) {
  const calls = [], messages = notices()
  let sessionCalls = 0
  const supabase = { auth: { getSession: async () => {
    sessionCalls++
    if (config.sessionFailure) throw new Error('Session failed')
    return { data: { session: config.token === null ? null : { access_token: config.token ?? 'fixture-token' } } }
  } } }
  t.mock.method(global, 'fetch', async (url, options) => {
    const call = { url, options, body: options?.body && JSON.parse(options.body) }; calls.push(call)
    const custom = config.fetch?.(url, options, calls)
    if (custom !== undefined) return custom
    if (options?.method) return response({})
    if (url.startsWith('/api/cohorts?')) return response({ cohorts: config.teams ?? [team()] })
    if (url.startsWith('/api/admin/users?')) {
      const role = url.split('=').at(-1)
      return response({ users: config.users?.[role] ?? [candidate('u1-' + role, role)] })
    }
    if (url.endsWith('/members')) return response({ members: config.members ?? [member('m1', { cohort_id: url.split('/')[3] })] })
    assert.fail('Unexpected request: ' + url)
  })
  const confirmations = []
  if (kind === 'directory') {
    const previous = Object.getOwnPropertyDescriptor(global, 'confirm')
    Object.defineProperty(global, 'confirm', { configurable: true, writable: true, value: message => { confirmations.push(message); return config.confirmed ?? true } })
    t.after(() => { if (previous) Object.defineProperty(global, 'confirm', previous); else delete global.confirm })
  }
  const overrides = { '@/lib/supabase': { supabase }, sonner: messages.module, '@/hooks/use-require-role': { useRequireRole: roles => { config.roles = roles; return { authorized: config.authorized ?? true, checking: config.checking ?? false } } } }
  const fixture = hookCommandFixture(kind === 'directory' ? 'app/admin/teams/page.tsx' : 'components/teams/cohort-member-table.tsx', kind === 'directory' ? 'default' : 'CohortMemberTable', kind === 'directory' ? undefined : { cohortId: 't1' }, overrides)
  mounted.push(fixture)
  return { fixture, calls, alerts: messages.events, config, confirmations, get sessionCalls() { return sessionCalls } }
}
const directory = c => c.fixture.render().props
const roster = c => c.fixture.render().props
const validRead = async (reads, owner) => owner === 'directory' ? reads.readTeamDirectory('active', 'token') : owner === 'members' ? reads.readTeamMembers('t1', 'token') : reads.readMembershipCandidates('entrepreneur', 'token')

for (const owner of ['directory', 'members', 'candidates']) for (const failure of ['HTTP', 'network', 'JSON', 'envelope', 'row']) test('management reader rejects invalid/failing source: ' + owner + '/' + failure, async t => {
  const keys = { directory: 'cohorts', members: 'members', candidates: 'users' }
  const rows = { directory: [team('t1', { name: 4 })], members: [member('m1', { cohort_id: 'wrong' })], candidates: [candidate('u1', 'evaluator')] }
  t.mock.method(global, 'fetch', async () => {
    if (failure === 'network') throw new Error('Offline')
    if (failure === 'HTTP') return response({}, 403)
    if (failure === 'JSON') return { ok: true, json: async () => { throw new Error('Malformed JSON') } }
    return response(failure === 'envelope' ? {} : { [keys[owner]]: rows[owner] })
  })
  await assert.rejects(() => validRead(loadWebSource('lib/workspace/team-management/read.ts'), owner))
})
for (const owner of ['directory', 'members', 'candidates']) test('management reader checks token and preserves valid-empty envelope and headers: ' + owner, async t => {
  const keys = { directory: 'cohorts', members: 'members', candidates: 'users' }, urls = { directory: '/api/cohorts?status=active', members: '/api/cohorts/t1/members', candidates: '/api/admin/users?role=entrepreneur' }
  const calls = []
  t.mock.method(global, 'fetch', async (url, options) => { calls.push([url, options]); return response({ [keys[owner]]: [] }) })
  const reads = loadWebSource('lib/workspace/team-management/read.ts')
  await assert.rejects(() => owner === 'directory' ? reads.readTeamDirectory('active', '') : owner === 'members' ? reads.readTeamMembers('t1', '') : reads.readMembershipCandidates('entrepreneur', ''))
  assert.equal(calls.length, 0); assert.deepEqual(await validRead(reads, owner), [])
  assert.deepEqual(calls, [[urls[owner], { headers: { Authorization: 'Bearer token' } }]])
})
for (const [owner, row] of [
  ['directory', team('t1', { cohort_id: 4 })], ['directory', team('t1', { status: 'bad' })], ['directory', team('t1', { description: {} })],
  ['directory', team('t1', { program_type: [] })], ['directory', team('t1', { member_count: '2' })], ['directory', team('t1', { member_count: Infinity })],
  ['directory', team('t1', { admin_profile: [] })], ['directory', team('t1', { admin_profile: { user_id: 3, full_name: 'Bad' } })],
  ['members', member('m1', { cohort_member_id: null })], ['members', member('m1', { user_id: 4 })], ['members', member('m1', { role: 3 })],
  ['members', member('m1', { role_mismatch: 'true' })], ['members', member('m1', { account_role: {} })], ['members', member('m1', { profile: [] })],
  ['members', member('m1', { profile: { full_name: 4 } })], ['candidates', candidate('u1', 'entrepreneur', { user_id: null })],
  ['candidates', candidate('u1', 'entrepreneur', { full_name: {} })], ['candidates', candidate('u1', 'entrepreneur', { organization: [] })],
]) test('management reader rejects malformed display/identity data, not silently filtering: ' + owner + '/' + JSON.stringify(row), async t => {
  const keys = { directory: 'cohorts', members: 'members', candidates: 'users' }
  t.mock.method(global, 'fetch', async () => response({ [keys[owner]]: [row] }))
  await assert.rejects(() => validRead(loadWebSource('lib/workspace/team-management/read.ts'), owner))
})
test('management readers retain nullable joins, unknown program labels and legacy membership records', async t => {
  let rows = [team('t1', { admin_profile: null, program_type: 'legacy', member_count: undefined })], key = 'cohorts'
  t.mock.method(global, 'fetch', async () => response({ [key]: rows }))
  const reads = loadWebSource('lib/workspace/team-management/read.ts')
  assert.deepEqual(await reads.readTeamDirectory('all', 'token'), rows)
  rows = [member('m1', { profile: null, role: 'legacy', account_role: null })]; key = 'members'
  assert.deepEqual(await reads.readTeamMembers('t1', 'token'), rows)
  rows = [candidate('u1', 'evaluator', { full_name: null, organization: null, expertise: null })]; key = 'users'
  assert.deepEqual(await reads.readMembershipCandidates('evaluator', 'token'), rows)
})
for (const checking of [false, true]) test('team directory keeps super-admin gate with no unauthorized IO: ' + checking, async t => {
  const c = commandFixture(t, 'directory', { authorized: false, checking }), tree = await c.fixture.settle()
  assert.equal(c.calls.length, 0); assert.equal(c.sessionCalls, 0); assert.equal(tree === null, !checking); assert.deepEqual(c.config.roles, ['super_admin'])
})
test('team directory retains untrimmed case-insensitive search, filters and statistics', async t => {
  const c = commandFixture(t, 'directory', { teams: [team(), team('t2', { status: 'archived', member_count: 3, program_type: 'course', name: 'Other', description: 'Distinct', admin_profile: { user_id: 'lead2', full_name: 'Different Lead' } })] })
  await c.fixture.settle(); assert.deepEqual(directory(c).stats, { total: 2, active: 1, totalMembers: 5, types: 2 })
  for (const query of ['OTHER', 'distinct', 'different lead']) { directory(c).onSearchChange(query); assert.deepEqual(directory(c).filteredCohorts.map(row => row.cohort_id), ['t2']) }
  directory(c).onSearchChange(' Other '); assert.equal(directory(c).filteredCohorts.length, 0) // Deliberately retain the original no-trim search contract.
  for (const status of ['archived', 'all', 'active']) { directory(c).onStatusFilterChange(status); await c.fixture.settle(); assert.equal(c.calls.at(-1).url, '/api/cohorts?status=' + status) }
  assert.equal(directory(c).search, ' Other '); assert.ok(c.calls.every(call => !call.options.method))
})
for (const failure of ['session', 'missing-token', 'HTTP', 'network', 'JSON', 'envelope']) test('team directory unavailable has read-only retry preserving filters/search: ' + failure, async t => {
  let failing = true
  const config = { sessionFailure: failure === 'session', token: failure === 'missing-token' ? null : 'fixture-token', fetch: (_url, options) => {
    if (!failing || options.method) return
    if (failure === 'HTTP') return response({}, 500)
    if (failure === 'network') return Promise.reject(new Error('Offline'))
    if (failure === 'JSON') return { ok: true, json: async () => { throw new Error('Bad JSON') } }
    if (failure === 'envelope') return response({ cohorts: null })
  } }
  const c = commandFixture(t, 'directory', config); await c.fixture.settle(); assert.equal(directory(c).readState, 'unavailable')
  directory(c).onSearchChange('Keep'); config.sessionFailure = false; config.token = 'fixture-token'; failing = false
  directory(c).onRetry(); await c.fixture.settle()
  assert.equal(directory(c).readState, 'ready'); assert.equal(directory(c).search, 'Keep'); assert.equal(directory(c).statusFilter, 'active')
  assert.ok(c.calls.every(call => !call.options.method))
})
test('team directory valid empty is ready, not a read error', async t => {
  const c = commandFixture(t, 'directory', { teams: [] }); await c.fixture.settle()
  assert.equal(directory(c).readState, 'ready'); assert.equal(directory(c).stats.total, 0); assert.equal(c.alerts.length, 0)
})
for (const confirmed of [false, true]) test('archive retains native confirmation and exact soft-delete command: ' + confirmed, async t => {
  const c = commandFixture(t, 'directory', { confirmed }); await c.fixture.settle()
  const count = c.calls.length, save = directory(c).onArchive('t1', 'Team t1')
  if (confirmed) assert.equal(directory(c).archiving, 't1')
  await save; const writes = c.calls.filter(call => call.options.method)
  assert.equal(writes.length, confirmed ? 1 : 0); assert.equal(c.calls.length, count + (confirmed ? 2 : 0))
  assert.ok(c.confirmations[0].includes('Existing memberships and submissions are kept')); assert.ok(!c.confirmations[0].includes('read-only'))
  if (confirmed) { assert.deepEqual(writes[0], { url: '/api/cohorts/t1', options: { method: 'DELETE', headers: { Authorization: 'Bearer fixture-token' } }, body: undefined }); assert.deepEqual(c.alerts, [['success', '"Team t1" archived']]) }
  assert.equal(directory(c).archiving, null)
})
for (const failure of ['HTTP', 'network', 'session']) test('archive failure retains original feedback/rejection and finally unlock without retry: ' + failure, async t => {
  const c = commandFixture(t, 'directory', { fetch: (_url, options) => !options.method ? undefined : failure === 'HTTP' ? response({}, 500) : Promise.reject(new Error('Offline')) }); await c.fixture.settle()
  if (failure === 'session') c.config.sessionFailure = true
  const count = c.calls.length, save = directory(c).onArchive('t1', 'Team t1')
  if (failure === 'HTTP') await save; else await assert.rejects(() => save)
  assert.equal(directory(c).archiving, null); assert.equal(c.calls.length, count + (failure === 'session' ? 0 : 1))
  assert.deepEqual(c.alerts, failure === 'HTTP' ? [['error', 'Failed to archive team']] : [])
})
for (const failure of [false, true]) test('team status change masks old rows/counts and ignores obsolete read: ' + failure, async t => {
  const pending = deferred()
  const c = commandFixture(t, 'directory', { fetch: url => url.endsWith('status=active') ? pending.promise : undefined }); await c.fixture.settle()
  directory(c).onStatusFilterChange('archived'); assert.equal(directory(c).readState, 'loading'); await c.fixture.settle()
  if (failure) pending.reject(new Error('Old failure')); else pending.resolve(response({ cohorts: [team('obsolete')] }))
  await tick(); await c.fixture.settle(); assert.equal(directory(c).readState, 'ready'); assert.equal(directory(c).cohorts[0].cohort_id, 't1'); assert.equal(c.alerts.length, 0)
})
test('old archive completion cannot invalidate the new status read', async t => {
  const write = deferred(), read = deferred()
  const c = commandFixture(t, 'directory', { fetch: (url, options) => options.method ? write.promise : url.endsWith('status=archived') ? read.promise : undefined }); await c.fixture.settle()
  const save = directory(c).onArchive('t1', 'Team t1'); directory(c).onStatusFilterChange('archived'); await c.fixture.settle()
  write.resolve(response({})); await save; assert.equal(c.calls.filter(call => call.url.endsWith('status=active')).length, 1)
  read.resolve(response({ cohorts: [team('archived', { status: 'archived' })] })); await tick(); await c.fixture.settle()
  assert.equal(directory(c).readState, 'ready'); assert.equal(directory(c).cohorts[0].cohort_id, 'archived')
})

test('membership retains role filters, all-role existing-member exclusion and original search/reset policies', async t => {
  const c = commandFixture(t, 'members', { members: [member('m1'), member('m2', { user_id: 'eval-existing', role: 'evaluator' }), member('m3', { user_id: 'legacy', role: 'legacy' })], users: { entrepreneur: [candidate('u-m1'), candidate('new', 'entrepreneur', { full_name: 'Distinct Name', organization: 'Different Org' }), candidate('legacy')], evaluator: [candidate('eval-existing', 'evaluator'), candidate('eval-new', 'evaluator')] } })
  await c.fixture.settle(); assert.equal(c.calls.length, 3); assert.equal(c.sessionCalls, 3)
  assert.deepEqual(roster(c).tabMembers.map(row => row.cohort_member_id), ['m1']); assert.deepEqual(roster(c).eligibleUsers.map(row => row.user_id), ['new'])
  for (const query of ['DISTINCT', 'different org']) { roster(c).onUserSearchChange(query); assert.equal(roster(c).eligibleUsers.length, 1) }
  roster(c).onUserSearchChange(' Distinct '); assert.equal(roster(c).eligibleUsers.length, 0) // No-trim search remains intentional.
  roster(c).onMemberSearchChange('MEMBER M1'); assert.equal(roster(c).tabMembers.length, 1)
  roster(c).onMemberSearchChange('Member Org'); assert.equal(roster(c).tabMembers.length, 0) // Existing member search is name only.
  roster(c).onToggleAddPanel(); assert.equal(roster(c).showAddPanel, true)
  roster(c).onTabChange('evaluator')
  assert.equal(roster(c).showAddPanel, false); assert.equal(roster(c).memberSearch, ''); assert.equal(roster(c).userSearch, ' Distinct '); assert.equal(c.calls.length, 3)
  roster(c).onUserSearchChange(''); assert.deepEqual(roster(c).eligibleUsers.map(row => row.user_id), ['eval-new'])
})
for (const owner of ['members', 'entrepreneur', 'evaluator']) for (const failure of ['HTTP', 'network', 'JSON', 'envelope']) test('membership read recovery is independent and preserves panel/search: ' + owner + '/' + failure, async t => {
  const url = owner === 'members' ? '/api/cohorts/t1/members' : '/api/admin/users?role=' + owner
  let failing = true
  const c = commandFixture(t, 'members', { fetch: value => {
    if (!failing || value !== url) return
    if (failure === 'HTTP') return response({}, 500)
    if (failure === 'network') return Promise.reject(new Error('Offline'))
    if (failure === 'JSON') return { ok: true, json: async () => { throw new Error('Bad JSON') } }
    return response({})
  } }); await c.fixture.settle()
  if (owner === 'evaluator') roster(c).onTabChange('evaluator')
  roster(c).onToggleAddPanel(); roster(c).onMemberSearchChange('Members kept'); roster(c).onUserSearchChange('Users kept')
  assert.equal(owner === 'members' ? roster(c).membersState : roster(c).usersState, 'unavailable')
  if (owner === 'members') assert.equal(roster(c).usersState, 'ready'); else assert.equal(roster(c).membersState, 'ready')
  const count = c.calls.length; failing = false
  roster(c)[owner === 'members' ? 'onRetryMembers' : 'onRetryUsers'](); await c.fixture.settle()
  assert.equal(c.calls.length, count + 1); assert.equal(c.calls.at(-1).url, url)
  assert.equal(roster(c).membersState, 'ready'); assert.equal(roster(c).usersState, 'ready'); assert.equal(roster(c).showAddPanel, true)
  assert.equal(roster(c).memberSearch, 'Members kept'); assert.equal(roster(c).userSearch, 'Users kept')
  assert.ok(c.calls.every(call => !call.options.method))
})
test('a failed evaluator directory does not block entrepreneur eligibility or reload the other directory', async t => {
  const c = commandFixture(t, 'members', { fetch: url => url.endsWith('role=evaluator') ? response({}, 500) : undefined }); await c.fixture.settle()
  assert.equal(roster(c).usersState, 'ready'); assert.equal(roster(c).eligibleUsers.length, 1)
  roster(c).onTabChange('evaluator'); assert.equal(roster(c).usersState, 'unavailable'); assert.equal(c.calls.length, 3)
  roster(c).onTabChange('entrepreneur'); assert.equal(roster(c).usersState, 'ready')
})
for (const failure of ['missing-token', 'session']) test('membership missing session is unavailable rather than three successful empty reads: ' + failure, async t => {
  const c = commandFixture(t, 'members', { token: failure === 'missing-token' ? null : 'fixture-token', sessionFailure: failure === 'session' }); await c.fixture.settle()
  assert.equal(roster(c).membersState, 'unavailable'); assert.equal(roster(c).usersState, 'unavailable'); assert.equal(c.calls.length, 0)
  roster(c).onTabChange('evaluator'); assert.equal(roster(c).usersState, 'unavailable')
})
test('membership valid empty and null joined profile remain renderable', async t => {
  const c = commandFixture(t, 'members', { members: [], users: { entrepreneur: [], evaluator: [] } }); await c.fixture.settle()
  assert.equal(roster(c).membersState, 'ready'); assert.equal(roster(c).usersState, 'ready'); assert.equal(roster(c).tabMembers.length, 0); assert.equal(c.alerts.length, 0)
  c.config.members = [member('m1', { profile: null })]; roster(c).onRetryMembers(); await c.fixture.settle()
  assert.equal(roster(c).tabMembers[0].profile, null); assert.match(render(Members, roster(c)), /u-m1/)
})
for (const role of ['entrepreneur', 'evaluator']) test('membership exact POST preserves role/body/token, busy and successful roster-only refresh: ' + role, async t => {
  const c = commandFixture(t, 'members'); await c.fixture.settle(); roster(c).onTabChange(role); roster(c).onToggleAddPanel(); roster(c).onUserSearchChange('Keep')
  const save = roster(c).onAdd('chosen', role); assert.equal(roster(c).addingUserId, 'chosen'); await save
  const writes = c.calls.filter(call => call.options.method)
  assert.deepEqual(writes, [{ url: '/api/cohorts/t1/members', options: { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fixture-token' }, body: JSON.stringify({ user_id: 'chosen', role }) }, body: { user_id: 'chosen', role } }])
  assert.equal(c.calls.length, 5); assert.equal(c.calls.at(-1).url, '/api/cohorts/t1/members'); assert.equal(c.calls.filter(call => call.url.startsWith('/api/admin/users')).length, 2)
  assert.equal(roster(c).addingUserId, null); assert.equal(roster(c).showAddPanel, true); assert.equal(roster(c).userSearch, 'Keep'); assert.deepEqual(c.alerts, [['success', 'Member added']])
})
test('membership removal preserves scoped DELETE, no invented confirmation and roster refresh', async t => {
  const c = commandFixture(t, 'members'); await c.fixture.settle(); const save = roster(c).onRemove('m1')
  assert.equal(roster(c).removingId, 'm1'); await save
  assert.deepEqual(c.calls.find(call => call.options.method), { url: '/api/cohorts/t1/members/m1', options: { method: 'DELETE', headers: { Authorization: 'Bearer fixture-token' } }, body: undefined })
  assert.equal(c.calls.length, 5); assert.equal(roster(c).removingId, null); assert.deepEqual(c.alerts, [['success', 'Member removed']])
})
for (const command of ['add', 'remove']) for (const failure of ['HTTP', 'network', 'session', 'bad-error-JSON']) test('membership command retains failure policy/finally unlock with no automatic retry: ' + command + '/' + failure, async t => {
  const c = commandFixture(t, 'members', { fetch: (_url, options) => {
    if (!options.method) return
    if (failure === 'network') return Promise.reject(new Error('Offline'))
    if (failure === 'bad-error-JSON') return { ok: false, json: async () => { throw new Error('Bad JSON') } }
    return response({ error: 'Denied' }, 403)
  } }); await c.fixture.settle(); roster(c).onToggleAddPanel(); roster(c).onUserSearchChange('Keep')
  if (failure === 'session') c.config.sessionFailure = true
  const save = command === 'add' ? roster(c).onAdd('chosen', 'entrepreneur') : roster(c).onRemove('m1')
  const rejects = failure === 'network' || failure === 'session' || (failure === 'bad-error-JSON' && command === 'add')
  if (rejects) await assert.rejects(() => save); else await save
  assert.equal(c.calls.length, failure === 'session' ? 3 : 4); assert.equal(roster(c).addingUserId, null); assert.equal(roster(c).removingId, null)
  assert.equal(roster(c).showAddPanel, true); assert.equal(roster(c).userSearch, 'Keep')
  assert.deepEqual(c.alerts, rejects ? [] : [['error', command === 'add' ? 'Denied' : 'Failed to remove member']])
})
test('successful membership command followed by failed roster refresh stays unavailable, not empty', async t => {
  let failing = false
  const c = commandFixture(t, 'members', { fetch: (url, options) => {
    if (options.method) { failing = true; return response({}) }
    if (failing && url.endsWith('/members')) return response({}, 500)
  } }); await c.fixture.settle(); await roster(c).onRemove('m1')
  assert.equal(roster(c).membersState, 'unavailable'); assert.equal(roster(c).members.length, 0)
  assert.deepEqual(c.alerts, [['success', 'Member removed'], ['error', 'Failed to load members']])
})
for (const failure of [false, true]) test('membership team-ID change masks cached roster and ignores obsolete read: ' + failure, async t => {
  const pending = deferred()
  const c = commandFixture(t, 'members', { fetch: url => url === '/api/cohorts/t1/members' ? pending.promise : undefined }); await c.fixture.settle()
  c.fixture.render({ cohortId: 't2' }); assert.equal(roster(c).membersState, 'loading'); assert.equal(roster(c).members.length, 0)
  await c.fixture.settle(); assert.equal(roster(c).members[0].cohort_id, 't2'); assert.equal(c.calls.length, 4)
  if (failure) pending.reject(new Error('Obsolete')); else pending.resolve(response({ members: [member('obsolete')] }))
  await tick(); await c.fixture.settle(); assert.equal(roster(c).members[0].cohort_id, 't2'); assert.equal(c.alerts.length, 0)
})
for (const command of ['add', 'remove']) test('old membership command completion cannot invalidate another team pending read: ' + command, async t => {
  const write = deferred(), read = deferred()
  const c = commandFixture(t, 'members', { fetch: (url, options) => options.method ? write.promise : url === '/api/cohorts/t2/members' ? read.promise : undefined }); await c.fixture.settle()
  const save = command === 'add' ? roster(c).onAdd('chosen', 'entrepreneur') : roster(c).onRemove('m1')
  await c.fixture.settle({ cohortId: 't2' }); assert.equal(roster(c).membersState, 'loading')
  write.resolve(response({})); await save; assert.equal(c.calls.filter(call => call.url === '/api/cohorts/t1/members' && !call.options.method).length, 1)
  read.resolve(response({ members: [member('new', { cohort_id: 't2' })] })); await tick(); await c.fixture.settle()
  assert.equal(roster(c).membersState, 'ready'); assert.equal(roster(c).members[0].cohort_id, 't2')
})
for (const owner of ['members', 'entrepreneur', 'evaluator']) for (const failure of [false, true]) test('overlapping role/roster retry retains newest result and ignores obsolete completion: ' + owner + '/' + failure, async t => {
  const pending = deferred(), url = owner === 'members' ? '/api/cohorts/t1/members' : '/api/admin/users?role=' + owner
  let count = 0
  const c = commandFixture(t, 'members', { fetch: value => value === url && ++count === 2 ? pending.promise : undefined }); await c.fixture.settle()
  if (owner === 'evaluator') roster(c).onTabChange('evaluator')
  roster(c)[owner === 'members' ? 'onRetryMembers' : 'onRetryUsers'](); await c.fixture.settle()
  roster(c)[owner === 'members' ? 'onRetryMembers' : 'onRetryUsers'](); await c.fixture.settle()
  if (failure) pending.reject(new Error('Old failure')); else pending.resolve(response(owner === 'members' ? { members: [member('obsolete')] } : { users: [candidate('obsolete', owner)] }))
  await tick(); await c.fixture.settle()
  assert.equal(roster(c).membersState, 'ready'); assert.equal(roster(c).usersState, 'ready'); assert.equal(c.alerts.length, 0)
  assert.equal((owner === 'members' ? roster(c).members : roster(c).eligibleUsers).some(row => row.user_id === 'obsolete' || row.cohort_member_id === 'obsolete'), false)
})
for (const kind of ['directory', 'members']) for (const failure of [false, true]) test('unmounted management ignores pending read result: ' + kind + '/' + failure, async t => {
  const pending = deferred(), c = commandFixture(t, kind, { fetch: url => (kind === 'directory' || url === '/api/cohorts/t1/members') ? pending.promise : undefined })
  await c.fixture.settle(); c.fixture.unmount()
  if (failure) pending.reject(new Error('Late failure')); else pending.resolve(response(kind === 'directory' ? { cohorts: [team('obsolete')] } : { members: [member('obsolete')] }))
  await tick(); assert.equal(kind === 'directory' ? directory(c).readState : roster(c).membersState, 'loading'); assert.equal(c.alerts.length, 0)
})
for (const command of ['archive', 'add', 'remove']) test('mutation finishing after unmount does not start a fresh read: ' + command, async t => {
  const pending = deferred(), c = commandFixture(t, command === 'archive' ? 'directory' : 'members', { fetch: (_url, options) => options.method ? pending.promise : undefined })
  await c.fixture.settle()
  const save = command === 'archive' ? directory(c).onArchive('t1', 'Team t1') : command === 'add' ? roster(c).onAdd('chosen', 'entrepreneur') : roster(c).onRemove('m1')
  await tick(); const count = c.calls.length; c.fixture.unmount(); pending.resolve(response({})); await save
  assert.equal(c.calls.length, count) // Original mutation/toast/finally behavior is not cancelled.
})
for (const failure of [false, true]) test('directory auth cleanup ignores obsolete success/failure after a fresh authorization', async t => {
  const pending = deferred(); let count = 0
  const c = commandFixture(t, 'directory', { fetch: () => ++count === 1 ? pending.promise : undefined }); await c.fixture.settle()
  c.config.authorized = false; assert.equal(await c.fixture.settle(), null); c.config.authorized = true; await c.fixture.settle()
  if (failure) pending.reject(new Error('Old failure')); else pending.resolve(response({ cohorts: [team('obsolete')] }))
  await tick(); assert.equal(directory(c).readState, 'ready'); assert.equal(directory(c).cohorts[0].cohort_id, 't1'); assert.equal(c.alerts.length, 0)
})
test('management views do not own session, transport, authorization or persistence', () => {
  const root = path.resolve(import.meta.dirname, '..', 'src')
  for (const file of ['components/teams/admin/team-directory-screen.tsx', 'components/teams/admin/team-member-management-screen.tsx'])
    assert.doesNotMatch(readFileSync(path.join(root, file), 'utf8'), /supabase|fetch\(|authFetch|useEffect|useState|useRequireRole|confirm\(/)
})
test('membership pane queries and management semantic tokens compile', async () => {
  const root = path.resolve(import.meta.dirname, '..', 'src')
  const source = ['components/teams/admin/team-directory-screen.tsx', 'components/teams/admin/team-member-management-screen.tsx'].map(file => readFileSync(path.join(root, file), 'utf8')).join('\n')
  const candidates = [...source.matchAll(/[\w@:[\]().%#/,\-]+/g)].map(match => match[0])
  const compiler = await compile('@theme { --container-xl: 36rem; --color-success-surface: #dcfce7; --color-success: #14532d; --color-muted-foreground: #555555; --radius-control: 1rem; } @tailwind utilities;')
  const css = compiler.build(candidates)
  assert.match(css, /@container[^}]*36rem/); assert.match(css, /background-color: var\(--color-success-surface\)/); assert.match(css, /border-radius: var\(--radius-control\)/)
})

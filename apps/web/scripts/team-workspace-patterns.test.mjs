import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { BarChart } from 'recharts'
import ts from 'typescript'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Real React SSR for view semantics; explicit hook doubles for commands/races.
// No browser focus, concurrent React scheduling, server authorization or live I/O.
const root = fileURLToPath(new URL('../src/', import.meta.url))
const source = file => readFileSync(path.join(root, file), 'utf8')
const render = (component, props = {}) => renderToStaticMarkup(React.createElement(component, props))
const noop = () => {}
const unexpected = () => { throw new Error('Unexpected I/O') }
const response = (payload, status = 200) => new Response(JSON.stringify(payload), { status })
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const cohort = { cohort_id: 'team-1', name: 'Test team', can_manage: true, access_role: 'team_admin', member_count: 0 }
const deck = { deck_id: 'deck-1', status: 'completed', created_at: '2026-01-02', team_name: 'Sample submission', average_score: 0, scale_max: 5, evaluation_count: 0 }
const analytics = { totalReports: 0, scoreTrend: [], averageScore: null, scoreScaleMax: 5, evaluatorCount: 0, recentReports: [] }
const ui = loadWebSource('components/teams/workspace/team-workspace-ui.tsx')
const presentation = loadWebSource('lib/workspace/team-workspace/presentation.ts')
const { createTeamWorkspaceClient } = loadWebSource('lib/workspace/team-workspace/client.ts')
const { Field } = loadWebSource('components/ui/field.tsx')
const { NativeSelect } = loadWebSource('components/ui/native-select.tsx')
const { ContentState } = loadWebSource('components/layout/content-state.tsx')

for (const role of ['super_admin', 'team_admin', 'entrepreneur', 'evaluator', 'member', null]) {
  test(`team tabs use can_manage, not the role label (${role})`, () => {
    for (const canManage of [false, true]) {
      const html = render(ui.TeamDetailShell, { cohort: { ...cohort, access_role: role, can_manage: canManage }, active: 'submissions' })
      const nav = html.match(/<nav\b[^>]*aria-label="Team navigation"[^>]*>(.*?)<\/nav>/s)?.[1]
      assert.match(html, /href="\/user\/teams"/)
      // Only managers have more than one tab; everyone else sees the decks with no tab row.
      if (!canManage) { assert.equal(nav, undefined); continue }
      const links = [...nav.matchAll(/href="([^"]+)"/g)].map(match => match[1])
      // Analysis shows as a tab only while open; the Rubric study tab is for system admins (both URLs still work).
      assert.deepEqual(links, ['/leaderboard', '/submissions', '/members', '/settings', ...(role === 'super_admin' ? ['/rubric'] : [])].map(suffix => `/user/teams/team-1${suffix}`))
      const activeLink = [...nav.matchAll(/<a\b[^>]*>/g)].map(match => match[0]).find(tag => tag.includes('aria-current="page"'))
      assert.ok(activeLink.includes('href="/user/teams/team-1/submissions"'))
      assert.equal((nav.match(/aria-current="page"/g) || []).length, 1)
      assert.match(nav, />Leaderboard<\/a>.*>Decks<\/a>.*>People<\/a>.*>Setup<\/a>/s)
    }
    const analysis = render(ui.TeamDetailShell, { cohort: { ...cohort, access_role: role, can_manage: true }, active: 'analysis' })
    assert.match(analysis, /aria-current="page"[^>]*>Analysis<\/a>/)
  })
}

test('team shell owns the only h1; sections and panels use h2/h3 and preserve long copy', () => {
  const name = 'Long team '.repeat(40), description = 'Description '.repeat(60)
  const html = render(ui.TeamDetailShell, { cohort: { ...cohort, name, description }, active: 'leaderboard', children: [React.createElement(ui.SectionHeader, { key: 'section', title: 'Overview' }), React.createElement(ui.Panel, { key: 'panel', title: 'Recent submissions' }, 'Rows')] })
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.match(html, /<h2\b[^>]*>Overview<\/h2>/)
  assert.match(html, /<h3\b[^>]*>Recent submissions<\/h3>/)
  assert.ok(html.includes(name) && html.includes(description.trim()))
  assert.match(html, /trieval-width-standard/); assert.match(html, /You manage this team/)
  assert.doesNotMatch(html, /<main\b/)
})

test('manager-only and unavailable root states retain navigation/retry without extra h1s', () => {
  const html = render(ui.TeamManagerOnly, { cohort: { ...cohort, can_manage: false } })
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.match(html, /data-state="forbidden"/)
  assert.doesNotMatch(html, /href="\/user\/teams\/team-1\/(analysis|members|settings)"/)
  const unavailable = render(ui.TeamNotFound, { message: 'Denied', onRetry: noop })
  assert.ok(unavailable.includes('Denied') && unavailable.includes('Try again'))
  assert.match(unavailable, /href="\/user\/teams"/)
})

test('team cards distinguish unknown member counts from known zero and keep a single link', () => {
  const { TeamRowCard } = loadWebSource('components/teams/workspace/team-row-card.tsx')
  for (const [count, text] of [[undefined, '— members'], [0, '0 members'], [1, '1 member']]) {
    const html = render(TeamRowCard, { cohort: { ...cohort, member_count: count } })
    assert.ok(html.includes(text))
    assert.equal((html.match(/<a\b/g) || []).length, 1)
    assert.match(html, /aria-label="Open team Test team"/)
    assert.doesNotMatch(html, /<button\b/)
  }
})

test('submission rows share destinations and preserve raw score/date and compact status', () => {
  const { TeamSubmissionRow } = loadWebSource('components/teams/workspace/team-submission-row.tsx')
  const html = render(TeamSubmissionRow, { cohortId: 'team-1', submission: deck })
  assert.match(html, /href="\/user\/teams\/team-1\/submissions\/deck-1"/)
  assert.match(html, />0\.0<\/span>/)
  assert.match(html, /<time[^>]*dateTime="2026-01-02"[^>]*>Jan 2<\/time>/)
  assert.equal((html.match(/<a\b/g) || []).length, 1)
  assert.doesNotMatch(html, /<button\b/)
  const unknown = render(TeamSubmissionRow, { cohortId: 'team-1', submission: { ...deck, average_score: null, evaluation_count: undefined } })
  assert.ok(unknown.includes('Report ready'))
  assert.match(unknown, /<time[^>]*>Jan 2<\/time>/)
  const compact = render(TeamSubmissionRow, { cohortId: 'team-1', submission: deck, compact: true })
  assert.match(compact, /<h4\b/)
  assert.ok(compact.includes('Report ready'))
  assert.doesNotMatch(compact, /<dl\b/)
})

test('presentation preserves legacy score/percent/material/name/mode/status rules without normalization', () => {
  assert.equal(presentation.formatScore(null), '-')
  assert.equal(presentation.formatScore(NaN), '-')
  assert.equal(presentation.formatScore(0), '0.0')
  assert.equal(presentation.formatScore(4.567, 2), '4.57')
  assert.equal(presentation.formatPercent(0.5), '1%')
  assert.equal(presentation.formatPercent(null), '-')
  assert.equal(presentation.formatDate(null), '-')
  assert.equal(presentation.formatDate('2026-01-02'), new Date('2026-01-02').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }))
  assert.equal(presentation.deckTeamName({ ...deck, team_name: null, teams: [{ team_name: 'Joined' }, { team_name: 'Ignored' }] }), 'Joined')
  assert.equal(presentation.deckTeamName({ ...deck, team_name: null }), 'Untitled submission')
  for (const [type, sourceType, label] of [['video', 'external_url', 'Video URL'], ['video', 'upload', 'Video'], ['image', 'upload', 'Image'], [null, null, 'PDF']]) assert.equal(presentation.deckMaterialLabel({ ...deck, content_type: type, source_type: sourceType }), label)
  assert.equal(presentation.reviewModeLabel('hybrid'), 'AI + Human')
  assert.equal(presentation.reviewModeLabel(undefined), 'AI')
  for (const [status, label, tone] of [['uploaded', 'Uploaded', 'neutral'], ['assigned', 'Assigned', 'warn'], ['evaluating', 'Evaluating', 'warn'], ['completed', 'Report ready', 'good'], ['failed', 'Failed', 'bad'], ['new-status', 'new-status', 'neutral']]) {
    assert.equal(presentation.submissionStatusLabel(status), label)
    assert.equal(presentation.submissionStatusTone(status), tone)
  }
  assert.equal(presentation.roleLabel('entrepreneur'), 'Submitter')
  assert.equal(presentation.roleLabel('evaluator'), 'Judge'); assert.equal(presentation.roleLabel('team_admin'), 'Manager'); assert.equal(presentation.roleLabel('other'), 'other')
  assert.equal(presentation.pitchVideoStatus({ ...deck, content_type: 'video', source_type: 'external_url' }), 'submitted')
  assert.equal(presentation.pitchVideoStatus({ ...deck, content_type: 'video', source_type: 'upload' }), 'missing')
})

test('Field connects label, required input, hint and error using unique real React IDs', () => {
  const html = render(React.Fragment, { children: ['One', 'Two'].map(label => React.createElement(Field, { key: label, label, required: true, hint: 'Help', error: 'Invalid' }, control => React.createElement('input', control))) })
  const inputs = [...html.matchAll(/<input\b[^>]*\bid="([^"]+)"[^>]*>/g)]
  assert.equal(inputs.length, 2)
  assert.equal(new Set(inputs.map(match => match[1])).size, 2)
  for (const [tag, id] of inputs) {
    assert.ok(html.includes(`for="${id}"`))
    assert.ok(tag.includes(`aria-describedby="${id}-hint ${id}-error"`))
    assert.ok(tag.includes('aria-invalid="true"') && tag.includes('required=""'))
    assert.ok(html.includes(`id="${id}-hint"`) && html.includes(`id="${id}-error"`))
  }
  const select = render(Field, { id: 'role', label: 'Role', children: control => React.createElement(NativeSelect, { ...control, defaultValue: 'evaluator' }, React.createElement('option', { value: 'evaluator' }, 'Evaluator')) })
  assert.match(select, /for="role"/)
  assert.match(select, /<select[^>]*id="role"/)
  assert.doesNotMatch(select, /\saria-invalid=|\saria-describedby=|role="combobox"/)
  assert.doesNotMatch(source('components/ui/native-select.tsx'), /radix|Portal/)
})

for (const kind of ['empty', 'no-matches', 'unavailable', 'error', 'forbidden', 'loading']) {
  test(`interior ${kind} state has explicit semantics and no page landmark`, () => {
    const html = render(ContentState, { kind, title: 'Section', description: 'Evidence', level: 2 })
    assert.match(html, new RegExp(`data-state="${kind}"`))
    assert.match(html, /<h2\b/)
    assert.doesNotMatch(html, /<h1\b|<main\b/)
    assert.equal((html.match(/role="alert"/g) || []).length, ['unavailable', 'error'].includes(kind) ? 1 : 0)
    assert.equal((html.match(/role="status"/g) || []).length, kind === 'loading' ? 1 : 0)
  })
}

test('loading skeleton shares the named page width and keeps decorative geometry hidden', () => {
  const { PageLoadingSkeleton } = loadWebSource('components/layout/page-loading-skeleton.tsx')
  const html = render(PageLoadingSkeleton, { label: 'Loading team', width: 'reading', children: 'Placeholder' })
  assert.match(html, /trieval-width-reading/)
  assert.match(html, /<header aria-hidden="true"/); assert.doesNotMatch(html, /trieval-page-header/)
  assert.equal((html.match(/role="status"/g) || []).length, 1)
  const legacy = render(PageLoadingSkeleton, { label: 'Legacy', maxWidthClassName: 'max-w-xl', children: 'Placeholder' })
  assert.match(legacy, /max-w-xl/)
})

test('creation dialog has unique naming/description IDs, associated fields and inline failure', () => {
  const { CreateTeamDialog } = loadWebSource('components/teams/workspace/create-team-dialog.tsx')
  const props = { name: 'Team', description: '', busy: false, error: 'Save failed', onNameChange: noop, onDescriptionChange: noop, onSubmit: noop, onClose: noop }
  const html = render(React.Fragment, { children: [1, 2].map(key => React.createElement(CreateTeamDialog, { ...props, key })) })
  const titles = [...html.matchAll(/<h2 id="([^"]+)"/g)].map(match => match[1])
  assert.equal(new Set(titles).size, 2)
  for (const id of titles) assert.ok(html.includes(`aria-labelledby="${id}"`))
  assert.match(html, /aria-describedby=/)
  assert.match(html, /data-state="error" role="alert"/)
  assert.ok(html.includes('Save failed'))
  assert.doesNotMatch(html, /<dialog[^>]*\bopen=/)
})

test('busy/blank creation policy disables dismissal, edits and submit without implying mutation cancellation', () => {
  let nextId = 0
  const { CreateTeamDialog } = loadWebSource('components/teams/workspace/create-team-dialog.tsx', { react: { ...React, useId: () => `id-${nextId++}`, useRef: value => ({ current: value }) } })
  const props = { name: 'Team', description: '', busy: true, error: null, onNameChange: noop, onDescriptionChange: noop, onSubmit: noop, onClose: noop }
  const busy = CreateTeamDialog(props)
  assert.equal(busy.props.dismissible, false)
  assert.equal(busy.props.closeOnBackdrop, true)
  assert.ok(busy.props.initialFocus)
  assert.equal(nodes(busy).find(node => node.type === 'fieldset').props.disabled, true)
  assert.ok(nodes(busy).filter(node => node.type?.name === 'Button').every(node => node.props.disabled))
  const blank = CreateTeamDialog({ ...props, name: '   ', busy: false })
  assert.equal(blank.props.dismissible, true)
  assert.equal(nodes(blank).find(node => node.props.type === 'submit').props.disabled, true)
})

const wires = [
  ['readCohort', '/api/cohorts/team-1', { cohort }, cohort],
  ['readAnalytics', '/api/admin/analytics?cohort_id=team-1', analytics, analytics],
  ['readSubmissions', '/api/decks?cohort_id=team-1', { data: [deck] }, [deck]],
  ['readLeaderboard', '/api/cohorts/team-1/leaderboard', { leaderboard: { rows: [], notRanked: [], tracks: [] } }, { rows: [], notRanked: [], tracks: [] }],
  ['readMembers', '/api/cohorts/team-1/members', { members: [] }, []],
  ['readInvitations', '/api/cohorts/team-1/invitations', { invitations: [] }, []],
  ['readAiEvaluators', '/api/cohorts/team-1/ai-evaluators', { data: [] }, []],
]
for (const [method, url, payload, expected] of wires) {
  test(`read adapter retains ${method} URL and valid wire payload`, async () => {
    const calls = []
    const client = createTeamWorkspaceClient(async (...args) => { calls.push(args); return response(payload) })
    assert.deepEqual(await client[method]('team-1'), expected)
    assert.deepEqual(calls, [[url]])
  })
  test(`${method} rejects failed/invalid envelopes instead of treating them as successful emptiness`, async () => {
    for (const payload of [null, {}, { error: 'Malformed success' }]) await assert.rejects(createTeamWorkspaceClient(async () => response(payload))[method]('team-1'), /invalid response/)
    await assert.rejects(createTeamWorkspaceClient(async () => response({ error: 'Denied' }, 403))[method]('team-1'), /Denied/)
    await assert.rejects(createTeamWorkspaceClient(async () => new Response('Not JSON', { status: 500 }))[method]('team-1'), /Failed to load/)
    await assert.rejects(createTeamWorkspaceClient(async () => { throw new Error('Offline') })[method]('team-1'), /Offline/)
  })
}
test('submission adapter also accepts the existing bare-array response', async () => {
  assert.deepEqual(await createTeamWorkspaceClient(async () => response([deck])).readSubmissions('team-1'), [deck])
  assert.deepEqual(await createTeamWorkspaceClient(async () => response([])).readSubmissions('team-1'), [])
})

function workspaceFixture(overrides = {}, id = 'team-1') {
  const calls = []
  const client = Object.fromEntries(wires.map(([method, , , value]) => [method, async cohortId => { calls.push([method, cohortId]); return overrides[method] ? overrides[method](cohortId) : value }]))
  const fixture = hookCommandFixture('lib/workspace/team-workspace/use-team-workspace.ts', 'useTeamWorkspaceState', { cohortId: id, client }, { './browser-client': { teamWorkspaceClient: client } })
  return { ...fixture, calls }
}

test('workspace automatically reads only team access; lazy resources start unknown and cache successful zero/empty', async t => {
  const fixture = workspaceFixture(); t.after(() => fixture.unmount())
  let state = await fixture.settle()
  assert.deepEqual(fixture.calls, [['readCohort', 'team-1']])
  assert.equal(state.cohortLoading, false)
  assert.equal(state.submissionsReady, false)
  assert.equal(state.analyticsReady, false)
  await state.loadSubmissions()
  await state.loadAnalytics()
  state = await fixture.settle()
  assert.equal(state.submissionsReady, true)
  assert.equal(state.analyticsReady, true)
  assert.equal(state.analytics.totalReports, 0)
  await state.loadSubmissions(); await state.loadAnalytics(); await state.loadCohort()
  assert.equal(fixture.calls.length, 3)
})

test('identical pending loads deduplicate; forced overlaps accept only the latest payload', async t => {
  const first = deferred(), second = deferred(); let count = 0
  const fixture = workspaceFixture({ readSubmissions: () => ++count === 1 ? first.promise : second.promise }); t.after(() => fixture.unmount())
  const state = await fixture.settle()
  const a = state.loadSubmissions(), b = state.loadSubmissions()
  assert.equal(a, b)
  const latest = state.loadSubmissions(true)
  second.resolve([{ ...deck, deck_id: 'latest' }]); await latest
  first.resolve([{ ...deck, deck_id: 'old' }]); await a
  assert.equal(fixture.render().submissions[0].deck_id, 'latest')
  assert.equal(count, 2)
  assert.equal(fixture.render().submissionsLoading, false)
})

test('settled failure is not an automatic retry loop; explicit retry repairs it and refresh failure retains labeled stale data', async t => {
  let fail = true
  const fixture = workspaceFixture({ readSubmissions: async () => { if (fail) throw new Error('Offline'); return [deck] } }); t.after(() => fixture.unmount())
  let state = await fixture.settle(); await state.loadSubmissions(); state = await fixture.settle()
  assert.equal(state.submissionsError, 'Offline')
  assert.equal(state.submissionsReady, false)
  await state.loadSubmissions()
  assert.equal(fixture.calls.filter(([method]) => method === 'readSubmissions').length, 1)
  fail = false; await state.loadSubmissions(true); state = fixture.render()
  assert.equal(state.submissionsError, null)
  assert.equal(state.submissionsReady, true)
  fail = true; await state.loadSubmissions(true); state = fixture.render()
  assert.equal(state.submissionsError, 'Offline')
  assert.deepEqual(state.submissions, [deck])
})

test('an older rejected request cannot overwrite a later successful forced refresh', async t => {
  const old = deferred(); let count = 0
  const fixture = workspaceFixture({ readSubmissions: async () => ++count === 1 ? old.promise : [deck] }); t.after(() => fixture.unmount())
  const state = await fixture.settle()
  const pending = state.loadSubmissions()
  await state.loadSubmissions(true)
  old.reject(new Error('Old failure')); await pending
  assert.deepEqual(fixture.render().submissions, [deck])
  assert.equal(fixture.render().submissionsError, null)
})

test('failed access refresh clears prior team capability instead of retaining stale authority', async t => {
  let fail = false
  const fixture = workspaceFixture({ readCohort: async () => { if (fail) throw new Error('Revoked'); return cohort } }); t.after(() => fixture.unmount())
  const state = await fixture.settle(); assert.equal(state.cohort.can_manage, true)
  fail = true; await state.loadCohort(true)
  assert.equal(fixture.render().cohort, null)
  assert.equal(fixture.render().cohortError, 'Revoked')
  assert.equal(fixture.render().cohortLoading, false)
})

for (const failed of ['readMembers', 'readInvitations']) {
  test(`parallel people reads preserve the other successful response when ${failed} rejects`, async t => {
    const fixture = workspaceFixture({ [failed]: async () => { throw new Error('Denied') } }); t.after(() => fixture.unmount())
    let state = await fixture.settle(); await state.loadMembers(); state = fixture.render()
    assert.equal(state.membersError, failed === 'readMembers' ? 'Denied' : null)
    assert.equal(state.invitationsError, failed === 'readInvitations' ? 'Denied' : null)
    assert.equal(state.membersReady, failed !== 'readMembers')
    assert.equal(state.invitationsReady, failed !== 'readInvitations')
    assert.equal(state.membersLoading, false)
    assert.deepEqual(fixture.calls.slice(1), [['readMembers', 'team-1'], ['readInvitations', 'team-1']])
  })
}

test('unmounted read completions cannot replace state; keyed team instances have independent caches', async () => {
  const pending = deferred()
  const first = workspaceFixture({ readSubmissions: () => pending.promise })
  const state = await first.settle(); const request = state.loadSubmissions(); first.unmount()
  pending.resolve([deck]); await request
  assert.equal(first.render().submissionsReady, false)
  assert.deepEqual(first.render().submissions, [])
  const second = workspaceFixture({}, 'team-2')
  try { const next = await second.settle(); assert.equal(next.submissionsReady, false); assert.deepEqual(second.calls, [['readCohort', 'team-2']]) } finally { second.unmount() }
  assert.match(source('app/user/teams/[id]/layout.tsx'), /<TeamWorkspaceProvider key=\{id\} cohortId=\{id\}/)
})

test('compatibility cohort setter merges settings and can clear a settled team without endless loading; AI reads remain lazy', async t => {
  const fixture = workspaceFixture(); t.after(() => fixture.unmount())
  let state = await fixture.settle()
  state.setCohort(current => ({ ...current, name: 'Updated' }))
  assert.equal(fixture.render().cohort.can_manage, true)
  assert.equal(fixture.render().cohort.name, 'Updated')
  state.setCohort(null)
  assert.equal(fixture.render().cohortLoading, false)
  await state.loadAiEvaluators()
  state = fixture.render()
  assert.deepEqual(state.aiEvaluators, [])
  assert.equal(state.aiEvaluatorsError, null)
})

// Walk returned command elements, not rendered DOM; expand only Field's documented
// render prop to invoke the actual route's event handlers with native-control props.
function nodes(tree) {
  if (!tree || typeof tree !== 'object') return []
  if (Array.isArray(tree)) return tree.flatMap(nodes)
  if (!tree.props) return []
  return [tree, ...nodes(tree.props.children), ...nodes(tree.props.actions), ...nodes(tree.props.action)]
}
function changeField(tree, label, value) {
  const field = nodes(tree).find(node => node.type?.name === 'Field' && node.props.label === label)
  assert.ok(field, `Missing field ${label}`)
  const control = field.props.children({ id: 'fixture-control' })
  nodes(control).find(node => typeof node.props.onChange === 'function').props.onChange({ target: { value } })
}

const context = changes => ({
  cohort, cohortId: cohort.cohort_id, cohortLoading: false, cohortError: null,
  analytics, analyticsLoading: false, analyticsError: null, analyticsReady: true,
  submissions: [], submissionsLoading: false, submissionsError: null, submissionsReady: true,
  members: [], invitations: [], membersLoading: false, membersError: null, invitationsError: null, membersReady: true, invitationsReady: true,
  loadCohort: noop, loadAnalytics: noop, loadSubmissions: noop, loadMembers: noop, setCohort: noop,
  ...changes,
})
function pageOverrides(value) {
  return {
    './_components/team-workspace-provider': { useTeamWorkspace: () => value },
    '../_components/team-workspace-provider': { useTeamWorkspace: () => value },
    '@/lib/api-client': { authFetch: unexpected },
    '@/components/teams/settings/team-setup-screen': { TeamSetupPanel: props => React.createElement('div', { 'data-setup-team': props.cohort.cohort_id }, props.cohort.name) },
    '@/lib/workspace/team-workspace/browser-client': { teamWorkspaceClient: { readMembers: unexpected } },
    'next/navigation': { useRouter: () => ({ replace: noop, push: noop }), usePathname: () => '/user/teams/team-1', useSearchParams: () => new URLSearchParams() },
  }
}
function pageHtml(suffix, changes = {}) {
  return render(loadWebSource(`app/user/teams/[id]/${suffix}page.tsx`, pageOverrides(context(changes))).default)
}
for (const [suffix, title] of [['submissions/', 'Decks'], ['analysis/', 'Analysis'], ['members/', 'People'], ['settings/', 'Setup']]) {
  test(`${title} page adopts one team heading, selected tab and common loading/root failure states`, () => {
    const html = pageHtml(suffix)
    assert.equal((html.match(/<h1\b/g) || []).length, 1)
    assert.match(html, new RegExp(`aria-current="page"[^>]*>${title}</a>`))
    assert.match(html, /trieval-width-standard/)
    assert.match(pageHtml(suffix, { cohortLoading: true }), /role="status"/)
    const failed = pageHtml(suffix, { cohort: null, cohortError: 'Access unavailable' })
    assert.ok(failed.includes('Access unavailable') && failed.includes('Try again'))
    assert.doesNotMatch(failed, /aria-label="Team navigation"/)
  })
}
for (const canManage of [true, false]) test(`a team opens on its leaderboard for managers and on its decks for everyone else: ${canManage}`, async t => {
  const replaced = [], router = { replace: href => replaced.push(href) }, value = context({ cohort: { ...cohort, can_manage: canManage } })
  const fixture = hookCommandFixture('app/user/teams/[id]/page.tsx', 'default', {}, { ...pageOverrides(value), 'next/navigation': { useRouter: () => router } })
  t.after(() => fixture.unmount())
  await fixture.settle()
  assert.deepEqual(replaced, [`/user/teams/team-1/${canManage ? 'leaderboard' : 'submissions'}`])
  assert.match(pageHtml(''), /role="status"/)
  const failed = pageHtml('', { cohort: null, cohortError: 'Access unavailable' })
  assert.ok(failed.includes('Access unavailable') && failed.includes('Try again'))
})
for (const suffix of ['analysis/', 'members/', 'settings/']) {
  test(`${suffix} keeps manager-only content gated by can_manage`, () => {
    const html = pageHtml(suffix, { cohort: { ...cohort, can_manage: false, access_role: 'super_admin' } })
    assert.match(html, /data-state="forbidden"/)
    assert.doesNotMatch(html, /Export|Send invites|data-setup-team/)
  })
}
test('decks page renders unknown, failed, true-empty and stale reads distinctly', () => {
  const unknown = pageHtml('submissions/', { submissionsReady: false })
  assert.match(unknown, /aria-label="Loading decks"/)
  assert.doesNotMatch(unknown, /No decks yet|Showing \d/)
  const failed = pageHtml('submissions/', { submissionsReady: false, submissionsError: 'Offline' })
  assert.ok(failed.includes('Offline') && failed.includes('Try again'))
  assert.doesNotMatch(failed, /No decks yet|Showing \d/)
  assert.ok(pageHtml('submissions/').includes('No decks yet'))
  const stale = pageHtml('submissions/', { submissions: [deck], submissionsError: 'Offline' })
  assert.ok(stale.includes('may be out of date') && stale.includes('Sample submission'))
  assert.match(pageHtml('submissions/', { submissions: [deck], submissionsLoading: true }), /aria-label="Refreshing decks"/)
  const listed = pageHtml('submissions/', { submissions: [deck, { ...deck, deck_id: 'deck-2', team_name: 'Failed deck', status: 'failed', average_score: null }] })
  assert.match(listed, /<caption[^>]*>Decks in this team<\/caption>/); assert.match(listed, />Failed</); assert.match(listed, /Showing 2 of 2/)
  assert.ok(listed.includes('href="/user/teams/team-1/submissions/deck-2"'))
})
test('analysis failure never manufactures zero metrics; valid empty analytics and trend-table values remain visible', t => {
  const failed = pageHtml('analysis/', { analytics: null, analyticsReady: false, analyticsError: 'Offline' })
  assert.ok(failed.includes('Offline'))
  assert.doesNotMatch(failed, /Average score|No completed reports|Score spread/)
  const unknown = pageHtml('analysis/', { analytics: null, analyticsReady: false })
  assert.ok(unknown.includes('Loading analysis'))
  assert.doesNotMatch(unknown, /No completed reports/)
  assert.ok(pageHtml('analysis/').includes('No completed reports yet'))
  const populated = pageHtml('analysis/', { analytics: { ...analytics, scoreTrend: [{ date: '2026-01-02', avgScore: 0, reports: 2 }, { date: '2026-01-03', avgScore: null, reports: 0 }] } })
  assert.match(populated, /<details\b/)
  assert.match(populated, /<summary[^>]*aria-label="View score trend data"[^>]*>View data/)
  assert.match(populated, /<caption[^>]*>Daily score trend, scale \/ 5<\/caption>/)
  assert.match(populated, /<th scope="row"[^>]*>2026-01-02<\/th><td[^>]*>0\.0<\/td><td[^>]*>2<\/td>/)
  assert.match(populated, /2026-01-03<\/th><td[^>]*>-<\/td><td[^>]*>0<\/td>/)
  assert.match(source('components/teams/workspace/team-score-trend-plot.tsx'), /<BarChart accessibilityLayer=\{false\}/)
  // Recharts omits the actual plot during SSR. Inspect the real route's chart
  // props and static table; do not infer generated SVG/focus behavior from SSR.
  const fixture = hookCommandFixture('app/user/teams/[id]/analysis/page.tsx', 'default', {}, pageOverrides(context({ analytics: { ...analytics, scoreTrend: [{ date: '2026-01-02', avgScore: 0, reports: 2 }] } })))
  t.after(() => fixture.unmount())
  const deferred = nodes(fixture.render()).find(node => node.type?.name === 'DeferredChart')
  assert.ok(deferred)
  const { TeamScoreTrendPlot } = loadWebSource('components/teams/workspace/team-score-trend-plot.tsx')
  const chart = nodes(TeamScoreTrendPlot(deferred.props.chartProps)).find(node => node.type === BarChart)
  assert.ok(chart)
  assert.equal(chart.props.accessibilityLayer, false)
  assert.deepEqual(chart.props.data, [{ date: '2026-01-02', avgScore: 0, reports: 2 }])
})
test('people reads surface partial failures independently and invitation fields remain visibly labeled', () => {
  const html = pageHtml('members/', { membersReady: false, membersError: 'Roster denied', invitationsReady: true })
  assert.ok(html.includes('Roster denied') && html.includes('No one is waiting to join'))
  assert.doesNotMatch(html, /No members yet/)
  const opposite = pageHtml('members/', { invitationsReady: false, invitationsError: 'Invites denied' })
  assert.ok(opposite.includes('No members yet') && opposite.includes('Invites denied'))
  assert.doesNotMatch(opposite, /No one is waiting to join/)
  for (const label of ['Invite by email', 'Role here']) assert.ok(html.includes(label))
  const role = html.match(/<select\b.*?<\/select>/s)[0]
  assert.match(role, /value="entrepreneur"/)
  assert.match(role, /value="evaluator"/)
  assert.doesNotMatch(role, /team_admin/)
})
test('setup renders the one-panel team setup for the open team', () => {
  assert.match(pageHtml('settings/'), /data-setup-team="team-1"/)
})

const event = () => ({ preventDefault: noop })
function memberCommand(request, changes = {}) {
  const calls = [], notices = []
  const value = context({ loadMembers: async force => calls.push(['reload', force]), ...changes })
  const fixture = hookCommandFixture('app/user/teams/[id]/members/page.tsx', 'default', {}, {
    ...pageOverrides(value),
    '@/lib/api-client': { authFetch: async (url, init) => { calls.push([url, init]); return request(url, init) } },
    sonner: { toast: { success: message => notices.push(['success', message]), error: message => notices.push(['error', message]) } },
  })
  return { ...fixture, calls, notices }
}
test('invitation command preserves deduplication, payload roles, partial-result accounting and forced refresh', async t => {
  const fixture = memberCommand(async () => response({ results: [{ status: 'sent' }, { status: 'role_mismatch' }] })); t.after(() => fixture.unmount())
  let tree = fixture.render()
  changeField(tree, 'Invite by email', ' PERSON@EXAMPLE.COM; person@example.com, second@example.com ')
  changeField(tree, 'Role here', 'entrepreneur')
  tree = fixture.render()
  await nodes(tree).find(node => node.type === 'form').props.onSubmit(event())
  const [url, init] = fixture.calls[0]
  assert.equal(url, '/api/cohorts/team-1/invitations')
  assert.equal(init.method, 'POST')
  assert.deepEqual(JSON.parse(init.body), { emails: ['person@example.com', 'second@example.com'], role: 'entrepreneur' })
  assert.deepEqual(fixture.calls[1], ['reload', true])
  assert.deepEqual(fixture.notices, [['success', '1 invitation processed'], ['error', '1 invitation need attention']])
  const field = nodes(fixture.render()).find(node => node.props.label === 'Invite by email')
  assert.equal(field.props.children({ id: 'fixture' }).props.value, '')
})
test('failed invitation preserves entered values, records inline error, and never refreshes as success', async t => {
  const fixture = memberCommand(async () => response({ error: 'Denied' }, 403)); t.after(() => fixture.unmount())
  changeField(fixture.render(), 'Invite by email', 'person@example.com')
  await nodes(fixture.render()).find(node => node.type === 'form').props.onSubmit(event())
  const tree = fixture.render()
  assert.ok(nodes(tree).some(node => node.props.role === 'alert' && node.props.children === 'Denied'))
  assert.equal(nodes(tree).find(node => node.props.label === 'Invite by email').props.children({ id: 'fixture' }).props.value, 'person@example.com')
  assert.equal(fixture.calls.length, 1)
})
test('a non-manager people command does not initiate protected roster reads', async t => {
  const fixture = memberCommand(unexpected, { cohort: { ...cohort, can_manage: false } }); t.after(() => fixture.unmount())
  await fixture.settle()
  assert.deepEqual(fixture.calls, [])
})
test('member search (shown once the roster is long) matches name, email, organization and role, and tells no-match from empty', t => {
  const person = (id, changes = {}) => ({ member_id: id, role: 'evaluator', joined_at: '2026-01-02', profiles: { full_name: 'Person ' + id, email: id + '@roster.test', organization: 'Roster' }, ...changes })
  const members = [person('alex', { role: 'entrepreneur', profiles: { full_name: 'Alex', email: 'alex@example.com', organization: 'Example organization' } }), ...['a', 'b', 'c', 'd', 'e', 'f'].map(id => person(id))]
  const fixture = memberCommand(unexpected, { members }); t.after(() => fixture.unmount())
  const search = () => nodes(fixture.render()).find(node => node.type?.name === 'SearchBox')
  const text = () => nodes(fixture.render()).filter(node => node.type === 'p').map(node => node.props.children).join(' ')
  for (const query of ['ALEX', 'example.com', 'organization', 'entrepreneur']) {
    search().props.onChange(query)
    assert.ok(nodes(fixture.render()).some(node => node.type === 'table')); assert.doesNotMatch(text(), /No members/)
  }
  search().props.onChange('no such person')
  assert.match(text(), /No members match this search/)
  // A short roster needs no search box.
  const short = memberCommand(unexpected, { members: members.slice(0, 2) }); t.after(() => short.unmount())
  assert.ok(!nodes(short.render()).some(node => node.type?.name === 'SearchBox'))
})
test('removing a member asks first, then deletes and reloads the roster', async t => {
  const members = [{ member_id: 'person-1', role: 'evaluator', joined_at: '2026-01-02', profiles: { full_name: 'Alex', email: 'alex@example.com' } }]
  let answer = false
  stubGlobal(t, 'window', { confirm: () => answer })
  const fixture = memberCommand(async () => response({ success: true }), { members }); t.after(() => fixture.unmount())
  const remove = () => nodes(fixture.render()).find(node => node.type?.name === 'Button' && node.props.children === 'Remove')
  await remove().props.onClick(); assert.deepEqual(fixture.calls, [])
  answer = true
  remove().props.onClick(); await new Promise(resolve => setImmediate(resolve))
  assert.equal(fixture.calls[0][0], '/api/cohorts/team-1/members/person-1'); assert.equal(fixture.calls[0][1].method, 'DELETE')
  assert.deepEqual(fixture.calls[1], ['reload', true]); assert.deepEqual(fixture.notices, [['success', 'Alex removed']])
})

function userCreationCommand(request) {
  const calls = [], notices = [], pushes = [], router = { replace: noop, push: href => pushes.push(href) }
  const auth = { loading: false, user: { id: 'user-1' } }
  const fixture = hookCommandFixture('app/user/teams/new/page.tsx', 'default', {}, {
    '@/components/layout/auth-provider': { useAuth: () => auth },
    'next/navigation': { useRouter: () => router },
    '@/lib/api-client': { authFetch: async (url, init) => { calls.push([url, init]); return request(url, init) } },
    sonner: { toast: { success: message => notices.push(message), error: message => notices.push(message) } },
  })
  return { ...fixture, calls, notices, pushes }
}
const submitNewTeam = fixture => nodes(fixture.render()).find(node => node.type === 'form').props.onSubmit(event())
test('new team sends a trimmed name, the chosen scoring and an end-of-day closing date, then opens its Setup', async t => {
  const fixture = userCreationCommand(async () => response({ cohort })); t.after(() => fixture.unmount())
  changeField(fixture.render(), 'Team name', ' New team '); changeField(fixture.render(), 'Closes', '2027-01-16')
  nodes(fixture.render()).find(node => node.type?.name === 'ModeSwitch').props.onChange('hybrid')
  await submitNewTeam(fixture)
  const [url, init] = fixture.calls[0]
  assert.equal(url, '/api/cohorts'); assert.equal(init.method, 'POST')
  assert.deepEqual(JSON.parse(init.body), { name: 'New team', program_type: 'other', evaluation_mode_policy: 'locked', locked_evaluation_mode: 'hybrid', submission_closes_at: new Date('2027-01-16T23:59:00').toISOString() })
  assert.deepEqual(fixture.pushes, ['/user/teams/team-1/settings']); assert.deepEqual(fixture.notices, ['Team created'])
})
test('new team failure keeps the name and shows the error; a blank name makes no request', async t => {
  const fixture = userCreationCommand(async () => response({ error: 'Denied' }, 403)); t.after(() => fixture.unmount())
  await submitNewTeam(fixture)
  assert.equal(fixture.calls.length, 0)
  changeField(fixture.render(), 'Team name', ' Team ')
  await submitNewTeam(fixture)
  const field = nodes(fixture.render()).find(node => node.type?.name === 'Field' && node.props.label === 'Team name')
  assert.equal(field.props.error, 'Denied'); assert.equal(field.props.children({ id: 'fixture' }).props.value, ' Team ')
  assert.deepEqual(JSON.parse(fixture.calls[0][1].body), { name: 'Team', program_type: 'other', evaluation_mode_policy: 'locked', locked_evaluation_mode: 'ai', submission_closes_at: null })
  assert.deepEqual(fixture.pushes, [])
})
test('a pending new team request is not sent twice', async t => {
  const pending = deferred()
  const fixture = userCreationCommand(() => pending.promise); t.after(() => fixture.unmount())
  changeField(fixture.render(), 'Team name', 'Team')
  const request = submitNewTeam(fixture)
  await submitNewTeam(fixture)
  assert.equal(fixture.calls.length, 1)
  pending.resolve(response({ cohort })); await request
  assert.deepEqual(fixture.pushes, ['/user/teams/team-1/settings'])
})

function stubGlobal(t, name, value) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, name)
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value })
  t.after(() => { if (previous) Object.defineProperty(globalThis, name, previous); else delete globalThis[name] })
}
function adminCreationCommand() {
  const pushes = [], notices = [], router = { push: url => pushes.push(url) }
  const fixture = hookCommandFixture('app/admin/teams/new/page.tsx', 'default', {}, {
    '@/hooks/use-require-role': { useRequireRole: roles => { assert.deepEqual(roles, ['super_admin']); return { checking: false, authorized: true } } },
    'next/navigation': { useRouter: () => router },
    '@/lib/supabase': { supabase: { auth: { getSession: async () => ({ data: { session: { access_token: 'fixture-token' } } }) } } },
    sonner: { toast: { success: message => notices.push(['success', message]), error: message => notices.push(['error', message]) } },
  })
  return { ...fixture, pushes, notices }
}
for (const configured of [false, true]) {
  test(`admin creation preserves optional program/lead, session transport and setup destination (${configured})`, async t => {
    const calls = []
    stubGlobal(t, 'fetch', async (url, init) => { calls.push([url, init]); return response(url.startsWith('/api/admin/users') ? { users: [{ user_id: 'lead-1', full_name: 'Lead' }] } : { cohort }) })
    const fixture = adminCreationCommand(); t.after(() => fixture.unmount())
    let tree = await fixture.settle()
    changeField(tree, 'Team name', ' Team ')
    if (configured) {
      changeField(tree, 'Description', ' Description ')
      changeField(tree, 'Program lead', 'lead-1')
      nodes(tree).find(node => node.key === 'competition').props.onClick()
    }
    tree = fixture.render()
    await nodes(tree).find(node => node.type === 'form').props.onSubmit(event())
    assert.equal(calls[0][0], '/api/admin/users?role=admin')
    assert.equal(calls[1][0], '/api/cohorts')
    assert.deepEqual(JSON.parse(calls[1][1].body), { name: 'Team', description: configured ? 'Description' : null, program_type: configured ? 'competition' : null, admin_user_id: configured ? 'lead-1' : null })
    assert.equal(calls[1][1].headers.Authorization, 'Bearer fixture-token')
    assert.deepEqual(fixture.pushes, ['/admin/teams/team-1?tab=setup'])
    assert.equal(nodes(fixture.render()).find(node => node.type === 'fieldset').props.disabled, false)
  })
}
test('program type retains its optional toggle-off behavior with aria-pressed', async t => {
  stubGlobal(t, 'fetch', async () => response({ users: [] }))
  const fixture = adminCreationCommand(); t.after(() => fixture.unmount())
  let tree = await fixture.settle()
  nodes(tree).find(node => node.key === 'competition').props.onClick()
  tree = fixture.render(); assert.equal(nodes(tree).find(node => node.key === 'competition').props['aria-pressed'], true)
  nodes(tree).find(node => node.key === 'competition').props.onClick()
  assert.equal(nodes(fixture.render()).find(node => node.key === 'competition').props['aria-pressed'], false)
})
test('optional lead failure has a working retry; failed create is inline and does not navigate', async t => {
  let failLeads = true
  stubGlobal(t, 'fetch', async url => url.startsWith('/api/admin/users') ? failLeads ? response({ error: 'Denied' }, 403) : response({ users: [] }) : response({ error: 'Create denied' }, 403))
  const fixture = adminCreationCommand(); t.after(() => fixture.unmount())
  let tree = await fixture.settle()
  assert.ok(nodes(tree).some(node => node.props.kind === 'unavailable'))
  failLeads = false
  nodes(tree).find(node => node.props.children === 'Retry program leads').props.onClick()
  tree = await fixture.settle()
  assert.ok(!nodes(tree).some(node => node.props.kind === 'unavailable'))
  changeField(tree, 'Team name', 'Team')
  await nodes(fixture.render()).find(node => node.type === 'form').props.onSubmit(event())
  assert.ok(nodes(fixture.render()).some(node => node.props.kind === 'error' && node.props.description === 'Create denied'))
  assert.deepEqual(fixture.pushes, [])
})
test('admin creation catches transport errors and releases busy state', async t => {
  stubGlobal(t, 'fetch', async url => { if (url.startsWith('/api/admin/users')) return response({ users: [] }); throw new Error('Offline') })
  const fixture = adminCreationCommand(); t.after(() => fixture.unmount())
  changeField(await fixture.settle(), 'Team name', 'Team')
  await nodes(fixture.render()).find(node => node.type === 'form').props.onSubmit(event())
  const tree = fixture.render()
  assert.ok(nodes(tree).some(node => node.props.kind === 'error' && node.props.description === 'Offline'))
  assert.equal(nodes(tree).find(node => node.type === 'fieldset').props.disabled, false)
  assert.deepEqual(fixture.pushes, [])
})
for (const gate of [{ checking: true, authorized: false }, { checking: false, authorized: false }]) {
  test(`admin creation cannot bypass its existing super_admin gate (${JSON.stringify(gate)})`, () => {
    const Page = loadWebSource('app/admin/teams/new/page.tsx', { '@/hooks/use-require-role': { useRequireRole: roles => { assert.deepEqual(roles, ['super_admin']); return gate } }, 'next/navigation': { useRouter: () => ({ push: unexpected }) }, '@/lib/supabase': { supabase: { auth: { getSession: unexpected } } } }).default
    const html = render(Page)
    assert.doesNotMatch(html, /<form\b/)
    assert.equal(html.length === 0, !gate.checking)
  })
}

test('CSV export retains endpoint, response bytes, filename and normal download cleanup', async t => {
  const actions = [], calls = []; let contents
  const anchor = { click: () => actions.push('click'), remove: () => actions.push('remove') }
  stubGlobal(t, 'document', { createElement: tag => { assert.equal(tag, 'a'); return anchor }, body: { appendChild: value => { assert.equal(value, anchor); actions.push('append') } } })
  const create = URL.createObjectURL, revoke = URL.revokeObjectURL
  URL.createObjectURL = blob => { contents = blob.text(); return 'blob:fixture' }
  URL.revokeObjectURL = url => { assert.equal(url, 'blob:fixture'); actions.push('revoke') }
  t.after(() => { URL.createObjectURL = create; URL.revokeObjectURL = revoke })
  const fixture = hookCommandFixture('components/teams/workspace/export-csv-button.tsx', 'ExportCsvButton', { cohortId: 'team-1' }, { '@/lib/api-client': { authFetch: async url => { calls.push(url); return new Response('score\n0\n', { headers: { 'Content-Type': 'text/csv' } }) } } }); t.after(() => fixture.unmount())
  await fixture.render().props.onClick()
  assert.deepEqual(calls, ['/api/exports/evaluations?cohort_id=team-1'])
  assert.equal(await contents, 'score\n0\n')
  assert.equal(anchor.href, 'blob:fixture')
  assert.match(anchor.download, /^team-evaluations-\d{4}-\d{2}-\d{2}\.csv$/)
  assert.deepEqual(actions, ['append', 'click', 'remove', 'revoke'])
  assert.equal(fixture.render().props.disabled, false)
})
test('CSV export error preserves the server message and releases its button', async t => {
  const notices = []
  const fixture = hookCommandFixture('components/teams/workspace/export-csv-button.tsx', 'ExportCsvButton', { cohortId: 'team-1' }, { '@/lib/api-client': { authFetch: async () => response({ error: 'Export denied' }, 403) }, sonner: { toast: { error: message => notices.push(message) } } }); t.after(() => fixture.unmount())
  await fixture.render().props.onClick()
  assert.deepEqual(notices, ['Export denied'])
  assert.equal(fixture.render().props.disabled, false)
})

test('ownership stays feature-scoped: library reads never import views; pure UI never owns provider/SDK reads', () => {
  const libDirectory = path.join(root, 'lib/workspace/team-workspace')
  for (const name of readdirSync(libDirectory).filter(name => /\.tsx?$/.test(name))) {
    const text = source(`lib/workspace/team-workspace/${name}`)
    assert.doesNotMatch(text, /from ['"]@\/(components|app)\//, name)
    assert.doesNotMatch(text, /supabase|createClient|\.from\(/, name)
  }
  for (const file of ['components/teams/workspace/team-workspace-ui.tsx', 'components/teams/workspace/team-row-card.tsx', 'components/teams/workspace/team-submission-row.tsx', 'components/teams/workspace/create-team-dialog.tsx', 'components/layout/content-state.tsx', 'components/layout/section-heading.tsx', 'components/ui/field.tsx', 'components/ui/native-select.tsx']) assert.doesNotMatch(source(file), /authFetch|supabase|\bfetch\(/, file)
  const adapter = source('app/user/teams/[id]/_components/team-detail-ui.tsx')
  assert.doesNotMatch(adapter, /function |const sections|type CohortDetail/)
  assert.doesNotMatch(source('app/user/teams/[id]/_components/team-workspace-provider.tsx'), /authFetch|\.json\(|toast/)
})
test('selected pages and cards do not nest interactive controls inside links', () => {
  const files = ['app/admin/teams/new/page.tsx', 'app/user/teams/page.tsx', 'app/user/teams/[id]/page.tsx', 'app/user/teams/[id]/submissions/page.tsx', 'app/user/teams/[id]/analysis/page.tsx', 'app/user/teams/[id]/members/page.tsx', 'components/teams/workspace/team-row-card.tsx', 'components/teams/workspace/team-submission-row.tsx']
  for (const file of files) {
    const ast = ts.createSourceFile(file, source(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
    function visit(node, insideLink = false) {
      if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
        const opening = ts.isJsxElement(node) ? node.openingElement : node
        const name = opening.tagName.getText(ast)
        assert.ok(!insideLink || !['Button', 'button', 'input', 'select', 'textarea', 'Link', 'a'].includes(name), `${file}: nested ${name}`)
        const next = insideLink || ['Link', 'a'].includes(name)
        if (ts.isJsxElement(node)) for (const child of node.children) visit(child, next)
      } else ts.forEachChild(node, child => visit(child, insideLink))
    }
    visit(ast)
  }
})

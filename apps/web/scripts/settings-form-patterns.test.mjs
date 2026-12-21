import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Real SSR and an explicit command/effect scheduler; no browser, live SDK,
// authorization/RLS, persistence atomicity or React concurrency certification.
const noop = () => {}
const root = path.resolve(import.meta.dirname, '..')
const source = file => readFileSync(path.join(root, 'src', file), 'utf8')
const response = (data, ok = true) => ({ ok, json: async () => data })
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props))
const tick = () => new Promise(resolve => setImmediate(resolve))
function deferred() {
  let resolve, reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!React.isValidElement(value)) return []
  return [value, ...['children', 'sidebar', 'actions', 'action', 'icon'].flatMap(key => nodes(value.props[key]))]
}
function nodeText(value) {
  if (value == null || typeof value === 'boolean') return ''
  if (Array.isArray(value)) return value.map(nodeText).join('')
  return React.isValidElement(value) ? nodeText(value.props.children) : String(value)
}
const find = (tree, name) => nodes(tree).find(node => node.type?.name === name)
function field(tree, label) {
  const node = nodes(tree).find(node => node.type?.name === 'Field' && node.props.label === label)
  assert.ok(node, 'Missing field: ' + label)
  return node.props.children({ id: 'fixture-field' })
}
function button(tree, label) {
  const node = nodes(tree).find(node => node.type?.name === 'Button' && nodeText(node.props.children) === label)
  assert.ok(node, 'Missing button: ' + label)
  return node.props
}
function assertLabeled(html) {
  for (const [control, id] of html.matchAll(/<(?:input|textarea|select)\b[^>]*id="([^"]+)"[^>]*>/g)) {
    assert.ok(html.includes('for="' + id + '"'), 'Unlabeled control: ' + control)
  }
  assert.doesNotMatch(html, /<(?:input|textarea|select)\b(?![^>]*\bid=")[^>]*>/)
}
const metric = (patch = {}) => ({ id: 'proof', name: 'Evidence', description: 'Visible proof', weight: 100, order: 1, min_score: 1, max_score: 10, score_step: 0.1, evidence_requirements: ['Source'], ...patch })
const judge = (patch = {}) => ({ judge_id: 'j1', name: 'Reviewer One', status: 'active', is_default_pool: true, display_order: null, ...patch })
const group = (patch = {}) => ({ group_id: 'g1', name: 'Current rubric', metrics: [metric()], is_active: true, rejection_reasons: ['No evidence'], ...patch })
const team = (patch = {}) => ({ cohort_id: 't1', name: 'Team One', evaluation_mode_policy: 'entrepreneur_choice', locked_evaluation_mode: null, ...patch })
const account = loadWebSource('components/settings/account-settings-screen.tsx').AccountSettingsScreen
const system = loadWebSource('components/settings/system-evaluation-settings-screen.tsx', {
  '@/lib/api-client': { authFetch: () => assert.fail('Static presentation performed IO') },
}).SystemEvaluationSettingsScreen
const workflow = loadWebSource('components/teams/settings/team-workflow-settings.tsx').TeamWorkflowSettings
const screen = loadWebSource('components/teams/settings/team-settings-screen.tsx').TeamSettingsScreen
const card = loadWebSource('components/settings/metric-card.tsx').MetricCard
const weights = loadWebSource('components/settings/weight-validator.tsx').WeightValidator
const prompt = loadWebSource('components/settings/prompt-editor.tsx').PromptEditor
const accountProps = (patch = {}) => ({ email: 'fixture@example.invalid', named: true, fullName: 'Name', organization: 'Organization', password: '', saving: false,
  templates: [], templatesState: 'ready', onFullNameChange: noop, onOrganizationChange: noop, onPasswordChange: noop, onSaveProfile: noop, onUpdatePassword: noop, onRetryTemplates: noop, ...patch })
const systemProps = (patch = {}) => ({ tab: 'rubric', metrics: [metric()], promptTemplate: '{{criteria_list}}', guidancePrompt: 'Evidence first', saving: false,
  rubricGroups: [group()], activeRubricGroupId: 'g1', judgePool: [judge()], reviewerEngine: 'legacy', groupsState: 'ready',
  onTabChange: noop, onMetricsChange: noop, onPromptChange: noop, onGuidanceChange: noop, onGroupsChange: noop, onActiveGroupChange: noop,
  onAddMetric: noop, onUpdateMetric: noop, onDeleteMetric: noop, onMoveMetric: noop, onJudgePoolRowChange: noop,
  onSaveRubric: noop, onSavePrompts: noop, onSaveGuidance: noop, onSaveJudgePool: noop, onReset: noop, onRetryGroups: noop, ...patch })
const workflowProps = (patch = {}) => ({ saving: false, savingProfile: false, evaluationModePolicy: 'entrepreneur_choice', lockedEvaluationMode: 'ai',
  submissionOpensAt: '', submissionClosesAt: '', profiles: [{ profile_id: 'p1', name: 'Science profile' }], selectedProfileId: 'p1', activeProfile: { name: 'Science profile' },
  setEvaluationModePolicy: noop, setLockedEvaluationMode: noop, setSubmissionOpensAt: noop, setSubmissionClosesAt: noop, setSelectedProfileId: noop,
  saveWorkflow: noop, saveTeamProfile: noop, ...patch })

for (const state of ['loading', 'unavailable', 'empty', 'populated']) test('account templates state is explicit: ' + state, () => {
  const html = render(account, accountProps({ templatesState: ['empty', 'populated'].includes(state) ? 'ready' : state,
    templates: state === 'populated' ? [{ id: 'system', name: 'Pitch deck', system: true, parts: 4, judges: 10 }, { id: 't1', name: 'Climate tech pitch', system: false, parts: 5, judges: 3 }] : [] }))
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assertLabeled(html)
  assert.equal(html.includes('You use the default Pitch deck template'), state === 'empty')
  assert.equal(html.includes('Could not load your templates.') && html.includes('Try again'), state === 'unavailable')
  assert.equal(html.includes('aria-label="Loading templates"'), state === 'loading')
  assert.equal(html.includes('Yours · 5 scoring parts · 3 judges') && html.includes('Made by Trieval · 4 scoring parts · 10 judges'), state === 'populated')
  assert.match(html, /trieval-width-standard/); assert.match(html, /href="\/user\/evaluation-profiles"/)
  // While the account itself loads, the page keeps its shape.
  assert.match(render(account, accountProps({ loading: true })), /aria-label="Loading your details"/)
})
for (const saving of [false, true]) for (const password of ['', 'new-password']) test('account shared saving/password guard: saving=' + saving + ', present=' + !!password, () => {
  const tree = account(accountProps({ saving, password }))
  assert.equal(button(tree, saving ? 'Saving' : 'Save details').disabled, saving)
  const actions = nodes(tree).filter(node => node.type?.name === 'Button')
  assert.equal(actions[1].props.disabled, saving || !password)
  const html = render(account, accountProps({ saving, password }))
  assert.match(html, /minLength="8"|minlength="8"/)
  assert.match(html, /autoComplete="new-password"|autocomplete="new-password"/)
  assert.doesNotMatch(html, /required=""/)
})
test('account view forwards raw drafts and callbacks without SDK or read policy', () => {
  const events = []
  const tree = account(accountProps({ onFullNameChange: value => events.push(value), onOrganizationChange: value => events.push(value), onPasswordChange: value => events.push(value),
    onSaveProfile: () => events.push('profile'), onUpdatePassword: () => events.push('password'), onRetryTemplates: () => events.push('retry'), templatesState: 'unavailable' }))
  for (const label of ['Name', 'Organisation', 'New password']) field(tree, label).props.onChange({ target: { value: '  Raw  ' } })
  button(tree, 'Save details').onClick(); button(tree, 'Update password').onClick(); button(tree, 'Try again').onClick()
  assert.deepEqual(events, ['  Raw  ', '  Raw  ', '  Raw  ', 'profile', 'password', 'retry'])
  assert.equal(field(tree, 'Email').props.disabled, true)
})
for (const tab of ['rubric', 'judges', 'prompts', 'guidance']) for (const saving of [false, true]) test('system ' + tab + ' has shared hierarchy, associated controls and save lock=' + saving, () => {
  const html = render(system, systemProps({ tab, saving }))
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assertLabeled(html)
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, tab === 'judges' ? 3 : tab === 'prompts' ? 2 : 1)
  assert.match(html, /aria-label="Settings sections"/)
  assert.match(html, /@4xl:grid-cols-/)
  assert.doesNotMatch(html, /#[a-f0-9]{6}|fixed inset|required=""/)
  assert.equal((html.match(/disabled=""/g) || []).length >= 2, saving || tab === 'rubric') // Metric movement edges also disable.
})
test('system judge settings forward independent pool/status flags and retain numeric conversion, including blank order', () => {
  const events = []
  const tree = system(systemProps({ tab: 'judges', onJudgePoolRowChange: (id, value) => events.push([id, value]) }))
  button(tree, 'Default').onClick(); button(tree, 'Active').onClick()
  const input = field(tree, 'Display order for Reviewer One')
  for (const value of ['7', '', 'invalid']) input.props.onChange({ target: { value } })
  assert.deepEqual(events, [['j1', { is_default_pool: false }], ['j1', { status: 'archived' }], ['j1', { display_order: 7 }], ['j1', { display_order: 0 }], ['j1', { display_order: null }]])
})
for (const mode of ['choice', 'ai', 'human', 'hybrid']) test('team policy labels/pressed state and locked review choice: ' + mode, () => {
  const html = render(workflow, workflowProps({ evaluationModePolicy: mode === 'choice' ? 'entrepreneur_choice' : 'locked', lockedEvaluationMode: mode === 'choice' ? 'ai' : mode }))
  assertLabeled(html)
  assert.equal(html.includes('Locked review type'), mode !== 'choice')
  assert.match(html, /aria-label="Team evaluation mode policy"/)
  assert.equal((html.match(/aria-pressed="true"/g) || []).length, 1)
  assert.match(html, /type="datetime-local"/)
  assert.doesNotMatch(html, /required=""|<button[^>]*class="[^\"]*rounded-full|#[a-f0-9]{6}/)
})
for (const saving of [false, true]) for (const savingProfile of [false, true]) test('team profile and workflow expose one combined save lock: ' + saving + '/' + savingProfile, () => {
  const props = workflowProps({ saving, savingProfile })
  const tree = workflow(props)
  assert.equal(button(tree, 'Save submission rules').disabled, saving || savingProfile)
  assert.ok(render(workflow, props).includes('href="/user/evaluation-profiles"'))
})
test('team view forwards raw dates/profile and policy values and runs both save commands', async () => {
  const events = []
  const tree = workflow(workflowProps({ evaluationModePolicy: 'locked', setSelectedProfileId: value => events.push(value), setLockedEvaluationMode: value => events.push(value),
    setEvaluationModePolicy: value => events.push(value), setSubmissionOpensAt: value => events.push(value), setSubmissionClosesAt: value => events.push(value), saveWorkflow: () => events.push('workflow'), saveTeamProfile: () => events.push('profile') }))
  for (const [label, value] of [['Evaluation template', 'p2'], ['Locked review type', 'hybrid'], ['Opens', '2026-11-01T10:20'], ['Closes', '']]) field(tree, label).props.onChange({ target: { value } })
  button(tree, 'Submitters chooseAI, human or hybrid at upload').onClick()
  button(tree, 'Save submission rules').onClick()
  await tick()
  assert.deepEqual(events, ['p2', 'hybrid', '2026-11-01T10:20', '', 'entrepreneur_choice', 'profile', 'workflow'])
})
test('team screen failed reads hide editable settings and delegate retry without exposing dormant tabs', () => {
  const controller = { ...workflowProps(), loading: false, loadError: 'Denied read', selectedTab: 'workflow', selectTab: noop, retryLoadSettings: noop }
  const html = render(screen, { cohort: team(), hideTabs: true, controller })
  assert.match(html, /Denied read|Retry settings/)
  assert.doesNotMatch(html, /Save profile|Save submission rules|Rubric criteria|AI instructions/)
  const tree = screen({ cohort: team(), hideTabs: true, controller })
  assert.equal(button(tree, 'Retry settings').onClick, controller.retryLoadSettings)
})
test('metric card labels every range/number/text control and names order/delete actions', () => {
  const html = render(card, { metric: metric(), onUpdate: noop, onDelete: noop, onMoveUp: noop, onMoveDown: noop, canMoveUp: false, canMoveDown: true })
  assertLabeled(html)
  for (const label of ['Move Evidence up', 'Move Evidence down', 'Delete Evidence']) assert.ok(html.includes('aria-label="' + label + '"'))
  assert.equal((html.match(/disabled=""/g) || []).length, 1)
  assert.doesNotMatch(html, /required=""|#[a-f0-9]{6}/)
})
for (const [raw, expected] of [['', 0], ['-5', 0], ['105', 100], ['42.5', 42.5], ['bad', 0]]) test('metric weight preserves clamp/coercion: ' + raw, () => {
  const updates = [], original = metric({ subcriteria: [{ id: 'child', name: 'Child', description: 'Keep', weight: 10 }] })
  const tree = card({ metric: original, onUpdate: value => updates.push(value), onDelete: noop, onMoveUp: noop, onMoveDown: noop, canMoveUp: true, canMoveDown: true })
  field(tree, 'Weight (%)').props.onChange({ target: { value: raw } })
  field(tree, 'Weight slider').props.onChange({ target: { value: raw } })
  assert.deepEqual(updates, [{ ...original, weight: expected }, { ...original, weight: expected }])
})
for (const [total, message] of [[100, 'Ready to save'], [97, 'Need 3.0%'], [103, 'Reduce weight by 3.0%'], [80, 'Need 20.0%'], [120, 'Reduce weight by 20.0%']]) test('weight status keeps its existing arithmetic and non-color message at ' + total, () => {
  const html = render(weights, { metrics: [metric({ weight: total })] })
  assert.match(html, /role="status"/)
  assert.ok(html.includes(message))
  assert.doesNotMatch(html, /#[a-f0-9]{6}/)
})
test('prompt SSR has associated editor, native insertion actions, named pressed view and disclosure', () => {
  const html = render(prompt, { value: '{{criteria_list}}', onChange: noop })
  assertLabeled(html)
  assert.match(html, /aria-label="Insert \{\{criteria_list\}\}"/)
  assert.match(html, /aria-label="Prompt editor view"/)
  assert.match(html, /aria-expanded="true"/)
  assert.doesNotMatch(html, /id="prompt-editor"|cursor-pointer|#[a-f0-9]{6}/)
})
test('two prompt editor instances have unique associated textarea IDs', () => {
  const html = renderToStaticMarkup(React.createElement('div', null, React.createElement(prompt, { value: 'First', onChange: noop }), React.createElement(prompt, { value: 'Second', onChange: noop })))
  const ids = [...html.matchAll(/<textarea[^>]*id="([^"]+)"/g)].map(match => match[1])
  assert.equal(ids.length, 2)
  assert.equal(new Set(ids).size, 2)
})

const mounted = []
const oldConfirm = global.confirm, oldFrame = global.requestAnimationFrame
test.beforeEach(t => { global.confirm = () => true; global.requestAnimationFrame = callback => callback(); t.mock.method(console, 'error', noop) })
test.afterEach(() => { for (const fixture of mounted.splice(0)) fixture.unmount() })
test.after(() => {
  if (oldConfirm === undefined) delete global.confirm; else global.confirm = oldConfirm
  if (oldFrame === undefined) delete global.requestAnimationFrame; else global.requestAnimationFrame = oldFrame
})
function mount(file, name, props, overrides = {}) {
  const fixture = hookCommandFixture(file, name, props, overrides)
  mounted.push(fixture)
  return fixture
}
test('prompt insertion uses its own selection, preserving replacement offsets and cursor restoration', async t => {
  const callbacks = [], changes = [], focus = []
  t.mock.method(global, 'setTimeout', callback => { callbacks.push(callback); return 1 })
  const fixture = mount('components/settings/prompt-editor.tsx', 'PromptEditor', { value: 'Before SELECT After', onChange: value => changes.push(value) })
  const tree = fixture.render()
  const ref = field(tree, 'Evaluation prompt template').props.ref
  ref.current = { selectionStart: 7, selectionEnd: 13, focus: () => focus.push('focus'), setSelectionRange: (...values) => focus.push(values) }
  nodes(tree).find(node => node.props['aria-label'] === 'Insert {{criteria_list}}').props.onClick()
  assert.deepEqual(changes, ['Before {{criteria_list}} After'])
  assert.equal(callbacks.length, 1)
  callbacks[0]()
  assert.deepEqual(focus, ['focus', [24, 24]])
})
test('prompt preview disables insertion; absent/ref-replaced editor is safe and raw editing remains local', async t => {
  const callbacks = [], changes = []
  t.mock.method(global, 'setTimeout', callback => { callbacks.push(callback); return 1 })
  const fixture = mount('components/settings/prompt-editor.tsx', 'PromptEditor', { value: 'Raw', onChange: value => changes.push(value) })
  let tree = fixture.render()
  const insertion = nodes(tree).find(node => node.props['aria-label'] === 'Insert {{criteria_list}}').props.onClick
  insertion() // No mounted textarea.
  assert.equal(changes.length, 0)
  const editor = field(tree, 'Evaluation prompt template')
  editor.props.onChange({ target: { value: '  Raw edit  ' } })
  editor.props.ref.current = { selectionStart: 0, selectionEnd: 0, focus: () => assert.fail('Detached editor focused'), setSelectionRange: noop }
  insertion(); editor.props.ref.current = null; callbacks[0]()
  button(tree, 'Preview').onClick(); tree = fixture.render()
  const insertionControls = nodes(tree).filter(node => node.type?.name === 'Button' && node.props['aria-label']?.startsWith('Insert '))
  assert.ok(insertionControls.length > 0)
  assert.equal(insertionControls.every(node => node.props.disabled), true)
  assert.match(nodeText(tree), /Switch to Edit/)
  assert.equal(changes[0], '  Raw edit  ')
})

function jsonFixture() {
  const imports = [], notices = []
  const fixture = mount('components/settings/rubric-json-importer.tsx', 'RubricJsonImporter', { metrics: [metric()], onImport: value => imports.push(value) },
    { sonner: { toast: { success: value => notices.push(['success', value]), error: value => notices.push(['error', value]) } } })
  button(fixture.render(), 'Import JSON').onClick()
  const setJson = value => field(fixture.render(), 'Rubric JSON').props.onChange({ target: { value } })
  return { fixture, imports, notices, setJson }
}
test('empty-rubric JSON starter passes the existing validator without automatic persistence', () => {
  const imports = [], notices = []
  const fixture = mount('components/settings/rubric-json-importer.tsx', 'RubricJsonImporter', { metrics: [], onImport: value => imports.push(value) },
    { sonner: { toast: { success: value => notices.push(['success', value]), error: value => notices.push(['error', value]) } } })
  button(fixture.render(), 'Import JSON').onClick()
  assert.equal(JSON.parse(field(fixture.render(), 'Rubric JSON').props.value).metrics[0].weight, 100)
  button(fixture.render(), 'Use this JSON').onClick()
  assert.equal(imports.length, 1)
  assert.equal(imports[0][0].id, 'investor_readiness')
  assert.equal(imports[0][0].subcriteria.reduce((sum, item) => sum + item.weight, 0), 100)
  assert.equal(notices.filter(([type]) => type === 'error').length, 0)
})
for (const shape of ['array', 'metrics', 'nested']) test('JSON ' + shape + ' imports normalize only the local draft', () => {
  const c = jsonFixture()
  const metrics = [{ name: '  First criterion  ', weight: 40, order: 2 }, { id: 'SECOND proof', name: 'Second', description: '  Proof  ', weight: 60, order: 1, evidence_requirements: ['Keep', 2] }]
  c.setJson(JSON.stringify(shape === 'array' ? metrics : shape === 'nested' ? { rubric: { metrics } } : { metrics }))
  button(c.fixture.render(), 'Use this JSON').onClick()
  assert.equal(c.imports.length, 1)
  assert.deepEqual(c.imports[0].map(metric => [metric.id, metric.weight, metric.order]), [['second_proof', 60, 1], ['first_criterion', 40, 2]])
  assert.deepEqual(c.imports[0][0].evidence_requirements, ['Keep'])
  assert.equal(c.imports[0][0].min_score, 1)
  assert.equal(c.imports[0][0].max_score, 10)
  assert.equal(c.imports[0][0].score_step, 0.1)
  assert.equal(nodes(c.fixture.render()).some(node => node.props.label === 'Rubric JSON'), false)
})
for (const [label, value, message] of [
  ['syntax', '{', 'JSON'], ['empty', '[]', 'metrics array'], ['shape', '{"rubric":{}}', 'metrics array'],
  ['zero', JSON.stringify([{ name: 'Zero', weight: 0 }]), 'positive weight'],
  ['excess', JSON.stringify([{ name: 'Excess', weight: 101 }]), 'cannot exceed'],
  ['duplicate', JSON.stringify([{ id: 'same', weight: 50 }, { id: 'SAME', weight: 50 }]), 'Duplicate'],
  ['total', JSON.stringify([{ name: 'Under', weight: 99 }]), 'sum to 100'],
  ['count', JSON.stringify(Array.from({ length: 101 }, (_, index) => ({ id: 'm' + index, weight: 1 }))), 'Maximum 100'],
]) test('invalid JSON ' + label + ' retains editor without replacing the draft', () => {
  const c = jsonFixture()
  c.setJson(value)
  button(c.fixture.render(), 'Use this JSON').onClick()
  assert.equal(c.imports.length, 0)
  assert.ok(c.notices.some(([type, text]) => type === 'error' && text.includes(message)))
  assert.equal(field(c.fixture.render(), 'Rubric JSON').props.value, value)
})
test('JSON editor keeps current/select/format/clear callbacks and close/reopen draft retention', () => {
  const c = jsonFixture(), focus = []
  let tree = c.fixture.render()
  const ref = field(tree, 'Rubric JSON').props.ref
  ref.current = { value: 'fixture', focus: () => focus.push('focus'), setSelectionRange: (...args) => focus.push(args) }
  button(tree, 'Select all').onClick()
  assert.deepEqual(focus, ['focus', [0, 7]])
  c.setJson('{"metrics":[]}')
  button(c.fixture.render(), 'Format').onClick()
  assert.equal(field(c.fixture.render(), 'Rubric JSON').props.value, '{\n  "metrics": []\n}')
  button(c.fixture.render(), 'Close JSON').onClick(); button(c.fixture.render(), 'Import JSON').onClick()
  assert.equal(field(c.fixture.render(), 'Rubric JSON').props.value, '{\n  "metrics": []\n}')
  button(c.fixture.render(), 'Current rubric').onClick()
  assert.equal(JSON.parse(field(c.fixture.render(), 'Rubric JSON').props.value).metrics[0].id, 'proof')
  button(c.fixture.render(), 'Clear').onClick()
  assert.equal(button(c.fixture.render(), 'Use this JSON').disabled, true)
  assert.equal(c.imports.length, 0)
})
function groupFixture({ cohortId, fetch, groups = [group(), group({ group_id: 'g2', name: 'Other', is_active: false, cohort_id: 't1' })], activeGroupId = 'g1' } = {}) {
  const calls = [], notices = [], events = []
  const fixture = mount('components/settings/rubric-group-selector.tsx', 'RubricGroupSelector', { groups, activeGroupId, currentMetrics: [metric()], cohortId,
    onGroupsChange: value => events.push(['groups', value]), onActiveGroupChange: (id, metrics) => events.push(['active', id, metrics]) }, {
    '@/lib/api-client': { authFetch: async (url, options) => {
      calls.push({ url, options, body: options?.body && JSON.parse(options.body) })
      if (fetch) return fetch(url, options)
      return response({ group: group({ group_id: 'new', name: 'New rubric' }) })
    } }, sonner: { toast: { success: value => notices.push(['success', value]), error: value => notices.push(['error', value]) } },
  })
  return { fixture, calls, notices, events }
}
for (const cohortId of [undefined, 't1']) test('rubric group create retains endpoint scope, seed, trim and non-activation: ' + (cohortId || 'system'), async () => {
  const c = groupFixture({ cohortId })
  button(c.fixture.render(), 'New').onClick()
  field(c.fixture.render(), 'New rubric group name').props.onChange({ target: { value: '  New group  ' } })
  await button(c.fixture.render(), 'Create').onClick()
  assert.equal(c.calls[0].url, cohortId ? '/api/cohorts/t1/rubric-groups' : '/api/rubric-groups')
  assert.deepEqual(c.calls[0].body, { name: 'New group', metrics: [metric()], rejection_reasons: ['No evidence'] })
  assert.deepEqual(c.events.map(event => event[0]), ['groups'])
  assert.equal(nodes(c.fixture.render()).some(node => node.props.label === 'New rubric group name'), false)
})
for (const cohortId of [undefined, 't1']) test('rubric activation retains immediate scoped POST and current-group no-op: ' + (cohortId || 'system'), async () => {
  const c = groupFixture({ cohortId })
  const label = cohortId ? 'Active team rubric group' : 'Active rubric group'
  field(c.fixture.render(), label).props.onChange({ target: { value: 'g1' } })
  await tick(); assert.equal(c.calls.length, 0)
  field(c.fixture.render(), label).props.onChange({ target: { value: 'g2' } })
  await c.fixture.settle()
  assert.equal(c.calls[0].url, cohortId ? '/api/cohorts/t1/rubric-groups/g2/activate' : '/api/rubric-groups/g2/activate')
  assert.deepEqual(c.calls[0].options, { method: 'POST' })
  assert.deepEqual(c.events[0][1].map(group => group.is_active), [false, true])
  assert.equal(c.events[1][1], 'g2')
})
for (const failure of ['create', 'activate', 'delete']) test('rubric ' + failure + ' HTTP failure releases lock without invented writes', async () => {
  const c = groupFixture({ fetch: () => response({ error: 'Denied group' }, false) })
  if (failure === 'create') {
    button(c.fixture.render(), 'New').onClick()
    field(c.fixture.render(), 'New rubric group name').props.onChange({ target: { value: 'Keep' } })
    await button(c.fixture.render(), 'Create').onClick()
    assert.equal(field(c.fixture.render(), 'New rubric group name').props.value, 'Keep')
    assert.equal(button(c.fixture.render(), 'Create').disabled, false)
  } else if (failure === 'activate') {
    field(c.fixture.render(), 'Active rubric group').props.onChange({ target: { value: 'g2' } }); await c.fixture.settle()
    assert.equal(field(c.fixture.render(), 'Active rubric group').props.disabled, false)
  } else await nodes(c.fixture.render()).find(node => node.props['aria-label'] === 'Delete Other').props.onClick()
  assert.equal(c.calls.length, 1)
  assert.equal(c.events.length, 0)
  assert.ok(c.notices.some(([type, message]) => type === 'error' && message === 'Denied group'))
})
test('team cannot delete a system rubric; native confirmation cancellation remains no-op', async () => {
  const c = groupFixture({ cohortId: 't1', groups: [group(), group({ group_id: 'sys', name: 'System', is_active: false, cohort_id: null })] })
  await nodes(c.fixture.render()).find(node => node.props['aria-label'] === 'Delete System').props.onClick()
  assert.equal(c.calls.length, 0)
  assert.ok(c.notices[0][1].includes('System rubric groups'))
  const allowed = groupFixture()
  global.confirm = () => false
  await nodes(allowed.fixture.render()).find(node => node.props['aria-label'] === 'Delete Other').props.onClick()
  assert.equal(allowed.calls.length, 0)
})
test('inactive group deletion keeps global DELETE URL even in team context', async () => {
  const c = groupFixture({ cohortId: 't1' })
  await nodes(c.fixture.render()).find(node => node.props['aria-label'] === 'Delete Other').props.onClick()
  assert.equal(c.calls[0].url, '/api/rubric-groups/g2')
  assert.deepEqual(c.calls[0].options, { method: 'DELETE' })
  assert.equal(c.events[0][1].length, 1)
})

function accountFixture(config = {}) {
  const calls = [], updates = [], passwords = [], notices = []
  let refreshed = 0
  const user = config.noUser ? null : { id: 'u1', email: 'fixture@example.invalid' }
  const profile = { full_name: 'Original', organization: 'Organization' }
  const fixture = mount('app/user/settings/page.tsx', 'default', undefined, {
    '@/hooks/use-require-role': { useRequireRole: roles => { assert.deepEqual(roles, ['user', 'entrepreneur', 'team_admin', 'admin', 'super_admin']); return { checking: !!config.checking, authorized: config.authorized !== false } } },
    '@/components/layout/auth-provider': { useAuth: () => ({ user, profile, refreshProfile: async () => { refreshed++ } }) },
    '@/lib/api-client': { authFetch: async (url, options) => {
      calls.push({ url, options }); assert.equal(url, '/api/user/evaluation-profiles'); assert.equal(options, undefined)
      return config.fetch ? config.fetch(url) : response({ profiles: [] })
    } },
    '@/lib/supabase': { supabase: {
      from: table => { assert.equal(table, 'profiles'); return { update: value => ({ eq: async (key, id) => { updates.push({ value, key, id }); return { error: config.profileError || null } } }) } },
      auth: { updateUser: async value => { passwords.push(value); return { error: config.passwordError || null } } },
    } },
    sonner: { toast: { success: value => notices.push(['success', value]), error: value => notices.push(['error', value]) } },
  })
  return { fixture, calls, updates, passwords, notices, profile, refreshed: () => refreshed }
}
for (const checking of [false, true]) test('unauthorized account route performs no reads or SDK writes, checking=' + checking, async () => {
  const c = accountFixture({ authorized: false, checking })
  const tree = await c.fixture.settle()
  assert.equal(c.calls.length, 0)
  assert.equal(c.updates.length, 0)
  assert.equal(c.passwords.length, 0)
  assert.equal(tree === null, !checking)
})
for (const blank of [false, true]) test('profile SDK save retains trimmed/null identity and user-id predicate, blank=' + blank, async () => {
  const c = accountFixture()
  let props = find(await c.fixture.settle(), 'AccountSettingsScreen').props
  props.onFullNameChange(blank ? '  ' : '  Updated  '); props.onOrganizationChange(blank ? '' : '  Company  ')
  props = find(c.fixture.render(), 'AccountSettingsScreen').props
  await props.onSaveProfile()
  assert.deepEqual(c.updates, [{ value: { full_name: blank ? null : 'Updated', organization: blank ? null : 'Company' }, key: 'user_id', id: 'u1' }])
  assert.equal(c.refreshed(), 1)
  assert.equal(find(c.fixture.render(), 'AccountSettingsScreen').props.saving, false)
})
test('profile SDK failure preserves draft and does not refresh; absent user issues no profile update', async () => {
  const c = accountFixture({ profileError: new Error('Denied profile') })
  let props = find(await c.fixture.settle(), 'AccountSettingsScreen').props
  props.onFullNameChange('Keep'); props = find(c.fixture.render(), 'AccountSettingsScreen').props
  await props.onSaveProfile()
  assert.equal(c.refreshed(), 0)
  assert.equal(find(c.fixture.render(), 'AccountSettingsScreen').props.fullName, 'Keep')
  assert.ok(c.notices.some(([, message]) => message === 'Denied profile'))
  const absent = accountFixture({ noUser: true })
  await find(await absent.fixture.settle(), 'AccountSettingsScreen').props.onSaveProfile()
  assert.equal(absent.updates.length, 0)
})
for (const password of ['', 'short', 'new-password', '        ']) test('password owner retains raw length guard/SDK payload at length ' + password.length, async () => {
  const c = accountFixture()
  find(await c.fixture.settle(), 'AccountSettingsScreen').props.onPasswordChange(password)
  await find(c.fixture.render(), 'AccountSettingsScreen').props.onUpdatePassword()
  assert.deepEqual(c.passwords, password.length < 8 ? [] : [{ password }])
  assert.equal(find(c.fixture.render(), 'AccountSettingsScreen').props.password, password.length < 8 ? password : '')
})
test('password SDK failure retains raw password and releases shared saving flag', async () => {
  const c = accountFixture({ passwordError: new Error('Denied password') })
  find(await c.fixture.settle(), 'AccountSettingsScreen').props.onPasswordChange('keep-password')
  await find(c.fixture.render(), 'AccountSettingsScreen').props.onUpdatePassword()
  const props = find(c.fixture.render(), 'AccountSettingsScreen').props
  assert.equal(props.password, 'keep-password'); assert.equal(props.saving, false)
  assert.ok(c.notices.some(([, message]) => message === 'Denied password'))
})
const template = (id, patch = {}) => ({ profile_id: id, name: 'Template ' + id, source_type: 'custom', rubric_version_id: 'r1', default_system_judge_ids: ['J101', 'J102'], default_custom_judge_ids: ['c1'], ...patch })
for (const failure of ['HTTP', 'network', 'malformed']) test('templates ' + failure + ' is not empty and retry does not reset drafts or mutate', async () => {
  let attempts = 0
  const c = accountFixture({ fetch: () => {
    if (++attempts > 1) return response({ profiles: [] })
    if (failure === 'network') return Promise.reject(new Error('Offline'))
    return response(failure === 'malformed' ? { profiles: {} } : {}, failure !== 'HTTP')
  } })
  let props = find(await c.fixture.settle(), 'AccountSettingsScreen').props
  assert.equal(props.templatesState, 'unavailable')
  props.onFullNameChange('Keep'); props.onPasswordChange('keep-password')
  props.onRetryTemplates(); props = find(await c.fixture.settle(), 'AccountSettingsScreen').props
  assert.equal(props.templatesState, 'ready'); assert.deepEqual(props.templates, [])
  assert.equal(props.fullName, 'Keep'); assert.equal(props.password, 'keep-password')
  assert.equal(attempts, 2); assert.equal(c.updates.length + c.passwords.length, 0)
})
test('templates are listed with their scoring parts and judges from the saved template data', async () => {
  const c = accountFixture({ fetch: () => response({ profiles: [template('system', { source_type: 'system', name: 'Pitch deck' }), template('mine')], rubrics: [{ rubric_version_id: 'r1', metrics: [{}, {}, {}] }], systemJudges: Array.from({ length: 10 }, (_, index) => ({ judge_id: 'J' + index })) }) })
  const props = find(await c.fixture.settle(), 'AccountSettingsScreen').props
  assert.deepEqual(props.templates, [{ id: 'system', name: 'Pitch deck', system: true, parts: 3, judges: 10 }, { id: 'mine', name: 'Template mine', system: false, parts: 3, judges: 3 }])
})
for (const failure of [false, true]) test('templates refresh ignores obsolete ' + (failure ? 'failure' : 'success'), async () => {
  const pending = deferred()
  let attempts = 0
  const c = accountFixture({ fetch: () => ++attempts === 1 ? pending.promise : response({ profiles: [template('new')] }) })
  find(await c.fixture.settle(), 'AccountSettingsScreen').props.onRetryTemplates()
  let props = find(await c.fixture.settle(), 'AccountSettingsScreen').props
  assert.equal(props.templates[0].id, 'new')
  if (failure) pending.reject(new Error('Old failed')); else pending.resolve(response({ profiles: [] }))
  await tick(); props = find(await c.fixture.settle(), 'AccountSettingsScreen').props
  assert.equal(props.templatesState, 'ready'); assert.equal(props.templates[0].id, 'new')
})

function systemFixture(config = {}) {
  const calls = [], notices = []
  const data = () => ({ metrics: [metric()], promptTemplate: '{{criteria_list}}', guidancePrompt: 'Evidence first', activeRubricGroupId: 'g1', judgePool: [judge()], reviewerEngine: 'legacy' })
  const fixture = mount('app/admin/settings/evaluation/page.tsx', 'default', undefined, {
    '@/hooks/use-require-role': { useRequireRole: roles => { assert.deepEqual(roles, ['super_admin']); return { checking: !!config.checking, authorized: config.authorized !== false } } },
    '@/lib/api-client': { authFetch: async (url, options) => {
      calls.push({ url, options, body: options?.body && JSON.parse(options.body) })
      const custom = config.fetch?.(url, options)
      if (custom !== undefined) return custom
      if (options) return response(url.endsWith('/reset') ? data() : {})
      if (url === '/api/settings/evaluation') return response(data())
      if (url === '/api/rubric-groups') return response({ groups: [group()] })
      assert.fail('Unexpected HTTP: ' + url)
    } }, sonner: { toast: { success: value => notices.push(['success', value]), error: value => notices.push(['error', value]) } },
  })
  return { fixture, calls, notices }
}
for (const checking of [false, true]) test('system route keeps super-admin read gate, checking=' + checking, async () => {
  const c = systemFixture({ authorized: false, checking })
  const tree = await c.fixture.settle()
  assert.equal(c.calls.length, 0); assert.equal(tree === null, !checking)
})
for (const command of ['rubric', 'prompts', 'guidance', 'judges']) test('system ' + command + ' save sends only its existing payload', async () => {
  const c = systemFixture()
  let props = find(await c.fixture.settle(), 'SystemEvaluationSettingsScreen').props
  const names = { rubric: 'onSaveRubric', prompts: 'onSavePrompts', guidance: 'onSaveGuidance', judges: 'onSaveJudgePool' }
  if (command === 'guidance') props.onGuidanceChange('  Raw guidance  ')
  if (command === 'judges') props.onJudgePoolRowChange('j1', { status: 'archived', is_default_pool: false, display_order: 0 })
  props = find(c.fixture.render(), 'SystemEvaluationSettingsScreen').props
  await props[names[command]]()
  const write = c.calls.find(call => call.options)
  assert.equal(write.url, '/api/settings/evaluation'); assert.equal(write.options.method, 'PUT')
  const expected = { rubric: { metrics: [metric()] }, prompts: { promptTemplate: '{{criteria_list}}' }, guidance: { guidancePrompt: '  Raw guidance  ' },
    judges: { judgePool: [{ judge_id: 'j1', status: 'archived', is_default_pool: false, display_order: 0 }] } }
  assert.deepEqual(write.body, expected[command])
  assert.equal(find(c.fixture.render(), 'SystemEvaluationSettingsScreen').props.saving, false)
})
for (const command of ['rubric', 'prompts', 'guidance', 'judges']) test('system ' + command + ' failure retains draft and unlocks without mutation retry', async () => {
  const c = systemFixture({ fetch: (_url, options) => options ? response({ error: 'Save denied' }, false) : undefined })
  let props = find(await c.fixture.settle(), 'SystemEvaluationSettingsScreen').props
  props.onGuidanceChange('Keep guidance')
  props = find(c.fixture.render(), 'SystemEvaluationSettingsScreen').props
  await props[{ rubric: 'onSaveRubric', prompts: 'onSavePrompts', guidance: 'onSaveGuidance', judges: 'onSaveJudgePool' }[command]]()
  assert.equal(c.calls.filter(call => call.options).length, 1)
  assert.ok(c.notices.some(([, message]) => message === 'Save denied'))
  props = find(c.fixture.render(), 'SystemEvaluationSettingsScreen').props
  assert.equal(props.guidancePrompt, 'Keep guidance'); assert.equal(props.saving, false)
})
for (const [label, metrics, expected] of [
  ['empty', [], 'Weights must sum'], ['weight', [metric({ weight: 99 })], 'Weights must sum'],
  ['too-many', Array.from({ length: 16 }, (_, index) => metric({ id: 'm' + index, weight: 6.25 })), 'Maximum 15'],
]) test('system rubric retains validation order/count: ' + label, async () => {
  const c = systemFixture()
  find(await c.fixture.settle(), 'SystemEvaluationSettingsScreen').props.onMetricsChange(metrics)
  await find(c.fixture.render(), 'SystemEvaluationSettingsScreen').props.onSaveRubric()
  assert.equal(c.calls.filter(call => call.options).length, 0)
  assert.ok(c.notices[0][1].includes(expected))
})
test('system prompt still requires only criteria_list and metric reorder/delete remain explicit local operations', async () => {
  const c = systemFixture()
  let props = find(await c.fixture.settle(), 'SystemEvaluationSettingsScreen').props
  props.onPromptChange('Missing placeholder'); props = find(c.fixture.render(), 'SystemEvaluationSettingsScreen').props
  await props.onSavePrompts(); assert.equal(c.calls.filter(call => call.options).length, 0)
  props.onAddMetric(); props = find(c.fixture.render(), 'SystemEvaluationSettingsScreen').props
  const newId = props.metrics[1].id
  assert.match(newId, /^metric_/)
  props.onMoveMetric(1, 'up'); props = find(c.fixture.render(), 'SystemEvaluationSettingsScreen').props
  assert.deepEqual(props.metrics.map(metric => [metric.id, metric.order]), [[newId, 1], ['proof', 2]])
  global.confirm = () => false
  props.onDeleteMetric(0); assert.equal(find(c.fixture.render(), 'SystemEvaluationSettingsScreen').props.metrics.length, 2)
  global.confirm = () => true
  props.onDeleteMetric(0); props = find(c.fixture.render(), 'SystemEvaluationSettingsScreen').props
  assert.equal(props.metrics.length, 1); assert.equal(props.metrics[0].order, 1)
  props.onDeleteMetric(0); assert.equal(find(c.fixture.render(), 'SystemEvaluationSettingsScreen').props.metrics.length, 1)
})
for (const confirmed of [false, true]) test('system reset retains confirmation and POST contract, confirmed=' + confirmed, async () => {
  const c = systemFixture()
  const props = find(await c.fixture.settle(), 'SystemEvaluationSettingsScreen').props
  global.confirm = () => confirmed
  await props.onReset()
  assert.equal(c.calls.filter(call => call.options).length, confirmed ? 1 : 0)
  if (confirmed) {
    assert.deepEqual(c.calls.find(call => call.options), { url: '/api/settings/evaluation/reset', options: { method: 'POST' }, body: undefined })
    assert.equal(find(c.fixture.render(), 'SystemEvaluationSettingsScreen').props.activeRubricGroupId, null)
  }
})
for (const failure of ['HTTP', 'network', 'malformed']) test('primary system ' + failure + ' read shows recovery rather than editable blanks', async () => {
  let attempts = 0
  const c = systemFixture({ fetch: (url, options) => {
    if (options || url !== '/api/settings/evaluation' || ++attempts > 1) return
    if (failure === 'network') return Promise.reject(new Error('Offline'))
    return response(failure === 'malformed' ? { metrics: {}, judgePool: [] } : {}, failure !== 'HTTP')
  } })
  let tree = await c.fixture.settle()
  assert.equal(find(tree, 'SystemEvaluationSettingsScreen'), undefined)
  assert.equal(tree.props.kind, 'error')
  button(tree, 'Retry settings').onClick(); tree = await c.fixture.settle()
  assert.ok(find(tree, 'SystemEvaluationSettingsScreen'))
  assert.equal(attempts, 2); assert.equal(c.calls.filter(call => call.options).length, 0)
})
for (const failure of ['HTTP', 'JSON']) test('optional rubric groups ' + failure + ' remains independent; read-only retry keeps unsaved metrics', async () => {
  let attempts = 0
  const c = systemFixture({ fetch: (url, options) => {
    if (options || url !== '/api/rubric-groups') return
    if (++attempts > 1) return response({ groups: [] })
    return failure === 'JSON' ? { ok: true, json: async () => { throw new SyntaxError('Bad JSON') } } : response({}, false)
  } })
  let props = find(await c.fixture.settle(), 'SystemEvaluationSettingsScreen').props
  assert.equal(props.groupsState, 'unavailable')
  props.onMetricsChange([metric({ name: 'Unsaved' })]); props.onRetryGroups()
  props = find(await c.fixture.settle(), 'SystemEvaluationSettingsScreen').props
  assert.equal(props.groupsState, 'ready'); assert.deepEqual(props.rubricGroups, [])
  assert.equal(props.metrics[0].name, 'Unsaved'); assert.equal(c.calls.filter(call => call.options).length, 0)
  assert.equal(c.calls.filter(call => call.url === '/api/settings/evaluation').length, 1)
})
for (const failure of [false, true]) test('system read cleanup ignores obsolete authorized ' + (failure ? 'failure' : 'success'), async () => {
  const pending = deferred(), config = { authorized: true }
  let attempts = 0
  config.fetch = (url, options) => !options && url === '/api/settings/evaluation' && ++attempts === 1 ? pending.promise : undefined
  const c = systemFixture(config)
  await c.fixture.settle(); config.authorized = false; await c.fixture.settle(); config.authorized = true
  let props = find(await c.fixture.settle(), 'SystemEvaluationSettingsScreen').props
  assert.equal(props.metrics[0].name, 'Evidence')
  if (failure) pending.reject(new Error('Old failed')); else pending.resolve(response({ metrics: [metric({ name: 'Old' })], judgePool: [] }))
  await tick(); props = find(await c.fixture.settle(), 'SystemEvaluationSettingsScreen').props
  assert.equal(props.metrics[0].name, 'Evidence')
})

function teamFixture(config = {}) {
  const calls = [], notices = [], props = { cohort: team() }
  const fixture = mount('lib/workspace/team-settings/client/use-team-settings.ts', 'useTeamSettings', props, {
    '@/lib/api-client': { authFetch: async (url, options) => {
      calls.push({ url, options })
      const custom = config.fetch?.(url, options)
      if (custom !== undefined) return custom
      if (options) return response({})
      if (url.endsWith('/settings')) return response({ settings: { evaluation_metrics: [metric()], evaluation_profile_id: 'venture-pitch-review' } })
      if (url.endsWith('/rubric-groups')) return response({ groups: [] })
      if (url === '/api/cohorts?status=active') return response({ cohorts: [] })
      if (url === '/api/user/evaluation-profiles') return response({ profiles: [] })
      assert.fail('Unexpected HTTP: ' + url)
    } }, sonner: { toast: { success: value => notices.push(['success', value]), error: value => notices.push(['error', value]) } },
  })
  return { fixture, calls, notices, props }
}
for (const failure of ['HTTP', 'network', 'malformed']) test('team ' + failure + ' configuration is explicit and retry retains four-read/no-write policy', async () => {
  let attempts = 0
  const c = teamFixture({ fetch: url => {
    if (!url.endsWith('/settings') || ++attempts > 1) return
    if (failure === 'network') return Promise.reject(new Error('Offline'))
    return response(failure === 'malformed' ? { settings: { evaluation_metrics: {} } } : {}, failure !== 'HTTP')
  } })
  let state = await c.fixture.settle()
  assert.ok(state.loadError); assert.equal(state.loading, false)
  state.retryLoadSettings(); state = await c.fixture.settle()
  assert.equal(state.loadError, null); assert.equal(state.metrics[0].id, 'proof')
  assert.equal(c.calls.length, 8); assert.equal(c.calls.filter(call => call.options).length, 0)
})
for (const failure of [false, true]) test('team configuration ignores obsolete cohort ' + (failure ? 'failure' : 'success'), async () => {
  const pending = deferred()
  const c = teamFixture({ fetch: url => url === '/api/cohorts/t1/settings' ? pending.promise : undefined })
  await c.fixture.settle()
  let state = await c.fixture.settle({ cohort: team({ cohort_id: 't2', name: 'New team' }) })
  assert.equal(state.metrics[0].name, 'Evidence')
  if (failure) pending.reject(new Error('Old failed')); else pending.resolve(response({ settings: { evaluation_metrics: [metric({ name: 'Old' })] } }))
  await tick(); state = await c.fixture.settle()
  assert.equal(state.loadError, null); assert.equal(state.metrics[0].name, 'Evidence')
})
test('clearing team during load retains empty framing and cannot rehydrate an obsolete configuration', async () => {
  const pending = deferred()
  const c = teamFixture({ fetch: url => url.endsWith('/settings') ? pending.promise : undefined })
  await c.fixture.settle()
  let state = await c.fixture.settle({ cohort: null })
  assert.equal(state.loading, false); assert.equal(state.loadError, null); assert.deepEqual(state.metrics, [])
  pending.resolve(response({ settings: { evaluation_metrics: [metric()] } }))
  await tick(); state = await c.fixture.settle()
  assert.deepEqual(state.metrics, []); assert.equal(state.loading, false)
})
for (const tone of ['light', 'dark']) for (const status of ['default', 'success']) test('shared header stats retain tone=' + tone + ', status=' + status + ' with semantic label/value and no truncation', () => {
  const stats = loadWebSource('components/layout/user-page-header.tsx').UserPageHeaderStats
  const html = render(stats, { tone, items: [{ label: 'Reviewer engine', value: 'gemini-strict', tone: status }] })
  assert.match(html, /<dl/); assert.match(html, /<dt/); assert.match(html, /<dd/)
  assert.doesNotMatch(html, /truncate|#[a-f0-9]{6}/)
})
test('settings views have no transport or legacy raw-button ownership; common option compatibility and container CSS remain', async () => {
  for (const file of ['components/settings/account-settings-screen.tsx', 'components/settings/system-evaluation-settings-screen.tsx', 'components/settings/settings-shell.tsx',
    'components/settings/metric-card.tsx', 'components/settings/prompt-editor.tsx', 'components/settings/rubric-json-importer.tsx', 'components/teams/settings/team-workflow-settings.tsx', 'components/teams/settings/team-settings-screen.tsx']) {
    assert.doesNotMatch(source(file), /authFetch|supabase|fetch\(|<button\b|<select\b|#[a-f0-9]{6}/)
  }
  assert.match(source('components/submissions/submission-wizard.tsx'), /OptionCards as SubmissionOptionCards/)
  assert.doesNotMatch(source('components/submissions/submission-wizard.tsx'), /function SubmissionOptionCards/)
  const compiler = await compile('@theme { --container-sm:24rem; --container-3xl:48rem; --container-4xl:56rem; --spacing:.25rem; } @tailwind utilities;')
  const css = compiler.build(['@sm:grid-cols-2', '@3xl:grid-cols-2', '@4xl:grid-cols-[260px_minmax(0,1fr)]', 'min-h-11', 'rounded-[var(--radius-control)]'])
  for (const width of ['24rem', '48rem', '56rem']) assert.ok(css.includes('@container (width >= ' + width + ')'))
  assert.match(css, /var\(--radius-control\)/)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Real SSR and explicit command doubles, not browser/concurrent React, server
// authorization, database transactions or provider acceptance.
const noop = () => {}, mounted = []
const tick = () => new Promise(resolve => setImmediate(resolve))
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props))
const response = (data, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => data })
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!React.isValidElement(value)) return []
  return [value, ...['children', 'actions', 'action', 'sidebar', 'detail', 'editorDialog', 'assignmentForm'].flatMap(key => nodes(value.props[key]))]
}
function text(value) {
  if (value == null || typeof value === 'boolean') return ''
  if (Array.isArray(value)) return value.map(text).join('')
  return React.isValidElement(value) ? text(value.props.children) : String(value)
}
const find = (tree, name) => nodes(tree).find(node => node.type?.name === name)
function button(tree, label) { const node = nodes(tree).find(node => node.type?.name === 'Button' && text(node) === label); assert.ok(node, 'Missing button: ' + label); return node.props }
function field(tree, label) { const node = nodes(tree).find(node => node.type?.name === 'Field' && node.props.label === label); assert.ok(node, 'Missing field: ' + label); return node.props.children({ id: 'fixture-control' }) }
function labeled(html) {
  const ids = [...html.matchAll(/<(?:input|textarea|select)\b[^>]*id="([^"]+)"[^>]*>/g)].map(([, id]) => id)
  assert.equal(new Set(ids).size, ids.length)
  for (const id of ids) assert.ok(html.includes('for="' + id + '"'), 'Missing label: ' + id)
  assert.doesNotMatch(html, /<(?:input|textarea|select)\b(?![^>]*\bid=")[^>]*>/)
  for (const [, descriptions] of html.matchAll(/aria-describedby="([^"]+)"/g))
    for (const id of descriptions.split(' ')) assert.ok(html.includes('id="' + id + '"'), 'Missing description: ' + id)
}
const draft = loadWebSource('lib/evaluation/judge-editor-draft.ts')
const JudgeEditor = loadWebSource('components/admin/judges/judge-editor-dialog.tsx').JudgeEditorDialog
const JudgeLibrary = loadWebSource('components/admin/judges/judge-library-screen.tsx').JudgeLibraryScreen
const HumanScreen = loadWebSource('components/admin/human-review/human-assignment-screen.tsx').HumanAssignmentScreen
const HumanForm = loadWebSource('components/evaluation/human-assignment-form.tsx').HumanAssignmentForm
const Status = loadWebSource('components/evaluation/review-status-pill.tsx').ReviewStatusPill
const display = loadWebSource('lib/workspace/reviews/admin-display.ts')
const judge = (id = 'J1', patch = {}) => ({ judge_id: id, name: 'Judge ' + id, current_workload: 2, comparison_tracks: ['Others'], status: 'active', is_default_pool: true, persona_type: 'synthetic', traits: { strictness: 4, risk_tolerance: 2, experience_level: 3, industry_focus: ['AI'] }, ...patch })
const deck = (id = 'd1', patch = {}) => ({ deck_id: id, version: 'unused raw version', branch_name: 'Main', branch_order: 1, status: 'uploaded', created_at: '2026-10-01', requested_evaluation_mode: 'human', teams: { team_name: 'Team ' + id }, ...patch })
const evaluator = (patch = {}) => ({ user_id: 'e1', email: 'reviewer@example.invalid', full_name: 'Reviewer', ...patch })
const assignment = (id = 'd1', patch = {}) => ({ assignment_id: 'a-' + id, deck_id: id, status: 'pending', evaluator_user_id: 'e1', panel_name: 'Panel One', ...patch })
const editorProps = (patch = {}) => ({ editor: draft.buildEditorState(judge(), 'J2'), saveMode: 'edit', selectedJudgeId: 'J1', saving: false, readReady: true, onUpdate: noop, onToggleTrack: noop, onReset: noop, onSave: noop, onClose: noop, ...patch })
const libraryProps = (patch = {}) => ({ judges: [judge()], filteredJudges: [judge()], selectedJudge: judge(), selectedJudgeId: 'J1', stats: { total: 1, promptModeCount: 0, formModeCount: 1, defaultPoolCount: 1, legacyCount: 0, trackCount: 1, avgWorkload: 2 }, search: '', readState: 'ready', onSearchChange: noop, onSelectJudge: noop, onCreateJudge: noop, onEditJudge: noop, onRetry: noop, ...patch })
const humanProps = (patch = {}) => ({ decks: [deck()], filteredDecks: [deck()], selectedDeck: deck(), selectedDeckId: 'd1', evaluators: [evaluator()], evaluatorMap: new Map([['e1', evaluator()]]), assignments: [assignment()], decksState: 'ready', evaluatorsState: 'ready', assignmentsState: 'ready', showingAllDecksFallback: false, search: '', onSearchChange: noop, onSelectDeck: noop, onOpenAssignment: noop, onRetryDecks: noop, onRetryEvaluators: noop, onRetryAssignments: noop, ...patch })
const formProps = (patch = {}) => ({ decks: [{ value: 'd1', label: 'Team / Main' }], evaluators: [{ value: 'e1', label: 'Reviewer' }], deckId: 'd1', evaluatorId: 'e1', panelName: '', submitting: false, submitDisabled: false, onDeckChange: noop, onEvaluatorChange: noop, onPanelNameChange: noop, onSubmit: noop, onClose: noop, ...patch })

for (const [value, expected] of [['', null], ['  ', null], ['0', 0], [' -1.5 ', -1.5], ['2e2', 200], ['Infinity', null], ['NaN', null], ['bad', null]]) test('judge optional number retains policy: ' + JSON.stringify(value), () => assert.equal(draft.parseOptionalNumber(value), expected))
for (const [value, expected] of [['', 1], ['0', 1], ['1.49', 1], ['2.5', 3], ['8', 5], ['-2', 1], ['bad', 3], ['Infinity', 3]]) test('judge trait rounding/clamping retains policy: ' + JSON.stringify(value), () => assert.equal(draft.clampOneToFive(value, 3), expected))
test('judge draft preserves default pool, zero/background and legacy/custom rules', () => {
  const empty = draft.buildEditorState(null, 'J12')
  assert.deepEqual([empty.judge_id, empty.comparison_tracks, empty.strictness, empty.status, empty.is_default_pool, empty.authoring_mode], ['J12', ['Others'], '3', 'active', false, 'form'])
  const row = draft.buildEditorState(judge('J7', { years_in_vc: 0, age: 0, display_order: 0, persona_type: 'custom', comparison_tracks: [], traits: { strictness: 0, industry_focus: ['AI', 'Health'], authoring_mode: 'prompt', prompt_override: 'Prompt', form_notes: 'Notes' }, status: 'archived' }), 'J8')
  assert.deepEqual([row.years_in_vc, row.age, row.display_order, row.strictness, row.industry_focus, row.persona_type, row.authoring_mode, row.prompt_override, row.form_notes, row.status], ['', '', '0', '0', 'AI, Health', 'synthetic', 'prompt', 'Prompt', 'Notes', 'archived'])
  assert.equal(draft.getAuthoringMode(judge('J1', { traits: { authoring_mode: 'other' } })), 'form')
  assert.equal(draft.normalizeTraits(judge('J1', { traits: { industry_focus: 'invalid', prompt_override: 3, form_notes: null } })).industry_focus, '')
})
test('judge IDs and industry list retain existing matching and duplicate policies', () => {
  assert.equal(draft.getNextJudgeId([]), 'J1')
  assert.equal(draft.getNextJudgeId([judge('J2'), judge('j10'), judge('Legacy99'), judge('J001')]), 'J11')
  assert.deepEqual(draft.parseIndustryFocus(' AI, , Health , AI '), ['AI', 'Health', 'AI'])
})
for (const mode of ['form', 'prompt']) for (const saveMode of ['create', 'edit']) test('judge editor labeled fields, sections, ID lock and authoring mode: ' + mode + '/' + saveMode, () => {
  const props = editorProps({ editor: { ...draft.buildEditorState(judge(), 'J2'), authoring_mode: mode }, saveMode })
  const html = render(JudgeEditor, props), tree = JudgeEditor(props)
  labeled(html); assert.match(html, /<dialog[^>]*aria-label="Judge editor"/); assert.doesNotMatch(html, /<h1|<form|type="number"|#[a-f0-9]{6}/)
  assert.equal((html.match(/<(?:input|textarea)\b/g) || []).length, mode === 'prompt' ? 19 : 18)
  assert.equal(field(tree, 'Judge ID').props.disabled, saveMode === 'edit')
  assert.equal(html.includes('Advanced evaluator instructions'), mode === 'prompt')
  for (const label of ['Judge status', 'Persona type', 'Evaluator authoring mode', 'Comparison tracks']) assert.ok(html.includes('aria-label="' + label + '"'))
  assert.match(html, /@4xl:grid-cols/); assert.match(html, /@xl:grid-cols/); assert.match(html, /aria-pressed="true"/)
})
for (const saving of [false, true]) for (const readReady of [false, true]) test('judge editor save/read/busy guard preserves close policy: ' + saving + '/' + readReady, () => {
  const props = editorProps({ saving, readReady }), tree = JudgeEditor(props), html = render(JudgeEditor, props)
  assert.equal(button(tree, saving ? 'Saving...' : 'Save changes').disabled, saving || !readReady)
  assert.equal(button(tree, 'Reset').disabled, saving); assert.equal(button(tree, '').disabled, undefined)
  assert.equal(tree.props.dismissible, undefined); assert.equal(html.includes('Your draft is retained.'), !readReady)
})
test('judge editor forwards every raw field plus controls without coercion or persistence', () => {
  const changes = [], props = editorProps({ editor: { ...draft.buildEditorState(judge(), 'J2'), authoring_mode: 'prompt' }, onUpdate: (...args) => changes.push(args), onToggleTrack: value => changes.push(['track', value]), onSave: () => changes.push('save'), onReset: () => changes.push('reset'), onClose: () => changes.push('close') })
  const tree = JudgeEditor(props)
  const labels = ['Judge ID', 'Name', 'Role label', 'Title', 'Firm', 'Expertise', 'Personality', 'Investment strategy', 'Strictness', 'Risk tolerance', 'Experience', 'Industry focus', 'Display order', 'Advanced evaluator instructions', 'Internal notes', 'Years in VC', 'Age', 'Gender', 'Education']
  for (const label of labels) field(tree, label).props.onChange({ target: { value: '  raw value  ' } })
  assert.equal(changes.length, labels.length); assert.ok(changes.every(([, value]) => value === '  raw value  '))
  for (const control of nodes(tree).filter(node => node.type?.name === 'OptionCards')) control.props.onChange(control.props.value)
  field(tree, 'Default pool').props.onClick(); button(tree, 'Others').onClick(); button(tree, 'Reset').onClick(); button(tree, 'Save changes').onClick(); tree.props.onClose()
  assert.deepEqual(changes.slice(-5), [['is_default_pool', false], ['track', 'Others'], 'reset', 'save', 'close'])
})
for (const state of ['loading', 'unavailable', 'empty', 'no-matches', 'populated']) test('judge library read states, common hierarchy and pressed selection: ' + state, () => {
  const props = libraryProps({ readState: ['loading', 'unavailable'].includes(state) ? state : 'ready', judges: state === 'empty' ? [] : [judge()], filteredJudges: ['empty', 'no-matches'].includes(state) ? [] : [judge()], selectedJudge: null })
  const html = render(JudgeLibrary, props), tree = JudgeLibrary(props)
  labeled(html); assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.equal(html.includes('Retry judges'), state === 'unavailable')
  assert.equal(html.includes('No judges yet'), state === 'empty'); assert.equal(html.includes('data-state="no-matches"'), state === 'no-matches')
  assert.equal(button(tree, 'New judge').disabled, ['loading', 'unavailable'].includes(state))
  assert.equal(html.includes('aria-pressed="true"'), state === 'populated')
  assert.doesNotMatch(html.replace(/<style>[\s\S]*?<\/style>/g, ''), /#[a-f0-9]{6}|<main|fixed inset|sticky|min-h-\[/)
})
for (const [value, expected, width] of [[0, 3, 60], [1, 1, 20], [2.5, 2.5, 50], [9, 5, 100], [-1, 1, 20]]) test('judge detail retains visual trait normalization: ' + value, () => {
  const html = render(JudgeLibrary, libraryProps({ selectedJudge: judge('J1', { traits: { strictness: value } }) }))
  assert.ok(html.includes(expected + '/5')); assert.ok(html.includes('width:' + width + '%')); assert.match(html, /<dt>Strictness<\/dt>/)
})
test('judge library shows retained metadata and forwards search/selection/commands', () => {
  const events = [], row = judge('J1', { role_label: 'Skeptic', title: 'Partner', firm: 'Firm', comparison_tracks: ['AI', 'Health', 'Energy', 'Others'], persona_type: 'legacy', expertise: 'Expertise', personality: 'Personality', investment_strategy: 'Strategy', traits: { authoring_mode: 'prompt' } })
  const props = libraryProps({ judges: [row], filteredJudges: [row], selectedJudge: row, onSearchChange: value => events.push(value), onSelectJudge: value => events.push(value), onEditJudge: value => events.push(value), onCreateJudge: () => events.push('create') })
  const tree = JudgeLibrary(props), html = render(JudgeLibrary, props)
  field(tree, 'Search judges').props.children[1].props.onChange({ target: { value: '  raw  ' } })
  nodes(tree).find(node => node.props['aria-pressed'] === true).props.onClick()
  button(tree, 'Edit judge').onClick(); button(tree, 'New judge').onClick()
  assert.deepEqual(events, ['  raw  ', row, row, 'create'])
  for (const value of ['Skeptic', 'Partner', 'Firm', 'Legacy', 'Advanced instructions', '+1', 'Strategy']) assert.ok(html.includes(value))
})
for (const status of ['uploaded', 'assigned', 'evaluating', 'completed', 'failed', 'pending', 'custom']) test('shared review status retains label and semantic tones: ' + status, () => {
  const html = render(Status, { status })
  assert.ok(html.includes({ uploaded: 'Ready', assigned: 'Assigned', evaluating: 'Evaluating', completed: 'Completed', failed: 'Failed', pending: 'Pending' }[status] || status))
  assert.doesNotMatch(html, /#[a-f0-9]{6}/)
})
for (const deckLabel of ['Deck', 'Submission']) for (const submitting of [false, true]) test('shared human form labels, native controls and explicit caller busy policy: ' + deckLabel + '/' + submitting, () => {
  const props = formProps({ deckLabel, submitting, submitDisabled: submitting }), tree = HumanForm(props), html = render(HumanForm, props)
  labeled(html); assert.equal((html.match(/<select\b/g) || []).length, 2); assert.equal((html.match(/<input\b/g) || []).length, 1)
  assert.equal(button(tree, submitting ? 'Assigning…' : 'Assign').disabled, submitting)
  assert.equal(button(tree, 'Cancel').disabled, undefined); assert.equal(tree.props.dismissible, undefined)
  assert.match(html, /<dialog[^>]*aria-label="Assign evaluator"/); assert.doesNotMatch(html, /<form|#[a-f0-9]{6}|fixed inset/)
})
test('shared human form raw callbacks, optional panel, empty directory and caller readiness', () => {
  const events = [], props = formProps({ evaluators: [], submitDisabled: true, evaluatorHint: 'Directory unavailable', onDeckChange: value => events.push(value), onEvaluatorChange: value => events.push(value), onPanelNameChange: value => events.push(value), onSubmit: () => events.push('submit'), onClose: () => events.push('close') })
  const tree = HumanForm(props), html = render(HumanForm, props)
  for (const label of ['Submission', 'Evaluator', 'Panel name']) field(tree, label).props.onChange({ target: { value: '  raw  ' } })
  button(tree, 'Assign').onClick(); button(tree, 'Cancel').onClick(); tree.props.onClose()
  assert.deepEqual(events, ['  raw  ', '  raw  ', '  raw  ', 'submit', 'close', 'close'])
  assert.match(html, /Directory unavailable/); assert.match(html, /Optional/); assert.equal(button(tree, 'Assign').disabled, true)
  assert.match(render(HumanForm, formProps({ evaluators: [] })), /No evaluators available/)
})
for (const owner of ['decks', 'evaluators', 'assignments']) for (const state of ['loading', 'ready', 'unavailable']) test('human queue independent read/count/action states: ' + owner + '/' + state, () => {
  const props = humanProps({ [owner + 'State']: state }), tree = HumanScreen(props), html = render(HumanScreen, props)
  labeled(html); assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.equal(button(tree, 'Assign evaluator').disabled, owner !== 'assignments' && state !== 'ready')
  assert.equal(html.includes({ decks: 'Retry review decks', evaluators: 'Retry evaluators', assignments: 'Retry assignments' }[owner]), state === 'unavailable')
  if (state !== 'ready') assert.ok(html.includes(state === 'loading' ? 'Loading' : 'Unavailable'))
  assert.doesNotMatch(html.replace(/<style>[\s\S]*?<\/style>/g, ''), /#[a-f0-9]{6}|<main|sticky|min-h-\[/)
})
test('human queue distinguishes valid empty, filtered empty, no evaluators and no assignments', () => {
  assert.match(render(HumanScreen, humanProps({ decks: [], filteredDecks: [], selectedDeck: null })), /No review decks/)
  assert.match(render(HumanScreen, humanProps({ filteredDecks: [] })), /data-state="no-matches"/)
  const html = render(HumanScreen, humanProps({ evaluators: [], assignments: [], showingAllDecksFallback: true }))
  assert.match(html, /No evaluators available/); assert.match(html, /No human assignments for this deck yet/); assert.match(html, /Showing all decks/)
  assert.equal(button(HumanScreen(humanProps({ evaluators: [] })), 'Assign evaluator').disabled, true)
})
test('human queue forwards selection/search/retry callbacks and uses existing display fallbacks', () => {
  const events = [], props = humanProps({ onSearchChange: value => events.push(value), onSelectDeck: value => events.push(value), onOpenAssignment: () => events.push('open'), onRetryAssignments: () => events.push('retry'), assignmentsState: 'unavailable' })
  const tree = HumanScreen(props)
  field(tree, 'Search review queue').props.children[1].props.onChange({ target: { value: '  raw  ' } })
  nodes(tree).find(node => node.props['aria-pressed'] === true).props.onClick()
  button(tree, 'Add evaluator').onClick(); button(tree, 'Retry assignments').onClick()
  assert.deepEqual(events, ['  raw  ', 'd1', 'open', 'retry'])
  for (const teams of [null, [], { team_name: '' }]) assert.equal(display.teamName(teams), 'Unknown Team')
  assert.equal(display.teamName([{ team_name: 'First' }, { team_name: 'Second' }]), 'First')
  assert.equal(display.formatReviewMode('unknown'), 'AI')
})

test.beforeEach(t => { t.mock.method(console, 'error', noop) })
test.afterEach(() => { for (const fixture of mounted.splice(0)) fixture.unmount() })
function mount(file, overrides) { const fixture = hookCommandFixture(file, 'default', undefined, overrides); mounted.push(fixture); return fixture }
function alerts() { const events = []; return { events, module: { toast: { success: message => events.push(['success', message]), error: message => events.push(['error', message]) } } } }
function role(config) { return { useRequireRole: roles => { config.roles = roles; return { checking: config.checking ?? false, authorized: config.authorized ?? true } } } }
function judgeFixture(config = {}) {
  const calls = [], notices = alerts()
  const supabase = { from(table) {
    const query = { table, kind: 'read', operations: [] }, chain = {}
    for (const method of ['select', 'order', 'insert', 'update', 'eq']) chain[method] = (...args) => {
      query.operations.push([method, ...args]); if (method === 'insert' || method === 'update') { query.kind = 'write'; query.payload = args[0] }; return chain
    }
    chain.then = (resolve, reject) => {
      calls.push(query)
      const custom = config.query?.(query, calls)
      return Promise.resolve(custom === undefined ? { data: query.kind === 'read' ? config.judges ?? [judge('J10'), judge('J2')]: null, error: null } : custom).then(resolve, reject)
    }
    return chain
  } }
  const fixture = mount('app/admin/judges/page.tsx', { '@/hooks/use-require-role': role(config), '@/lib/supabase': { supabase }, sonner: notices.module })
  return { fixture, config, calls, alerts: notices.events }
}
function humanFixture(config = {}) {
  const calls = [], notices = alerts()
  const authFetch = async (url, options) => {
    const call = { url, options, body: options?.body && JSON.parse(options.body) }; calls.push(call)
    const custom = config.fetch?.(url, options, calls)
    if (custom !== undefined) return custom
    if (options?.method) return response({ assignment: assignment(), approval_required: false }, 201)
    if (url === '/api/decks') return response(config.decks ?? [deck(), deck('d2')])
    if (url === '/api/admin/evaluators') return response({ data: config.evaluators ?? [evaluator()] })
    if (url.startsWith('/api/admin/human-assignments?deck_id=')) {
      const id = url.split('=').at(-1)
      return response({ data: config.assignments ?? [assignment(id)] })
    }
    assert.fail('Unexpected request: ' + url)
  }
  const fixture = mount('app/admin/human-assignments/page.tsx', { '@/hooks/use-require-role': role(config), '@/lib/api-client': { authFetch }, sonner: notices.module })
  return { fixture, config, calls, alerts: notices.events }
}
const library = c => find(c.fixture.render(), 'JudgeLibraryScreen').props
const editor = c => find(c.fixture.render(), 'JudgeEditorDialog').props
const human = c => find(c.fixture.render(), 'HumanAssignmentScreen').props
const form = c => find(c.fixture.render(), 'HumanAssignmentForm').props

for (const kind of ['judge', 'human']) for (const checking of [false, true]) test('reviewer administration role gate has no unauthorized IO: ' + kind + '/' + checking, async () => {
  const c = kind === 'judge' ? judgeFixture({ authorized: false, checking }) : humanFixture({ authorized: false, checking })
  const tree = await c.fixture.settle()
  assert.equal(c.calls.length, 0); assert.equal(tree === null, !checking)
  assert.deepEqual(c.config.roles, kind === 'judge' ? ['super_admin'] : ['super_admin', 'admin'])
})
test('judge reads preserve SDK ordering, numeric display order, search fields and statistics', async () => {
  const c = judgeFixture({ judges: [judge('J10', { status: 'archived', traits: { authoring_mode: 'prompt' }, comparison_tracks: [], persona_type: 'legacy' }), judge('J2', { current_workload: 5, role_label: 'Skeptic', title: 'Partner', firm: 'Firm', expertise: 'Health', personality: 'Careful' })] })
  await c.fixture.settle(); const props = library(c)
  assert.deepEqual(c.calls[0].operations, [['select', '*'], ['order', 'judge_id']])
  assert.deepEqual(props.judges.map(row => row.judge_id), ['J2', 'J10'])
  assert.deepEqual(props.stats, { total: 2, promptModeCount: 1, formModeCount: 1, defaultPoolCount: 1, legacyCount: 1, trackCount: 1, avgWorkload: 3.5 })
  for (const query of [' j2 ', 'skeptic', 'partner', 'firm', 'health', 'careful']) {
    library(c).onSearchChange(query); assert.deepEqual(library(c).filteredJudges.map(row => row.judge_id), ['J2'])
  }
  library(c).onSearchChange('missing'); assert.equal(library(c).filteredJudges.length, 0)
  library(c).onSearchChange(''); assert.equal(library(c).selectedJudgeId, 'J2'); assert.equal(c.calls.length, 1)
})
test('judge selection/create/edit no longer triggers reads or replaces drafts; reset and final track fallback remain', async () => {
  const c = judgeFixture(); await c.fixture.settle()
  library(c).onSelectJudge(library(c).judges[1]); await c.fixture.settle()
  assert.equal(library(c).selectedJudgeId, 'J10'); assert.equal(c.calls.length, 1)
  library(c).onEditJudge(library(c).selectedJudge); editor(c).onUpdate('name', 'Unsaved')
  await c.fixture.settle(); assert.equal(editor(c).editor.name, 'Unsaved'); assert.equal(c.calls.length, 1)
  editor(c).onReset(); assert.equal(editor(c).editor.name, 'Judge J10')
  editor(c).onToggleTrack('Others'); assert.deepEqual(editor(c).editor.comparison_tracks, ['Others'])
  editor(c).onToggleTrack('AI'); editor(c).onToggleTrack('Others'); assert.deepEqual(editor(c).editor.comparison_tracks, ['AI'])
  editor(c).onToggleTrack('AI'); assert.deepEqual(editor(c).editor.comparison_tracks, ['Others'])
  editor(c).onClose(); library(c).onCreateJudge(); await c.fixture.settle()
  assert.equal(editor(c).saveMode, 'create'); assert.equal(editor(c).editor.judge_id, 'J11'); assert.equal(c.calls.length, 1)
  editor(c).onUpdate('name', 'Draft'); editor(c).onReset(); assert.equal(editor(c).editor.name, '')
})
for (const [key, value, mode, expected] of [
  ['name', ' ', 'edit', 'Judge name is required'], ['judge_id', '', 'create', 'Judge ID is required'],
  ['judge_id', 'bad', 'create', 'Judge ID should follow the J<number> format'], ['judge_id', ' j2 ', 'create', 'Judge ID already exists'],
  ['prompt_override', ' ', 'prompt', 'Advanced instructions require evaluator-specific text'],
]) test('judge retains pre-write validation: ' + expected, async () => {
  const c = judgeFixture(); await c.fixture.settle()
  if (mode === 'create') { library(c).onCreateJudge(); editor(c).onUpdate('name', 'Valid') } else library(c).onEditJudge(library(c).selectedJudge)
  if (mode === 'prompt') editor(c).onUpdate('authoring_mode', 'prompt')
  editor(c).onUpdate(key, value); await editor(c).onSave()
  assert.equal(c.calls.filter(call => call.kind === 'write').length, 0); assert.deepEqual(c.alerts.at(-1), ['error', expected])
  assert.equal(editor(c).saving, false)
})
for (const saveMode of ['create', 'edit']) test('judge full record/trait write contract, busy unlock and preferred refresh: ' + saveMode, async () => {
  const existing = judge('J2', { hidden_calibration: 'retain', traits: { strictness: 4, risk_tolerance: 2, experience_level: 3, industry_focus: ['AI'], advanced_weight: 0.7 }, current_workload: 8 })
  const c = judgeFixture({ judges: [existing] }); await c.fixture.settle()
  if (saveMode === 'create') library(c).onCreateJudge(); else library(c).onEditJudge(library(c).selectedJudge)
  const values = { judge_id: saveMode === 'create' ? ' j3 ' : ' j2 ', name: ' Name ', role_label: ' Role ', title: ' ', firm: ' Firm ', expertise: ' Expertise ', personality: ' Personality ', investment_strategy: ' Strategy ', years_in_vc: '0', age: 'not numeric', gender: ' ', education: ' School ', display_order: '2.5', strictness: '99', risk_tolerance: '', experience_level: 'bad', industry_focus: ' AI, , Health, AI ', authoring_mode: 'prompt', prompt_override: ' Instructions ', form_notes: ' Notes ', status: 'archived', is_default_pool: false, persona_type: 'imported', comparison_tracks: ['AI'] }
  for (const [key, value] of Object.entries(values)) editor(c).onUpdate(key, value)
  const save = editor(c).onSave(); assert.equal(editor(c).saving, true); await save
  const write = c.calls.find(call => call.kind === 'write')
  const expected = { ...(saveMode === 'edit' ? existing : {}), judge_id: saveMode === 'create' ? 'J3' : 'J2', name: 'Name', role_label: 'Role', title: null, firm: 'Firm', expertise: 'Expertise', personality: 'Personality', investment_strategy: 'Strategy', years_in_vc: 0, age: null, gender: null, education: 'School', comparison_tracks: ['AI'], current_workload: saveMode === 'edit' ? 8 : 0, status: 'archived', is_default_pool: false, display_order: 2.5, persona_type: 'imported', traits: { ...(saveMode === 'edit' ? existing.traits : {}), strictness: 5, risk_tolerance: 1, experience_level: 3, industry_focus: ['AI', 'Health', 'AI'], authoring_mode: 'prompt', prompt_override: 'Instructions', form_notes: 'Notes' } }
  assert.deepEqual(write.payload, expected)
  assert.deepEqual(write.operations.map(([method]) => method), saveMode === 'create' ? ['insert'] : ['update', 'eq'])
  if (saveMode === 'edit') assert.deepEqual(write.operations.at(-1), ['eq', 'judge_id', 'J2'])
  assert.equal(c.calls.length, 3); assert.equal(find(c.fixture.render(), 'JudgeEditorDialog'), undefined)
  assert.deepEqual(c.alerts, [['success', (saveMode === 'create' ? 'Created J3' : 'Saved J2')]])
})
test('judge form mode retains undefined prompt/notes rather than silently inventing values', async () => {
  const c = judgeFixture(); await c.fixture.settle(); library(c).onEditJudge(library(c).selectedJudge)
  editor(c).onUpdate('prompt_override', 'Ignored'); editor(c).onUpdate('form_notes', ' '); await editor(c).onSave()
  const traits = c.calls.find(call => call.kind === 'write').payload.traits
  assert.equal(traits.prompt_override, undefined); assert.equal(traits.form_notes, undefined); assert.equal(traits.authoring_mode, 'form')
})
for (const transport of [false, true]) test('failed judge write retains editor/draft, unlocks and never retries: ' + transport, async () => {
  const c = judgeFixture({ query: query => query.kind === 'write' ? transport ? Promise.reject(new Error('Denied')) : { error: { message: 'Denied' } } : undefined })
  await c.fixture.settle(); library(c).onEditJudge(library(c).selectedJudge); editor(c).onUpdate('name', 'Retained'); await editor(c).onSave()
  assert.equal(editor(c).editor.name, 'Retained'); assert.equal(editor(c).saving, false); assert.equal(c.calls.length, 2)
  assert.deepEqual(c.alerts, [['error', 'Failed to save judge']])
})
for (const [label, result] of [
  ['SDK error', { data: null, error: { message: 'Denied' } }], ['transport', Promise.resolve(null)],
  ['nonarray', { data: {}, error: null }], ['bad identity', { data: [{ judge_id: 3, name: 'Bad' }], error: null }],
  ['bad name', { data: [judge('J1', { name: null })], error: null }], ['bad text', { data: [judge('J1', { expertise: 4 })], error: null }],
  ['bad workload', { data: [judge('J1', { current_workload: '4' })], error: null }], ['bad tracks', { data: [judge('J1', { comparison_tracks: [4] })], error: null }],
]) test('judge unavailable is not empty; retry is read only: ' + label, async () => {
  let failed = false
  const c = judgeFixture({ query: () => !failed ? (failed = true, label === 'transport' ? Promise.reject(new Error('Offline')) : result) : undefined })
  await c.fixture.settle(); assert.equal(library(c).readState, 'unavailable'); assert.equal(library(c).judges.length, 0)
  library(c).onSearchChange('Retained search'); library(c).onRetry(); await c.fixture.settle()
  assert.equal(library(c).readState, 'ready'); assert.equal(library(c).search, 'Retained search'); assert.equal(c.calls.length, 2); assert.ok(c.calls.every(call => call.kind === 'read'))
})
for (const data of [null, []]) test('judge successful empty/null SDK data remains a valid create context: ' + JSON.stringify(data), async () => {
  const c = judgeFixture({ query: () => ({ data, error: null }) }); await c.fixture.settle()
  assert.equal(library(c).readState, 'ready'); assert.equal(library(c).judges.length, 0); assert.equal(library(c).selectedJudge, null)
  library(c).onCreateJudge(); assert.equal(editor(c).editor.judge_id, 'J1')
})
test('judge read recovery retains open edits and disables save if the edited record disappears', async () => {
  const c = judgeFixture(); await c.fixture.settle(); library(c).onEditJudge(library(c).selectedJudge); editor(c).onUpdate('name', 'Retained draft')
  c.config.judges = [judge('J10')]; library(c).onRetry(); await c.fixture.settle()
  assert.equal(editor(c).editor.name, 'Retained draft'); assert.equal(editor(c).readReady, false); assert.equal(library(c).selectedJudge, null)
  c.config.judges = [judge('J2')]; library(c).onRetry(); await c.fixture.settle()
  assert.equal(editor(c).readReady, true); assert.equal(editor(c).editor.name, 'Retained draft')
})
test('judge overlapping retry keeps newest read and preserves selected scope', async () => {
  const pending = deferred(); let count = 0
  const c = judgeFixture({ query: () => ++count === 2 ? pending.promise : undefined }); await c.fixture.settle()
  library(c).onSelectJudge(library(c).judges[1]); library(c).onRetry(); await c.fixture.settle()
  library(c).onRetry(); await c.fixture.settle(); pending.resolve({ data: [judge('J99')], error: null }); await tick(); await c.fixture.settle()
  assert.equal(library(c).selectedJudgeId, 'J10'); assert.deepEqual(library(c).judges.map(row => row.judge_id), ['J2', 'J10'])
})
for (const kind of ['judge', 'human']) for (const cleanup of ['auth', 'unmount']) for (const failure of [false, true]) test('obsolete read completion is ignored: ' + kind + '/' + cleanup + '/' + failure, async () => {
  const pending = deferred(); let count = 0
  const config = kind === 'judge' ? { query: () => ++count === 1 ? pending.promise : undefined } : { fetch: url => url === '/api/decks' && ++count === 1 ? pending.promise : undefined }
  const c = kind === 'judge' ? judgeFixture(config) : humanFixture(config); await c.fixture.settle()
  if (cleanup === 'auth') { config.authorized = false; assert.equal(await c.fixture.settle(), null); config.authorized = true; await c.fixture.settle() } else c.fixture.unmount()
  const callsBefore = c.calls.length
  if (failure) pending.reject(new Error('Obsolete')); else pending.resolve(kind === 'judge' ? { data: [judge('J99')], error: null } : response([deck('obsolete')]))
  await tick(); const props = kind === 'judge' ? library(c) : human(c)
  assert.equal(c.calls.length, callsBefore); assert.equal(c.alerts.length, 0)
  if (cleanup === 'auth') assert.equal((kind === 'judge' ? props.judges : props.decks).some(row => (row.judge_id || row.deck_id) === (kind === 'judge' ? 'J99' : 'obsolete')), false)
  else assert.equal(kind === 'judge' ? props.readState : props.decksState, 'loading')
})

for (const owner of ['decks', 'evaluators', 'assignments']) for (const kind of ['HTTP', 'network', 'JSON', 'envelope', 'row']) test('human admin read rejects malformed/failing source: ' + owner + '/' + kind, async () => {
  const urls = { decks: '/api/decks', evaluators: '/api/admin/evaluators', assignments: '/api/admin/human-assignments?deck_id=d1' }
  const wrong = { decks: [deck('d1', { teams: { team_name: 3 } })], evaluators: [evaluator({ email: 4 })], assignments: [assignment('wrong-deck')] }
  const authFetch = async url => {
    assert.equal(url, urls[owner])
    if (kind === 'network') throw new Error('Offline')
    if (kind === 'HTTP') return response({ data: [] }, 403)
    if (kind === 'JSON') return { ok: true, json: async () => { throw new Error('Malformed JSON') } }
    return response(kind === 'envelope' ? {} : owner === 'decks' ? wrong[owner] : { data: wrong[owner] })
  }
  const reads = loadWebSource('lib/workspace/reviews/admin-read.ts', { '@/lib/api-client': { authFetch } })
  await assert.rejects(() => owner === 'decks' ? reads.readAdminReviewDecks() : owner === 'evaluators' ? reads.readAdminEvaluators() : reads.readAdminHumanAssignments('d1'))
})
test('admin deck reader permits its legacy array and data envelope with nullable/array joins', async () => {
  for (const teams of [null, [], { team_name: '' }, [{ team_name: 'First' }]]) for (const envelope of [false, true]) {
    const rows = [deck('d1', { teams })], reads = loadWebSource('lib/workspace/reviews/admin-read.ts', { '@/lib/api-client': { authFetch: async () => response(envelope ? { data: rows } : rows) } })
    assert.deepEqual(await reads.readAdminReviewDecks(), rows)
  }
})
for (const owner of ['decks', 'evaluators', 'assignments']) test('human admin valid empty is distinct from unavailable: ' + owner, async () => {
  const reads = loadWebSource('lib/workspace/reviews/admin-read.ts', { '@/lib/api-client': { authFetch: async () => response(owner === 'decks' ? [] : { data: [] }) } })
  assert.deepEqual(await (owner === 'decks' ? reads.readAdminReviewDecks() : owner === 'evaluators' ? reads.readAdminEvaluators() : reads.readAdminHumanAssignments('d1')), [])
})
for (const [owner, row] of [
  ['decks', deck('d1', { deck_id: 1 })], ['decks', deck('d1', { status: 1 })], ['decks', deck('d1', { created_at: 1 })], ['decks', deck('d1', { branch_order: '1' })], ['decks', deck('d1', { request_notes: {} })],
  ['evaluators', evaluator({ user_id: 1 })], ['evaluators', evaluator({ organization: [] })],
  ['assignments', assignment('d1', { assignment_id: null })], ['assignments', assignment('d1', { status: 4 })], ['assignments', assignment('d1', { panel_name: [] })],
]) test('human admin identity/display validation rejects rather than filtering: ' + owner + '/' + JSON.stringify(row), async () => {
  const rows = [row], reads = loadWebSource('lib/workspace/reviews/admin-read.ts', { '@/lib/api-client': { authFetch: async () => response(owner === 'decks' ? rows : { data: rows }) } })
  await assert.rejects(() => owner === 'decks' ? reads.readAdminReviewDecks() : owner === 'evaluators' ? reads.readAdminEvaluators() : reads.readAdminHumanAssignments('d1'))
})
test('human admin retains human/hybrid filter, all-deck fallback, selection and search fields', async () => {
  const c = humanFixture({ decks: [deck('ai', { requested_evaluation_mode: 'ai' }), deck('hybrid', { requested_evaluation_mode: 'hybrid', request_notes: 'Important Evidence' }), deck('human')] })
  await c.fixture.settle(); assert.deepEqual(human(c).decks.map(row => row.deck_id), ['hybrid', 'human']); assert.equal(human(c).showingAllDecksFallback, false)
  assert.equal(human(c).selectedDeckId, 'hybrid')
  for (const query of [' TEAM HYBRID ', 'evidence', 'ai + human']) { human(c).onSearchChange(query); assert.deepEqual(human(c).filteredDecks.map(row => row.deck_id), ['hybrid']) }
  human(c).onSearchChange('missing'); assert.equal(human(c).filteredDecks.length, 0); assert.equal(human(c).selectedDeckId, 'hybrid')
  human(c).onSelectDeck('human'); await c.fixture.settle(); human(c).onRetryDecks(); await c.fixture.settle(); assert.equal(human(c).selectedDeckId, 'human')
  c.config.decks = [deck('ai', { requested_evaluation_mode: 'ai' })]; human(c).onRetryDecks(); await c.fixture.settle()
  assert.equal(human(c).selectedDeckId, 'ai'); assert.equal(human(c).showingAllDecksFallback, true)
  c.config.decks = []; human(c).onRetryDecks(); await c.fixture.settle()
  assert.equal(human(c).selectedDeckId, ''); assert.equal(human(c).assignments.length, 0); assert.equal(human(c).assignmentsState, 'ready'); assert.equal(human(c).showingAllDecksFallback, false)
})
for (const owner of ['decks', 'evaluators', 'assignments']) test('human admin retry recovers one source and preserves open draft/search: ' + owner, async () => {
  let failing = false
  const urls = { decks: '/api/decks', evaluators: '/api/admin/evaluators', assignments: '/api/admin/human-assignments?deck_id=d1' }
  const c = humanFixture({ fetch: url => failing && url === urls[owner] ? response({ error: 'Offline' }, 503) : undefined }); await c.fixture.settle()
  human(c).onOpenAssignment(); form(c).onEvaluatorChange('e1'); form(c).onPanelNameChange(' Retained panel '); human(c).onSearchChange(' Retained search ')
  failing = true; human(c)[{ decks: 'onRetryDecks', evaluators: 'onRetryEvaluators', assignments: 'onRetryAssignments' }[owner]](); await c.fixture.settle()
  assert.equal(human(c)[owner + 'State'], 'unavailable')
  if (owner === 'assignments') assert.equal(human(c).assignments.length, 0)
  assert.equal(form(c).panelName, ' Retained panel '); assert.equal(form(c).evaluatorId, 'e1'); assert.equal(human(c).search, ' Retained search ')
  assert.equal(form(c).submitDisabled, owner !== 'assignments')
  const count = c.calls.length; failing = false; human(c)[{ decks: 'onRetryDecks', evaluators: 'onRetryEvaluators', assignments: 'onRetryAssignments' }[owner]](); await c.fixture.settle()
  assert.equal(c.calls.length, count + 1); assert.equal(c.calls.at(-1).url, urls[owner]); assert.equal(human(c)[owner + 'State'], 'ready')
  assert.equal(form(c).panelName, ' Retained panel '); assert.equal(form(c).evaluatorId, 'e1')
  assert.ok(c.calls.every(call => !call.options?.method))
})
for (const owner of ['decks', 'evaluators']) test('human admin initial independent failure does not block the other read: ' + owner, async () => {
  const url = owner === 'decks' ? '/api/decks' : '/api/admin/evaluators'
  const c = humanFixture({ fetch: value => value === url ? response({}, 500) : undefined }); await c.fixture.settle()
  assert.equal(human(c)[owner + 'State'], 'unavailable'); assert.equal(human(c)[(owner === 'decks' ? 'evaluators' : 'decks') + 'State'], 'ready')
  if (owner === 'evaluators') { assert.equal(human(c).selectedDeckId, 'd1'); assert.equal(human(c).assignments.length, 1) }
  assert.equal(button(HumanScreen(human(c)), 'Assign evaluator').disabled, true)
})
for (const approval of [false, true]) for (const panelName of [' Panel One ', '   ']) test('human admin exact POST and correct success/approval feedback: ' + approval + '/' + JSON.stringify(panelName), async () => {
  const c = humanFixture({ fetch: (_url, options) => options?.method ? response({ approval_required: approval, request_id: approval ? 'request1' : undefined }, approval ? 202 : 201) : undefined })
  await c.fixture.settle(); human(c).onOpenAssignment(); form(c).onEvaluatorChange('e1'); form(c).onPanelNameChange(panelName)
  const save = form(c).onSubmit(); assert.equal(form(c).submitting, true); assert.equal(form(c).submitDisabled, true); await save
  const writes = c.calls.filter(call => call.options?.method)
  assert.equal(writes.length, 1); assert.equal(writes[0].url, '/api/admin/human-assignments')
  assert.deepEqual(writes[0].options.headers, { 'Content-Type': 'application/json' }); assert.equal(writes[0].options.method, 'POST')
  assert.deepEqual(writes[0].body, { deck_id: 'd1', evaluator_user_id: 'e1', panel_name: panelName.trim() || null })
  assert.deepEqual(c.alerts, [['success', approval ? 'Approval request sent' : 'Evaluator assigned']])
  assert.equal(find(c.fixture.render(), 'HumanAssignmentForm'), undefined); assert.equal(c.calls.at(-1).url, '/api/admin/human-assignments?deck_id=d1')
  human(c).onOpenAssignment(); assert.equal(form(c).panelName, ''); assert.equal(form(c).evaluatorId, ''); assert.equal(form(c).submitting, false)
})
for (const missing of ['deck', 'evaluator']) test('human admin retains missing-ID guard without writes: ' + missing, async () => {
  const c = humanFixture(); await c.fixture.settle(); human(c).onOpenAssignment(); form(c).onEvaluatorChange(missing === 'evaluator' ? '' : 'e1')
  if (missing === 'deck') form(c).onDeckChange('')
  await form(c).onSubmit(); assert.equal(c.calls.filter(call => call.options?.method).length, 0)
  assert.deepEqual(c.alerts, [['error', 'Please select both deck and evaluator']]); assert.equal(form(c).submitting, false)
})
for (const kind of ['HTTP', 'network', 'JSON error']) test('human admin failed command retains draft, unlocks and never retries: ' + kind, async () => {
  const c = humanFixture({ fetch: (_url, options) => {
    if (!options?.method) return
    if (kind === 'network') return Promise.reject(new Error('Offline'))
    if (kind === 'JSON error') return { ok: false, json: async () => { throw new Error('Bad JSON') } }
    return response({ error: 'Denied' }, 403)
  } })
  await c.fixture.settle(); human(c).onOpenAssignment(); form(c).onEvaluatorChange('e1'); form(c).onPanelNameChange(' Retained ')
  const count = c.calls.length; await form(c).onSubmit()
  assert.equal(c.calls.length, count + 1); assert.equal(form(c).panelName, ' Retained '); assert.equal(form(c).evaluatorId, 'e1'); assert.equal(form(c).submitting, false)
  assert.equal(c.alerts.at(-1)[0], 'error')
})
test('human admin successful response with no JSON retains its previous success policy', async () => {
  const c = humanFixture({ fetch: (_url, options) => options?.method ? { ok: true, json: async () => { throw new Error('No JSON') } } : undefined })
  await c.fixture.settle(); human(c).onOpenAssignment(); form(c).onEvaluatorChange('e1'); await form(c).onSubmit()
  assert.deepEqual(c.alerts, [['success', 'Evaluator assigned']]); assert.equal(find(c.fixture.render(), 'HumanAssignmentForm'), undefined)
})
for (const failure of [false, true]) test('human admin deck switch masks old counts immediately and ignores slower old read: ' + failure, async () => {
  const pending = deferred()
  const c = humanFixture({ fetch: url => url.endsWith('deck_id=d1') ? pending.promise : undefined }); await c.fixture.settle()
  assert.equal(human(c).assignmentsState, 'loading'); human(c).onSelectDeck('d2')
  assert.equal(human(c).assignmentsState, 'loading'); assert.equal(human(c).assignments.length, 0)
  await c.fixture.settle(); assert.equal(human(c).assignments[0].deck_id, 'd2')
  if (failure) pending.reject(new Error('Old failure')); else pending.resolve(response({ data: [assignment('d1')] }))
  await tick(); await c.fixture.settle(); assert.equal(human(c).assignments[0].deck_id, 'd2'); assert.equal(c.alerts.length, 0)
})
test('human admin old command refresh cannot invalidate the current pending assignment read', async () => {
  const write = deferred(), read = deferred()
  const c = humanFixture({ fetch: (url, options) => options?.method ? write.promise : url.endsWith('deck_id=d2') ? read.promise : undefined })
  await c.fixture.settle(); human(c).onOpenAssignment(); form(c).onEvaluatorChange('e1'); const save = form(c).onSubmit()
  human(c).onSelectDeck('d2'); await c.fixture.settle(); assert.equal(human(c).assignmentsState, 'loading')
  write.resolve(response({}, 201)); await save; assert.equal(c.calls.filter(call => call.url.endsWith('deck_id=d1')).length, 1)
  read.resolve(response({ data: [assignment('d2')] })); await tick(); await c.fixture.settle()
  assert.equal(human(c).assignmentsState, 'ready'); assert.equal(human(c).assignments[0].deck_id, 'd2')
})
test('human admin overlapping current read ignores older failure without clearing new rows', async () => {
  const pending = deferred(); let count = 0
  const c = humanFixture({ fetch: url => url.endsWith('deck_id=d1') && ++count === 2 ? pending.promise : undefined }); await c.fixture.settle()
  human(c).onRetryAssignments(); await c.fixture.settle(); human(c).onRetryAssignments(); await c.fixture.settle()
  pending.reject(new Error('Old failure')); await tick(); await c.fixture.settle()
  assert.equal(human(c).assignmentsState, 'ready'); assert.equal(human(c).assignments.length, 1); assert.equal(c.alerts.length, 0)
})
test('reviewer feature views and pure drafts do not own transport, permissions or commands', () => {
  const root = path.resolve(import.meta.dirname, '..', 'src')
  for (const file of ['components/admin/judges/judge-editor-dialog.tsx', 'components/admin/judges/judge-library-screen.tsx', 'components/admin/human-review/human-assignment-screen.tsx', 'components/evaluation/human-assignment-form.tsx', 'components/evaluation/review-status-pill.tsx', 'lib/evaluation/judge-editor-draft.ts', 'lib/workspace/reviews/admin-display.ts'])
    assert.doesNotMatch(readFileSync(path.join(root, file), 'utf8'), /supabase|authFetch|useRequireRole|fetch\(|useEffect|useState/)
})
test('reviewer pane queries and semantic surfaces compile with installed Tailwind', async () => {
  const root = path.resolve(import.meta.dirname, '..', 'src')
  const sources = ['components/admin/judges/judge-editor-dialog.tsx', 'components/admin/judges/judge-library-screen.tsx', 'components/admin/human-review/human-assignment-screen.tsx', 'components/evaluation/human-assignment-form.tsx']
  const candidates = sources.flatMap(file => [...readFileSync(path.join(root, file), 'utf8').matchAll(/[\w@:[\]().%#/,\-]+/g)].map(match => match[0]))
  const compiler = await compile('@theme { --container-xl: 36rem; --container-2xl: 42rem; --container-3xl: 48rem; --container-4xl: 56rem; --container-6xl: 72rem; --color-success-surface: #dcfce7; --color-success: #14532d; --color-muted: #eeeeee; --radius-control: 1rem; } @tailwind utilities;')
  const css = compiler.build(candidates)
  for (const size of ['36rem', '48rem', '56rem', '72rem']) assert.ok(css.includes(size), size)
  assert.match(css, /background-color: var\(--color-success-surface\)/); assert.match(css, /border-radius: var\(--radius-control\)/)
})

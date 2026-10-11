import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Real SSR + explicit command/effect scheduler. Not browser focus/inert,
// React concurrency, provider processing, storage health or server authorization.
const root = path.resolve(import.meta.dirname, '..')
const source = file => readFileSync(path.join(root, 'src', file), 'utf8')
const noop = () => {}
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
  return [value, ...['children', 'actions', 'action', 'metadata', 'eyebrow'].flatMap(key => nodes(value.props[key]))]
}
const find = (tree, name) => nodes(tree).find(node => node.type?.name === name)
function field(tree, label) {
  const node = nodes(tree).find(node => node.type?.name === 'Field' && node.props.label === label)
  assert.ok(node, 'Missing field: ' + label)
  return node.props.children({ id: 'fixture-field' })
}
const file = (name = 'Revision.pdf', type = 'application/pdf') => new File(['evidence'], name, { type })
const report = { evaluation_id: 'r1', overall_score: 8 }
const branch = (patch = {}) => ({ branch_id: 'v1', branch_name: 'Revision one', status: 'uploaded', file_url: 'https://fixture.invalid/revision.pdf', content_type: 'pdf', reports: [report], latest_report: report, ...patch })
const judge = (id = 'j1', patch = {}) => ({ reviewer_id: id, name: id, ...patch })
const judges = ['j1', 'j2', 'j3', 'j4'].map(id => judge(id))
const forms = loadWebSource('components/submissions/submission-version-form.tsx')
const panels = loadWebSource('components/submissions/team-submission-panels.tsx')
const adminVersion = loadWebSource('components/admin/results/add-version-modal.tsx').AddVersionModal
const adminSetup = loadWebSource('components/admin/results/re-evaluation-modal.tsx').ReEvaluationModal
const actionDialog = loadWebSource('components/submissions/submission-action-dialog.tsx').SubmissionActionDialog
const versionProps = (patch = {}) => ({ name: '', notes: '', file: null, inputRef: { current: { click: noop } }, adding: false, onNameChange: noop, onNotesChange: noop, onFileChange: noop, onCancel: noop, onSubmit: noop, ...patch })
const setupProps = (patch = {}) => ({
  version: branch(), judges, evaluationDepth: 'fast', judgeSelection: 'random', selectedJudgeIds: [], useDifferentJudges: false,
  hasPreviousVersionsEvaluated: false, notes: '', starting: false, onEvaluationDepthChange: noop, onJudgeSelectionChange: noop,
  onSelectedJudgeIdsChange: noop, onUseDifferentJudgesChange: noop, onNotesChange: noop, onCancel: noop, onStart: noop, ...patch,
})
const teamVersionProps = (patch = {}) => ({
  branchName: '', branchNotes: '', branchFile: null, inputRef: { current: { click: noop } }, addingBranch: false,
  useDifferentJudges: false, hasPreviousVersionsEvaluated: false, onNameChange: noop, onNotesChange: noop,
  onFileChange: noop, onUseDifferentJudgesChange: noop, onCancel: noop, onSubmit: noop, ...patch,
})
const adminProps = (patch = {}) => ({
  profiles: [{ profile_id: 'p1', name: 'Original', description: 'Original guidance' }, { profile_id: 'p2', name: 'Alternative', purpose: 'Changed purpose' }],
  selectedProfileId: 'p1', currentProfileId: 'p1', evaluationDepth: 'fast', starting: false,
  onProfileChange: noop, onEvaluationDepthChange: noop, onCancel: noop, onStart: noop, ...patch,
})
test('action dialog has one associated h2/description, native modality and close-button clearance', () => {
  const html = render(actionDialog, { label: 'New version', eyebrow: 'Version', title: 'Add revised evidence', description: 'Separate history', onClose: noop, children: 'Form' })
  assert.equal((html.match(/<h2\b/g) || []).length, 1)
  const titleId = html.match(/aria-labelledby="([^"]+)"/)[1]
  const descriptionId = html.match(/aria-describedby="([^"]+)"/)[1]
  assert.ok(html.includes('id="' + titleId + '"'))
  assert.ok(html.includes('id="' + descriptionId + '"'))
  assert.match(html, /<dialog[^>]*aria-modal="true"/)
  assert.match(html, /pr-14/)
  assert.doesNotMatch(html, /<dialog[^>]*\sopen=|<main|fixed inset/)
})
test('version controls have visible associated labels/help, single PDF/image picker and no added native-required policy', () => {
  const html = render(forms.SubmissionVersionForm, versionProps())
  const inputs = [...html.matchAll(/<input[^>]*id="([^"]+)"[^>]*>/g)]
  assert.equal(inputs.length, 2)
  for (const [control, id] of inputs) {
    assert.ok(html.includes('for="' + id + '"'))
    assert.match(control, /aria-describedby="[^"]+-hint"/)
  }
  const picker = html.match(/<input[^>]*type="file"[^>]*>/)[0]
  assert.match(picker, /application\/pdf/)
  assert.match(picker, /image\/png/)
  assert.doesNotMatch(picker, /multiple|video/)
  assert.doesNotMatch(html, /required=""|sticky bottom|<h1|#[a-f0-9]{6}/)
})
for (const busy of [false, true]) test('version busy=' + busy + ' disables only create, retaining cancellation and current callbacks', () => {
  const html = render(forms.SubmissionVersionForm, versionProps({ adding: busy }))
  assert.match(html, new RegExp('aria-busy="' + busy + '"'))
  const submit = html.match(/<button[^>]*type="submit"[^>]*>/)[0]
  assert.equal(submit.includes('disabled=""'), busy)
  assert.match(submit, /h-auto/)
  assert.match(submit, /min-h-10/)
  assert.match(submit, /whitespace-normal/)
  assert.equal((html.match(/disabled=""/g) || []).length, busy ? 1 : 0)
  assert.match(html, />Cancel<\/button>/)
})
for (const [name, type, title] of [['Revision.pdf', 'application/pdf', 'PDF'], ['Revision.png', 'image/png', 'Image']]) test('version file metadata retains original filename and material type ' + title, () => {
  const html = render(forms.SubmissionVersionForm, versionProps({ file: file(name, type) }))
  assert.match(html, new RegExp(name.replace('.', '\\.')))
  assert.ok(html.includes(title + ' ·'))
})
test('version form forwards raw drafts, selected/null file, event and cancel without validation or IO', () => {
  const events = [], submitted = { preventDefault: noop }
  const tree = forms.SubmissionVersionForm(versionProps({
    onNameChange: value => events.push(['name', value]), onNotesChange: value => events.push(['notes', value]),
    onFileChange: value => events.push(['file', value]), onCancel: () => events.push(['cancel']), onSubmit: value => events.push(['submit', value]),
  }))
  field(tree, 'Version label').props.onChange({ target: { value: '  Raw name  ' } })
  field(tree, 'What changed').props.onChange({ target: { value: '  Raw notes  ' } })
  const picker = nodes(tree).find(node => node.type === 'input' && node.props.type === 'file')
  const selected = file()
  picker.props.onChange({ target: { files: [selected] } })
  picker.props.onChange({ target: { files: [] } })
  nodes(tree).find(node => node.type === 'form').props.onSubmit(submitted)
  find(tree, 'SubmissionDetailFooter').props.secondaryAction()
  tree.props.onClose()
  assert.deepEqual(events, [['name', '  Raw name  '], ['notes', '  Raw notes  '], ['file', selected], ['file', null], ['submit', submitted], ['cancel'], ['cancel']])
})
test('team add-version fresh-judge visibility stays based only on previous reports', () => {
  assert.doesNotMatch(render(panels.AddVersionPanel, teamVersionProps()), /Use fresh judges/)
  const html = render(panels.AddVersionPanel, teamVersionProps({ hasPreviousVersionsEvaluated: true, useDifferentJudges: true }))
  assert.match(html, /Use fresh judges/)
  assert.match(html, /type="checkbox"[^>]*checked=""/)
  assert.match(html, /Carry this into evaluation/)
})
test('fresh-judge checkbox has an implicit visible label, associated description and native checked callback', () => {
  const events = []
  const props = { checked: true, description: 'Avoid prior reviewers.', onChange: value => events.push(value) }
  const html = render(forms.SubmissionFreshJudgesField, props)
  assert.match(html, /<label[^>]*>[\s\S]*type="checkbox"[\s\S]*Use fresh judges[\s\S]*<\/label>/)
  const descriptionId = html.match(/aria-describedby="([^"]+)"/)[1]
  assert.ok(html.includes('id="' + descriptionId + '"'))
  const fixtureForms = loadWebSource('components/submissions/submission-version-form.tsx', { react: { ...React, useId: () => 'fixture-checkbox' } })
  const checkbox = nodes(fixtureForms.SubmissionFreshJudgesField(props)).find(node => node.type === 'input')
  checkbox.props.onChange({ target: { checked: false } })
  checkbox.props.onChange({ target: { checked: true } })
  assert.deepEqual(events, [false, true])
})
test('admin version wrapper retains its distinct copy and no fresh-judge option', () => {
  const props = teamVersionProps()
  const html = render(adminVersion, { ...props, adding: true })
  assert.match(html, /Add a revised pitch/)
  assert.match(html, /Version 2, investor revision/)
  assert.match(html, /Optional short note for the version history/)
  assert.doesNotMatch(html, /Use fresh judges/)
})
for (const manual of [false, true]) for (const existing of [false, true]) for (const previous of [false, true]) test('setup fresh-judge policy: manual=' + manual + ' existing=' + existing + ' previous=' + previous, () => {
  const html = render(panels.EvaluationSetupPanel, setupProps({ judgeSelection: manual ? 'manual' : 'random', version: branch({ latest_report: existing ? report : null }), hasPreviousVersionsEvaluated: previous }))
  assert.equal(html.includes('Use fresh judges'), !manual && (existing || previous))
  assert.ok(html.includes(existing ? 'Re-evaluate this version' : 'Start evaluation'))
})
test('setup notes are label-associated; choices are named pressed button groups and pane-width sized', () => {
  const html = render(panels.EvaluationSetupPanel, setupProps())
  for (const label of ['Judge selection', 'Evaluation depth']) assert.ok(html.includes('aria-label="' + label + '"'))
  const id = html.match(/<textarea[^>]*id="([^"]+)"/)[1]
  assert.ok(html.includes('for="' + id + '"'))
  assert.match(html, /@sm:grid-cols-2/)
  assert.doesNotMatch(html, /(?:class="| )sm:grid-cols-2(?: |")/) // Viewport-only legacy class.
})
for (const count of [0, 1, 2, 3]) test('manual setup retains exactly-three start guard and unselected-card limit at ' + count, () => {
  const tree = panels.EvaluationSetupPanel(setupProps({ judgeSelection: 'manual', selectedJudgeIds: judges.slice(0, count).map(judge => judge.reviewer_id) }))
  const footer = find(tree, 'SubmissionDetailFooter')
  assert.equal(footer.props.primaryDisabled, count !== 3)
  assert.equal(nodes(tree).find(node => node.type?.name === 'SubmissionJudgeCard' && node.props.judge.reviewer_id === 'j4').props.disabled, count === 3)
})
test('manual card callback toggles IDs, allows deselection and cannot exceed three', () => {
  const events = []
  let tree = panels.EvaluationSetupPanel(setupProps({ judgeSelection: 'manual', selectedJudgeIds: ['j1', 'j2', 'j3'], onSelectedJudgeIdsChange: value => events.push(value) }))
  const cards = nodes(tree).filter(node => node.type?.name === 'SubmissionJudgeCard')
  cards[3].props.onToggle()
  cards[1].props.onToggle()
  tree = panels.EvaluationSetupPanel(setupProps({ judgeSelection: 'manual', selectedJudgeIds: ['j1'], onSelectedJudgeIdsChange: value => events.push(value) }))
  nodes(tree).find(node => node.type?.name === 'SubmissionJudgeCard' && node.props.judge.reviewer_id === 'j2').props.onToggle()
  assert.deepEqual(events, [['j1', 'j3'], ['j1', 'j2']])
})
for (const custom of [false, true]) test('version cards retain top-two expertise, omit investment copy and opt-in custom badge=' + custom, () => {
  const html = render(panels.EvaluationSetupPanel, setupProps({ judgeSelection: 'manual', showCustomBadge: custom,
    judges: [judge('j1', { source: 'custom', expertise: 'First, Second, Third', investment_strategy: 'Omitted strategy' })] }))
  assert.match(html, /First/)
  assert.match(html, /Second/)
  assert.doesNotMatch(html, /Third|Omitted strategy/)
  assert.equal(html.includes('>Custom</span>'), custom)
})
for (const state of ['loading', 'ready', 'unavailable']) test('manual reviewer read state=' + state + ' differs from missing data', () => {
  const html = render(panels.EvaluationSetupPanel, setupProps({ judgeSelection: 'manual', reviewerState: state, judges: [], onRetryReviewers: noop }))
  assert.equal(html.includes('Loading reviewers'), state === 'loading')
  assert.equal(html.includes('Reviewers could not be loaded'), state === 'unavailable')
  assert.equal(html.includes('Retry reviewers'), state === 'unavailable')
  assert.equal(html.includes('Judges not available'), state === 'ready')
})
for (const status of ['queued', 'running', 'completed', 'partial', 'failed']) test('progress terminal/close/retry policy remains ' + status, () => {
  const props = { job: { status, current_step: 'read_material', error_message: 'Worker denied' }, events: [], retrying: false, onRetry: noop, onClose: noop }
  const tree = panels.EvaluationProgressPanel(props)
  const canClose = ['completed', 'partial', 'failed'].includes(status)
  assert.equal(tree.props.dismissible, canClose)
  assert.equal(tree.props.showCloseButton, canClose)
  const html = render(panels.EvaluationProgressPanel, props)
  assert.equal(html.includes('aria-label="Close"'), canClose)
  assert.equal(html.includes('Try again'), status === 'failed')
  assert.equal(html.includes('View report'), ['completed', 'partial'].includes(status))
  assert.equal(html.includes('Worker denied'), status === 'failed')
  assert.doesNotMatch(html, /usually takes about a minute/)
})
test('failed progress delegates retry/close and preserves retry lock', () => {
  const events = []
  const tree = panels.EvaluationProgressPanel({ job: { status: 'failed', current_step: 'stop' }, events: [], retrying: true, onRetry: () => events.push('retry'), onClose: () => events.push('close') })
  const controls = nodes(tree).filter(node => node.props.onClick)
  assert.equal(controls[0].props.disabled, true)
  controls[0].props.onClick(); controls[1].props.onClick()
  assert.deepEqual(events, ['retry', 'close'])
})
for (const changed of [false, true]) test('admin setup keeps profile/current-report distinction and no manual judge selector changed=' + changed, () => {
  const html = render(adminSetup, adminProps({ selectedProfileId: changed ? 'p2' : 'p1' }))
  assert.equal(html.includes('Current report profile'), !changed)
  assert.equal(html.includes('instead of reusing the previous panel'), changed)
  assert.ok(html.includes(changed ? 'Changed purpose' : 'Original guidance'))
  const id = html.match(/<select[^>]*id="([^"]+)"/)[1]
  assert.ok(html.includes('for="' + id + '"'))
  assert.match(html, /Original · current report/)
  assert.doesNotMatch(html, /Manual evaluation judges|Choose judges|Use fresh judges/)
})
test('admin setup callbacks preserve exact profile/depth/start/cancel; busy does not disable cancellation', () => {
  const events = []
  const tree = adminSetup(adminProps({ starting: true, onProfileChange: value => events.push(['profile', value]), onEvaluationDepthChange: value => events.push(['depth', value]), onStart: () => events.push(['start']), onCancel: () => events.push(['cancel']) }))
  field(tree, 'Evaluation profile').props.onChange({ target: { value: 'p2' } })
  find(tree, 'OptionCards').props.onChange('detailed')
  const footer = find(tree, 'SubmissionDetailFooter')
  assert.equal(footer.props.primaryDisabled, true)
  footer.props.primaryAction(); footer.props.secondaryAction(); tree.props.onClose()
  assert.deepEqual(events, [['profile', 'p2'], ['depth', 'detailed'], ['start'], ['cancel'], ['cancel']])
})

const previousWindow = global.window
global.window = { setInterval: () => 1, clearInterval: noop }
const mounted = []
test.afterEach(() => { for (const fixture of mounted.splice(0)) fixture.unmount() })
test.after(() => { if (previousWindow === undefined) delete global.window; else global.window = previousWindow })

function workflowFixture(kind = 'personal', config = {}) {
  const calls = [], uploads = [], notices = [], routes = []
  const user = config.authenticated === false ? null : { id: 'u1' }
  const router = { replace: url => routes.push(['replace', url]), push: url => routes.push(['push', url]) }
  let created = false
  const request = async (url, options) => {
    calls.push({ url, options, body: options?.body ? JSON.parse(options.body) : undefined })
    const custom = config.fetch?.(url, options)
    if (custom !== undefined) return await custom
    if (!options) {
      if (url.startsWith('/api/user/reviewers')) return response({ data: judges })
      if (url.startsWith('/api/user/evaluation-jobs/')) return response({ job: { job_id: 'job1', status: 'queued', current_step: 'preparing' }, events: [] })
      if (url === '/api/user/submissions/s1' || url === '/api/user/team-submissions/s1') return response({ submission: { submission_id: 's1', title: 'Pitch' }, branches: [branch(), ...(created ? [branch({ branch_id: 'new-v', branch_name: 'New revision', latest_report: null, reports: [] })] : [])] })
    } else {
      if (/\/versions$/.test(url)) { created = true; return response({ version_id: 'new-v' }) }
      if (/\/evaluate$/.test(url)) return response({ job_id: 'job1' })
      if (/\/retry$/.test(url)) return response({})
    }
    assert.fail('Unexpected HTTP: ' + url)
  }
  const storage = {
    async upload(storagePath, blob) { uploads.push({ storagePath, blob }); return { error: config.uploadError || null } },
    getPublicUrl: storagePath => ({ data: { publicUrl: 'https://storage.invalid/' + storagePath } }),
  }
  const overrides = {
    '@/lib/api-client': { authFetch: request },
    '@/lib/supabase': { supabase: { storage: { from: bucket => { assert.equal(bucket, 'pitch-decks'); return storage } } } },
    '@/components/layout/auth-provider': { useAuth: () => ({ user, loading: !!config.authLoading }) },
    'next/navigation': { useRouter: () => router },
    sonner: { toast: { error: message => notices.push(['error', message]), success: message => notices.push(['success', message]) } },
  }
  const props = kind === 'personal' ? { params: { id: 's1' } } : { deckId: 's1', authorized: config.authorized !== false, context: config.context || { kind: 'standalone' } }
  const fixture = hookCommandFixture(kind === 'personal' ? 'app/user/submissions/[id]/page.tsx' : 'lib/workspace/submissions/client/use-team-submission-detail.ts',
    kind === 'personal' ? 'default' : 'useTeamSubmissionDetail', props, overrides, { useResource: value => value })
  mounted.push(fixture)
  return { fixture, props, calls, uploads, notices, routes, kind }
}
function openVersion(context, state) {
  if (context.kind === 'personal') {
    find(state, 'SubmissionReadingHeader').props.onNewVersion()
    return find(context.fixture.render(), 'SubmissionVersionForm').props
  }
  state.setShowAddBranch(true)
  return context.fixture.render()
}
function draft(context, state, { name = '  New revision  ', notes = '  Changed  ', chosen = file() } = {}) {
  const owner = openVersion(context, state)
  if (context.kind === 'personal') { owner.onNameChange(name); owner.onNotesChange(notes); owner.onFileChange(chosen) }
  else { owner.setBranchName(name); owner.setBranchNotes(notes); owner.setBranchFile(chosen) }
  return context.kind === 'personal' ? find(context.fixture.render(), 'SubmissionVersionForm').props : context.fixture.render()
}
const create = (context, state) => context.kind === 'personal' ? state.onSubmit({ preventDefault: noop }) : state.handleAddBranch({ preventDefault: noop })
function setup(context, state) {
  if (context.kind === 'personal') {
    find(state, 'SubmissionReadingHeader').props.onEvaluation()
    return find(context.fixture.render(), 'EvaluationSetupPanel').props
  }
  return state
}
for (const kind of ['personal', 'team']) test(kind + ' route/controller gate prevents protected reads before authentication', async () => {
  const c = workflowFixture(kind, kind === 'personal' ? { authenticated: false } : { authorized: false })
  const state = await c.fixture.settle()
  assert.equal(c.calls.length, 0)
  if (kind === 'personal') { assert.equal(state, null); assert.deepEqual(c.routes, [['replace', '/auth/login']]) }
})
for (const kind of ['personal', 'team']) for (const material of ['pdf', 'image']) test(kind + ' revised ' + material + ' retains payload, storage path and evaluation handoff', async () => {
  const c = workflowFixture(kind)
  let state = await c.fixture.settle()
  const form = draft(c, state, { chosen: file(material === 'pdf' ? 'Revision.pdf' : 'Revision.png', material === 'pdf' ? 'application/pdf' : 'image/png') })
  await create(c, form)
  state = await c.fixture.settle()
  const call = c.calls.find(call => /\/versions$/.test(call.url))
  assert.equal(call.url, kind === 'personal' ? '/api/user/submissions/s1/versions' : '/api/user/team-submissions/s1/versions')
  assert.deepEqual(call.body, { version_name: 'New revision', notes: 'Changed', file_url: 'https://storage.invalid/' + c.uploads[0].storagePath, content_type: material, requested_evaluation_mode: 'ai' })
  assert.match(c.uploads[0].storagePath, new RegExp('^' + (kind === 'personal' ? 'customer' : 'user-team') + '-versions/s1/' + material + 's/'))
  if (kind === 'personal') {
    const panel = find(state, 'EvaluationSetupPanel')
    assert.ok(panel)
    assert.equal(panel.props.showCustomBadge, true)
    assert.equal(panel.props.version.branch_id, 'new-v')
  } else { assert.equal(state.showEvaluationPanel, true); assert.equal(state.selectedBranch.branch_id, 'new-v') }
})
for (const kind of ['personal', 'team']) for (const failure of ['missing-name', 'missing-file', 'unsupported', 'storage']) test(kind + ' creation ' + failure + ' preserves draft and releases busy state', async () => {
  const c = workflowFixture(kind, { uploadError: failure === 'storage' ? { message: 'Storage denied' } : null })
  let state = await c.fixture.settle()
  const form = draft(c, state, { name: failure === 'missing-name' ? '  ' : 'New', chosen: failure === 'missing-file' ? null : failure === 'unsupported' ? file('Video.mp4', 'video/mp4') : file() })
  await create(c, form)
  state = await c.fixture.settle()
  assert.equal(c.calls.filter(call => call.options).length, 0)
  assert.equal(c.uploads.length, failure === 'storage' ? 1 : 0)
  assert.ok(c.notices.some(([kind]) => kind === 'error'))
  if (kind === 'personal') assert.equal(find(state, 'SubmissionVersionForm').props.adding, false)
  else { assert.equal(state.showAddBranch, true); assert.equal(state.addingBranch, false) }
})
for (const kind of ['personal', 'team']) test(kind + ' new-version handoff retains its fresh-judge reset difference', async () => {
  const c = workflowFixture(kind)
  let state = await c.fixture.settle()
  const evaluation = setup(c, state)
  if (kind === 'personal') { evaluation.onUseDifferentJudgesChange(true); evaluation.onEvaluationDepthChange('detailed'); evaluation.onNotesChange('Old notes') }
  else { evaluation.setUseDifferentJudges(true); evaluation.setEvaluationDepth('detailed'); evaluation.setEvaluationNotes('Old notes') }
  const form = draft(c, c.fixture.render())
  await create(c, form)
  state = await c.fixture.settle()
  const settings = kind === 'personal' ? find(state, 'EvaluationSetupPanel').props : state
  assert.equal(settings.useDifferentJudges, kind === 'team')
  assert.equal(settings.evaluationDepth, 'fast')
  assert.equal(kind === 'personal' ? settings.notes : settings.evaluationNotes, '')
  assert.equal(kind === 'personal' ? settings.judgeSelection : settings.reviewerSelection, 'random')
})
for (const kind of ['personal', 'team']) test(kind + ' evaluation body keeps selected depth, fresh judges, notes and distinct endpoint', async () => {
  const c = workflowFixture(kind)
  const state = await c.fixture.settle()
  const panel = setup(c, state)
  if (kind === 'personal') { panel.onUseDifferentJudgesChange(true); panel.onEvaluationDepthChange('detailed'); panel.onNotesChange('  Focus evidence  ') }
  else { panel.setUseDifferentJudges(true); panel.setEvaluationDepth('detailed'); panel.setEvaluationNotes('  Focus evidence  ') }
  const current = c.fixture.render()
  if (kind === 'personal') await find(current, 'EvaluationSetupPanel').props.onStart()
  else await current.handleRunEvaluation('v1')
  const call = c.calls.find(call => /\/evaluate$/.test(call.url))
  assert.equal(call.url, '/api/user/' + (kind === 'personal' ? 'versions' : 'team-versions') + '/v1/evaluate')
  assert.deepEqual(call.body, { mode: 'standard', evaluation_depth: 'detailed', reviewer_selection: 'random', judge_ids: [], avoid_previous_judges: true, user_notes: 'Focus evidence' })
})
for (const kind of ['personal', 'team']) for (const count of [2, 3, 4]) test(kind + ' manual evaluation retains command-level exactly-three guard at ' + count, async () => {
  const c = workflowFixture(kind)
  const panel = setup(c, await c.fixture.settle())
  const ids = judges.slice(0, count).map(judge => judge.reviewer_id)
  if (kind === 'personal') { panel.onJudgeSelectionChange('manual'); panel.onSelectedJudgeIdsChange(ids); panel.onUseDifferentJudgesChange(true) }
  else { panel.setReviewerSelection('manual'); panel.setSelectedReviewerIds(ids); panel.setUseDifferentJudges(true) }
  const state = c.fixture.render()
  if (kind === 'personal') await find(state, 'EvaluationSetupPanel').props.onStart()
  else await state.handleRunEvaluation('v1')
  const mutations = c.calls.filter(call => call.options)
  assert.equal(mutations.length, count === 3 ? 1 : 0)
  if (count === 3) assert.deepEqual(mutations[0].body, {
    mode: 'standard', evaluation_depth: 'fast', reviewer_selection: 'manual', judge_ids: ids,
    avoid_previous_judges: true, user_notes: null,
  })
  else assert.ok(c.notices.some(([type, message]) => type === 'error' && message === 'Choose exactly 3 judges'))
})
for (const kind of ['personal', 'team']) test(kind + ' version HTTP failure retains draft and does not hand off to evaluation', async () => {
  const c = workflowFixture(kind, { fetch: (url, options) => options && /\/versions$/.test(url) ? response({ error: 'Version denied' }, false) : undefined })
  const form = draft(c, await c.fixture.settle())
  await create(c, form)
  const state = await c.fixture.settle()
  assert.equal(c.uploads.length, 1) // Unknown acknowledgement must not delete a possibly committed file.
  assert.equal(c.calls.filter(call => call.options).length, 1)
  assert.ok(c.notices.some(([type, message]) => type === 'error' && message.startsWith('Version denied') && /reload submissions before retrying/.test(message)))
  if (kind === 'personal') {
    const retained = find(state, 'SubmissionVersionForm').props
    assert.equal(retained.name, '  New revision  ')
    assert.equal(retained.adding, false)
    assert.equal(find(state, 'EvaluationSetupPanel'), undefined)
  } else {
    assert.equal(state.branchName, '  New revision  ')
    assert.equal(state.addingBranch, false)
    assert.equal(state.showAddBranch, true)
    assert.equal(state.showEvaluationPanel, false)
  }
})
for (const kind of ['personal', 'team']) test(kind + ' evaluation HTTP failure keeps setup available and releases start lock without retry mutation', async () => {
  const c = workflowFixture(kind, { fetch: (url, options) => options && /\/evaluate$/.test(url) ? response({ error: 'Evaluation denied' }, false) : undefined })
  const panel = setup(c, await c.fixture.settle())
  if (kind === 'team') panel.setShowEvaluationPanel(true)
  const state = c.fixture.render()
  if (kind === 'personal') await find(state, 'EvaluationSetupPanel').props.onStart()
  else await state.handleRunEvaluation('v1')
  const retained = await c.fixture.settle()
  assert.equal(c.calls.filter(call => call.options).length, 1)
  assert.ok(c.notices.some(([type, message]) => type === 'error' && message === 'Evaluation denied'))
  if (kind === 'personal') {
    assert.equal(find(retained, 'EvaluationSetupPanel').props.starting, false)
    assert.equal(find(retained, 'EvaluationProgressPanel'), undefined)
  } else { assert.equal(retained.showEvaluationPanel, true); assert.equal(retained.runningBranchId, null); assert.equal(retained.activeJob, null) }
})
for (const kind of ['personal', 'team']) test(kind + ' reviewer loading transitions to a validated ready read', async () => {
  const pending = deferred()
  const c = workflowFixture(kind, { fetch: url => url.startsWith('/api/user/reviewers') ? pending.promise : undefined })
  const panel = setup(c, await c.fixture.settle())
  assert.equal(panel.reviewerState, 'loading')
  pending.resolve(response({ data: judges }))
  await tick()
  const state = await c.fixture.settle()
  assert.equal(kind === 'personal' ? find(state, 'EvaluationSetupPanel').props.reviewerState : state.reviewerState, 'ready')
})
for (const kind of ['personal', 'team']) test(kind + ' scoped custom reviewers retain their distinct automatic selection policy', async () => {
  const reviewers = [judge('system-one'), judge('custom-one', { source: 'custom' }), judge('system-two'), judge('system-three')]
  const c = workflowFixture(kind, { fetch: url => {
    if (url === '/api/user/submissions/s1' || url === '/api/user/team-submissions/s1') return response({ submission: { submission_id: 's1', title: 'Pitch' }, branches: [branch({ cohort_id: 'cohort/one' })] })
    if (url.startsWith('/api/user/reviewers')) return response({ data: reviewers })
  } })
  const panel = setup(c, await c.fixture.settle())
  assert.ok(c.calls.some(call => call.url === '/api/user/reviewers?cohort_id=cohort%2Fone'))
  assert.equal(kind === 'personal' ? panel.judgeSelection : panel.reviewerSelection, kind === 'personal' ? 'manual' : 'random')
  assert.deepEqual(kind === 'personal' ? panel.selectedJudgeIds : panel.selectedReviewerIds, kind === 'personal' ? ['custom-one', 'system-one', 'system-two'] : [])
})
for (const lateFailure of [false, true]) test('personal reviewer cleanup ignores obsolete generic ' + (lateFailure ? 'failure' : 'success'), async () => {
  const old = deferred()
  const currentJudges = [judge('new-custom', { source: 'custom' }), judge('new-system-one'), judge('new-system-two')]
  const c = workflowFixture('personal', { fetch: url => {
    if (url === '/api/user/submissions/s1') return response({ submission: { submission_id: 's1', title: 'Pitch' }, branches: [branch({ cohort_id: 'current' })] })
    if (url === '/api/user/reviewers') return old.promise
    if (url.endsWith('cohort_id=current')) return response({ data: currentJudges })
  } })
  let panel = setup(c, await c.fixture.settle())
  assert.equal(panel.reviewerState, 'ready')
  assert.deepEqual(panel.selectedJudgeIds, currentJudges.map(judge => judge.reviewer_id))
  if (lateFailure) old.reject(new Error('Old denied')); else old.resolve(response({ data: [judge('old-custom', { source: 'custom' })] }))
  await tick()
  panel = find(await c.fixture.settle(), 'EvaluationSetupPanel').props
  assert.equal(panel.reviewerState, 'ready')
  assert.deepEqual(panel.judges.map(judge => judge.reviewer_id), currentJudges.map(judge => judge.reviewer_id))
  assert.deepEqual(panel.selectedJudgeIds, currentJudges.map(judge => judge.reviewer_id))
})
for (const kind of ['personal', 'team']) for (const failure of ['HTTP', 'network', 'malformed']) test(kind + ' reviewer ' + failure + ' is unavailable and retry is read-only', async () => {
  let attempts = 0
  const c = workflowFixture(kind, { fetch: url => {
    if (!url.startsWith('/api/user/reviewers')) return
    if (++attempts > 1) return response({ data: [] })
    if (failure === 'network') return Promise.reject(new Error('Offline'))
    return response(failure === 'malformed' ? {} : { error: 'Denied' }, failure !== 'HTTP')
  } })
  let state = await c.fixture.settle()
  const panel = setup(c, state)
  assert.equal(panel.reviewerState, 'unavailable')
  if (kind === 'personal') panel.onRetryReviewers()
  else panel.retryReviewers()
  state = await c.fixture.settle()
  assert.equal(kind === 'personal' ? find(state, 'EvaluationSetupPanel').props.reviewerState : state.reviewerState, 'ready')
  assert.equal(attempts, 2)
  assert.equal(c.calls.filter(call => call.options).length, 0)
})
for (const lateFailure of [false, true]) test('team reviewer cleanup ignores obsolete scope ' + (lateFailure ? 'failure' : 'success'), async () => {
  const old = deferred()
  const c = workflowFixture('team', { context: { kind: 'team', cohortId: 'old', canManage: true }, fetch: url => {
    if (url.endsWith('cohort_id=old')) return old.promise
    if (url.endsWith('cohort_id=new')) return response({ data: [judge('new')] })
  } })
  await c.fixture.settle()
  let state = await c.fixture.settle({ ...c.props, context: { kind: 'team', cohortId: 'new', canManage: true } })
  assert.deepEqual(state.reviewers.map(judge => judge.reviewer_id), ['new'])
  if (lateFailure) old.reject(new Error('Old denied')); else old.resolve(response({ data: [judge('old')] }))
  await tick()
  state = await c.fixture.settle()
  assert.equal(state.reviewerState, 'ready')
  assert.deepEqual(state.reviewers.map(judge => judge.reviewer_id), ['new'])
})
test('team viewer context still performs no reviewer read even after read retry', async () => {
  const c = workflowFixture('team', { context: { kind: 'team', cohortId: 'cohort', canManage: false } })
  let state = await c.fixture.settle()
  assert.equal(state.reviewerState, 'unavailable')
  state.retryReviewers()
  state = await c.fixture.settle()
  assert.equal(c.calls.filter(call => call.url.startsWith('/api/user/reviewers')).length, 0)
})
test('version pattern ownership excludes IO and duplicate route-local form implementations', async () => {
  for (const owner of ['components/submissions/submission-version-form.tsx', 'components/submissions/submission-action-dialog.tsx', 'components/submissions/team-submission-panels.tsx', 'components/admin/results/add-version-modal.tsx', 'components/admin/results/re-evaluation-modal.tsx']) {
    assert.doesNotMatch(source(owner), /authFetch|supabase|fetch\(|\.upload\(|fixed inset|<button\b|@@/)
  }
  assert.doesNotMatch(source('app/user/submissions/[id]/page.tsx'), /function AddFilePanel|function EvaluationSetupPanel|function EvaluationProgressPanel/)
  const compiler = await compile('@theme { --container-sm:24rem; --spacing:.25rem; --color-primary:#9fe870; } @tailwind utilities;')
  const css = compiler.build(['@sm:grid-cols-2', 'accent-primary', 'min-h-11', 'pr-14', 'rounded-[var(--radius-control)]'])
  assert.match(css, /@container \(width >= 24rem\)/)
  assert.match(css, /accent-color: var\(--color-primary\)/)
  assert.match(css, /var\(--radius-control\)/)
})

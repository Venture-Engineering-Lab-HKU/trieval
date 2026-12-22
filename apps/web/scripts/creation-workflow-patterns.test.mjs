import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Real React SSR + explicit command scheduler, not a browser/concurrent React,
// live authorization, provider, storage or transaction test.
const root = path.resolve(import.meta.dirname, '..')
const source = file => readFileSync(path.join(root, 'src', file), 'utf8')
const noop = () => {}
const response = (body, ok = true) => ({ ok, json: async () => body })
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props))
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!React.isValidElement(value)) return []
  return [value, ...['children', 'action', 'actions', 'sidebar', 'metadata', 'eyebrow'].flatMap(key => nodes(value.props[key]))]
}
function text(value) {
  if (value == null || typeof value === 'boolean') return ''
  if (Array.isArray(value)) return value.map(text).join('')
  if (React.isValidElement(value)) return text(value.props.children)
  return String(value)
}
const find = (tree, name) => nodes(tree).find(node => node.type?.name === name)
function field(tree, label) {
  const node = nodes(tree).find(node => node.type?.name === 'Field' && node.props.label === label)
  assert.ok(node, 'Missing field: ' + label)
  return node.props.children({ id: 'fixture-field' })
}
function action(tree, label) {
  const node = nodes(tree).find(node => node.props.onClick && text(node) === label)
  assert.ok(node, 'Missing action: ' + label)
  return node.props.onClick()
}
function options(tree, label) {
  const node = nodes(tree).find(node => node.type?.name === 'OptionCards' && node.props.label === label)
  assert.ok(node, 'Missing options: ' + label)
  return node.props
}
const file = (name = 'Pitch.pdf', type = 'application/pdf') => new File(['material'], name, { type, lastModified: 42 })
const judge = (id = 'j1', patch = {}) => ({ reviewer_id: id, name: id, expertise: 'First, Second, Third, Fourth', ...patch })
const judges = ['j1', 'j2', 'j3', 'j4'].map(id => judge(id))
const defaultJudges = ['J101', 'J102', 'J103', 'J104', 'J105', 'J106', 'J107', 'J108', 'J109', 'J110'].map(id => judge(id))
const wizard = loadWebSource('components/submissions/submission-wizard.tsx')
const card = loadWebSource('components/submissions/submission-judge-card.tsx').SubmissionJudgeCard
const progress = loadWebSource('components/submissions/submission-creation-progress.tsx').SubmissionCreationProgress
const pdfRedaction = loadWebSource('lib/media/pdf-redaction.ts')
const evaluationProfiles = loadWebSource('lib/profiles/evaluation-profiles.ts', {
  '@/lib/profiles/settings-manager': {
    getDefaultSettings: () => ({}),
    getEffectiveCohortEvaluationSettings: async () => ({}),
    getEffectiveEvaluationSettings: async () => ({}),
  },
  '@/lib/llm/llm-providers': { DEFAULT_LLM_PROVIDER: 'gemini' },
})

test('virtual system profile exposes the official ten-judge panel', () => {
  assert.deepEqual(evaluationProfiles.getVirtualSystemEvaluationProfile().default_system_judge_ids, [
    'J101', 'J102', 'J103', 'J104', 'J105', 'J106', 'J107', 'J108', 'J109', 'J110',
  ])
})

test('automatic PDF redaction normalizes phrases, counts matches and preserves protected filenames', () => {
  assert.deepEqual(pdfRedaction.parsePdfRedactionTerms(' Founder name \nCustomer A\nFounder name\n'), ['Founder name', 'Customer A'])
  assert.equal(pdfRedaction.redactedPdfFileName('Private Pitch.pdf'), 'Private Pitch-redacted.pdf')
  assert.equal(pdfRedaction.redactedPdfFileName('Private Pitch-redacted.pdf'), 'Private Pitch-redacted.pdf')
  assert.equal(pdfRedaction.countPdfRedactions({ pages: [{ redactions: 1 }, { redactions: 2 }] }), 3)
})

test('wizard has one page heading, section hierarchy, visible stepper and truthful phase count', () => {
  const html = render(wizard.SubmissionWizardPage, {
    sidebar: React.createElement(wizard.SubmissionWizardSidebar, { eyebrow: 'New', title: 'Create a submission', description: 'Add material', currentStep: 2, stepCount: 3, steps: ['Read', 'Panel', 'Score', 'Report'].map(label => ({ label, detail: label + ' details' })) }),
    children: React.createElement(wizard.SubmissionWizardSurface, { eyebrow: 'Setup', title: 'Configure evaluation' }, React.createElement(wizard.SubmissionFormSection, { title: 'Review settings' }, 'Fields')),
  })
  assert.equal((html.match(/<h1\b/g) || []).length, 1)
  assert.match(html, /<h2[^>]*>Configure evaluation/)
  assert.match(html, /<h3[^>]*>Review settings/)
  assert.match(html, /Step 2 of 3/)
  assert.match(html, /<ol/)
  assert.equal((html.match(/<li\b/g) || []).length, 3)
  assert.match(html, /aria-current="step"/)
  assert.doesNotMatch(html, /<main|#163300/)
})
test('wizard summary preserves values with native definition terms', () => {
  const html = render(wizard.SubmissionWizardStats, { items: [{ label: 'Queued', value: 0 }, { label: 'Ready', value: 4, tone: 'success' }, { label: 'Created', value: 2 }] })
  assert.match(html, /<dl/)
  assert.equal((html.match(/<dt\b/g) || []).length, 3)
  assert.match(html, /<dd[^>]*>0<\/dd>/)
})
test('option cards are native pressed buttons in a named group with associated complete descriptions', () => {
  const html = render(wizard.SubmissionOptionCards, { label: 'Evaluation type', value: 'ai', onChange: noop, compactMobile: true, options: [{ value: 'ai', label: 'AI', description: 'Automated review' }, { value: 'human', label: 'Human', description: 'Human review' }] })
  assert.match(html, /role="group" aria-label="Evaluation type"/)
  const buttons = [...html.matchAll(/<button[^>]*>/g)].map(match => match[0])
  assert.equal(buttons.length, 2)
  assert.match(buttons[0], /type="button"[^>]*aria-pressed="true"/)
  assert.match(buttons[1], /aria-pressed="false"/)
  for (const button of buttons) for (const attr of ['aria-labelledby', 'aria-describedby']) {
    const id = button.match(new RegExp(attr + '="([^"]+)"'))[1]
    assert.ok(html.includes('id="' + id + '"'))
  }
  assert.doesNotMatch(html, /role="radio|role="tab|hidden/)
})
test('option callback delegates exactly the chosen value and no command policy', () => {
  const events = []
  const view = loadWebSource('components/submissions/submission-wizard.tsx', { react: { ...React, useId: () => 'options' } }).SubmissionOptionCards
  const tree = view({ value: 'fast', onChange: value => events.push(value), options: [{ value: 'fast', label: 'Fast', description: 'Concise' }, { value: 'detailed', label: 'Detailed', description: 'Full' }] })
  nodes(tree).find(node => text(node) === 'DetailedFull').props.onClick()
  assert.deepEqual(events, ['detailed'])
})
test('browse primitive delegates one click and does not claim to implement drag/drop', () => {
  const calls = []
  const tree = wizard.SubmissionUploadDropzone({ title: 'Choose files', description: 'PDF and image', onClick: () => calls.push('browse') })
  tree.props.onClick()
  assert.deepEqual(calls, ['browse'])
  assert.equal(tree.props.type, 'button')
  assert.equal(tree.props.onDrop, undefined)
})
for (const selected of [false, true]) for (const disabled of [false, true]) test('judge card retains caller selection/disabled state ' + selected + '/' + disabled, () => {
  const html = render(card, { judge: judge('custom:j1', { source: 'custom', name: 'Custom Name', personality: 'Careful', years_in_vc: 4, investment_strategy: 'Evidence-led' }), selected, disabled, showCustomBadge: true, onToggle: noop })
  assert.match(html, new RegExp('aria-pressed="' + selected + '"'))
  assert.equal(html.includes('disabled=""'), disabled)
  assert.match(html, /Custom Name/)
  assert.match(html, /Careful.*4yr VC/)
  assert.match(html, /Evidence-led/)
  assert.match(html, /Custom<\/span>/)
  assert.doesNotMatch(html, /Fourth|truncate/)
})
test('admin judge card deliberately omits the personal custom badge', () => {
  const html = render(card, { judge: judge('j1', { source: 'custom' }), selected: false, disabled: false, onToggle: noop })
  assert.doesNotMatch(html, />Custom<\/span>/)
})
for (const status of [null, 'queued', 'running', 'completed', 'partial', 'failed']) test('tracked progress retains terminal interpretation: ' + status, () => {
  const html = render(progress, { job: status ? { status, current_step: 'read_evidence' } : null, events: [{ event_id: 'e1', status: 'completed', message: 'Ready' }, { event_id: 'e2', status: 'failed', message: 'Retry needed' }, { event_id: 'e3', status: 'running', message: 'Reading' }] })
  assert.match(html, /aria-busy="(?:true|false)"/)
  assert.equal(html.includes('aria-busy="false"'), ['completed', 'partial', 'failed'].includes(status))
  assert.match(html, /aria-label="Evaluation events"/)
  assert.equal((html.match(/<li\b/g) || []).length, 4)
  if (['completed', 'partial'].includes(status)) assert.equal((html.match(/>Done</g) || []).length, 4)
  else if (status === 'failed') assert.match(html, />Error</)
  else assert.match(html, />Running</)
  assert.match(html, status === 'failed' ? /role="alert"/ : /role="status"/)
  assert.match(html, ['completed', 'partial'].includes(status) ? /Report ready/ : status === 'failed' ? /Evaluation stopped/ : /Evaluating submission/)
})
test('admin in-progress event label is retained without inventing another state', () => {
  assert.match(render(progress, { job: { status: 'running' }, events: [{ event_id: 'e1', status: 'pending', message: 'Queued' }], workingLabel: '...' }), />\.\.\.<\/strong>/)
})

const originalWindow = global.window
global.window = { location: { origin: 'https://fixture.invalid', search: '' }, setInterval: () => 1, clearInterval: noop }
const fixtures = []
test.afterEach(() => { for (const fixture of fixtures.splice(0)) fixture.unmount(); global.window.location.search = '' })
test.after(() => { if (originalWindow === undefined) delete global.window; else global.window = originalWindow })

function routeFixture(role, config = {}) {
  const calls = [], uploads = [], removals = [], events = [], gates = []
  let creates = 0
  const toast = Object.assign(message => events.push(['toast', message]), Object.fromEntries(['success', 'error', 'warning', 'info'].map(kind => [kind, message => events.push([kind, message])])))
  const storage = { from: bucket => ({
    async upload(storagePath, blob, uploadOptions) {
      uploads.push({ bucket, storagePath, blob, options: uploadOptions })
      return { error: config.uploadError?.(storagePath) || null }
    },
    getPublicUrl: storagePath => ({ data: { publicUrl: 'https://storage.invalid/' + storagePath } }),
    async remove(paths) { removals.push(paths); return { error: null } },
  }) }
  const router = { push: url => events.push(['push', url]), replace: url => events.push(['replace', url]) }
  const authFetch = async (url, options) => {
    calls.push({ url, options, body: options?.body ? JSON.parse(options.body) : undefined })
    const custom = config.fetch?.(url, options)
    if (custom !== undefined) return await custom
    if (!options) {
      if (url === '/api/user/team-contexts') return response({ teams: config.teams || [] })
      if (url === '/api/user/evaluation-profiles') return response({ profiles: config.profiles || [] })
      if (url.startsWith('/api/cohorts')) return response({ cohorts: config.cohorts || [] })
      if (url.startsWith('/api/user/reviewers')) return response({ data: [...defaultJudges, ...judges] })
      if (url.startsWith('/api/user/evaluation-jobs/')) return response({ job: { job_id: 'job1', status: 'queued', current_step: 'prepare' }, events: [] })
    } else {
      if (url === '/api/user/submissions' || url === '/api/user/submissions/video') { creates++; return response({ submission_id: 's' + creates, branch_id: 'b' + creates, deck_id: 'd' + creates }) }
      if (url === '/api/decks/video') return response({ deck_id: 'video-deck' })
      if (/\/analyze-video$|\/extract-text$/.test(url)) return response({})
      if (/\/evaluate$/.test(url)) return response({ job_id: 'job1' })
      if (url === '/api/human-assignments/self') return response({ assignment_id: 'self1' })
      if (/\/retry$/.test(url)) return response({})
    }
    assert.fail('Unexpected HTTP: ' + url)
  }
  const fixture = hookCommandFixture(config.routePath || 'app/' + role + '/new-submission/page.tsx', 'default', {}, {
    'next/navigation': { useRouter: () => router },
    '@/components/layout/auth-provider': { useAuth: () => ({ user: config.authenticated === false ? null : { id: 'user1' }, loading: !!config.authLoading, profile: { role: config.actorRole || 'super_admin' } }) },
    '@/hooks/use-require-role': { useRequireRole: roles => { gates.push(roles); return { checking: !!config.checking, authorized: config.authorized !== false } } },
    '@/lib/api-client': { authFetch },
    '@/lib/supabase': { supabase: config.database || { storage } },
    '@/lib/media/audio-extractor': { extractAudioFromVideo: config.extractAudio || (async () => new Blob(['audio'], { type: 'audio/mpeg' })) },
    '@/components/submissions/google-drive-browser': { GoogleDriveBrowser: () => null },
    sonner: { toast },
  })
  fixtures.push(fixture)
  return { fixture, calls, uploads, removals, events, gates, authFetch, router, storage, toast }
}
const submit = tree => nodes(tree).find(node => node.type === 'form').props.onSubmit({ preventDefault: noop })
async function addAndCreate(context, items) {
  let tree = await context.fixture.settle()
  find(tree, 'PitchInputShelf').props.onChange(items)
  tree = context.fixture.render()
  await submit(tree)
  return await context.fixture.settle()
}
// The one-page New submission (user): the picker dialog, the per-deck runs and plain text.
const runs = tree => find(tree, 'ScoringRunList')?.props.runs
const onForm = tree => Boolean(find(tree, 'PitchInputShelf'))
function setJudges(context, judgeIds) {
  action(context.fixture.render(), 'Change')
  const picker = () => find(context.fixture.render(), 'JudgePickerDialog')
  for (const id of picker().props.selectedIds.filter(id => !judgeIds.includes(id))) picker().props.onToggle(id)
  for (const id of judgeIds.filter(id => !picker().props.selectedIds.includes(id))) picker().props.onToggle(id)
  assert.deepEqual(picker().props.selectedIds, judgeIds)
  picker().props.onClose()
  return context.fixture.render()
}
function control(tree, label) {
  const node = nodes(tree).find(node => node.props['aria-label'] === label && typeof node.props.onChange === 'function')
  assert.ok(node, 'Missing control: ' + label)
  return node
}
const example = (id = 'i1', contentType = 'pdf') => ({ id, kind: 'example', name: 'Example ' + id, fileUrl: '/examples/' + id + '.' + (contentType === 'image' ? 'png' : contentType === 'video' ? 'mp4' : 'pdf'), contentType })

for (const role of ['user', 'admin']) test(role + ' creation ignores a duplicate submit before the busy state rerenders', async () => {
  let release
  const held = new Promise(resolve => { release = resolve })
  const c = routeFixture(role, { fetch: (url, options) => options && url === '/api/user/submissions' ? held : undefined })
  let tree = await c.fixture.settle()
  find(tree, 'PitchInputShelf').props.onChange([example()])
  tree = c.fixture.render()
  const first = submit(tree), duplicate = submit(tree)
  await duplicate
  assert.equal(c.calls.filter(call => call.url === '/api/user/submissions').length, 1)
  release(response({ submission_id: 'saved', branch_id: 'deck' }))
  await first
})

for (const role of ['user', 'admin']) test(role + ' gate blocks the form before authorization', async () => {
  for (const loading of [false, true]) {
    const c = routeFixture(role, role === 'user' ? { authenticated: false, authLoading: loading } : { authorized: false, checking: loading })
    const tree = await c.fixture.settle()
    // The user page shows its shape while the account loads; the admin page keeps its loader.
    if (loading && role === 'user') assert.ok(nodes(tree).some(node => node.props['aria-label'] === 'Loading your teams'))
    else if (loading) assert.equal(find(tree, 'PageLoader')?.props.label, 'Opening form')
    else assert.equal(tree, null)
    assert.equal(c.calls.length, 0)
    assert.equal(c.uploads.length, 0)
    if (role === 'user' && !loading) assert.deepEqual(c.events, [['replace', '/auth/login']])
    if (role === 'admin') assert.deepEqual(c.gates[0], ['super_admin', 'admin'])
  }
})
for (const role of ['user', 'admin']) test(role + ' empty create retains validation without writes', async () => {
  const c = routeFixture(role)
  await submit(await c.fixture.settle())
  assert.equal(c.calls.filter(call => call.options).length, 0)
  assert.equal(c.uploads.length, 0)
  assert.ok(c.events.some(([kind, message]) => kind === 'error' && /at least one/.test(message)))
})
for (const role of ['user', 'admin']) for (const kind of ['pdf-file', 'image-file', 'video-file', 'url', 'example']) test(role + ' source command preserves ' + kind, async () => {
  const material = kind === 'example' ? example() : kind === 'url' ? { kind, id: 'i1', url: 'https://video.invalid/v', provider: 'direct' } : { kind, id: 'i1', file: file(kind === 'pdf-file' ? 'Pitch.pdf' : kind === 'image-file' ? 'Image.png' : 'Video.mp4', kind === 'pdf-file' ? 'application/pdf' : kind === 'image-file' ? 'image/png' : 'video/mp4'), ...(kind === 'video-file' ? { audioBlob: new Blob(['audio']) } : {}) }
  const c = routeFixture(role)
  const tree = await addAndCreate(c, [material])
  // The user page creates and starts scoring in one step; the admin wizard moves to setup.
  if (role === 'user') assert.deepEqual(runs(tree).map(run => [run.deckId, run.jobId, run.status]), [['b1', 'job1', 'queued']])
  else assert.equal(find(tree, 'SubmissionWizardSurface')?.props.title, 'Set up evaluation')
  const creation = c.calls.find(call => call.url === '/api/user/submissions' || call.url === '/api/user/submissions/video')
  assert.equal(creation.options.method, 'POST')
  assert.equal(creation.body.cohort_id, null)
  assert.equal(creation.body.requested_evaluation_mode, 'ai')
  assert.equal(creation.body.branch_name, role === 'user' ? 'Initial version' : 'Initial pitch')
  assert.equal(creation.body.request_notes, null)
  if (kind === 'video-file') {
    assert.equal(creation.body.source, 'file')
    assert.match(creation.body.storage_path, new RegExp('^' + (role === 'user' ? 'customer' : 'admin') + '-submissions/videos/'))
    assert.match(creation.body.audio_storage_path, /\/audio\//)
    assert.equal(c.uploads.length, 2)
    assert.ok(c.calls.some(call => /\/analyze-video$/.test(call.url)))
  } else if (kind === 'url') {
    assert.equal(creation.body.source, 'url')
    assert.equal(creation.body.video_url, material.url)
    assert.equal(c.uploads.length, 0)
  } else {
    assert.equal(creation.body.content_type, kind === 'image-file' ? 'image' : 'pdf')
    assert.equal(c.uploads.length, kind === 'example' ? 0 : 1)
    if (kind === 'example') assert.equal(creation.body.file_url, 'https://fixture.invalid/examples/i1.pdf')
    else assert.match(c.uploads[0].storagePath, new RegExp('^' + (role === 'user' ? 'customer' : 'admin') + '-submissions/' + (kind === 'image-file' ? 'images' : 'pdfs') + '/'))
  }
})
test('personal PDF redaction uploads only the protected copy while retaining the original submission name', async () => {
  const original = file('Private Pitch.pdf', 'application/pdf')
  const protectedCopy = file('Private Pitch-redacted.pdf', 'application/pdf')
  const c = routeFixture('user')
  await addAndCreate(c, [{
    kind: 'pdf-file',
    id: 'protected-pdf',
    file: protectedCopy,
    sourceFile: original,
    redaction: { terms: ['Founder name'], pageCount: 2, totalRedactions: 1, counts: { emails: 0, phones: 0, links: 0, terms: 1 }, sha256: 'protected-hash' },
  }])
  assert.equal(c.uploads.length, 1)
  assert.equal(c.uploads[0].blob, protectedCopy)
  assert.notEqual(c.uploads[0].blob, original)
  assert.equal(c.calls.find(call => call.url === '/api/user/submissions').body.team_name, 'Private Pitch')
})
test('personal Drive source requires a ready PDF/image import and keeps its stored URL', async () => {
  const c = routeFixture('user')
  await addAndCreate(c, [{ kind: 'drive', id: 'drive1', url: 'https://drive.google.com/file/d/id', status: 'ready', name: 'Drive material', fileUrl: 'https://storage.invalid/drive.pdf', contentType: 'pdf' }])
  assert.equal(c.uploads.length, 0)
  assert.equal(c.calls.find(call => call.url === '/api/user/submissions').body.file_url, 'https://storage.invalid/drive.pdf')
})
for (const status of ['importing', 'error']) test('personal Drive ' + status + ' cannot create a record', async () => {
  const c = routeFixture('user')
  const tree = await addAndCreate(c, [{ kind: 'drive', id: 'drive1', url: 'https://drive.google.com/file/d/id', status }])
  assert.ok(onForm(tree))
  assert.equal(c.calls.filter(call => call.options).length, 0)
})
for (const role of ['user', 'admin']) test(role + ' storage failure aborts intake and releases the form lock', async () => {
  const c = routeFixture(role, { uploadError: () => ({ message: 'Storage denied' }) })
  const tree = await addAndCreate(c, [{ kind: 'pdf-file', id: 'i1', file: file() }, example('i2')])
  assert.equal(c.calls.filter(call => call.options).length, 0)
  if (role === 'user') assert.ok(onForm(tree)); else assert.equal(find(tree, 'SubmissionWizardSurface')?.props.title, 'Create the submission')
  assert.equal(nodes(tree).find(node => node.props.type === 'submit').props.disabled, false)
  assert.ok(c.events.some(([kind, message]) => kind === 'error' && message === 'Storage denied'))
})
for (const role of ['user', 'admin']) test(role + ' optional audio upload failure retains visual intake', async () => {
  const c = routeFixture(role, { uploadError: storagePath => storagePath.includes('/audio/') ? { message: 'Audio denied' } : null })
  await addAndCreate(c, [{ kind: 'video-file', id: 'i1', file: file('Pitch.mp4', 'video/mp4'), audioBlob: new Blob(['audio']) }])
  const body = c.calls.find(call => call.url === '/api/user/submissions/video').body
  assert.equal(body.audio_storage_path, null)
  assert.equal(body.audio_storage_bucket, null)
})
test('admin default evaluation uses the selected panel and full-quality output', async () => {
  const c = routeFixture('admin')
  let tree = await addAndCreate(c, [example()])
  field(tree, 'Context notes (optional)').props.onChange({ target: { value: '  Evidence context  ' } })
  tree = c.fixture.render()
  await action(tree, 'Start evaluation')
  tree = await c.fixture.settle()
  const body = c.calls.find(call => /\/evaluate$/.test(call.url)).body
  assert.deepEqual(body, { mode: 'standard', evaluation_depth: 'detailed', reviewer_selection: 'manual', judge_ids: ['J101', 'J102', 'J103'], avoid_previous_judges: false, user_notes: 'Evidence context' })
  assert.equal(find(tree, 'SubmissionCreationProgress').props.job.status, 'queued')
})
test('user default evaluation sends the template panel, the note and full-quality output in one step', async () => {
  const c = routeFixture('user')
  let tree = await c.fixture.settle()
  find(tree, 'PitchInputShelf').props.onChange([example()])
  control(c.fixture.render(), 'Note for the judges').props.onChange({ target: { value: '  Evidence context  ' } })
  await submit(c.fixture.render())
  tree = await c.fixture.settle()
  const body = c.calls.find(call => /\/evaluate$/.test(call.url)).body
  assert.deepEqual(body, { mode: 'standard', evaluation_depth: 'detailed', reviewer_selection: 'manual', judge_ids: defaultJudges.map(item => item.reviewer_id), avoid_previous_judges: false, user_notes: 'Evidence context', evaluation_profile_id: 'venture-pitch-review' })
  assert.equal(c.calls.find(call => /\/evaluate$/.test(call.url)).url, '/api/user/versions/b1/evaluate')
  assert.deepEqual(runs(tree).map(run => [run.name, run.submissionId, run.status]), [['Example i1', 's1', 'queued']])
  assert.deepEqual(c.events.filter(([kind]) => kind === 'replace').map(([, url]) => url), ['/user/new-submission?job_id=job1&title=Example+i1&branch_id=b1&submission_id=s1'])
})
test('the default template puts its ten judges on the panel; fewer than three blocks scoring before anything is created', async () => {
  const c = routeFixture('user')
  let tree = await c.fixture.settle()
  assert.match(text(tree), /10 judges/)
  assert.doesNotMatch(text(tree), /Evaluation depth|Fast review|Detailed review|GPT/)
  find(tree, 'PitchInputShelf').props.onChange([example()])
  tree = setJudges(c, ['J101', 'J102'])
  assert.match(text(tree), /Choose at least 3 judges\./)
  await submit(tree)
  assert.equal(c.calls.filter(call => call.options).length, 0)
  assert.ok(c.events.some(([kind, message]) => kind === 'error' && message === 'Choose at least 3 judges'))
  tree = setJudges(c, ['J101', 'J102', 'J110'])
  await submit(tree); await c.fixture.settle()
  assert.deepEqual(c.calls.find(call => /\/evaluate$/.test(call.url)).body.judge_ids, ['J101', 'J102', 'J110'])
})
test('a startup name typed over the file name is the name the submission is created with', async () => {
  const c = routeFixture('user')
  const tree = await c.fixture.settle()
  find(tree, 'PitchInputShelf').props.onChange([example()])
  find(c.fixture.render(), 'PitchInputShelf').props.onNameChange('i1', '  Kiln ceramics  ')
  await submit(c.fixture.render())
  assert.equal(c.calls.find(call => call.url === '/api/user/submissions').body.team_name, 'Kiln ceramics')
  assert.equal(runs(await c.fixture.settle())[0].name, 'Kiln ceramics')
})

test('custom templates and custom judges say they get a Jev panel score on their own questions', () => {
  const { submissionScoring } = loadWebSource('lib/workspace/submissions/scoring-method.ts')
  assert.equal(submissionScoring({ independent: true, defaultTemplate: true, manual: true, judgeIds: ['J101', 'J102', 'J103'] }), 'panel')
  assert.equal(submissionScoring({ independent: true, defaultTemplate: true, manual: true, judgeIds: ['J101', 'J102', 'custom:x'] }), 'template')
  assert.equal(submissionScoring({ independent: true, defaultTemplate: false, manual: false, judgeIds: [] }), 'template')
  assert.equal(submissionScoring({ independent: false, defaultTemplate: false, manual: false, judgeIds: [] }), null)
  assert.equal(submissionScoring({ independent: false, defaultTemplate: false, manual: true, judgeIds: ['custom:x', 'J101', 'J102'] }), 'template')
})

const customProfile = { profile_id: 'custom-profile', name: 'Custom', judge_selection: 'random', default_system_judge_ids: [], default_custom_judge_ids: [], source_type: 'custom' }
async function withCustomTemplate(c) {
  let tree = await c.fixture.settle()
  control(tree, 'Template').props.onChange({ target: { value: 'custom-profile' } })
  tree = await c.fixture.settle()
  find(tree, 'PitchInputShelf').props.onChange([example()])
  return c.fixture.render()
}
test('a custom template scores with its own judges unless the person changes the panel', async () => {
  const c = routeFixture('user', { profiles: [customProfile] })
  const tree = await withCustomTemplate(c)
  assert.ok(c.calls.some(call => call.url === '/api/user/reviewers?profile_id=custom-profile'))
  assert.doesNotMatch(text(tree), /GPT/)
  await submit(tree); await c.fixture.settle()
  const body = c.calls.find(call => /\/evaluate$/.test(call.url)).body
  assert.equal(body.reviewer_selection, 'random'); assert.deepEqual(body.judge_ids, []); assert.equal(body.evaluation_profile_id, 'custom-profile')
})
test('admin manual evaluation requires at least three reviewers and accepts more', async () => {
  const c = routeFixture('admin', { cohorts: [{ cohort_id: 't1', name: 'Program', evaluation_mode_policy: 'entrepreneur_choice', locked_evaluation_mode: null }] })
  const form = await c.fixture.settle()
  field(form, 'Team (optional)').props.onChange({ target: { value: 't1' } })
  await c.fixture.settle()
  let tree = await addAndCreate(c, [example()])
  options(tree, 'Judge selection').onChange('manual')
  tree = await c.fixture.settle()
  await action(tree, 'Start evaluation')
  assert.equal(c.calls.filter(call => /\/evaluate$/.test(call.url)).length, 0)
  for (let i = 0; i < 4; i++) {
    const cardNode = nodes(tree).find(node => node.type?.name === 'SubmissionJudgeCard' && node.props.judge.reviewer_id === judges[i].reviewer_id)
    cardNode.props.onToggle()
    tree = c.fixture.render()
  }
  assert.equal(nodes(tree).find(node => node.type?.name === 'SubmissionJudgeCard' && node.props.judge.reviewer_id === 'j4').props.disabled, false)
  await action(tree, 'Start evaluation')
  assert.deepEqual(c.calls.find(call => /\/evaluate$/.test(call.url)).body.judge_ids, ['j1', 'j2', 'j3', 'j4'])
})
test('user changed panel requires at least three judges and accepts more', async () => {
  const c = routeFixture('user', { profiles: [customProfile] })
  await withCustomTemplate(c)
  let tree = setJudges(c, ['j1', 'j2'])
  await submit(tree)
  assert.equal(c.calls.filter(call => call.options).length, 0)
  tree = setJudges(c, ['j1', 'j2', 'j3', 'j4'])
  await submit(tree); await c.fixture.settle()
  const body = c.calls.find(call => /\/evaluate$/.test(call.url)).body
  assert.equal(body.reviewer_selection, 'manual'); assert.deepEqual(body.judge_ids, ['j1', 'j2', 'j3', 'j4'])
})
for (const failure of ['HTTP', 'network', 'malformed']) test('admin reviewer ' + failure + ' read is distinct from empty and can retry', async () => {
  let reads = 0
  const c = routeFixture('admin', {
    cohorts: [{ cohort_id: 't1', name: 'Program', evaluation_mode_policy: 'entrepreneur_choice', locked_evaluation_mode: null }],
    fetch: url => {
      if (!url.startsWith('/api/user/reviewers')) return
      if (++reads > 1) return response({ data: [] })
      if (failure === 'network') return Promise.reject(new Error('Offline'))
      return response(failure === 'malformed' ? {} : { error: 'Denied' }, failure !== 'HTTP')
    },
  })
  const form = await c.fixture.settle()
  field(form, 'Team (optional)').props.onChange({ target: { value: 't1' } })
  await c.fixture.settle()
  let tree = await addAndCreate(c, [example()])
  options(tree, 'Judge selection').onChange('manual')
  tree = await c.fixture.settle()
  assert.match(text(tree), /Reviewers could not be loaded/)
  action(tree, 'Retry reviewers')
  tree = await c.fixture.settle()
  assert.doesNotMatch(text(tree), /Reviewers could not be loaded/)
  assert.equal(reads, 2)
  assert.equal(nodes(tree).filter(node => node.type?.name === 'SubmissionJudgeCard').length, 0)
})
for (const failure of ['HTTP', 'network', 'malformed']) test('user judges ' + failure + ' read is distinct from empty, blocks scoring and can retry', async () => {
  let reads = 0
  const c = routeFixture('user', { fetch: url => {
    if (!url.startsWith('/api/user/reviewers')) return
    if (++reads > 1) return response({ data: [] })
    if (failure === 'network') return Promise.reject(new Error('Offline'))
    return response(failure === 'malformed' ? {} : { error: 'Denied' }, failure !== 'HTTP')
  } })
  let tree = await c.fixture.settle()
  assert.match(text(tree), /Could not load the judges\./)
  find(tree, 'PitchInputShelf').props.onChange([example()])
  await submit(c.fixture.render())
  assert.equal(c.calls.filter(call => call.options).length, 0)
  assert.ok(c.events.some(([kind, message]) => kind === 'error' && message === 'The judges are not loaded yet'))
  action(c.fixture.render(), 'Try again')
  tree = await c.fixture.settle()
  assert.doesNotMatch(text(tree), /Could not load the judges\./)
  assert.match(text(tree), /judges are not available right now/)
  assert.equal(reads, 2)
})
test('admin partial batch evaluation tracks first successful job without claiming all reports complete', async () => {
  const c = routeFixture('admin', { fetch: (url, options) => {
    if (/\/b1\/evaluate$/.test(url)) return response({ error: 'First failed' }, false)
    if (/\/b2\/evaluate$/.test(url)) return response({ job_id: 'job2' })
    if (url === '/api/user/evaluation-jobs/job2' && !options) return response({ job: { job_id: 'job2', status: 'partial', current_step: 'complete' }, events: [] })
  } })
  let tree = await addAndCreate(c, [example('i1'), example('i2')])
  await action(tree, 'Start evaluation')
  tree = await c.fixture.settle()
  assert.equal(c.calls.filter(call => /\/evaluate$/.test(call.url)).length, 2)
  assert.equal(find(tree, 'SubmissionCreationProgress').props.job.job_id, 'job2')
  assert.match(find(tree, 'SubmissionWizardSidebar').props.description, /first report.*every evaluation/i)
  assert.ok(c.events.some(([kind]) => kind === 'warning'))
})
test('user partial batch shows every deck: the one that could not start and the one that finished', async () => {
  const c = routeFixture('user', { fetch: (url, options) => {
    if (/\/b1\/evaluate$/.test(url)) return response({ error: 'First failed' }, false)
    if (/\/b2\/evaluate$/.test(url)) return response({ job_id: 'job2' })
    if (url === '/api/user/evaluation-jobs/job2' && !options) return response({ job: { job_id: 'job2', status: 'partial', current_step: 'complete' }, events: [] })
  } })
  const tree = await addAndCreate(c, [example('i1'), example('i2')])
  assert.equal(c.calls.filter(call => /\/evaluate$/.test(call.url)).length, 2)
  assert.deepEqual(runs(tree).map(run => [run.deckId, run.jobId, run.status, run.error]), [['b1', null, 'failed', 'First failed'], ['b2', 'job2', 'partial', null]])
  assert.match(text(tree), /1 of 2 reports ready/); assert.match(text(tree), /1 failed/)
  assert.ok(!c.calls.some(call => call.url === '/api/user/evaluation-jobs/job1'))
})
test('admin all evaluations failed stays in setup and allows a deliberate retry', async () => {
  const c = routeFixture('admin', { fetch: url => /\/evaluate$/.test(url) ? response({ error: 'Queue denied' }, false) : undefined })
  let tree = await addAndCreate(c, [example()])
  await action(tree, 'Start evaluation')
  tree = await c.fixture.settle()
  assert.equal(find(tree, 'SubmissionWizardSurface').props.title, 'Set up evaluation')
  assert.equal(nodes(tree).find(node => text(node) === 'Start evaluation').props.disabled, false)
  assert.ok(c.events.some(([kind, message]) => kind === 'error' && /Queue denied/.test(message)))
})
test('user all evaluations failed stays on the form; a deliberate retry scores the same submission, not a copy', async () => {
  const c = routeFixture('user', { fetch: url => /\/evaluate$/.test(url) ? response({ error: 'Queue denied' }, false) : undefined })
  let tree = await addAndCreate(c, [example()])
  assert.ok(onForm(tree))
  assert.equal(nodes(tree).find(node => node.props.type === 'submit').props.disabled, false)
  assert.ok(c.events.some(([kind, message]) => kind === 'error' && /Queue denied/.test(message)))
  await submit(tree); await c.fixture.settle()
  assert.equal(c.calls.filter(call => call.url === '/api/user/submissions').length, 1)
  assert.deepEqual(c.calls.filter(call => /\/evaluate$/.test(call.url)).map(call => call.url), ['/api/user/versions/b1/evaluate', '/api/user/versions/b1/evaluate'])
})
test('personal locked-human team retains self-review creation and shows the submitted receipt', async () => {
  const c = routeFixture('user', { teams: [{ team_id: 't1', name: 'Managed team', can_manage: true, evaluation_mode_policy: 'locked', locked_evaluation_mode: 'human' }] })
  const tree = await addAndCreate(c, [example()])
  assert.equal(c.calls.find(call => call.url === '/api/user/submissions').body.requested_evaluation_mode, 'human')
  assert.deepEqual(c.calls.find(call => call.url === '/api/human-assignments/self').body, { deck_id: 'b1', panel_name: 'Self review' })
  assert.match(text(tree), /Deck sent for review/); assert.match(text(tree), /Waiting for a reviewer/)
  assert.equal(c.events.filter(([kind]) => kind === 'push').length, 0)
  assert.equal(c.calls.filter(call => /\/evaluate$/.test(call.url)).length, 0)
})
test('admin locked-human team retains acknowledgement and does not self-assign', async () => {
  const c = routeFixture('admin', { cohorts: [{ cohort_id: 't1', name: 'Program', evaluation_mode_policy: 'locked', locked_evaluation_mode: 'human' }] })
  let tree = await c.fixture.settle()
  field(tree, 'Team (optional)').props.onChange({ target: { value: 't1' } })
  tree = await c.fixture.settle()
  find(tree, 'PitchInputShelf').props.onChange([example()])
  await submit(c.fixture.render())
  tree = await c.fixture.settle()
  assert.equal(find(tree, 'SubmissionWizardSurface').props.title, 'Pitch received')
  assert.equal(c.calls.find(call => call.url === '/api/user/submissions').body.cohort_id, 't1')
  assert.equal(c.calls.filter(call => call.url === '/api/human-assignments/self').length, 0)
})
test('personal template defaults retain custom ID prefix and reviewer URL scope', async () => {
  const c = routeFixture('user', { profiles: [{ ...customProfile, judge_selection: 'manual', default_system_judge_ids: ['j1'], default_custom_judge_ids: ['j2', 'custom:j3'] }], fetch: url => url.startsWith('/api/user/reviewers') ? response({ data: [judge('j1'), judge('custom:j2'), judge('custom:j3'), judge('not-in-template')] }) : undefined })
  const tree = await withCustomTemplate(c)
  assert.ok(c.calls.some(call => call.url === '/api/user/reviewers?profile_id=custom-profile'))
  assert.match(text(tree), /3 judges/)
  await submit(tree); await c.fixture.settle()
  const body = c.calls.find(call => /\/evaluate$/.test(call.url)).body
  assert.equal(body.reviewer_selection, 'manual')
  assert.deepEqual(body.judge_ids, ['j1', 'custom:j2', 'custom:j3'])
  assert.equal(body.evaluation_profile_id, 'custom-profile')
})
test('personal template failure announces the Pitch deck fallback', async () => {
  const c = routeFixture('user', { fetch: url => url === '/api/user/evaluation-profiles' ? response({}, false) : undefined })
  assert.match(text(await c.fixture.settle()), /Your templates could not be loaded\. The Pitch deck template still works\./)
})
test('admin cohort failure announces optional unassigned fallback', async () => {
  const c = routeFixture('admin', { fetch: url => url === '/api/cohorts?status=active' ? response({}, false) : undefined })
  assert.match(text(await c.fixture.settle()), /Teams could not be loaded.*without assigning a team/)
})
for (const role of ['user', 'admin']) test(role + ' failed tracked job retry preserves POST endpoint and does not retry automatically', async () => {
  const c = routeFixture(role, { fetch: (url, options) => !options && url.startsWith('/api/user/evaluation-jobs/') ? response({ job: { job_id: 'job1', status: 'failed', error_message: 'Worker failed' }, events: [] }) : undefined })
  let tree = await addAndCreate(c, [example()])
  if (role === 'admin') { await action(tree, 'Start evaluation'); tree = await c.fixture.settle() }
  assert.equal(c.calls.filter(call => /\/retry$/.test(call.url)).length, 0)
  if (role === 'user') { assert.equal(runs(tree)[0].status, 'failed'); assert.equal(runs(tree)[0].error, 'Worker failed'); await find(tree, 'ScoringRunList').props.onRetry(runs(tree)[0]) }
  else await action(tree, 'Try again')
  const call = c.calls.find(call => /\/retry$/.test(call.url))
  assert.equal(call.url, '/api/user/evaluation-jobs/job1/retry')
  assert.equal(call.options.method, 'POST')
})

const createView = loadWebSource('components/admin/comparison/create-comparison-group-modal.tsx').CreateComparisonGroupModal
const modalProps = (patch = {}) => ({
  creating: false, groupName: 'Finalists', selectedTrack: 'Others', judgeAssignmentMode: 'fixed', selectedJudgeIds: ['j1'],
  queue: [{ id: 'q1', teamName: 'Pitch', sourceLabel: 'Pitch.pdf', status: 'pending' }],
  judges: [{ judge_id: 'j1', name: 'Reviewer', current_workload: 0 }], trackJudges: [{ judge_id: 'j1', name: 'Reviewer', current_workload: 0 }],
  fileInputRef: { current: { click: noop } }, queueSummary: { total: 1, ready: 1, needsTeam: 0, uploaded: 0 }, createDisabled: false,
  ...Object.fromEntries(['handleFiles', 'updateQueueItem', 'removeQueueItem', 'clearQueue', 'toggleJudge', 'handleCreateGroup', 'setGroupName', 'setSelectedTrack', 'setJudgeAssignmentMode', 'setSelectedJudgeIds', 'setShowCreateModal'].map(name => [name, noop])), ...patch,
})
test('comparison creation uses native dialog, labeled fields and pressed selection groups without adding a form policy', () => {
  const html = render(createView, modalProps())
  assert.match(html, /<dialog[^>]*aria-modal="true"[^>]*aria-labelledby="create-review-group-title"/)
  assert.doesNotMatch(html, /<dialog[^>]*\sopen=|<form|<main/)
  for (const name of ['Track', 'Reviewer panel mode', 'Fixed panel judges']) assert.ok(html.includes('aria-label="' + name + '"'))
  const inputs = [...html.matchAll(/<input[^>]*id="([^"]+)"[^>]*>/g)]
  assert.equal(inputs.length, 2)
  for (const [, id] of inputs) assert.ok(html.includes('for="' + id + '"'))
  assert.match(html, /aria-label="Remove Pitch.pdf"/)
})
test('comparison mode callback keeps the fixed/non-fixed selection reset distinction', () => {
  const events = []
  const tree = createView(modalProps({ setJudgeAssignmentMode: value => events.push(['mode', value]), setSelectedJudgeIds: value => events.push(['ids', value]) }))
  const group = nodes(tree).find(node => node.props['aria-label'] === 'Reviewer panel mode')
  const buttons = nodes(group).filter(node => node.props.onClick)
  buttons[0].props.onClick(); buttons[1].props.onClick(); buttons[2].props.onClick()
  assert.deepEqual(events, [['mode', 'fixed'], ['mode', 'flexible'], ['ids', []], ['mode', 'all'], ['ids', []]])
})
test('comparison creation close/create and queue callbacks delegate unchanged even during creation', () => {
  const events = []
  const tree = createView(modalProps({ creating: true, createDisabled: true, setShowCreateModal: value => events.push(['open', value]), handleCreateGroup: () => events.push(['create']), removeQueueItem: id => events.push(['remove', id]), updateQueueItem: (...args) => events.push(['update', ...args]) }))
  assert.equal(tree.props.dismissible, undefined) // Shared default remains dismissible.
  tree.props.onClose()
  action(tree, 'Close')
  action(tree, 'Cancel')
  field(tree, 'Submission name for Pitch.pdf').props.onChange({ target: { value: 'New title' } })
  action(tree, 'Remove')
  const create = nodes(tree).find(node => text(node) === 'Creating group…')
  assert.equal(create.props.disabled, true)
  create.props.onClick()
  assert.deepEqual(events, [['open', false], ['open', false], ['open', false], ['update', 'q1', { teamName: 'New title', status: 'pending', error: undefined }], ['remove', 'q1'], ['create']])
})
test('comparison queue error is associated with the correct source name', () => {
  const html = render(createView, modalProps({ queue: [{ id: 'q1', teamName: '', sourceLabel: 'Long pitch.pdf', status: 'failed', error: 'Storage denied' }] }))
  assert.match(html, /aria-invalid="true"/)
  assert.match(html, /role="alert"[^>]*>Storage denied/)
  assert.match(html, /Add a name to include this PDF/)
})

test('creation CSS compiles container-sized layouts and semantic state surfaces', async () => {
  const compiler = await compile('@theme { --spacing: .25rem; --container-sm:24rem; --container-lg:32rem; --container-2xl:42rem; --container-3xl:48rem; --container-4xl:56rem; --container-6xl:72rem; --color-border:#ddd; --color-success-surface:#edf9e8; --color-success:#163300; } @tailwind utilities;')
  const candidates = ['@6xl:grid-cols-[minmax(0,0.65fr)_minmax(0,1.35fr)]', '@sm:grid-cols-2', '@lg:grid-cols-3', '@2xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]', '@3xl:grid-cols-2', '@4xl:grid-cols-3', 'bg-success-surface', 'rounded-[var(--radius-control)]']
  const css = compiler.build(candidates)
  for (const width of ['72rem', '24rem', '32rem', '42rem', '48rem', '56rem']) assert.ok(css.includes(width), width)
  assert.match(css, /minmax\(0,\s*0.65fr\) minmax\(0,\s*1.35fr\)/)
  assert.match(css, /var\(--radius-control\)/)
})
test('creation modules keep feature commands outside shared pattern views and retain source compatibility exports', () => {
  for (const file of ['components/submissions/submission-wizard.tsx', 'components/submissions/submission-judge-card.tsx', 'components/submissions/submission-creation-progress.tsx']) {
    assert.doesNotMatch(source(file), /authFetch|supabase|\.upload\(|fetch\(|router\.|<button\b|fixed inset/)
  }
  assert.match(source('components/submissions/submission-wizard.tsx'), /export \{ PitchSourceSelector, VideoSourceSelector, type VideoSource \} from '\.\/submission-source-selectors'/)
  for (const file of ['app/user/new-submission/page.tsx', 'app/admin/new-submission/page.tsx', 'app/admin/upload/page.tsx', 'app/admin/upload-video/page.tsx']) assert.doesNotMatch(source(file), /<button\b|sticky bottom|This usually takes about a minute/)
  assert.match(source('components/submissions/pitch-input-shelf.tsx'), /onDrop=\{handleDrop\}/)
  assert.doesNotMatch(source('components/submissions/pitch-input-shelf.tsx'), /<button\b|fixed inset/)
})

// SDK intake delegates coupled row writes/version allocation to PostgreSQL.
function intakeDatabase(steps) {
  const pending = [...steps], queries = [], uploads = []
  const db = {
    from(table) {
      const step = pending.shift()
      assert.ok(step, 'Unexpected SDK table: ' + table)
      assert.equal(step.table, table)
      const recorded = { table, steps: [] }
      queries.push(recorded)
      const chain = {}
      for (const name of ['select', 'eq', 'insert', 'single']) chain[name] = (...args) => { recorded.steps.push([name, ...args]); return chain }
      chain.then = (resolve, reject) => Promise.resolve({ data: step.data ?? null, error: step.error ?? null, count: step.count }).then(resolve, reject)
      return chain
    },
    async rpc(name, args) {
      const step = pending.shift()
      assert.ok(step, 'Unexpected workspace command')
      assert.equal(name, 'create_workspace_material')
      queries.push({ name, args })
      return { data: step.data ?? null, error: step.error ?? null }
    },
    storage: { from: bucket => ({
      async upload(storagePath, blob) { uploads.push({ bucket, storagePath, blob }); return { error: null } },
      getPublicUrl: storagePath => ({ data: { publicUrl: 'https://storage.invalid/' + storagePath } }),
      async remove() { return { error: null } },
    }) },
  }
  return { db, queries, uploads, done: () => assert.equal(pending.length, 0) }
}
const intake = (config = {}) => routeFixture('admin', { routePath: 'app/admin/upload/page.tsx', ...config })
const videoIntake = (config = {}) => routeFixture('admin', { routePath: 'app/admin/upload-video/page.tsx', ...config })
const picker = tree => nodes(tree).find(node => node.type === 'input' && node.props.type === 'file')
function chooseFiles(tree, files) { return picker(tree).props.onChange({ target: { files, value: 'selected' } }) }

test('document creation ignores simultaneous submits before a render', async () => {
  const database = intakeDatabase([{ data: { deck_id: 'd1', team_id: 't1' } }])
  let release
  const held = new Promise(resolve => { release = resolve }), rpc = database.db.rpc
  database.db.rpc = async (...args) => { await held; return rpc(...args) }
  const c = intake({ database: database.db })
  let tree = await c.fixture.settle()
  chooseFiles(tree, [file()]); tree = c.fixture.render()
  const first = submit(tree); await submit(tree)
  assert.equal(database.uploads.length, 1)
  release(); await first; assert.equal(database.queries.length, 1); database.done()
})
test('document batch failures stay visible and a retry does not recreate confirmed items', async () => {
  const database = intakeDatabase([{ data: { deck_id: 'd1', team_id: 't1' } }, { error: { code: '23514' } }, { data: { deck_id: 'd2', team_id: 't2' } }])
  const c = intake({ database: database.db })
  let tree = await c.fixture.settle()
  chooseFiles(tree, [file('First.pdf'), file('Second.pdf')]); await submit(c.fixture.render())
  tree = await c.fixture.settle()
  assert.ok(!c.events.some(([kind]) => kind === 'push'))
  assert.equal(field(tree, 'Submission name for First.pdf').props.disabled, true)
  assert.ok(c.events.some(([kind, message]) => kind === 'error' && /saved items will not be resubmitted/.test(message)))
  field(tree, 'Submission name for Second.pdf').props.onChange({ target: { value: 'Second' } })
  await submit(c.fixture.render())
  assert.equal(database.uploads.length, 3); assert.equal(database.queries.length, 3)
  assert.equal(database.queries.filter(q => q.args.p_command.title === 'First').length, 1)
  database.done()
})
test('video URL intake ignores a duplicate submit while its creation reply is pending', async () => {
  let release
  const held = new Promise(resolve => { release = resolve })
  const c = videoIntake({ fetch: (url, options) => options && url === '/api/decks/video' ? held : undefined })
  let tree = await c.fixture.settle()
  field(tree, 'Submission name').props.onChange({ target: { value: 'Pitch' } })
  field(tree, 'Video URL').props.onChange({ target: { value: 'https://youtu.be/fixture' } })
  tree = c.fixture.render()
  const first = submit(tree); await submit(tree)
  assert.equal(c.calls.filter(call => call.url === '/api/decks/video').length, 1)
  release(response({ deck_id: 'saved' })); await first
})

for (const route of ['upload', 'upload-video']) test(route + ' retains the exact admin gate and does not render an unauthorized form', async () => {
  const c = routeFixture('admin', { routePath: 'app/admin/' + route + '/page.tsx', authorized: false })
  assert.equal(await c.fixture.settle(), null)
  assert.deepEqual(c.gates[0], ['super_admin', 'admin'])
  assert.equal(c.calls.length, 0)
})
test('document queue accepts PDF/image, rejects video, retains inferred names and existing-only deduplication', async () => {
  const c = intake()
  let tree = await c.fixture.settle()
  const pdf = file('Company_pitch.pdf'), image = file('Screenshot.png', 'image/png')
  chooseFiles(tree, [pdf, image, file('Recording.mp4', 'video/mp4')])
  tree = c.fixture.render()
  assert.equal(find(tree, 'SubmissionWizardStats').props.items[0].value, 2)
  assert.equal(field(tree, 'Submission name for Company_pitch.pdf').props.value, 'Company pitch')
  assert.equal(field(tree, 'Submission name for Screenshot.png').props.value, 'Screenshot')
  assert.ok(c.events.some(([kind]) => kind === 'toast'))
  chooseFiles(tree, [pdf])
  assert.ok(c.events.some(([kind, message]) => kind === 'error' && /already in the queue/.test(message)))
  action(c.fixture.render(), 'Clear queue')
  tree = c.fixture.render()
  chooseFiles(tree, [pdf, pdf])
  assert.equal(find(c.fixture.render(), 'SubmissionWizardStats').props.items[0].value, 2)
})
test('document empty and missing-team guards prevent SDK writes', async () => {
  const c = intake({ actorRole: 'admin' })
  let tree = await c.fixture.settle()
  await submit(tree)
  chooseFiles(tree, [file()])
  tree = c.fixture.render()
  await submit(tree)
  assert.ok(c.events.some(([kind, message]) => kind === 'error' && /team/i.test(message)))
  assert.equal(c.uploads.length, 0)
  assert.equal(c.calls.filter(call => call.options).length, 0)
})
for (const contentType of ['pdf', 'image']) test('document ' + contentType + ' intake delegates version allocation atomically and retains notes/source/post-create route', async () => {
  const database = intakeDatabase([{ data: { deck_id: 'd1', team_id: 't1' } }])
  const c = intake({ database: database.db })
  let tree = await c.fixture.settle()
  field(tree, 'Admin notes (optional)').props.onChange({ target: { value: '  Internal context  ' } })
  chooseFiles(tree, [file(contentType === 'pdf' ? 'Pitch.pdf' : 'Pitch.png', contentType === 'pdf' ? 'application/pdf' : 'image/png')])
  await submit(c.fixture.render())
  database.done()
  assert.equal(database.queries.length, 1)
  const insert = database.queries[0].args.p_command
  assert.equal(insert.kind, 'managed')
  assert.equal(insert.title, 'Pitch')
  assert.equal(insert.notes, 'Internal context')
  assert.equal(insert.requested_evaluation_mode, 'ai')
  assert.equal(insert.source_type, 'upload')
  assert.equal(insert.content_type, contentType)
  assert.equal(insert.cohort_id, null)
  assert.match(database.uploads[0].storagePath, new RegExp('^admin-uploads/' + contentType + 's/'))
  assert.match(database.uploads[0].storagePath, /-[0-9a-f-]{36}\.(pdf|png)$/)
  assert.equal(c.calls.filter(call => /\/extract-text$/.test(call.url)).length, contentType === 'pdf' ? 1 : 0)
  assert.ok(c.events.some(([kind, url]) => kind === 'push' && url === '/admin/decks/d1/assign'))
})
test('document partial failure continues sequential intake and retains the first failed row', async () => {
  const database = intakeDatabase([
    { error: { code: '42501' } },
    { data: { deck_id: 'd2', team_id: 't2' } },
  ])
  const c = intake({ database: database.db })
  let tree = await c.fixture.settle()
  chooseFiles(tree, [file('Failed.pdf'), file('Good.png', 'image/png')])
  await submit(c.fixture.render())
  tree = c.fixture.render()
  database.done()
  assert.equal(find(tree, 'SubmissionWizardStats').props.items[2].value, 1)
  const failedField = nodes(tree).find(node => node.type?.name === 'Field' && node.props.label === 'Submission name for Failed.pdf')
  assert.match(failedField.props.error, /permission/)
  assert.ok(!c.events.some(([kind]) => kind === 'push'))
  assert.ok(c.events.some(([kind, message]) => kind === 'error' && /saved items will not be resubmitted/.test(message)))
})
test('document row label/error and team/notes associations survive rendering', async () => {
  const c = intake()
  let tree = await c.fixture.settle()
  chooseFiles(tree, [file()])
  tree = c.fixture.render()
  const props = nodes(tree).find(node => node.type?.name === 'Field' && node.props.label === 'Submission name for Pitch.pdf').props
  const { Field } = loadWebSource('components/ui/field.tsx')
  const html = render(Field, props)
  const id = html.match(/<input[^>]*id="([^"]+)"/)[1]
  assert.ok(html.includes('for="' + id + '"'))
  assert.equal(field(tree, 'Assign to team').props.placeholder, 'No team assignment')
  assert.equal(field(tree, 'Admin notes (optional)').props.id, 'fixture-field')
})

test('video intake labels the name/URL, preserves native required and URL validation, and announces source choice', async () => {
  const c = videoIntake()
  const tree = await c.fixture.settle()
  const { Field } = loadWebSource('components/ui/field.tsx')
  const name = nodes(tree).find(node => node.type?.name === 'Field' && node.props.label === 'Submission name')
  const html = render(Field, name.props)
  assert.match(html, /required=""/)
  const id = html.match(/<input[^>]*id="([^"]+)"/)[1]
  assert.ok(html.includes('for="' + id + '"'))
  assert.equal(field(tree, 'Video URL').props.type, 'url')
  const group = nodes(tree).find(node => node.props['aria-label'] === 'Video source')
  assert.equal(nodes(group).filter(node => node.props['aria-pressed'] !== undefined).length, 2)
})
test('video URL creates with trimmed name/URL, starts background analysis and opens assignment', async () => {
  const c = videoIntake()
  let tree = await c.fixture.settle()
  field(tree, 'Submission name').props.onChange({ target: { value: '  Video pitch  ' } })
  field(tree, 'Video URL').props.onChange({ target: { value: '  https://youtu.be/fixture  ' } })
  await submit(c.fixture.render())
  assert.deepEqual(c.calls.find(call => call.url === '/api/decks/video').body, { source: 'url', video_url: 'https://youtu.be/fixture', submission_name: 'Video pitch' })
  assert.equal(c.uploads.length, 0)
  assert.ok(c.calls.some(call => call.url === '/api/decks/video-deck/analyze-video'))
  assert.ok(c.events.some(([kind, url]) => kind === 'push' && url === '/admin/decks/video-deck/assign'))
})
test('video source switching retains the unselected URL and file, without automatically submitting', async () => {
  const c = videoIntake()
  let tree = await c.fixture.settle()
  field(tree, 'Video URL').props.onChange({ target: { value: 'https://video.invalid/keep' } })
  const group = nodes(tree).find(node => node.props['aria-label'] === 'Video source')
  nodes(group).filter(node => node.props.onClick)[1].props.onClick()
  tree = c.fixture.render()
  chooseFiles(tree, [file('Keep.mp4', 'video/mp4')])
  await new Promise(resolve => setImmediate(resolve))
  tree = c.fixture.render()
  nodes(nodes(tree).find(node => node.props['aria-label'] === 'Video source')).filter(node => node.props.onClick)[0].props.onClick()
  tree = c.fixture.render()
  assert.equal(field(tree, 'Video URL').props.value, 'https://video.invalid/keep')
  nodes(nodes(tree).find(node => node.props['aria-label'] === 'Video source')).filter(node => node.props.onClick)[1].props.onClick()
  assert.match(text(c.fixture.render()), /Keep\.mp4/)
  assert.equal(c.calls.filter(call => call.options).length, 0)
})
test('video upload keeps its distinct source=upload DTO and audio storage policy', async () => {
  const c = videoIntake()
  let tree = await c.fixture.settle()
  field(tree, 'Submission name').props.onChange({ target: { value: 'File pitch' } })
  nodes(nodes(tree).find(node => node.props['aria-label'] === 'Video source')).filter(node => node.props.onClick)[1].props.onClick()
  tree = c.fixture.render()
  chooseFiles(tree, [file('Pitch.mp4', 'video/mp4')])
  await new Promise(resolve => setImmediate(resolve))
  await submit(c.fixture.render())
  const body = c.calls.find(call => call.url === '/api/decks/video').body
  assert.equal(body.source, 'upload')
  assert.equal(body.original_filename, 'Pitch.mp4')
  assert.equal(body.mime_type, 'video/mp4')
  assert.equal(body.storage_bucket, 'pitch-decks')
  assert.equal(body.audio_storage_bucket, 'pitch-decks')
  assert.match(body.storage_path, /^admin-uploads\/videos\//)
  assert.match(body.audio_storage_path, /^admin-uploads\/audio\//)
  assert.equal(c.uploads.length, 2)
})
test('video missing name/URL validation performs no writes and unlocks after HTTP failure', async () => {
  const c = videoIntake({ fetch: url => url === '/api/decks/video' ? response({ error: 'Video denied' }, false) : undefined })
  let tree = await c.fixture.settle()
  await submit(tree)
  field(tree, 'Submission name').props.onChange({ target: { value: 'Pitch' } })
  await submit(c.fixture.render())
  assert.equal(c.calls.filter(call => call.options).length, 0)
  tree = c.fixture.render()
  field(tree, 'Video URL').props.onChange({ target: { value: 'https://video.invalid/v' } })
  await submit(c.fixture.render())
  tree = c.fixture.render()
  assert.equal(nodes(tree).find(node => node.props.type === 'submit').props.disabled, false)
  assert.ok(c.events.some(([kind, message]) => kind === 'error' && /Video denied.*reload submissions before retrying/.test(message)))
  assert.equal(c.events.filter(([kind]) => kind === 'push').length, 0)
})

function shelfFixture({ initial = [], enableGoogleDrive = false, fetcher } = {}) {
  let items = initial
  const calls = []
  const notifications = []
  const props = { items, enableGoogleDrive, onChange: next => { items = next }, onExtractingChange: noop }
  const fixture = hookCommandFixture('components/submissions/pitch-input-shelf.tsx', 'PitchInputShelf', props, {
    '@/components/submissions/google-drive-browser': { GoogleDriveBrowser: () => null },
    '@/components/submissions/pdf-redaction-dialog': {
      PdfRedactionDialog: function PdfRedactionDialog() { return null },
    },
    sonner: { toast: { error: message => notifications.push(message) } },
    '@/lib/api-client': { authFetch: async (...args) => { calls.push(args); assert.ok(fetcher, 'Unexpected Drive import'); return fetcher(...args) } },
    '@/lib/media/audio-extractor': { extractAudioFromVideo: async () => new Blob(['audio']) },
  })
  fixtures.push(fixture)
  return { fixture, calls, notifications, items: () => items, settle: () => fixture.settle({ ...props, items }) }
}
test('material shelf retains native multi-file input, named pressed source choices and actual drop callback', async () => {
  const c = shelfFixture()
  const tree = await c.settle()
  assert.equal(picker(tree).props.multiple, true)
  assert.match(picker(tree).props.accept, /application\/pdf/)
  assert.equal(nodes(tree).filter(node => node.props['aria-pressed'] !== undefined).length, 3)
  const browse = nodes(tree).find(node => node.props.onDrop)
  assert.equal(browse.props.type, 'button')
  const pdf = file()
  browse.props.onDrop({ preventDefault: noop, dataTransfer: { files: [pdf] } })
  assert.equal(c.items()[0].kind, 'pdf-file')
})
test('material shelf accepts PDF/image/video, preserves supplied audio preparation and skips unsupported input', async () => {
  const c = shelfFixture()
  const tree = await c.settle()
  chooseFiles(tree, [file(), file('Image.webp', 'image/webp'), file('Video.mp4', 'video/mp4'), file('Notes.txt', 'text/plain')])
  await c.settle()
  assert.deepEqual(c.items().map(item => item.kind), ['pdf-file', 'image-file', 'video-file'])
  assert.ok(c.items()[2].audioBlob instanceof Blob)
})
test('material shelf has one high ceiling: a 180 MB PDF is taken, a file past 500 MB is refused with the reason', async () => {
  const c = shelfFixture()
  chooseFiles(await c.settle(), [{ name: 'Large.pdf', type: 'application/pdf', size: 180 * 1024 * 1024 }, { name: 'Huge.pdf', type: 'application/pdf', size: 500 * 1024 * 1024 + 1 }])
  await c.settle()
  assert.deepEqual(c.items().map(item => item.file.name), ['Large.pdf'])
  assert.match(c.notifications[0], /Huge\.pdf is larger than 500 MB/)
})
test('material shelf takes a PowerPoint deck, and never drops a file without saying why', async () => {
  const c = shelfFixture()
  chooseFiles(await c.settle(), [file('Seed deck.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'), file('NoType.PPTX', ''),
    file('Old.ppt', 'application/vnd.ms-powerpoint'), file('Slides.key', ''), file('Notes.txt', 'text/plain')])
  await c.settle()
  assert.deepEqual(c.items().map(item => [item.kind, item.file.name]), [['pptx-file', 'Seed deck.pptx'], ['pptx-file', 'NoType.PPTX']])
  assert.equal(c.notifications.length, 3)
  assert.match(c.notifications[0], /Old\.ppt is an old PowerPoint file \(\.ppt\)\. Save it as \.pptx or PDF/)
  assert.match(c.notifications[1], /Slides\.key is a Keynote file/)
  assert.match(c.notifications[2], /Notes\.txt is not a file Trieval can read\. Add a PDF, PowerPoint \(\.pptx\), image or video file/)
})
test('material shelf exposes automatic information hiding before upload and replaces only the upload copy', async () => {
  const c = shelfFixture()
  const original = file('Private Pitch.pdf', 'application/pdf')
  chooseFiles(await c.settle(), [original])
  let tree = await c.settle()
  const card = find(tree, 'ShelfItemCard')
  assert.equal(typeof card.props.onRedact, 'function')
  card.props.onRedact()
  tree = await c.settle()
  const dialog = find(tree, 'PdfRedactionDialog')
  assert.equal(dialog.props.sourceFile, original)
  const protectedCopy = file('Private Pitch-redacted.pdf', 'application/pdf')
  dialog.props.onApply(protectedCopy, { terms: ['Founder name'], pageCount: 2, totalRedactions: 1, counts: { emails: 0, phones: 0, links: 0, terms: 1 }, sha256: 'protected-hash' })
  tree = await c.settle()
  assert.equal(c.items()[0].file, protectedCopy)
  assert.equal(c.items()[0].sourceFile, original)
  assert.deepEqual(find(tree, 'ShelfItemCard').props.item.redaction.terms, ['Founder name'])
})
test('material examples keep duplicate suppression and original source URL', async () => {
  const c = shelfFixture()
  action(await c.settle(), 'Examples')
  let tree = await c.settle()
  const add = nodes(tree).find(node => node.props.onClick && text(node) === 'Add')
  add.props.onClick()
  tree = await c.settle()
  assert.equal(c.items().length, 1)
  assert.equal(c.items()[0].fileUrl, '/examples/example-pitch-1.pdf')
  const added = nodes(tree).find(node => node.props.onClick && text(node) === 'Added')
  assert.equal(added.props.disabled, true)
  added.props.onClick()
  assert.equal(c.items().length, 1)
})
test('material preview adopts shared dialog with preserved backdrop dismiss and original PDF URL', async () => {
  const c = shelfFixture()
  action(await c.settle(), 'Examples')
  let tree = await c.settle()
  nodes(tree).find(node => node.props['aria-label'] === 'Preview Example pitch deck').props.onClick()
  tree = await c.settle()
  const dialog = find(tree, 'Dialog')
  assert.equal(dialog.props.closeOnBackdrop, true)
  assert.equal(nodes(dialog).find(node => node.type === 'iframe').props.src, '/examples/example-pitch-1.pdf')
  assert.match(text(dialog), /Hide preview/)
  dialog.props.onClose()
  assert.equal(find(await c.settle(), 'Dialog'), undefined)
})
test('material link controls label/clear URL and keep direct-link provider and naming contracts', async () => {
  const c = shelfFixture()
  action(await c.settle(), 'Links')
  let tree = await c.settle()
  const input = nodes(field(tree, 'Video URL')).find(node => node.props.type === 'url')
  input.props.onChange({ target: { value: ' https://video.invalid/pitch.mp4 ' } })
  tree = await c.settle()
  action(field(tree, 'Video URL'), 'Add link')
  tree = await c.settle()
  assert.equal(c.items()[0].url, 'https://video.invalid/pitch.mp4')
  assert.equal(c.items()[0].provider, 'direct')
  assert.equal(nodes(field(tree, 'Video URL')).find(node => node.props.type === 'url').props.value, '')
  assert.equal(c.calls.length, 0)
})
test('personal shelf Drive file import retains POST and required stored PDF/image envelope', async () => {
  const c = shelfFixture({ enableGoogleDrive: true, fetcher: async () => response({ name: 'Imported PDF', file_url: 'https://storage.invalid/import.pdf', content_type: 'pdf', size_bytes: 20 }) })
  action(await c.settle(), 'Drive and links')
  let tree = await c.settle()
  nodes(field(tree, 'Google Drive or video URL')).find(node => node.props.type === 'url').props.onChange({ target: { value: 'https://drive.google.com/file/d/abc/view' } })
  action(field(await c.settle(), 'Google Drive or video URL'), 'Add link')
  await new Promise(resolve => setImmediate(resolve))
  await c.settle()
  assert.equal(c.calls[0][0], '/api/user/drive-import')
  assert.equal(c.calls[0][1].method, 'POST')
  assert.equal(c.items()[0].status, 'ready')
  assert.equal(c.items()[0].fileUrl, 'https://storage.invalid/import.pdf')
})

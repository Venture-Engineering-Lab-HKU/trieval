import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import ts from 'typescript'
import { loadWebSource } from './test-support/load-web-source.mjs'

const model = loadWebSource('lib/profiles/editor-draft.ts')
const scout = loadWebSource('lib/profiles/editor-scout.ts')
const { profileSaveError, profileSavePayload } = loadWebSource('lib/profiles/editor-save.ts')
const { createProfileEditorClient } = loadWebSource('lib/profiles/client/editor-client.ts')
const { DEFAULT_EVALUATOR_PROMPT_TEMPLATE, REQUIRED_EVALUATOR_PROMPT_PLACEHOLDERS } = loadWebSource('lib/evaluation/prompt-template.ts')

function metric(overrides = {}) {
  return { id: 'evidence', name: 'Evidence', description: 'Visible proof', weight: 100, order: 1,
    min_score: 1, max_score: 10, score_step: 0.1, subcriteria: [{ id: 'proof', name: 'Proof', weight: 0 }],
    score_anchors: [{ score: 5, description: 'Some evidence' }], calibration_examples: [{ title: 'Example', score: 5 }],
    evidence_requirements: ['Cite the source'], ...overrides }
}
function profile(overrides = {}) {
  return { profile_id: 'profile-1', name: 'Science review', source_type: 'custom', is_default: false,
    judge_selection: 'manual', default_system_judge_ids: [], default_custom_judge_ids: [],
    rubric_version_id: 'rubric-1', prompt_version_id: 'prompt-1', ...overrides }
}
function fixturePayload(overrides = {}) {
  return {
    profiles: [profile({ profile_id: 'venture-pitch-review', source_type: 'system', name: 'Venture Pitch Review', rubric_version_id: null, prompt_version_id: null }), profile()],
    rubrics: [{ rubric_version_id: 'rubric-1', name: 'Science rubric', metrics: [metric()] },
      { rubric_version_id: 'system-default-rubric', name: 'System rubric', metrics: [metric({ name: 'System evidence' })], rejection_reasons: ['No evidence'] }],
    prompts: [{ prompt_version_id: 'prompt-1', name: 'Science prompt', prompt_template: DEFAULT_EVALUATOR_PROMPT_TEMPLATE, visual_prompt_template: 'Read charts', guidance_prompt: 'Stay precise' },
      { prompt_version_id: 'system-default-prompt', name: 'System prompt', prompt_template: DEFAULT_EVALUATOR_PROMPT_TEMPLATE }],
    systemJudges: [1, 2, 3].map(n => ({ judge_id: `J10${n}`, name: `Official ${n}`, expertise: 'Science', traits: { strictness: 4 } })),
    customJudges: [], ...overrides,
  }
}
function validDraft(overrides = {}) {
  return { ...model.newBlankDraft(), name: 'Science review', metrics: [metric()], judges: [0, 1, 2].map(model.blankJudge), ...overrides }
}

test('blank draft is honestly empty and uses the existing runtime prompt contract', () => {
  const draft = model.newBlankDraft()
  assert.equal(draft.profile_id, null)
  assert.equal(draft.source_type, 'custom')
  assert.deepEqual(draft.metrics, [])
  assert.deepEqual(draft.judges, [])
  assert.equal(draft.promptTemplate, DEFAULT_EVALUATOR_PROMPT_TEMPLATE)
})

test('explicit versions precede system versions; missing versions retain the existing fallback', () => {
  const payload = fixturePayload()
  const draft = model.profileToDraft(profile(), payload)
  assert.equal(draft.rubricName, 'Science rubric')
  assert.equal(draft.promptName, 'Science prompt')
  assert.equal(draft.visualPromptTemplate, 'Read charts')
  assert.equal(draft.guidancePrompt, 'Stay precise')
  const fallback = model.profileToDraft(profile({ rubric_version_id: 'missing', prompt_version_id: 'missing' }), payload)
  assert.equal(fallback.rubricName, 'System rubric')
  assert.equal(fallback.promptName, 'System prompt')
  assert.equal(fallback.rubric_version_id, 'missing')
  assert.equal(fallback.rejectionReasons, 'No evidence')
  assert.equal(model.findSystemRubric({ ...payload, rubrics: payload.rubrics.slice(0, 1) }).rubric_version_id, 'rubric-1')
  assert.equal(model.findSystemPrompt({ ...payload, prompts: payload.prompts.slice(0, 1) }).prompt_version_id, 'prompt-1')
})

test('playground intentionally keeps system identity and empty missing rubric, unlike the editor', () => {
  const payload = fixturePayload({ rubrics: [], prompts: [] })
  const system = payload.profiles[0]
  const editor = model.profileToDraft(system, payload)
  const playground = scout.profileToPlaygroundState(system, payload)
  assert.equal(editor.profile_id, null)
  assert.equal(editor.metrics.length, 1)
  assert.equal(playground.profile_id, 'venture-pitch-review')
  assert.deepEqual(playground.metrics, [])
  assert.equal(playground.promptTemplate, DEFAULT_EVALUATOR_PROMPT_TEMPLATE)
})

test('metric cloning isolates all existing nested editable collections and fills missing arrays/order', () => {
  const original = metric()
  const clone = model.cloneMetrics([original])[0]
  clone.subcriteria[0].name = 'Changed'
  clone.score_anchors[0].description = 'Changed'
  clone.calibration_examples[0].title = 'Changed'
  clone.evidence_requirements.push('Changed')
  assert.equal(original.subcriteria[0].name, 'Proof')
  assert.equal(original.score_anchors[0].description, 'Some evidence')
  assert.equal(original.calibration_examples[0].title, 'Example')
  assert.equal(original.evidence_requirements.length, 1)
  const minimal = model.cloneMetrics([{ id: 'x', name: 'X', description: '', weight: 100 }])[0]
  assert.equal(minimal.order, 1)
  for (const key of ['subcriteria', 'score_anchors', 'calibration_examples', 'evidence_requirements']) assert.deepEqual(minimal[key], [])
})

test('profile-owned and explicitly referenced custom judges precede official judges, in display order', () => {
  const payload = fixturePayload({ customJudges: [
    { custom_judge_id: 'owned', evaluation_profile_id: 'profile-1', display_order: 2, name: 'Owned' },
    { custom_judge_id: 'linked', display_order: 1, name: 'Linked', authoring_mode: 'prompt', traits: { prompt_override: 'Judge guidance' } },
    { custom_judge_id: 'unrelated', evaluation_profile_id: 'other', name: 'Other' },
  ] })
  const judges = model.profileJudges(profile({ default_custom_judge_ids: ['custom:linked'], default_system_judge_ids: ['J101'] }), payload)
  assert.deepEqual(judges.map(j => j.custom_judge_id), ['linked', 'owned'])
  assert.equal(judges[0].prompt_override, 'Judge guidance')
  assert.equal(judges[0].authoring_mode, 'prompt')
})

test('official judge fallback respects selected IDs, system pools and custom empty pools', () => {
  const payload = fixturePayload()
  assert.deepEqual(model.profileJudges(profile({ default_system_judge_ids: ['J102'] }), payload).map(j => j.source_judge_id), ['J102'])
  assert.equal(model.profileJudges(payload.profiles[0], payload).length, 3)
  assert.deepEqual(model.profileJudges(profile(), payload), [])
})

test('judge drafts preserve zero experience, trait clamps and prompt-override precedence', () => {
  const judge = model.customJudgeToDraft({ custom_judge_id: 'judge-1', years_in_vc: 0,
    traits: { strictness: 9, risk_tolerance: -5, experience_level: 'invalid', industry_focus: ['Climate', '', 1], prompt_override: 'Trait prompt' },
    authoring_mode: 'unknown', prompt_override: 'Field prompt' }, 0)
  assert.equal(judge.years_in_vc, '0')
  assert.equal(judge.strictness, '5')
  assert.equal(judge.risk_tolerance, '1')
  assert.equal(judge.experience_level, '3')
  assert.equal(judge.industry_focus, 'Climate')
  assert.equal(judge.authoring_mode, 'form')
  assert.equal(judge.prompt_override, 'Field prompt')
  assert.equal(model.officialTemplateToJudge({ judge_id: 'J101', traits: [], expertise: 'Climate' }).industry_focus, 'Climate')
})

test('copies detach persisted identities and isolate metrics/judges while retaining source provenance', () => {
  const payload = fixturePayload({ customJudges: [{ custom_judge_id: 'owned', evaluation_profile_id: 'profile-1', source_judge_id: 'J101', name: 'Owned' }] })
  const copy = model.copyDraftFromProfile(profile(), payload)
  assert.equal(copy.name, 'Science review copy')
  assert.equal(copy.profile_id, null)
  assert.equal(copy.rubric_version_id, null)
  assert.equal(copy.prompt_version_id, null)
  assert.equal(copy.judges[0].custom_judge_id, null)
  assert.equal(copy.judges[0].source_judge_id, 'J101')
  copy.metrics[0].subcriteria[0].name = 'Changed'
  copy.judges[0].name = 'Changed'
  assert.equal(payload.rubrics[0].metrics[0].subcriteria[0].name, 'Proof')
  assert.equal(payload.customJudges[0].name, 'Owned')
  assert.equal(model.copyDraftFromProfile(profile(), fixturePayload()).judges.length, 3)
})

test('line conversion keeps colon descriptions, blanks, slug fallback and zero subcriterion weights', () => {
  const items = model.linesToSubcriteria(' Customer proof: pilots: paid\n\n !!!: signal\n Plain name ')
  assert.deepEqual(items, [{ id: 'customer_proof', name: 'Customer proof', description: 'pilots: paid', weight: 0 },
    { id: 'signal_2', name: '!!!', description: 'signal', weight: 0 },
    { id: 'plain_name', name: 'Plain name', description: '', weight: 0 }])
  assert.equal(model.subcriteriaToLines(items), 'Customer proof: pilots: paid\n!!!: signal\nPlain name')
  assert.deepEqual(model.lines(' first \n\n second '), ['first', 'second'])
})

for (const [name, overrides, message] of [
  ['name before rubric', { name: ' ', metrics: [] }, 'Profile name is required'],
  ['empty rubric', { metrics: [] }, 'Add at least one rubric metric'],
  ['incorrect weight', { metrics: [metric({ weight: 99 })] }, 'Rubric weights must add up to 100%'],
  ['too few judges', { judges: [model.blankJudge(0)] }, 'Create at least 3 judges for this profile'],
  ['judge name', { judges: [model.blankJudge(0), { ...model.blankJudge(1), name: ' ' }, model.blankJudge(2)] }, 'Judge 2 needs a name'],
]) test(`save validation preserves first-error ordering: ${name}`, () => assert.equal(profileSaveError(validDraft(overrides)), message))

test('save weight tolerance stays unchanged, and does not mutate drafts', () => {
  const draft = validDraft({ metrics: [metric({ weight: 99.995 })] })
  const before = structuredClone(draft)
  assert.equal(profileSaveError(draft), null)
  assert.deepEqual(draft, before)
  assert.equal(profileSaveError(validDraft({ metrics: [metric({ weight: 100.02 })] })), 'Rubric weights must add up to 100%')
})

for (const placeholder of REQUIRED_EVALUATOR_PROMPT_PLACEHOLDERS) test(`save refuses incomplete evaluator variable: ${placeholder}`, () => {
  const promptTemplate = DEFAULT_EVALUATOR_PROMPT_TEMPLATE.replace(`{{${placeholder}}}`, '')
  assert.equal(profileSaveError(validDraft({ promptTemplate })), `Evaluator prompt is missing: {{${placeholder}}}`)
})

test('save serialization retains the existing API shape, normalization and numeric judge values', () => {
  const draft = validDraft({ profile_id: 'profile-1', rubric_version_id: 'rubric-1', prompt_version_id: 'prompt-1', rubricName: '', promptName: '',
    rejectionReasons: 'No proof\n \nNo product', visualPromptTemplate: 'Visual rules', guidancePrompt: 'Shared guidance',
    metrics: [metric({ name: '  Later Metric!  ', order: 2, weight: '40', min_score: 0 }), metric({ id: 'fallback_id', name: '', description: ' ', order: 1, weight: 60 })],
    judges: [{ ...model.blankJudge(0), years_in_vc: '0', strictness: '', risk_tolerance: '5' }, model.blankJudge(1), model.blankJudge(2)] })
  const before = structuredClone(draft)
  const payload = profileSavePayload(draft)
  assert.deepEqual(Object.keys(payload), ['profile_id', 'name', 'description', 'purpose', 'rubric_version_id', 'prompt_version_id', 'judge_selection', 'rubric', 'prompt', 'judge_group'])
  assert.equal(payload.judge_selection, 'manual')
  assert.deepEqual(payload.rubric.metrics.map(m => [m.id, m.name, m.weight, m.order, m.min_score, m.max_score, m.score_step]),
    [['fallback_id', 'Metric 1', 60, 1, 1, 10, 0.1], ['later_metric', 'Later Metric!', 40, 2, 1, 10, 0.1]])
  assert.equal(payload.rubric.metrics[0].description, 'No description provided.')
  assert.equal(payload.rubric.name, 'Science review rubric')
  assert.deepEqual(payload.rubric.rejection_reasons, ['No proof', 'No product'])
  assert.equal(payload.prompt.name, 'Science review instructions')
  assert.equal(payload.prompt.visual_prompt_template, 'Visual rules')
  assert.equal(payload.prompt.guidance_prompt, 'Shared guidance')
  assert.equal(payload.judge_group[0].years_in_vc, 0)
  assert.equal(payload.judge_group[1].years_in_vc, null)
  assert.equal(payload.judge_group[0].strictness, 3)
  assert.equal(payload.judge_group[0].risk_tolerance, 5)
  assert.deepEqual(draft, before)
})

test('approved Scout patch only applies editable fields, supports clearing, and isolates incoming collections', () => {
  const draft = validDraft({ profile_id: 'profile-1', rubric_version_id: 'rubric-1' })
  const patch = { name: '', purpose: 'New goal', metrics: [metric()], judges: [model.blankJudge(0)],
    profile_id: 'other', source_type: 'system', rubric_version_id: 'other', description: 12 }
  const next = scout.applyApprovedScoutPatch(draft, patch)
  assert.equal(next.profile_id, 'profile-1')
  assert.equal(next.source_type, 'custom')
  assert.equal(next.rubric_version_id, 'rubric-1')
  assert.equal(next.description, '')
  assert.equal(next.name, '')
  next.metrics[0].subcriteria[0].name = 'Changed'
  next.judges[0].name = 'Changed'
  assert.equal(patch.metrics[0].subcriteria[0].name, 'Proof')
  assert.equal(patch.judges[0].name, 'Judge 1')
  const cleared = scout.applyApprovedScoutPatch(draft, { metrics: [], judges: [], rejectionReasons: '' })
  assert.deepEqual(cleared.metrics, [])
  assert.deepEqual(cleared.judges, [])
})

test('Scout state cloning and tool-to-tab mapping preserve the current editor contract', () => {
  const draft = validDraft()
  const state = scout.draftToAssistantState(draft)
  assert.deepEqual(state, draft)
  assert.notEqual(state.metrics, draft.metrics)
  assert.notEqual(state.judges[0], draft.judges[0])
  for (const [tool, tab] of Object.entries({ update_rubric: 'rubric', add_rubric_metric: 'rubric', update_evaluator_prompt: 'instructions', update_judges: 'judges', add_judge: 'judges', update_profile_details: 'details' })) assert.equal(scout.scoutPatchEditorTab(tool), tab)
  for (const tool of ['read_profile', 'validate_profile', null, undefined]) assert.equal(scout.scoutPatchEditorTab(tool), null)
  assert.deepEqual(scout.READ_ONLY_SCOUT_TOOLS, ['read_profile', 'validate_profile'])
})

function fixtureClient(responses) {
  const requests = []
  const client = createProfileEditorClient(async (url, init) => {
    requests.push({ url, init })
    const response = responses.shift()
    assert.ok(response, `Unexpected request: ${url}`)
    return response
  })
  return { client, requests }
}

test('transport keeps one GET and explicit save/delete POSTs on the existing endpoint', async () => {
  const payload = fixturePayload()
  const f = fixtureClient([Response.json(payload), Response.json({ profile: profile() }), Response.json({ ok: true })])
  assert.deepEqual(await f.client.loadProfiles(), payload)
  const save = profileSavePayload(validDraft())
  assert.equal((await f.client.saveProfile(save)).profile.profile_id, 'profile-1')
  await f.client.deleteProfile('profile-1')
  assert.deepEqual(f.requests[0], { url: '/api/user/evaluation-profiles', init: undefined })
  for (const request of f.requests.slice(1)) {
    assert.equal(request.url, '/api/user/evaluation-profiles')
    assert.equal(request.init.method, 'POST')
    assert.deepEqual(request.init.headers, { 'Content-Type': 'application/json' })
  }
  assert.deepEqual(JSON.parse(f.requests[1].init.body), save)
  assert.deepEqual(JSON.parse(f.requests[2].init.body), { action: 'delete', profile_id: 'profile-1' })
})

test('transport preserves server errors and non-JSON failure fallbacks', async () => {
  const f = fixtureClient([Response.json({ error: 'Forbidden' }, { status: 403 }), new Response('Not JSON', { status: 500 }), Response.json({}, { status: 500 })])
  await assert.rejects(f.client.loadProfiles(), /Forbidden/)
  await assert.rejects(f.client.saveProfile(profileSavePayload(validDraft())), /Could not save profile/)
  await assert.rejects(f.client.deleteProfile('profile-1'), /Could not delete profile/)
})

// Command/state test double, not a React effect scheduler or browser test.
// Real React rendering is checked separately below. All requests are fixtures.
function controllerHarness({ payload = fixturePayload(), responses = [], authorized = true } = {}) {
  const slots = [], effects = [], requests = [], notices = []
  let cursor = 0
  const react = {
    useRef(initial) { const index = cursor++; if (!(index in slots)) slots[index] = { current: initial }; return slots[index] },
    useState(initial) {
      const index = cursor++
      if (!(index in slots)) slots[index] = typeof initial === 'function' ? initial() : initial
      return [slots[index], value => { slots[index] = typeof value === 'function' ? value(slots[index]) : value }]
    },
    useCallback(fn, deps) {
      const index = cursor++
      if (!slots[index]) slots[index] = { fn, deps }
      return slots[index].fn
    },
    useEffect(fn, deps) {
      const index = cursor++
      if (!slots[index] || deps.some((value, i) => value !== slots[index][i])) { effects.push(fn); slots[index] = deps }
    },
  }
  const { useProfileEditor } = loadWebSource('lib/profiles/client/use-profile-editor.ts', {
    react,
    '@/components/layout/auth-provider': { useAuth: () => ({ user: { id: 'fixture-actor' }, loading: false }) },
    '@/lib/api-client': { authFetch: async (url, init) => {
      requests.push({ url, init })
      if (!init) return Response.json(payload)
      const response = responses.shift()
      assert.ok(response, 'Unexpected persistence command')
      return response
    } },
    sonner: { toast: { success: value => notices.push(['success', value]), error: value => notices.push(['error', value]) } },
  })
  return {
    render: function useCommandFixture() { cursor = 0; return useProfileEditor(authorized) },
    async load() { this.render(); for (const fn of effects.splice(0)) fn(); await new Promise(resolve => setImmediate(resolve)); return this.render() },
    requests, notices,
  }
}

test('unauthorized controller never loads profiles', async () => {
  const h = controllerHarness({ authorized: false })
  await h.load()
  assert.deepEqual(h.requests, [])
})

test('system profile blocks save, delete and Scout mutation without any persistence request', async () => {
  const h = controllerHarness()
  const c = await h.load()
  assert.equal(c.lockedSystem, true)
  await c.saveProfile()
  await c.deleteProfile()
  c.applyScoutPatch({ name: 'Changed' }, 'update_profile_details')
  assert.equal(h.render().draft.name, 'Venture Pitch Review')
  assert.equal(h.requests.length, 1)
  assert.deepEqual(h.notices, [['error', 'Make an editable copy before changing the default profile']])
})

test('selecting and copying reset editor modals/Scout key, without reloading or saving', async () => {
  const h = controllerHarness()
  let c = await h.load()
  c.setCreateModalOpen(true); c.setJudgeModalOpen(true); c.setDeleteModalOpen(true); c.setEditorTab('details')
  c.selectProfile(c.payload.profiles[1])
  c = h.render()
  assert.equal(c.editorTab, 'rubric')
  assert.equal(c.scoutPanelKey, 2)
  for (const key of ['createModalOpen', 'judgeModalOpen', 'deleteModalOpen']) assert.equal(c[key], false)
  c.copyProfile(c.selectedProfile)
  c = h.render()
  assert.equal(c.selectedProfileId, '__new_profile__')
  assert.equal(c.draft.profile_id, null)
  assert.equal(c.scoutDrawerOpen, true)
  assert.equal(c.scoutPanelKey, 3)
  h.render()
  assert.equal(h.requests.length, 1)
})

test('Scout changes only draft/tab; explicit Save persists and reloads the returned profile', async () => {
  const payload = fixturePayload()
  payload.profiles[1].default_system_judge_ids = ['J101', 'J102', 'J103']
  const h = controllerHarness({ payload, responses: [Response.json({ profile: profile() })] })
  let c = await h.load()
  c.selectProfile(c.payload.profiles[1])
  c = h.render()
  c.applyScoutPatch({ purpose: 'Approved draft goal' }, 'update_profile_details')
  c = h.render()
  assert.equal(c.draft.purpose, 'Approved draft goal')
  assert.equal(c.editorTab, 'details')
  assert.equal(h.requests.length, 1)
  await c.saveProfile()
  c = h.render()
  assert.equal(h.requests.length, 3)
  assert.equal(JSON.parse(h.requests[1].init.body).purpose, 'Approved draft goal')
  assert.equal(c.selectedProfileId, 'profile-1')
  assert.equal(c.editorTab, 'rubric')
  assert.equal(c.saving, false)
  assert.deepEqual(h.notices, [['success', 'Profile saved']])
})

test('invalid blank draft cannot save, and failed saves retain the current draft without reload', async () => {
  const h = controllerHarness({ responses: [Response.json({ error: 'Save rejected' }, { status: 500 })] })
  let c = await h.load()
  c.startBlank()
  c = h.render()
  await c.saveProfile()
  assert.equal(h.requests.length, 1)
  c.setDraft(validDraft({ purpose: 'Keep my changes' }))
  c = h.render()
  await c.saveProfile()
  c = h.render()
  assert.equal(c.draft.purpose, 'Keep my changes')
  assert.equal(c.saving, false)
  assert.equal(h.requests.length, 2)
  assert.deepEqual(h.notices.map(n => n[1]), ['Add at least one rubric metric', 'Save rejected'])
})

test('metric/judge commands retain order reindexing and source-template deduplication', async () => {
  const h = controllerHarness()
  let c = await h.load()
  c.startBlank()
  c = h.render()
  c.addMetric(); c.addBlankJudge(); c.addTemplateJudge(c.payload.systemJudges[0]); c.addTemplateJudge(c.payload.systemJudges[0]); c.addAllOfficialJudges(); c.addAllOfficialJudges()
  c = h.render()
  assert.equal(c.draft.metrics[0].weight, 0)
  assert.equal(c.draft.judges.length, 4)
  c.updateMetric(c.draft.metrics[0].id, { weight: 100 })
  c.updateJudge(0, { name: 'Changed' })
  c = h.render()
  assert.equal(c.draft.metrics[0].weight, 100)
  assert.equal(c.draft.judges[0].name, 'Changed')
  c.removeMetric(c.draft.metrics[0].id); c.removeJudge(0)
  c = h.render()
  assert.deepEqual(c.draft.metrics, [])
  assert.deepEqual(c.draft.judges.map(j => j.source_judge_id), ['J101', 'J102', 'J103'])
  assert.equal(h.requests.length, 1)
})

test('delete sends only persisted profile identity, then resets to the system profile', async () => {
  const h = controllerHarness({ responses: [Response.json({ ok: true })] })
  let c = await h.load()
  c.selectProfile(c.payload.profiles[1]); c.setDeleteModalOpen(true)
  c = h.render()
  await c.deleteProfile()
  c = h.render()
  assert.deepEqual(JSON.parse(h.requests[1].init.body), { action: 'delete', profile_id: 'profile-1' })
  assert.equal(c.selectedProfileId, 'venture-pitch-review')
  assert.equal(c.deleteModalOpen, false)
  assert.equal(c.saving, false)
})

test('failed deletion retains the selected draft and confirmation dialog without a reload', async () => {
  const h = controllerHarness({ responses: [Response.json({ error: 'Profile still in use' }, { status: 409 })] })
  let c = await h.load()
  c.selectProfile(c.payload.profiles[1]); c.setDeleteModalOpen(true)
  c = h.render()
  await c.deleteProfile()
  c = h.render()
  assert.equal(c.selectedProfileId, 'profile-1')
  assert.equal(c.deleteModalOpen, true)
  assert.equal(c.saving, false)
  assert.equal(h.requests.length, 2)
  assert.deepEqual(h.notices, [['error', 'Profile still in use']])
})

test('save response without a profile ID is not acknowledged and retains the draft without a false-success refresh', async () => {
  const payload = fixturePayload()
  payload.profiles[1].default_system_judge_ids = ['J101', 'J102', 'J103']
  const h = controllerHarness({ payload, responses: [Response.json({})] })
  let c = await h.load()
  c.selectProfile(c.payload.profiles[1])
  c = h.render()
  await c.saveProfile()
  assert.equal(h.render().selectedProfileId, 'profile-1')
  assert.equal(h.requests.length, 2)
  assert.match(h.notices[0][1], /Save was not acknowledged/)
})

test('profile search includes name, purpose, description and source type', async () => {
  const payload = fixturePayload()
  payload.profiles[1].purpose = 'Climate accuracy'
  const h = controllerHarness({ payload })
  let c = await h.load()
  c.setProfileSearch('  CLIMATE ')
  c = h.render()
  assert.deepEqual(c.visibleProfiles.map(p => p.profile_id), ['profile-1'])
  c.setProfileSearch('SYSTEM')
  assert.deepEqual(h.render().visibleProfiles.map(p => p.profile_id), ['venture-pitch-review'])
})

const noop = () => {}
function renderSection(file, name, overrides = {}) {
  const Component = loadWebSource(`components/settings/profiles/${file}.tsx`)[name]
  return renderToStaticMarkup(React.createElement(Component, {
    draft: validDraft(), payload: fixturePayload(), lockedSystem: false, totalWeight: 100,
    promptReady: true, missingPromptPlaceholders: [], judgeGroupReady: true,
    setDraft: noop, updateMetric: noop, addMetric: noop, removeMetric: noop,
    setJudgeModalOpen: noop, updateJudge: noop, removeJudge: noop, ...overrides,
  }))
}

test('actual React sections render read-only fields and honest empty states', () => {
  const rubric = renderSection('profile-rubric-section', 'ProfileRubricSection', { lockedSystem: true })
  assert.match(rubric, /100% of 100%/)
  assert.match(rubric, /disabled=""/)
  assert.doesNotMatch(rubric, />Remove</)
  assert.match(renderSection('profile-rubric-section', 'ProfileRubricSection', { draft: validDraft({ metrics: [] }) }), /Add a criterion to begin/)
  assert.match(renderSection('profile-judges-section', 'ProfileJudgesSection', { draft: validDraft({ judges: [] }) }), /Add at least three judges to this template/)
  const system = renderSection('profile-judges-section', 'ProfileJudgesSection', { lockedSystem: true })
  assert.match(system, /Official 1/)
  assert.doesNotMatch(system, /Judge pool builder/)
  const instructions = renderSection('profile-instructions-section', 'ProfileInstructionsSection', { lockedSystem: true })
  assert.match(instructions, /Required variables/)
  assert.match(instructions, /disabled=""/)
  assert.match(renderSection('profile-details-section', 'ProfileDetailsSection'), /What should this profile evaluate/)
})

test('actual React dialogs preserve create choices and suppress locked-profile deletion/judge editing', () => {
  const { ProfileEditorDialogs } = loadWebSource('components/settings/profiles/profile-editor-dialogs.tsx')
  const props = { payload: fixturePayload(), draft: validDraft({ profile_id: 'profile-1' }), saving: false, lockedSystem: false,
    selectedProfile: profile(), systemProfile: profile(), setCreateModalOpen: noop, setDeleteModalOpen: noop, setJudgeModalOpen: noop,
    startBlank: noop, copyProfile: noop, addBlankJudge: noop, addTemplateJudge: noop, addAllOfficialJudges: noop, deleteProfile: noop }
  const create = renderToStaticMarkup(React.createElement(ProfileEditorDialogs, { ...props, createModalOpen: true }))
  assert.match(create, /Start from scratch/)
  assert.match(create, /Start from the default/)
  assert.match(create, /Copy this template/)
  assert.match(create, /Template name/)
  assert.match(create, /Create template/)
  assert.match(create, /<dialog[^>]*aria-modal="true"[^>]*aria-labelledby="[^"]+"/)
  assert.equal(renderToStaticMarkup(React.createElement(ProfileEditorDialogs, { ...props, lockedSystem: true, judgeModalOpen: true, deleteModalOpen: true })), '')
  const deleting = renderToStaticMarkup(React.createElement(ProfileEditorDialogs, { ...props, deleteModalOpen: true, saving: true }))
  assert.match(deleting, /Delete Science review/)
  assert.match(deleting, /disabled=""/)
})

test('actual React screen keeps loading/authorization guards and supplies read-only tools to Scout', async () => {
  const h = controllerHarness()
  const c = await h.load()
  let current = c
  let receivedScoutProps
  const { ProfileEditorScreen } = loadWebSource('components/settings/profiles/profile-editor-screen.tsx', {
    '@/lib/profiles/client/use-profile-editor': { useProfileEditor: () => current },
    '@/components/assistant/surfaces/profile-editor/profile-scout-panel': { ProfileScoutPanel: props => {
      receivedScoutProps = props
      return React.createElement('aside', null, 'Fixture Scout')
    } },
  })
  const render = props => renderToStaticMarkup(React.createElement(ProfileEditorScreen, { checking: false, authorized: true, ...props }))
  assert.match(render({ checking: true }), /aria-label="Loading templates"/)
  assert.equal(render({ authorized: false }), '')
  current = { ...c, payload: null }
  assert.match(render(), /No templates available.*Try again/)
  current = { ...c, scoutDrawerOpen: true }
  const scoutHtml = render()
  assert.match(scoutHtml, /Fixture Scout/)
  assert.match(scoutHtml, /Templates/)
  assert.match(scoutHtml, /<dialog[^>]*aria-label="Profile assistant"/)
  assert.doesNotMatch(scoutHtml, /grid-cols-\[minmax\(0,1fr\)_(?:460|520)px\]/)
  assert.equal(receivedScoutProps.mode, 'edit_profile')
  assert.deepEqual(receivedScoutProps.allowedTools, ['read_profile', 'validate_profile'])
  assert.equal(receivedScoutProps.onApplyPatch, c.applyScoutPatch)
  current = { ...c, draft: validDraft(), lockedSystem: false, scoutDrawerOpen: true }
  render()
  assert.equal(receivedScoutProps.mode, 'create_profile')
  assert.equal(receivedScoutProps.allowedTools, undefined)
})

test('actual React header preserves distinct system, unsaved and saved profile actions', () => {
  const { ProfileWorkbenchHeader } = loadWebSource('components/settings/profiles/profile-editor-header.tsx')
  const payload = fixturePayload()
  const props = { payload, profiles: payload.profiles, saving: false, selectedProfileId: '__new_profile__',
    systemProfile: payload.profiles[0], setCreateModalOpen: noop, setScoutDrawerOpen: noop, setDeleteModalOpen: noop,
    selectProfile: noop, copyProfile: noop, saveProfile: noop }
  const render = extra => renderToStaticMarkup(React.createElement(ProfileWorkbenchHeader, { ...props, ...extra }))
  const unsaved = render({ draft: validDraft(), lockedSystem: false })
  assert.match(unsaved, /New unsaved profile/)
  assert.match(unsaved, /Save template/)
  assert.doesNotMatch(unsaved, />Delete</)
  const saved = render({ draft: validDraft({ profile_id: 'profile-1' }), lockedSystem: false, selectedProfile: payload.profiles[1], selectedProfileId: 'profile-1' })
  assert.match(saved, /Delete/)
  const system = render({ draft: model.profileToDraft(payload.profiles[0], payload), lockedSystem: true, selectedProfile: payload.profiles[0], selectedProfileId: 'venture-pitch-review' })
  assert.match(system, /Make editable copy/)
  assert.doesNotMatch(system, /Save template/)
})

test('thin route preserves its exact role list; presentation owns no transport/SDK', () => {
  const route = readFileSync(new URL('../src/app/user/evaluation-profiles/page.tsx', import.meta.url), 'utf8')
  const ast = ts.createSourceFile('page.tsx', route, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const roles = []
  function visit(node) {
    if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useRequireRole') roles.push(node.arguments[0].elements.map(n => n.text))
    ts.forEachChild(node, visit)
  }
  visit(ast)
  assert.deepEqual(roles, [['user', 'entrepreneur', 'team_admin', 'admin', 'super_admin']])
  assert.doesNotMatch(route, /authFetch|useState|supabase/)
  for (const file of ['profile-editor-screen', 'profile-rubric-section', 'profile-instructions-section', 'profile-judges-section', 'profile-details-section', 'profile-editor-dialogs']) {
    const source = readFileSync(new URL(`../src/components/settings/profiles/${file}.tsx`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /authFetch|supabase|createProfileEditorClient/)
  }
  const patchSource = readFileSync(new URL('../src/lib/profiles/editor-scout.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(patchSource, /authFetch|supabase|createProfileEditorClient/)
})

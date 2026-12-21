import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

const draft = loadWebSource('lib/workspace/team-settings/draft.ts')
const rules = loadWebSource('lib/workspace/team-settings/save-contracts.ts')
const shared = loadWebSource('lib/profiles/rubric-draft.ts')
const { createTeamSettingsClient } = loadWebSource('lib/workspace/team-settings/client.ts')
const commands = loadWebSource('lib/workspace/team-settings/commands.ts')
const cohort = { cohort_id: 'team-1', name: 'Science team', evaluation_mode_policy: 'locked', locked_evaluation_mode: 'hybrid', submission_opens_at: '2026-01-02T10:30:00Z', submission_closes_at: null }
const metric = (id = 'proof', weight = 100, order = 1) => ({ id, name: id, description: 'Visible evidence', weight, order,
  min_score: 1, max_score: 10, score_step: 0.1, subcriteria: [], score_anchors: [], calibration_examples: [], evidence_requirements: [] })
const group = (overrides = {}) => ({ group_id: 'group-1', name: 'Science rubric', cohort_id: 'team-1', metrics: [metric()], rejection_reasons: ['No evidence'], is_active: true, created_at: '', updated_at: '', ...overrides })
const profile = { ...draft.DEFAULT_PROFILE_OPTION, profile_id: 'profile-1', name: 'Science profile', source_type: 'custom' }
const configuration = () => ({ _source: 'cohort', evaluation_metrics: [metric()], evaluation_prompt_template: '{{criteria_list}}', guidance_prompt: 'Use evidence', evaluation_profile_id: 'profile-1', active_rubric_group_id: 'group-1' })

test('workflow draft retains existing policy/mode fallback and minute slicing', () => {
  assert.deepEqual(draft.teamWorkflowDraft(cohort), { evaluationModePolicy: 'locked', lockedEvaluationMode: 'hybrid', submissionOpensAt: '2026-01-02T10:30', submissionClosesAt: '' })
  assert.deepEqual(draft.teamWorkflowDraft({ ...cohort, evaluation_mode_policy: 'unknown', locked_evaluation_mode: 'unknown', submission_opens_at: null }),
    { evaluationModePolicy: 'entrepreneur_choice', lockedEvaluationMode: 'ai', submissionOpensAt: '', submissionClosesAt: '' })
})

test('workflow payload preserves null inheritance and existing Date conversion', () => {
  const values = { evaluationModePolicy: 'entrepreneur_choice', lockedEvaluationMode: 'human', submissionOpensAt: '', submissionClosesAt: '' }
  assert.deepEqual(rules.teamWorkflowPayload(values), { evaluation_mode_policy: 'entrepreneur_choice', locked_evaluation_mode: null, submission_opens_at: null, submission_closes_at: null })
  const locked = rules.teamWorkflowPayload({ ...values, evaluationModePolicy: 'locked', submissionOpensAt: '2026-01-02T10:30:00Z' })
  assert.equal(locked.locked_evaluation_mode, 'human')
  assert.equal(locked.submission_opens_at, '2026-01-02T10:30:00.000Z')
  assert.throws(() => rules.teamWorkflowPayload({ ...values, submissionOpensAt: 'invalid' }), RangeError)
})

test('profile assignment clears all legacy overrides, with system profile represented by null', () => {
  for (const profileId of ['venture-pitch-review', 'profile-1']) assert.deepEqual(rules.teamProfilePayload(profileId), {
    evaluation_profile_id: profileId === 'venture-pitch-review' ? null : profileId,
    evaluation_metrics: null, evaluation_prompt_template: null, visual_analysis_prompt_template: null,
    guidance_prompt: null, active_rubric_group_id: null,
  })
})

test('loaded active group is settings-selected, never taken from group is_active flags', () => {
  const groups = [group(), group({ group_id: 'group-2', is_active: false })]
  const loaded = draft.loadedTeamRubricGroups(groups, 'group-2')
  assert.deepEqual(loaded.rubricGroups.map(g => g.is_active), [false, true])
  assert.equal(loaded.activeRubricGroupId, 'group-2')
  assert.equal(draft.loadedTeamRubricGroups(groups, 'missing').activeRubricGroupId, null)
  assert.deepEqual(groups.map(g => g.is_active), [true, false])
})

test('copy sources exclude the current team and empty identities, preserving order and compact DTOs', () => {
  assert.deepEqual(draft.teamRubricCopySources([{ cohort_id: 'team-1', name: 'Self' }, { cohort_id: '', name: 'Invalid' }, { cohort_id: 'team-2', name: 'Other', private: 'not copied' }], 'team-1'), [{ cohort_id: 'team-2', name: 'Other' }])
})

test('shared helpers preserve ordering, numeric status, finite-score fallback and evidence lines', () => {
  const metrics = [metric('later', 40, 2), metric('first', 60, 1)]
  assert.deepEqual(shared.orderedMetrics(metrics).map(m => m.id), ['first', 'later'])
  assert.deepEqual(metrics.map(m => m.id), ['later', 'first'])
  assert.equal(shared.metricWeightTotal(metrics), 100)
  assert.equal(shared.scoreNumber('invalid', 5), 5)
  assert.equal(shared.scoreNumber('', 5), 0)
  assert.deepEqual(shared.linesToList(' Proof \n\n Sources '), ['Proof', 'Sources'])
  assert.equal(shared.listToLines(undefined), '')
  assert.equal(shared.listToLines(['Proof', 'Sources']), 'Proof\nSources')
  assert.deepEqual(shared.normalizeMetricOrder(metrics).map(m => m.order), [1, 2])
})

test('team save gates retain original ordering, tolerance and distinct prompt contract', () => {
  assert.equal(rules.teamRubricSaveError([]), 'Weights must sum to exactly 100%')
  assert.equal(rules.teamRubricSaveError([metric('proof', 99)]), 'Weights must sum to exactly 100%')
  assert.equal(rules.teamRubricSaveError([metric('proof', 99.995)]), null)
  assert.equal(rules.teamRubricSaveError(Array.from({ length: 101 }, (_, i) => metric(String(i), 100 / 101, i + 1))), 'Maximum 100 criteria allowed')
  assert.equal(rules.teamRubricSaveError(Array.from({ length: 100 }, (_, i) => metric(String(i), 1, i + 1))), null)
  assert.equal(rules.teamPromptSaveError('{{criteria_list}}'), null)
  assert.equal(rules.teamPromptSaveError('No runtime rubric'), 'Evaluator instructions must include {{criteria_list}}')
})

function clientFixture(responses) {
  const requests = []
  const client = createTeamSettingsClient(async (url, init) => {
    requests.push({ url, init })
    const next = responses.shift()
    assert.ok(next, `Unexpected request: ${url}`)
    if (next instanceof Error) throw next
    return next
  })
  return { client, requests }
}

test('configuration requests all four resources concurrently, then hydrates in the original order', async () => {
  const f = clientFixture([Response.json({ settings: configuration() }), Response.json({ groups: [group()] }), Response.json({ cohorts: [cohort] }), Response.json({ profiles: [profile] })])
  const received = []
  const pending = f.client.loadConfiguration('team-1', {
    settings: value => received.push(['settings', value]), groups: (value, id) => received.push(['groups', value, id]),
    copySources: value => received.push(['sources', value]), profiles: value => received.push(['profiles', value]),
  })
  assert.equal(f.requests.length, 4)
  await pending
  assert.deepEqual(f.requests.map(r => r.url), ['/api/cohorts/team-1/settings', '/api/cohorts/team-1/rubric-groups', '/api/cohorts?status=active', '/api/user/evaluation-profiles'])
  assert.deepEqual(received.map(r => r[0]), ['settings', 'groups', 'sources', 'profiles'])
  assert.equal(received[1][2], 'group-1')
})

test('non-OK optional reads use empty fallbacks without parsing their bodies', async () => {
  const unavailable = () => ({ ok: false, json: () => { throw Error('Must not parse') } })
  const f = clientFixture([Response.json({ settings: {} }), unavailable(), unavailable(), unavailable()])
  const received = []
  await f.client.loadConfiguration('team-1', { settings: () => {}, groups: g => received.push(g), copySources: c => received.push(c), profiles: p => received.push(p) })
  assert.deepEqual(received, [[], [], []])
})

test('primary failure, rejected optional request and malformed success are not successful empty loads', async () => {
  const receive = { settings: () => {}, groups: () => {}, copySources: () => {}, profiles: () => {} }
  const primary = clientFixture([Response.json({ error: 'Private' }, { status: 403 }), Response.json({}), Response.json({}), Response.json({})])
  await assert.rejects(primary.client.loadConfiguration('team-1', receive), /Failed to load team settings/)
  const rejected = clientFixture([Response.json({ settings: {} }), Error('Network unavailable'), Response.json({}), Response.json({})])
  await assert.rejects(rejected.client.loadConfiguration('team-1', receive), /Network unavailable/)
  const received = []
  const malformed = clientFixture([Response.json({ settings: configuration() }), new Response('Invalid JSON'), Response.json({}), Response.json({})])
  await assert.rejects(malformed.client.loadConfiguration('team-1', { ...receive, settings: value => received.push(value) }), SyntaxError)
  assert.deepEqual(received, [configuration()])
})

test('workflow/profile/prompt/reset transport retains endpoints, verbs and null fields', async () => {
  const f = clientFixture(Array.from({ length: 4 }, () => Response.json({ settings: {} })))
  const workflow = rules.teamWorkflowPayload(draft.teamWorkflowDraft(cohort))
  await f.client.saveWorkflow('team-1', workflow)
  await f.client.saveSettings('team-1', rules.teamProfilePayload('profile-1'), 'Failed to save team profile')
  await f.client.saveSettings('team-1', { evaluation_prompt_template: '{{criteria_list}}', guidance_prompt: '' }, 'Failed to save AI instructions')
  await f.client.saveSettings('team-1', { evaluation_metrics: null, active_rubric_group_id: null }, 'Reset failed')
  assert.deepEqual(f.requests.map(r => [r.url, r.init.method]), [['/api/cohorts/team-1', 'PUT'], ...Array.from({ length: 3 }, () => ['/api/cohorts/team-1/settings', 'PUT'])])
  assert.deepEqual(JSON.parse(f.requests[0].init.body), workflow)
  assert.deepEqual(JSON.parse(f.requests[1].init.body), rules.teamProfilePayload('profile-1'))
  assert.deepEqual(JSON.parse(f.requests[3].init.body), { evaluation_metrics: null, active_rubric_group_id: null })
  for (const r of f.requests) assert.deepEqual(r.init.headers, { 'Content-Type': 'application/json' })
})

test('activation has no invented JSON body; server errors and non-JSON fallbacks are surfaced', async () => {
  const f = clientFixture([Response.json({ group: group() }), Response.json({ error: 'Forbidden' }, { status: 403 }), new Response('Invalid', { status: 500 })])
  await f.client.activateRubricGroup('team-1', 'group-1')
  assert.deepEqual(f.requests[0], { url: '/api/cohorts/team-1/rubric-groups/group-1/activate', init: { method: 'POST' } })
  await assert.rejects(f.client.updateRubricGroup('group-1', [metric()]), /Forbidden/)
  await assert.rejects(f.client.saveSettings('team-1', {}, 'Reset failed'), /Reset failed/)
})

test('create seeds empty rubric with the existing starter and requests atomic activation', async () => {
  const f = clientFixture([Response.json({ group: group() }, { status: 201 })])
  const result = await commands.createTeamRubric(f.client, 'team-1', 'New rubric', [])
  assert.equal(result.group_id, 'group-1')
  assert.deepEqual(JSON.parse(f.requests[0].init.body), { name: 'New rubric', description: 'Team-owned scoring rubric', metrics: [draft.STARTER_METRIC], rejection_reasons: [], activate: true })
  assert.equal(f.requests.length, 1)
})

for (const ownership of ['owned', 'system', 'another-team', 'missing']) test(`rubric save uses the correct update/create path: ${ownership}`, async () => {
  const active = group({ cohort_id: ownership === 'owned' ? 'team-1' : ownership === 'system' ? null : 'team-2' })
  const groups = ownership === 'missing' ? [] : [active]
  const f = clientFixture([Response.json({ group: group({ group_id: ownership === 'owned' ? 'group-1' : 'created' }) }), Response.json({})])
  const result = await commands.saveTeamRubric(f.client, cohort, [metric()], groups, 'group-1', () => 'fixture-time')
  assert.equal(f.requests[0].url, ownership === 'owned' ? '/api/rubric-groups/group-1' : '/api/cohorts/team-1/rubric-groups')
  assert.equal(f.requests[0].init.method, ownership === 'owned' ? 'PUT' : 'POST')
  assert.equal(JSON.parse(f.requests[0].init.body).activate, true)
  assert.equal(f.requests.length, 1)
  if (ownership !== 'owned') assert.equal(JSON.parse(f.requests[0].init.body).name, 'Science team rubric fixture-time')
  assert.equal(result.activeRubricGroupId, ownership === 'owned' ? 'group-1' : 'created')
  assert.equal(result.rubricGroups.at(-1).is_active, true)
  assert.equal(groups.length, ownership === 'missing' ? 0 : 1)
})

test('copy reads source first and carries rejection reasons from only its active group', async () => {
  const source = { settings: { evaluation_metrics: [metric('science')], active_rubric_group_id: 'source-active' }, rubricGroups: [group({ group_id: 'other', rejection_reasons: ['Wrong'] }), group({ group_id: 'source-active', rejection_reasons: ['Missing source'] })] }
  const f = clientFixture([Response.json(source), Response.json({ group: group({ group_id: 'copied' }) }), Response.json({})])
  const result = await commands.copyTeamRubric(f.client, 'team-1', 'team-2', 'Source team', () => 'fixture-time')
  assert.deepEqual(f.requests.map(r => r.url), ['/api/cohorts/team-2/settings', '/api/cohorts/team-1/rubric-groups'])
  assert.deepEqual(JSON.parse(f.requests[1].init.body), { name: 'Source team rubric copy fixture-time', description: 'Copied from Source team', metrics: [metric('science')], rejection_reasons: ['Missing source'], activate: true })
  assert.deepEqual(result.metrics, [metric('science')])
})

test('empty source copy never creates a target group', async () => {
  const f = clientFixture([Response.json({ settings: { evaluation_metrics: [] } })])
  await assert.rejects(commands.copyTeamRubric(f.client, 'team-1', 'team-2'), /Source team does not have a rubric to copy/)
  assert.equal(f.requests.length, 1)
})

for (const operation of ['create', 'save', 'copy']) test(`${operation} transaction failure stops without a second write or invented rollback`, async () => {
  const responses = [Response.json({ error: 'Activation failed', write_committed: false }, { status: 503 })]
  if (operation === 'copy') responses.unshift(Response.json({ settings: { evaluation_metrics: [metric()] } }))
  const f = clientFixture(responses)
  const work = operation === 'create' ? commands.createTeamRubric(f.client, 'team-1', 'New rubric', []) : operation === 'save' ? commands.saveTeamRubric(f.client, cohort, [metric()], [group()], 'group-1') : commands.copyTeamRubric(f.client, 'team-1', 'team-2')
  await assert.rejects(work, /Activation failed/)
  assert.equal(f.requests.length, operation === 'copy' ? 2 : 1)
  assert.ok(f.requests.every(r => r.init?.method !== 'DELETE'))
})

function settingsHarness({ props = { cohort }, writes = [], optionalFailure = false } = {}) {
  const requests = [], notices = [], updates = []
  const currentProps = { onCohortUpdate: value => updates.push(value), ...props }
  const fixture = hookCommandFixture('lib/workspace/team-settings/client/use-team-settings.ts', 'useTeamSettings', currentProps, {
    '@/lib/api-client': { authFetch: async (url, init) => {
      requests.push({ url, init })
      if (init) { const response = writes.shift(); assert.ok(response, 'Unexpected write'); return response }
      if (url === '/api/cohorts/team-1/settings') return Response.json({ settings: configuration() })
      if (url === '/api/cohorts/team-2/settings') return Response.json({ settings: { evaluation_metrics: [metric('copied')] }, rubricGroups: [] })
      if (url.endsWith('/rubric-groups')) return optionalFailure ? new Response('', { status: 403 }) : Response.json({ groups: [group(), group({ group_id: 'group-2', is_active: false })] })
      if (url === '/api/cohorts?status=active') return optionalFailure ? new Response('', { status: 403 }) : Response.json({ cohorts: [cohort, { cohort_id: 'team-2', name: 'Other team' }] })
      if (url === '/api/user/evaluation-profiles') return optionalFailure ? new Response('', { status: 403 }) : Response.json({ profiles: [draft.DEFAULT_PROFILE_OPTION, profile] })
      throw Error(`Unexpected fixture request: ${url}`)
    } },
    sonner: { toast: { success: value => notices.push(['success', value]), error: value => notices.push(['error', value]) } },
  })
  return { ...fixture, requests, notices, updates }
}

test('no cohort means no reads/writes and a cleared settings draft', async () => {
  const h = settingsHarness({ props: { cohort: null } })
  const c = await h.settle()
  await c.saveWorkflow(); await c.saveTeamProfile(); await c.saveRubric(); await c.savePrompt(); await c.copyRubricFromTeam()
  assert.deepEqual(h.requests, [])
  assert.deepEqual(c.metrics, [])
  assert.equal(c.selectedMetric, null)
  assert.equal(c.selectedProfileId, 'venture-pitch-review')
})

test('controlled tabs report selection without taking ownership; uncontrolled tabs update locally', async () => {
  const selected = []
  const controlled = settingsHarness({ props: { cohort, activeTab: 'workflow', onActiveTabChange: value => selected.push(value) } })
  let c = await controlled.settle()
  c.selectTab('rubric')
  assert.equal(controlled.render().selectedTab, 'workflow')
  assert.deepEqual(selected, ['rubric'])
  const h = settingsHarness()
  c = await h.settle(); c.selectTab('prompt')
  assert.equal(h.render().selectedTab, 'prompt')
})

test('loaded settings select the matching criterion and optional failures retain system-profile fallback', async () => {
  const h = settingsHarness()
  const c = await h.settle()
  assert.equal(c.selectedMetric.id, 'proof')
  assert.equal(c.activeRubricGroupId, 'group-1')
  assert.equal(c.activeProfile.name, 'Science profile')
  assert.equal(c.evaluationModePolicy, 'locked')
  assert.deepEqual(c.rubricCopySources, [{ cohort_id: 'team-2', name: 'Other team' }])
  const fallback = await settingsHarness({ optionalFailure: true }).settle()
  assert.deepEqual(fallback.rubricGroups, [])
  assert.equal(fallback.activeRubricGroupId, null)
  assert.equal(fallback.activeProfile.profile_id, 'venture-pitch-review')
  assert.equal(fallback.selectedProfileId, 'profile-1')
})

test('profile save clears local legacy fields only on success, without an automatic reload', async () => {
  const h = settingsHarness({ writes: [Response.json({}), Response.json({ error: 'Rejected' }, { status: 403 })] })
  let c = await h.settle()
  await c.saveTeamProfile()
  c = await h.settle()
  assert.deepEqual(JSON.parse(h.requests[4].init.body), rules.teamProfilePayload('profile-1'))
  assert.deepEqual(c.metrics, [])
  assert.equal(c.promptTemplate, '')
  assert.equal(c.guidancePrompt, '')
  assert.equal(c.activeRubricGroupId, null)
  assert.equal(h.requests.length, 5)
  c.importMetrics([metric('unsaved')]); c.setPromptTemplate('Unsaved prompt')
  c = await h.settle()
  await c.saveTeamProfile()
  c = h.render()
  assert.equal(c.metrics[0].id, 'unsaved')
  assert.equal(c.promptTemplate, 'Unsaved prompt')
  assert.equal(c.savingProfile, false)
})

test('workflow save updates parent only after success; date errors do not issue requests', async () => {
  const h = settingsHarness({ writes: [Response.json({ cohort: { ignored: 'server shape' } })] })
  let c = await h.settle()
  c.setEvaluationModePolicy('entrepreneur_choice')
  c = h.render()
  await c.saveWorkflow()
  assert.equal(h.updates[0].locked_evaluation_mode, null)
  assert.equal(h.updates[0].cohort_id, 'team-1')
  c.setSubmissionOpensAt('invalid'); c = h.render()
  await c.saveWorkflow()
  assert.equal(h.requests.length, 5)
  assert.equal(h.updates.length, 1)
  assert.equal(h.render().saving, false)
})

test('failed rubric activation keeps local groups/draft/name and clears busy state', async () => {
  const h = settingsHarness({ writes: [Response.json({ error: 'Activation failed', write_committed: false }, { status: 503 })] })
  let c = await h.settle()
  c.setNewRubricName('  My rubric  '); c = h.render()
  await c.createRubricGroup()
  c = h.render()
  assert.equal(c.newRubricName, '  My rubric  ')
  assert.equal(c.activeRubricGroupId, 'group-1')
  assert.equal(c.rubricGroups.length, 2)
  assert.equal(c.creatingRubricGroup, false)
  assert.equal(JSON.parse(h.requests[4].init.body).name, 'My rubric')
  assert.deepEqual(h.notices, [['error', 'Activation failed']])
})

test('successful rubric creation commits group flags, returned metrics and name reset after one transaction acknowledgement', async () => {
  const created = group({ group_id: 'created', name: 'New rubric', metrics: [metric('returned')] })
  const h = settingsHarness({ writes: [Response.json({ group: created }), Response.json({})] })
  let c = await h.settle()
  c.setNewRubricName('  New rubric  '); c = h.render()
  await c.createRubricGroup()
  c = await h.settle()
  assert.equal(h.requests.length, 5)
  assert.equal(JSON.parse(h.requests[4].init.body).name, 'New rubric')
  assert.equal(JSON.parse(h.requests[4].init.body).activate, true)
  assert.deepEqual(c.rubricGroups.map(g => g.is_active), [false, false, true])
  assert.equal(c.selectedMetric.id, 'returned')
  assert.equal(c.activeRubricGroupId, 'created')
  assert.equal(c.newRubricName, '')
  assert.equal(c.creatingRubricGroup, false)
  assert.deepEqual(h.notices, [['success', 'Created New rubric']])
})

test('owned rubric save updates the matching group without replacing the local draft with response metrics', async () => {
  const returned = group({ metrics: [metric('server')] })
  const h = settingsHarness({ writes: [Response.json({ group: returned }), Response.json({})] })
  let c = await h.settle()
  c.importMetrics([metric('draft')]); c = await h.settle()
  await c.saveRubric()
  c = await h.settle()
  assert.deepEqual(h.requests.slice(4).map(r => [r.url, r.init.method]), [
    ['/api/rubric-groups/group-1', 'PUT'],
  ])
  assert.deepEqual(JSON.parse(h.requests[4].init.body), { metrics: [metric('draft')], activate: true })
  assert.deepEqual(c.rubricGroups.map(g => g.is_active), [true, false])
  assert.equal(c.rubricGroups[0].metrics[0].id, 'server')
  assert.equal(c.selectedMetric.id, 'draft')
  assert.equal(c.saving, false)
})

test('copy commits source metrics and target identity after source read and one target transaction', async () => {
  const copied = group({ group_id: 'copied', metrics: [metric('server-copy')] })
  const h = settingsHarness({ writes: [Response.json({ group: copied }), Response.json({})] })
  let c = await h.settle()
  c.setCopySourceCohortId('team-2'); c = h.render()
  await c.copyRubricFromTeam()
  c = await h.settle()
  assert.deepEqual(h.requests.slice(4).map(r => r.url), ['/api/cohorts/team-2/settings', '/api/cohorts/team-1/rubric-groups'])
  assert.equal(c.activeRubricGroupId, 'copied')
  assert.equal(c.selectedMetric.id, 'copied')
  assert.deepEqual(c.rubricGroups.map(g => g.is_active), [false, false, true])
  assert.equal(c.copyingRubric, false)
  assert.deepEqual(h.notices, [['success', 'Copied rubric from Other team']])
})

test('switch success replaces metrics; a subsequent activation failure preserves that selection', async () => {
  const next = group({ group_id: 'group-2', name: 'Second rubric', metrics: [metric('second')] })
  const h = settingsHarness({ writes: [Response.json({ group: next }), Response.json({ error: 'Forbidden' }, { status: 403 })] })
  let c = await h.settle()
  await c.switchRubricGroup('group-2'); c = await h.settle()
  assert.equal(c.activeRubricGroupId, 'group-2')
  assert.equal(c.selectedMetric.id, 'second')
  assert.deepEqual(c.rubricGroups.map(g => g.is_active), [false, true])
  await c.switchRubricGroup('group-1'); c = await h.settle()
  assert.equal(c.activeRubricGroupId, 'group-2')
  assert.equal(c.selectedMetric.id, 'second')
  assert.equal(c.switchingRubricGroup, null)
  assert.deepEqual(h.notices, [['success', 'Switched to Second rubric'], ['error', 'Forbidden']])
})

test('prompt save sends only instruction fields and failure keeps the edited draft', async () => {
  const h = settingsHarness({ writes: [Response.json({}), Response.json({ error: 'Rejected' }, { status: 403 })] })
  let c = await h.settle()
  c.setPromptTemplate('Rubric: {{criteria_list}}'); c.setGuidancePrompt('Be precise'); c = h.render()
  await c.savePrompt(); c = h.render()
  assert.deepEqual(JSON.parse(h.requests[4].init.body), { evaluation_prompt_template: 'Rubric: {{criteria_list}}', guidance_prompt: 'Be precise' })
  c.setPromptTemplate('Edited {{criteria_list}}'); c = h.render()
  await c.savePrompt(); c = h.render()
  assert.equal(c.promptTemplate, 'Edited {{criteria_list}}')
  assert.equal(c.guidancePrompt, 'Be precise')
  assert.equal(c.saving, false)
  assert.equal(h.requests.length, 6)
  assert.deepEqual(h.notices, [['success', 'AI instructions saved'], ['error', 'Rejected']])
})

test('workflow HTTP failure does not update the parent and retains local inputs', async () => {
  const h = settingsHarness({ writes: [Response.json({ error: 'Rejected' }, { status: 403 })] })
  let c = await h.settle()
  c.setLockedEvaluationMode('human'); c = h.render()
  await c.saveWorkflow(); c = h.render()
  assert.deepEqual(h.updates, [])
  assert.equal(c.lockedEvaluationMode, 'human')
  assert.equal(c.saving, false)
  assert.deepEqual(h.notices, [['error', 'Rejected']])
})

test('local metric/subcriterion/anchor/example/import commands do not persist', async () => {
  const h = settingsHarness()
  let c = await h.settle()
  c.importMetrics([metric('second', 40, 2), metric('first', 60, 1)])
  c = await h.settle()
  assert.equal(c.selectedMetric.id, 'first')
  c.moveSelectedMetric('down'); c = await h.settle()
  assert.deepEqual(c.sortedMetrics.map(m => m.id), ['second', 'first'])
  c.updateSelectedMetricPatch({ name: 'Renamed' }); c = h.render()
  assert.equal(c.selectedMetric.id, 'first')
  assert.equal(c.selectedMetric.name, 'Renamed')
  c.addSubcriterion(); c = await h.settle()
  c.addScoreAnchor(); c = await h.settle()
  c.addCalibrationExample(); c = await h.settle()
  assert.equal(c.selectedMetric.subcriteria.length, 1)
  assert.equal(c.selectedMetric.score_anchors[0].score, 10)
  assert.equal(c.selectedMetric.calibration_examples[0].score, 10)
  c.updateSubcriterion(0, { name: 'Signal' }); c = await h.settle()
  c.updateScoreAnchor(0, { score: 5 }); c = await h.settle()
  c.updateCalibrationExample(0, { summary: 'Example proof' }); c = await h.settle()
  assert.equal(c.selectedMetric.subcriteria[0].name, 'Signal')
  assert.equal(c.selectedMetric.score_anchors[0].score, 5)
  assert.equal(c.selectedMetric.calibration_examples[0].summary, 'Example proof')
  c.deleteSubcriterion(0); c = await h.settle()
  c.deleteScoreAnchor(0); c = await h.settle()
  c.deleteCalibrationExample(0); c = await h.settle()
  assert.deepEqual(c.selectedMetric.subcriteria, [])
  assert.deepEqual(c.selectedMetric.score_anchors, [])
  assert.deepEqual(c.selectedMetric.calibration_examples, [])
  assert.equal(h.requests.length, 4)
})

test('reset and delete keep confirmation gates and the existing retained-metrics behavior', async () => {
  const originalConfirm = globalThis.confirm
  const prompts = []
  globalThis.confirm = value => { prompts.push(value); return false }
  try {
    const h = settingsHarness({ writes: [Response.json({})] })
    let c = await h.settle()
    await c.resetRubric()
    c.deleteSelectedMetric()
    assert.equal(h.requests.length, 4)
    assert.match(h.notices[0][1], /Cannot delete the last criterion/)
    globalThis.confirm = value => { prompts.push(value); return true }
    await c.resetRubric()
    c = h.render()
    assert.equal(c.source, 'system')
    assert.equal(c.activeRubricGroupId, null)
    assert.equal(c.metrics[0].id, 'proof')
    assert.equal(c.selectedProfileId, 'profile-1')
    assert.deepEqual(JSON.parse(h.requests[4].init.body), { evaluation_metrics: null, active_rubric_group_id: null })
  } finally { if (originalConfirm === undefined) delete globalThis.confirm; else globalThis.confirm = originalConfirm }
})

test('confirmed deletion preserves surviving criterion identities and reindexes order without writes', async () => {
  const originalConfirm = globalThis.confirm
  let allow = false
  const prompts = []
  globalThis.confirm = value => { prompts.push(value); return allow }
  try {
    const h = settingsHarness()
    let c = await h.settle()
    c.importMetrics([metric('first', 60, 1), metric('second', 40, 2)]); c = await h.settle()
    c.setSelectedMetricId('second'); c = await h.settle()
    c.updateSelectedMetricPatch({ name: 'Renamed criterion' }); c = await h.settle()
    c.deleteSelectedMetric(); c = await h.settle()
    assert.equal(c.metrics.length, 2)
    allow = true
    c.deleteSelectedMetric(); c = await h.settle()
    assert.equal(c.selectedMetric.id, 'first')
    assert.deepEqual(c.metrics.map(m => [m.id, m.order]), [['first', 1]])
    assert.deepEqual(prompts, ['Delete "Renamed criterion"?', 'Delete "Renamed criterion"?'])
    assert.equal(h.requests.length, 4)
  } finally { if (originalConfirm === undefined) delete globalThis.confirm; else globalThis.confirm = originalConfirm }
})

test('failed reset retains active group, metric draft and profile assignment', async () => {
  const originalConfirm = globalThis.confirm
  globalThis.confirm = () => true
  try {
    const h = settingsHarness({ writes: [Response.json({ error: 'Reset rejected' }, { status: 500 })] })
    let c = await h.settle()
    await c.resetRubric(); c = await h.settle()
    assert.equal(c.activeRubricGroupId, 'group-1')
    assert.equal(c.metrics[0].id, 'proof')
    assert.equal(c.selectedProfileId, 'profile-1')
    assert.equal(c.rubricGroups[0].is_active, true)
    assert.equal(c.saving, false)
    assert.deepEqual(h.notices, [['error', 'Reset rejected']])
  } finally { if (originalConfirm === undefined) delete globalThis.confirm; else globalThis.confirm = originalConfirm }
})

test('invalid rubric/prompt saves and current-group switches do not issue writes', async () => {
  const h = settingsHarness()
  let c = await h.settle()
  await c.switchRubricGroup('group-1')
  c.importMetrics([]); c.setPromptTemplate('Invalid'); c = await h.settle()
  await c.saveRubric(); await c.savePrompt()
  assert.equal(h.requests.length, 4)
  assert.deepEqual(h.notices.map(n => n[1]), ['Weights must sum to exactly 100%', 'Evaluator instructions must include {{criteria_list}}'])
})

test('actual React settings render workflow, empty/loading frames, rubric advanced fields and instructions', async () => {
  const h = settingsHarness()
  const c = await h.settle()
  const { TeamSettingsScreen } = loadWebSource('components/teams/settings/team-settings-screen.tsx')
  const render = (controller = c, nextCohort = cohort, hideTabs = true) => renderToStaticMarkup(React.createElement(TeamSettingsScreen, { controller, cohort: nextCohort, hideTabs }))
  const workflow = render()
  assert.match(workflow, /Science profile/)
  assert.match(workflow, /Save submission rules/)
  assert.doesNotMatch(workflow, /Score anchors/)
  assert.match(render(c, null), /No team selected/)
  assert.match(render({ ...c, loading: true }), /data-state="loading"[^>]*role="status"/)
  assert.match(render({ ...c, loading: true }), /Loading team settings/)
  const rubric = render({ ...c, selectedTab: 'rubric' })
  for (const text of ['Subcriteria', 'Evidence requirements', 'Score anchors', 'Calibration examples', 'Save rubric', 'Advanced import']) assert.match(rubric, new RegExp(text))
  assert.match(render({ ...c, selectedTab: 'rubric', selectedMetric: null }), /No criterion selected/)
  assert.match(render({ ...c, selectedTab: 'prompt' }), /Save AI instructions/)
})

test('routes retain management gates and workflow-only configuration; owned presentation has no transport', () => {
  const user = readFileSync(new URL('../src/app/user/teams/[id]/settings/page.tsx', import.meta.url), 'utf8')
  const admin = readFileSync(new URL('../src/app/admin/teams/[id]/page.tsx', import.meta.url), 'utf8')
  assert.match(user, /if \(!cohort\.can_manage\) return <TeamManagerOnly/)
  assert.match(admin, /useRequireRole\(\['super_admin'\]\)/)
  assert.match(admin, /activeTab="workflow"\s+hideTabs/)
  // The user's Setup is the one-panel screen; its transport lives in the team-settings client folder.
  assert.match(user, /<TeamSetupPanel/)
  const root = new URL('../src/components/teams/settings/', import.meta.url)
  for (const file of readdirSync(root)) assert.doesNotMatch(readFileSync(new URL(file, root), 'utf8'), /authFetch|supabase|createTeamSettingsClient/)
  const local = readFileSync(new URL('../src/lib/workspace/team-settings/client/use-team-rubric-draft.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(local, /authFetch|supabase|createTeamSettingsClient/)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'
import { scriptedDatabase } from './test-support/scripted-database.mjs'

// Offline workflow commands; no browser, React concurrency, live database,
// storage, actual providers, or telemetry connections are exercised here.
const tick = () => new Promise(resolve => setImmediate(resolve))
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const settings = () => loadWebSource('lib/profiles/settings-manager.ts', { '@supabase/supabase-js': { createClient: () => ({}) } })
const prompt = loadWebSource('lib/evaluation/prompt-template.ts').DEFAULT_EVALUATOR_PROMPT_TEMPLATE
const metric = { id: 'proof', name: 'Proof', description: 'Evidence', weight: 100, order: 1 }
const valid = () => ({ name: 'Review', rubric: { metrics: [{ ...metric }] }, prompt: { prompt_template: prompt }, judge_group: [1, 2, 3].map(i => ({ name: 'Judge ' + i, authoring_mode: 'form' })) })
const preflight = () => loadWebSource('lib/profiles/profile-write-preflight.ts', { './settings-manager': settings() })
for (const metrics of [null, {}, [null], [{ ...metric, weight: '100' }], [{ ...metric, weight: NaN }], [{ ...metric, weight: Infinity }], [{ ...metric, order: null }], [{ ...metric, id: 5 }], [{ ...metric, subcriteria: [null] }], [{ ...metric, score_anchors: [{ label: 5 }] }], [{ ...metric, calibration_examples: [{ summary: {} }] }]]) test('runtime rubric validation rejects malformed JSON/unsafe numeric fields without throwing: ' + JSON.stringify(metrics), () => {
  const result = settings().validateMetrics(metrics); assert.equal(result.valid, false); assert.ok(result.errors.length)
})
test('the full server save preflight accepts valid rubric/prompt/judge configuration', () => { assert.equal(preflight().profileWriteError(valid()), null) })
for (const patch of [ { prompt: { prompt_template: 'Broken prompt' } }, { judge_group: [{ name: 'One' }] }, { judge_group: [ { name: 'One' }, { name: 'Two' }, { name: '' } ] }, { judge_group: [{ name: 'One' }, { name: 'Two' }, { name: 'Three', authoring_mode: 'prompt', prompt_override: '' }] } ]) test('API rejects a later invalid save stage before ANY earlier configuration write: ' + JSON.stringify(patch), async () => {
  const f = scriptedDatabase(), source = settings()
  const route = loadWebSource('app/api/user/evaluation-profiles/route.ts', {
    '@/lib/server-auth': { requireRole: async () => ({ user: { id: 'actor' }, supabase: f.db }) },
    '@/lib/profiles/settings-manager': source,
    '@/lib/profiles/profile-write-preflight': preflight(),
    '@/lib/profiles/user-evaluation-config': { createRubricVersion: () => { throw new Error('Must not write rubric') }, updateRubricVersion: () => { throw new Error('Must not write rubric') } },
    '@/lib/profiles/evaluation-profiles': { SYSTEM_EVALUATION_PROFILE_ID: 'venture-pitch-review' },
  })
  const request = new Request('https://app.invalid/api/user/evaluation-profiles', { method: 'POST', body: JSON.stringify({ ...valid(), is_default: true, ...patch }), headers: { 'Content-Type': 'application/json' } })
  assert.equal((await route.POST(request)).status, 400); f.done()
})
test('foreign/missing profile version references fail before any reusable configuration mutation', async () => {
  const f = scriptedDatabase([{ table: 'evaluation_profiles', data: { profile_id: 'profile' } }, { table: 'evaluation_rubric_versions' }])
  assert.equal(await preflight().assertOwnedProfileReferences(f.db, 'actor', { profileId: 'profile', rubricId: 'foreign', promptId: 'prompt' }), false)
  for (const q of f.queries) { assert.ok(q.steps.some(step => step[0] === 'eq' && step[1] === 'owner_user_id' && step[2] === 'actor')); assert.ok(!q.steps.some(step => ['insert', 'update', 'delete'].includes(step[0]))) }; f.done()
})
for (const table of ['user_settings', 'admin_evaluation_settings', 'cohort_evaluation_settings']) test('evaluation settings read failures cannot silently switch the evaluation to built-in defaults: ' + table, async () => {
  const f = scriptedDatabase([{ table, error: { message: 'Denied' } }]), s = settings()
  const read = table === 'user_settings' ? s.getUserSettings('team', f.db) : table === 'admin_evaluation_settings' ? s.getAdminEvaluationSettings(f.db) : s.getEffectiveCohortEvaluationSettings('cohort', f.db)
  await assert.rejects(read, /settings unavailable/); f.done()
})

const models = loadWebSource('lib/profiles/editor-draft.ts')
const payload = () => ({
  profiles: [{ profile_id: 'venture-pitch-review', source_type: 'system', name: 'System', is_default: true, default_system_judge_ids: [] }, { profile_id: 'profile-a', source_type: 'custom', name: 'A', rubric_version_id: 'r', prompt_version_id: 'p', default_system_judge_ids: ['J101', 'J102', 'J103'] }, { profile_id: 'profile-b', source_type: 'custom', name: 'B', rubric_version_id: 'r', prompt_version_id: 'p', default_system_judge_ids: ['J101', 'J102', 'J103'] }],
  rubrics: [{ rubric_version_id: 'r', name: 'Rubric', metrics: [metric] }, { rubric_version_id: 'system-default-rubric', metrics: [metric] }],
  prompts: [{ prompt_version_id: 'p', prompt_template: prompt }, { prompt_version_id: 'system-default-prompt', prompt_template: prompt }],
  systemJudges: [1, 2, 3].map(i => ({ judge_id: 'J10' + i, name: 'Judge ' + i })), customJudges: [],
})
function editorFixture() {
  let actor = 'a'; const reads = [], writes = [], notices = [], requests = []
  const fixture = hookCommandFixture('lib/profiles/client/use-profile-editor.ts', 'useProfileEditor', true, {
    '@/components/layout/auth-provider': { useAuth: () => ({ user: actor ? { id: actor } : null, loading: false }) },
    '@/lib/api-client': { authFetch: async (url, init) => { requests.push([url, init]); const queue = init?.method === 'POST' ? writes : reads; return queue.length ? queue.shift().promise : Response.json(payload()) } },
    sonner: { toast: { success: message => notices.push(['success', message]), error: message => notices.push(['error', message]) } },
  })
  return { fixture, reads, writes, notices, requests, actor: next => { actor = next } }
}
test('old editor selection/Scout/local-edit callbacks cannot mutate a different selected draft', async () => {
  const f = editorFixture(); let c = await f.fixture.settle(); c.selectProfile(c.profiles[1]); c = f.fixture.render(); const old = c
  c.selectProfile(c.profiles[2]); c = f.fixture.render(); old.applyScoutPatch({ name: 'Stale Scout' }); old.updateMetric('proof', { name: 'Stale metric' }); old.setDraft(models.newBlankDraft()); old.startBlank()
  assert.equal(f.fixture.render().draft.name, 'B'); assert.equal(f.fixture.render().draft.metrics[0].name, 'Proof'); f.fixture.unmount()
})
test('double Save is latched synchronously and failed saves preserve draft contents', async () => {
  const f = editorFixture(); let c = await f.fixture.settle(); c.selectProfile(c.profiles[1]); c = f.fixture.render()
  const write = deferred(); f.writes.push(write); const a = c.saveProfile(), b = c.saveProfile(); await tick()
  assert.equal(f.requests.filter(([, init]) => init?.method === 'POST').length, 1)
  write.resolve(Response.json({ error: 'Write failed' }, { status: 500 })); await Promise.all([a, b]); c = f.fixture.render()
  assert.equal(c.draft.name, 'A'); assert.equal(c.saving, false); assert.equal(f.notices[0][0], 'error'); f.fixture.unmount()
})
test('an old-actor Save response cannot replace another actor or resurrect an A-to-B-to-A activation', async () => {
  const f = editorFixture(); let c = await f.fixture.settle(); c.selectProfile(c.profiles[1]); c = f.fixture.render()
  const write = deferred(); f.writes.push(write); const pending = c.saveProfile(); await tick()
  f.actor('b'); assert.equal(f.fixture.render().draft, null); assert.equal(f.fixture.render().payload, null); await f.fixture.settle()
  f.actor('a'); await f.fixture.settle(); write.resolve(Response.json({ profile: { profile_id: 'profile-a' } })); await pending
  assert.equal(f.fixture.render().draft.name, 'System'); assert.equal(f.notices.length, 0); f.fixture.unmount()
})
test('a failed refresh preserves a displayed draft and explicit retry bypasses stale response caching', async () => {
  const f = editorFixture(); let c = await f.fixture.settle(); c.selectProfile(c.profiles[1]); c = f.fixture.render()
  const read = deferred(); f.reads.push(read); c.retryProfiles(); read.reject(new Error('Offline')); await tick(); c = f.fixture.render()
  assert.equal(c.draft.name, 'A'); assert.match(c.readError, /kept/); c.retryProfiles(); await tick(); c = f.fixture.render()
  assert.equal(c.readError, ''); assert.equal(c.draft.name, 'A'); assert.ok(f.requests.slice(1).filter(([, init]) => init?.cache === 'no-store').length === 2); f.fixture.unmount()
})
test('malformed successful load/save/delete responses never become ready or acknowledged success', async () => {
  const { createProfileEditorClient } = loadWebSource('lib/profiles/client/editor-client.ts')
  const client = createProfileEditorClient(async () => Response.json({}))
  await assert.rejects(client.loadProfiles(), /Invalid profile source/)
  await assert.rejects(client.saveProfile({}), /not acknowledged/)
  await assert.rejects(client.deleteProfile('p'), /not acknowledged/)
})
test('client save rejects non-finite weights and IDs that collide after name normalization', () => {
  const { profileSaveError } = loadWebSource('lib/profiles/editor-save.ts')
  const draft = { ...models.newBlankDraft(), name: 'Profile', promptTemplate: prompt, judges: [1, 2, 3].map(i => ({ name: 'J' + i })), metrics: [{ ...metric, weight: NaN }] }
  assert.match(profileSaveError(draft), /100%/)
  draft.metrics = [{ ...metric, weight: 50 }, { ...metric, id: 'other', name: 'proof!', weight: 50 }]
  assert.match(profileSaveError(draft), /unique IDs/)
})

test('resetting Scout invalidates a pending response and prevents its patch from reaching the editor', async () => {
  const pending = deferred(), patches = [], notices = []
  const fixture = hookCommandFixture('components/assistant/surfaces/profile-editor/profile-scout-panel.tsx', 'ProfileScoutPanel', { open: true, mode: 'edit_profile', profileState: { name: 'A', metrics: [], judges: [] }, onApplyPatch: patch => patches.push(patch), onClose: () => {} }, {
    '@/lib/api-client': { authFetch: async () => pending.promise }, sonner: { toast: { error: message => notices.push(message) } }, '@/components/assistant/scout-panel': { ScoutPanel: () => null },
  })
  let view = await fixture.settle(); view.props.onInputChange('Improve rubric'); view = fixture.render(); const sending = view.props.onSubmit(); await tick()
  fixture.render().props.onReset(); pending.resolve(Response.json({ status: 'Applied', applied_patch: { name: 'Stale result' }, messages: [], sources: [], approval_requests: [], tool_events: [] })); await sending
  assert.equal(patches.length, 0); assert.equal(notices.length, 0); assert.equal(fixture.render().props.running, false); fixture.unmount()
})

function runnerFixture(patch = {}) {
  const progress = [], touched = []
  const fail = () => { throw new Error('Unexpected provider or evidence execution') }
  const persistence = { claimEvaluationJob: async () => true, getEvaluationJob: async () => ({ deck_id: 'deck', selected_judge_ids: [], status: 'running' }), clearEvaluationJobArtifacts: async () => { touched.push('clear'); throw new Error('Cleanup failed') }, createEvaluationJob: async () => 'job', ...patch.persistence }
  const runnerModule = loadWebSource('lib/evaluation-agent/job-runner.ts', {
    './persistence': persistence, './progress': { updateJobProgress: async input => progress.push(input) },
    '@/lib/profiles/settings-manager': { getEffectiveEvaluationSettings: async () => ({ evaluation_metrics: [] }) },
    '@/lib/profiles/user-evaluation-config': {}, '@/lib/profiles/evaluation-profiles': { resolveEvaluationProfileRuntime: async () => null },
    './judge-selection': { selectReviewers: async () => [], incrementReviewerWorkloads: async () => { throw new Error('Workload failed') } },
    './prompt-security': { buildSanitizedEvidencePackage: fail }, './research-agent': { runResearchAgent: fail }, './report-aggregator': { aggregateReviewerReports: fail },
    './gemini-production-reviewer': { runGeminiProductionReviewerPanel: fail }, './gemini-direct-pdf-lab': { GEMINI_DIRECT_JUDGES: [], GEMINI_DIRECT_RUBRICS: [], runGeminiDirectPdfLab: fail }, './openai-direct-pdf-lab': { runOpenAIDirectPdfLab: fail },
    '@/lib/observability/opik': { withOpikTrace: async (_config, run) => run(), withOpikSpan: async (_config, run) => run() },
  })
  return { module: runnerModule, progress, touched }
}
test('a retry cleanup failure is inside recovery and marks the claimed job/version failed without provider work', async () => {
  const f = scriptedDatabase([{ table: 'decks', data: { deck_id: 'deck' } }]), r = runnerFixture()
  await assert.rejects(r.module.retryEvaluationJob({ db: f.db, jobId: 'job', claimed: true }), /Cleanup failed/)
  assert.equal(r.progress[0].status, 'failed'); assert.equal(f.queries[0].steps.find(step => step[0] === 'update')[1].status, 'failed'); f.done()
})
test('a failed claimed job load still records failure instead of escaping recovery before its try block', async () => {
  const f = scriptedDatabase(), r = runnerFixture({ persistence: { getEvaluationJob: async () => { throw new Error('Load failed') } } })
  await assert.rejects(r.module.runEvaluationJob({ db: f.db, jobId: 'job', claimed: true }), /Load failed/)
  assert.equal(r.progress[0].status, 'failed'); assert.equal(r.touched.length, 0); f.done()
})
test('a duplicate runner that loses its conditional claim never clears artifacts or invokes providers', async () => {
  const f = scriptedDatabase(), r = runnerFixture({ persistence: { claimEvaluationJob: async () => false } })
  await r.module.runEvaluationJob({ db: f.db, jobId: 'job', resetArtifacts: true }); assert.equal(r.progress.length, 0); assert.equal(r.touched.length, 0); f.done()
})
test('a previously claimed job that is already completed is never cleared or marked failed by delayed dispatch', async () => {
  const f = scriptedDatabase(), r = runnerFixture({ persistence: { getEvaluationJob: async () => ({ status: 'completed', selected_judge_ids: [] }) } })
  await r.module.retryEvaluationJob({ db: f.db, jobId: 'job', claimed: true }); assert.equal(r.progress.length, 0); assert.equal(r.touched.length, 0); f.done()
})
test('workload failure after job creation records failed startup rather than leaving an undispatched queued job', async () => {
  const f = scriptedDatabase([{ table: 'decks', data: { deck_id: 'deck', team_id: 'team', file_url: 'https://files.invalid/deck.pdf', content_type: 'pdf' } }]), r = runnerFixture()
  await assert.rejects(r.module.startEvaluationJob({ db: f.db, payload: { deckId: 'deck', reviewerSelection: 'random', requestedJudgeIds: [], mode: 'standard' } }), /Workload failed/)
  assert.equal(r.progress[0].status, 'failed'); f.done()
})

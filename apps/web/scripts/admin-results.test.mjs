import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { scriptedDatabase } from './test-support/scripted-database.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Offline contracts only: no browser, SDK credentials, provider calls or server.
const read = loadWebSource('lib/evaluation/admin-results/read.ts')
const csv = loadWebSource('lib/evaluation/admin-results/export.ts')
const { downloadAdminResultsCsv } = loadWebSource('lib/evaluation/admin-results/download.ts')
const { createAdminResultsClient } = loadWebSource('lib/evaluation/admin-results/client.ts')
const summaryRead = loadWebSource('lib/workspace/comparison/summary-read.ts')
const { fetchComparisonGroupSummary } = loadWebSource('lib/workspace/comparison/summary-client.ts')
const { SYSTEM_PROFILE_ID, SYSTEM_PROFILE_OPTION } = loadWebSource('lib/evaluation/admin-results/config.ts')
const stamp = '2026-01-01T00:00:00Z'
const deck = (patch = {}) => ({ deck_id: 'deck-1', team_id: 'team-1', version: 'before', status: 'completed', created_at: stamp, teams: { team_name: 'Pitch' }, ...patch })
const reviewer = (patch = {}) => ({ reviewer_evaluation_id: 'review-1', overall_score: 8, pass_fail: true, created_at: stamp, ...patch })
const report = (patch = {}) => ({ report_id: 'report-1', deck_id: 'deck-1', average_score: 8, decision: 'recommended', created_at: stamp, reviewer_evaluations: [reviewer()], ...patch })
const legacy = (patch = {}) => ({ evaluation_id: 'legacy-1', overall_score: 6, pass_fail: false, created_at: stamp, assignments: { deck_id: 'deck-1' }, ...patch })
const group = (patch = {}) => ({ group_id: 'group-1', name: 'Group', track: 'Others', judge_assignment_mode: 'fixed', status: 'draft', created_at: stamp, ...patch })
const forbidden = () => { throw new Error('Unexpected external access') }
function captureReceivers() {
  const stages = [], values = {}
  const receive = Object.fromEntries(['deck', 'versions', 'profiles', 'evaluations', 'assignments'].map(key => [key, value => { stages.push(key); values[key] = value }]))
  return { stages, values, receive }
}
function loadSteps(patch = {}) {
  return [
    { table: 'decks', data: patch.deck ?? deck() },
    { table: 'decks', data: patch.versions ?? [deck()] },
    { table: 'evaluation_reports', data: patch.versionReports ?? [] },
    { table: 'evaluations', data: patch.versionLegacy ?? [] },
    { table: 'evaluations', data: patch.legacy ?? [] },
    { table: 'evaluation_reports', data: patch.reports ?? [] },
    ...(patch.profileSteps || []),
    ...(patch.rubricSteps || []),
    { table: 'assignments', data: patch.assignments ?? [] },
  ]
}

test('admin deck joins retain first row and empty-array undefined, not shared null normalization', () => {
  const value = read.normalizeAdminDeck(deck({ teams: [{ team_name: 'First' }, { team_name: 'Second' }], cohorts: [] }))
  assert.equal(value.teams.team_name, 'First')
  assert.equal(value.cohorts, undefined)
  assert.equal(read.normalizeAdminDeck(deck({ teams: null })).teams, null)
})

test('version sorting keeps branch-order fallback and appends the missing selected version without re-sorting', () => {
  const rows = [deck({ deck_id: 'late', branch_order: 2 }), deck({ deck_id: 'early', branch_order: 0 })]
  const result = read.adminVersionRows(deck({ branch_order: 0, created_at: null }), rows, () => 'injected-date')
  assert.deepEqual(result.map(row => row.deck_id), ['early', 'late', 'deck-1'])
  assert.equal(result[2].created_at, 'injected-date')
  assert.deepEqual(rows.map(row => row.deck_id), ['late', 'early'])
})

test('version rail selects first valid agent summary, suppresses newer legacy and falls back independently per deck', () => {
  const map = new Map()
  read.addAdminAgentVersionReports(map, [report({ average_score: null }), report({ report_id: 'valid', average_score: 0 }), report({ report_id: 'older' })])
  read.addAdminLegacyVersionReports(map, [legacy({ created_at: 'newer' }), legacy({ evaluation_id: 'other', assignments: [{ deck_id: 'deck-2' }] }), legacy({ evaluation_id: 'ignored', assignments: { deck_id: 'deck-2' } })])
  assert.equal(map.get('deck-1').evaluation_id, 'valid')
  assert.equal(map.get('deck-1').overall_score, 0)
  assert.equal(map.get('deck-2').evaluation_id, 'other')
})

test('latest judge-owned version blocks older aggregate summaries and legacy fallback', () => {
  const map = new Map()
  const judgeOwned = report({ evaluation_jobs: { model_snapshot: { report_contract_version: 'judge-owned-pitch-report-v5', aggregation: 'none' } } })
  read.addAdminAgentVersionReports(map, [judgeOwned, report({ report_id: 'older' })])
  read.addAdminLegacyVersionReports(map, [legacy()])
  assert.equal(map.has('deck-1'), true)
  assert.equal(map.get('deck-1'), null)
})

test('admin detail keeps all historical reviewers before all legacy records and forces only legacy depth to fast', () => {
  const rows = read.adminDetailEvaluations([report({ evaluation_jobs: [{ evaluation_depth: 'detailed', evaluation_profile_id: 'profile-1' }] }), report({ reviewer_evaluations: [reviewer({ reviewer_evaluation_id: 'older' })] })], [legacy({ evaluation_depth: 'detailed' })], null)
  assert.deepEqual(rows.map(row => row.evaluation_id), ['review-1', 'older', 'legacy-1'])
  assert.equal(rows[0].evaluation_depth, 'detailed')
  assert.equal(rows[0].evaluation_profile_id, 'profile-1')
  assert.equal(rows[2].evaluation_depth, 'fast')
})

test('separately fetched rubric rows replace nested evidence as a whole, preserving stored order', () => {
  const nested = [{ rubric_id: 'nested', rubric_name: 'Nested', overall_score: 10 }]
  const stored = [{ reviewer_evaluation_id: 'review-1', rubric_id: 'z', rubric_name: 'Zed', overall_score: 0 }, { reviewer_evaluation_id: 'review-1', rubric_id: 'a', rubric_name: 'Alpha', overall_score: 3 }]
  const result = read.adminDetailEvaluations([report({ reviewer_evaluations: [reviewer({ reviewer_rubric_evaluations: nested })] })], [], stored)[0]
  assert.deepEqual(result.visual_evidence.map(row => row.rubric_id), ['z', 'a'])
  assert.equal(result.visual_evidence[0].score, 0)
  assert.equal(read.adminDetailEvaluations([report({ reviewer_evaluations: [reviewer({ reviewer_rubric_evaluations: nested })] })], [], [])[0].visual_evidence[0].rubric_id, 'nested')
})

test('assignment counts default missing type to AI but failed list deliberately includes human assignments', () => {
  const rows = [{ status: 'pending' }, { status: 'pending', assignment_type: 'ai' }, { status: 'pending', assignment_type: 'human' }, { status: 'failed', assignment_type: 'human' }]
  assert.deepEqual(read.adminAssignmentSummary(rows), { assignmentCount: 4, pendingAiAssignmentCount: 2, failedAssignments: [rows[3]] })
  assert.deepEqual(read.adminAssignmentSummary(null), { assignmentCount: 0, pendingAiAssignmentCount: 0, failedAssignments: [] })
})

test('admin heading keeps team/cohort distinction and branch versus file title fallbacks', () => {
  assert.equal(read.adminResultsHeading(deck({ cohorts: { name: ' Cohort ' }, cohort_id: 'cohort' }), null).teamName, 'Cohort')
  assert.equal(read.adminResultsHeading(deck(), null).deckTitle, 'Pitch')
  assert.equal(read.adminResultsHeading(deck({ team_id: null, branch_name: 'Main branch', file_url: 'https://fixture.invalid/My%20Deck.pdf' }), null).deckTitle, 'My Deck.pdf')
  assert.equal(read.adminResultsHeading(deck({ team_id: null, branch_name: 'Revision' }), null).deckTitle, 'Revision')
  assert.equal(read.compactFileName('not-a-url/Pitch.pdf'), 'Pitch.pdf')
})

test('raw data keeps selected version rows, zero summary score and omitted undefined deck properties', () => {
  const payload = read.adminResultsRawData(deck({ team_id: null }), [{ branch_id: 'v', latest_report: { overall_score: 0 } }], [legacy()], [legacy()])
  assert.equal(payload.deck.team_name, null)
  assert.equal(payload.versions[0].score, 0)
  assert.deepEqual(payload.selected_version_reports, [legacy()])
  assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(payload)).deck, 'file_url'), false)
})

test('CSV keeps exact headers, quote escaping, zero-year omission, undefined feedback and last duplicate rubric score', () => {
  const body = csv.adminResultsCsv([legacy({ feedback_pros: 'A "quote"\nline', assignments: { judges: { name: '=Formula', years_in_vc: 0 } }, criterion_scores: { notExported: 9 }, visual_evidence: [{ rubric_id: 'r', score: 0 }, { rubric_id: 'r', score: null }] })])
  assert.equal(body.split('\n')[0], '"Judge ID","Judge Name","Title","Firm","Years in VC","Overall Score","Recommend Vote","Decision","Feedback Pros","Feedback Cons","Recommendations","Rubric Scores","Rubric Rows"')
  assert.ok(body.includes('"","\'=Formula","","","","6","No","Fail","A ""quote""\nline","undefined","undefined","{""r"":null}"'))
  assert.ok(!body.includes('notExported'))
})

test('admin CSV withholds judge-owned compatibility totals while retaining rubric scores', () => {
  const body = csv.adminResultsCsv([legacy({
    raw_response: { pipeline: 'judge_owned_shared_evidence', report_contract_version: 'judge-owned-pitch-report-v5' },
    visual_evidence: [{ rubric_id: 'risk_execution', score: 3.6 }],
  })])
  const row = body.split('\n')[1]
  assert.ok(row.includes('"","",""'))
  assert.ok(row.includes('"{""risk_execution"":3.6}"'))
})

for (const [vote, pass, expected] of [['Y', false, 'Yes'], ['N', true, 'No'], [null, true, 'Yes'], [undefined, false, 'No']]) {
  test(`CSV vote ${vote}/${pass} remains independent of pass/fail decision`, () => {
    assert.ok(csv.adminResultsCsv([legacy({ recommend_vote: vote, pass_fail: pass })]).includes(`"6","${expected}","${pass ? 'Pass' : 'Fail'}"`))
  })
}

test('CSV download keeps MIME, UTC date, unsanitized label and create-click-revoke ordering', async () => {
  const events = [], anchor = { click() { events.push(['click', this.href, this.download]) } }
  let blob
  downloadAdminResultsCsv(deck({ teams: { team_name: ' Team/Name ' } }), [legacy()], { urls: { createObjectURL(value) { blob = value; events.push('create'); return 'blob:fixture' }, revokeObjectURL(url) { events.push(['revoke', url]) } }, anchor: () => anchor }, new Date('2026-01-02T02:00:00+05:30'))
  assert.equal(blob.type, 'text/csv;charset=utf-8;')
  assert.equal(await blob.text(), csv.adminResultsCsv([legacy()]))
  assert.deepEqual(events, ['create', ['click', 'blob:fixture', 'results-Team/Name-before-2026-01-01.csv'], ['revoke', 'blob:fixture']])
  assert.equal(csv.adminResultsCsvFileName(deck({ teams: null, branch_name: ' ' }), new Date(stamp)), 'results-Independent-before-2026-01-01.csv')
})

test('load hydrates each stage sequentially and preserves team version query without a cohort filter', async () => {
  const fixture = scriptedDatabase(loadSteps()), captured = captureReceivers()
  await createAdminResultsClient({ db: fixture.db, request: forbidden }).loadResults('deck-1', captured.receive)
  assert.deepEqual(captured.stages, ['deck', 'versions', 'profiles', 'evaluations', 'assignments'])
  assert.deepEqual(fixture.queries.map(query => query.table), ['decks', 'decks', 'evaluation_reports', 'evaluations', 'evaluations', 'evaluation_reports', 'assignments'])
  assert.ok(fixture.queries[1].steps.some(step => step[0] === 'eq' && step[1] === 'team_id' && step[2] === 'team-1'))
  assert.ok(!fixture.queries[1].steps.some(step => step[1] === 'cohort_id'))
  assert.deepEqual(captured.values.profiles, [SYSTEM_PROFILE_OPTION])
  fixture.done()
})

test('independent version query uses the selected root identity, not team filtering', async () => {
  const fixture = scriptedDatabase(loadSteps({ deck: deck({ team_id: null, branch_created_from_deck_id: 'root' }) }))
  await createAdminResultsClient({ db: fixture.db, request: forbidden }).loadResults('deck-1', captureReceivers().receive)
  assert.ok(fixture.queries[1].steps.some(step => step[0] === 'or' && step[1] === 'deck_id.eq.root,branch_created_from_deck_id.eq.root'))
  fixture.done()
})

test('root SDK error fails before any receiver or downstream read', async () => {
  const error = { message: 'Denied' }, fixture = scriptedDatabase([{ table: 'decks', error }]), captured = captureReceivers()
  await assert.rejects(createAdminResultsClient({ db: fixture.db, request: forbidden }).loadResults('deck-1', captured.receive), value => value === error)
  assert.deepEqual(captured.stages, [])
  fixture.done()
})

test('later rejected reads preserve already emitted partial hydration', async () => {
  const fixture = scriptedDatabase([...loadSteps().slice(0, 4), { table: 'evaluations', reject: new Error('Later read failed') }]), captured = captureReceivers()
  await assert.rejects(createAdminResultsClient({ db: fixture.db, request: forbidden }).loadResults('deck-1', captured.receive), /Later read failed/)
  assert.deepEqual(captured.stages, ['deck', 'versions'])
  fixture.done()
})

test('non-root SDK error values are still ignored rather than promoted to new exceptions', async () => {
  const steps = loadSteps().map((step, index) => index ? { table: step.table, error: { message: 'Existing ignored failure' } } : step)
  const fixture = scriptedDatabase(steps), captured = captureReceivers()
  await createAdminResultsClient({ db: fixture.db, request: forbidden }).loadResults('deck-1', captured.receive)
  assert.equal(captured.values.versions.length, 1)
  assert.deepEqual(captured.values.evaluations, [])
  fixture.done()
})

test('profile loading keeps owner order, excludes archived and reads only missing referenced IDs; reviewer IDs are not deduplicated', async () => {
  const profile = { profile_id: 'owner', name: 'Owner' }
  const fixture = scriptedDatabase(loadSteps({ deck: deck({ submitted_by_user_id: 'user-1' }), reports: [report({ evaluation_jobs: { evaluation_profile_id: 'owner' } }), report({ evaluation_jobs: { evaluation_profile_id: 'referenced' } })], profileSteps: [{ table: 'evaluation_profiles', data: [profile] }, { table: 'evaluation_profiles', data: [{ profile_id: 'referenced', name: 'Referenced' }] }], rubricSteps: [{ table: 'reviewer_rubric_evaluations', data: [] }] }))
  const captured = captureReceivers()
  await createAdminResultsClient({ db: fixture.db, request: forbidden }).loadResults('deck-1', captured.receive)
  assert.deepEqual(captured.values.profiles.map(row => row.profile_id), [SYSTEM_PROFILE_ID, 'owner', 'referenced'])
  assert.ok(fixture.queries[6].steps.some(step => step[0] === 'neq' && step[1] === 'status' && step[2] === 'archived'))
  assert.ok(fixture.queries[7].steps.some(step => step[0] === 'in' && step[1] === 'profile_id' && JSON.stringify(step[2]) === '["referenced"]'))
  assert.ok(fixture.queries[8].steps.some(step => step[0] === 'in' && JSON.stringify(step[2]) === '["review-1","review-1"]'))
  fixture.done()
})

test('profile SDK errors log and continue without dropping system profile or detail hydration', async (t) => {
  const logs = []
  t.mock.method(console, 'error', (...args) => logs.push(args))
  const fixture = scriptedDatabase(loadSteps({ deck: deck({ submitted_by_user_id: 'user' }), profileSteps: [{ table: 'evaluation_profiles', error: { message: 'Denied' } }] })), captured = captureReceivers()
  await createAdminResultsClient({ db: fixture.db, request: forbidden }).loadResults('deck-1', captured.receive)
  assert.equal(logs[0][0], 'Error loading evaluation profiles:')
  assert.deepEqual(captured.values.profiles, [SYSTEM_PROFILE_OPTION])
  assert.equal(captured.stages.at(-1), 'assignments')
  fixture.done()
})

for (const [data, ok, expected] of [[{ defaultLlmProvider: 'openai-gpt-oss-120b' }, true, 'openai-gpt-oss-120b'], [{ defaultLlmProvider: 'unknown' }, true, null], [{}, false, null]]) {
  test(`default provider settings accept only a known provider (ok=${ok}, value=${data.defaultLlmProvider})`, async () => {
    const calls = [], client = createAdminResultsClient({ db: {}, request: async (...args) => { calls.push(args); return { ok, json: async () => data } } })
    assert.equal(await client.loadDefaultProvider(), expected)
    assert.deepEqual(calls, [['/api/settings/evaluation']])
  })
}

test('generate, re-evaluate and resume keep distinct request bodies and response parsing contracts', async () => {
  const requests = [], parsed = []
  const client = createAdminResultsClient({ db: {}, request: async (url, init) => { requests.push([url, init.method, init.headers, JSON.parse(init.body)]); return { ok: true, json: async () => { parsed.push(url); return { message: 'Queued' } } } } })
  await client.generate('deck-1', 'openai-gpt-oss-120b')
  assert.deepEqual(await client.reEvaluate('deck-1', 'openai-gpt-oss-120b', { profileId: 'profile', depth: 'detailed', useSameJudges: false }), { message: 'Queued' })
  await client.resumeFailed('deck-1', 'openai-gpt-oss-120b')
  assert.deepEqual(requests.map(row => row[3]), [{ deck_id: 'deck-1', llm_provider: 'openai-gpt-oss-120b' }, { deck_id: 'deck-1', llm_provider: 'openai-gpt-oss-120b', use_same_judges: false, visual_analysis: false, evaluation_depth: 'detailed', evaluation_profile_id: 'profile' }, { deck_id: 'deck-1', llm_provider: 'openai-gpt-oss-120b', use_same_judges: true, visual_analysis: false, resume_failed_only: true }])
  assert.deepEqual(parsed, ['/api/evaluations/re-evaluate'])
  assert.ok(requests.every(row => row[1] === 'POST' && row[2]['Content-Type'] === 'application/json'))
})

test('non-OK generation does not parse JSON; re-evaluation tolerates invalid JSON, but resume does not', async () => {
  let parsed = 0
  const client = createAdminResultsClient({ db: {}, request: async () => ({ ok: false, json: async () => { parsed++; throw new SyntaxError('Invalid body') } }) })
  await assert.rejects(client.generate('deck-1', 'openai-gpt-oss-120b'), /Failed to generate evaluations/)
  assert.equal(parsed, 0)
  await assert.rejects(client.reEvaluate('deck-1', 'openai-gpt-oss-120b', { profileId: 'p', depth: 'fast', useSameJudges: true }), /Failed to re-evaluate/)
  await assert.rejects(client.resumeFailed('deck-1', 'openai-gpt-oss-120b'), /Invalid body/)
  assert.equal(parsed, 2)
})

for (const method of ['reEvaluate', 'resumeFailed']) {
  test(`${method} propagates an available server error`, async () => {
    const client = createAdminResultsClient({ db: {}, request: async () => ({ ok: false, json: async () => ({ error: 'Server detail' }) }) })
    await assert.rejects(client[method]('deck-1', 'openai-gpt-oss-120b', { profileId: 'p', depth: 'fast', useSameJudges: true }), /Server detail/)
  })
}

test('admin version persistence keeps storage namespace, case, timestamp, nullable notes and inherited evaluation mode', async () => {
  const fixture = scriptedDatabase([], [{}]), calls = [], file = new File(['image'], 'My Pitch.PNG', { type: 'image/png' })
  const client = createAdminResultsClient({ db: fixture.db, now: () => 123, request: async (url, init) => { calls.push([url, JSON.parse(init.body)]); return new Response('{"version_id":"new-version"}') } })
  assert.deepEqual(await client.createVersion(deck({ requested_evaluation_mode: 'human' }), { name: ' Version 2 ', notes: ' ', file }), { version_id: 'new-version' })
  assert.match(fixture.storageCalls[0][2], /^admin-versions\/deck-1\/images\/123-My_Pitch-[0-9a-f-]{36}\.PNG$/)
  assert.deepEqual(calls, [['/api/user/team-submissions/deck-1/versions', { version_name: 'Version 2', notes: null, file_url: 'https://storage.invalid/pitch-decks/' + fixture.storageCalls[0][2], content_type: 'image', requested_evaluation_mode: 'human' }]])
  fixture.done()
})

test('admin version rejects unsupported types before upload, and upload failure before persistence', async () => {
  await assert.rejects(createAdminResultsClient({ db: {}, request: forbidden }).createVersion(deck(), { name: 'v', notes: '', file: new File(['v'], 'video.mp4', { type: 'video/mp4' }) }), /Choose a PDF or image file/)
  const fixture = scriptedDatabase([], [{ error: { message: 'Storage denied' } }])
  await assert.rejects(createAdminResultsClient({ db: fixture.db, request: forbidden }).createVersion(deck(), { name: 'v', notes: '', file: new File(['PDF'], 'Pitch.pdf') }), /Storage denied/)
  fixture.done()
})

test('version persistence treats malformed success and failure acknowledgements as uncertain and retains the file', async () => {
  for (const ok of [false, true]) {
    const fixture = scriptedDatabase([], [{}])
    const client = createAdminResultsClient({ db: fixture.db, request: async () => ({ ok, json: async () => { throw new SyntaxError('Invalid') } }) })
    const promise = client.createVersion(deck(), { name: 'v', notes: '', file: new File(['PDF'], 'Pitch.pdf') })
    await assert.rejects(promise, /Save acknowledgement unavailable.*files were retained/)
    assert.equal(fixture.storageCalls.length, 2)
    fixture.done()
  }
})

function controllerFixture(clientPatch = {}, propsPatch = {}) {
  const calls = [], notices = [], navigate = []
  const client = { async loadResults(id, receive) { calls.push(['load', id]); receive.deck(deck()); receive.versions([]); receive.profiles([SYSTEM_PROFILE_OPTION]); receive.evaluations([]); receive.assignments({ assignmentCount: 0, pendingAiAssignmentCount: 0, failedAssignments: [] }) }, async loadDefaultProvider() { calls.push(['provider']); return null }, async generate(...args) { calls.push(['generate', ...args]) }, async reEvaluate(...args) { calls.push(['reEvaluate', ...args]); return {} }, async resumeFailed(...args) { calls.push(['resume', ...args]) }, async createVersion(...args) { calls.push(['version', ...args]); return { version_id: 'new-version' } }, ...clientPatch }
  const props = { deckId: 'deck-1', authorized: true, autoGenerateRequested: false, navigate: url => navigate.push(url), client, ...propsPatch }
  const fixture = hookCommandFixture('lib/evaluation/admin-results/use-admin-results.ts', 'useAdminResults', props, { './browser-client': { adminResultsClient: client }, './download': { downloadAdminResultsCsv: forbidden }, sonner: { toast: { success: message => notices.push(['success', message]), error: message => notices.push(['error', message]) } } })
  return { ...fixture, calls, notices, navigate, props }
}

test('controller makes no reads while unauthorized and begins reads only after authorization', async () => {
  const fixture = controllerFixture({}, { authorized: false })
  assert.equal((await fixture.settle()).loading, true)
  assert.deepEqual(fixture.calls, [])
  assert.equal((await fixture.settle({ ...fixture.props, authorized: true })).loading, false)
  assert.deepEqual(fixture.calls, [['load', 'deck-1'], ['provider']])
  fixture.unmount()
})

test('controller logs load failure, clears initial loading and retains prior partial hydration', async (t) => {
  t.mock.method(console, 'error', () => {})
  const fixture = controllerFixture({ async loadResults(id, receive) { receive.deck(deck()); throw new Error('Later read') } })
  const state = await fixture.settle()
  assert.equal(state.loading, false)
  assert.equal(state.deck.deck_id, 'deck-1')
  assert.deepEqual(state.evaluations, [])
  fixture.unmount()
})

test('controller polling uses 3000ms and cleans up when status changes or fixture unmounts', async (t) => {
  const intervals = [], cleared = []
  t.mock.method(globalThis, 'setInterval', (callback, delay) => { intervals.push({ callback, delay }); return intervals.length })
  t.mock.method(globalThis, 'clearInterval', id => cleared.push(id))
  let status = 'evaluating', loads = 0
  const fixture = controllerFixture({ async loadResults(id, receive) { loads++; receive.deck(deck({ status })) } })
  await fixture.settle()
  assert.equal(intervals[0].delay, 3000)
  await intervals[0].callback()
  await fixture.settle()
  assert.equal(loads, 2)
  status = 'completed'
  await fixture.render().fetchResults()
  await fixture.settle()
  assert.deepEqual(cleared, [1])
  status = 'evaluating'
  await fixture.render().fetchResults()
  await fixture.settle()
  fixture.unmount()
  assert.deepEqual(cleared, [1, 2])
})

test('auto generation is once per mounted controller, including route change, and does not wait for provider settings', async () => {
  let releaseProvider
  const fixture = controllerFixture({ loadDefaultProvider: () => new Promise(resolve => { releaseProvider = resolve }), async loadResults(id, receive) { receive.deck(deck({ deck_id: id, status: 'assigned' })); receive.assignments({ assignmentCount: 1, pendingAiAssignmentCount: 1, failedAssignments: [] }) } }, { autoGenerateRequested: true })
  await fixture.settle()
  assert.deepEqual(fixture.calls.filter(row => row[0] === 'generate'), [['generate', 'deck-1', 'openai-gpt-oss-120b']])
  releaseProvider('openai-gpt-oss-120b')
  await fixture.settle({ ...fixture.props, deckId: 'deck-2' })
  assert.equal(fixture.calls.filter(row => row[0] === 'generate').length, 1)
  fixture.unmount()
})

test('modal opening uses the available selected report profile and falls back only when unavailable', async () => {
  let profileId = 'profile'
  const fixture = controllerFixture({ async loadResults(id, receive) { receive.deck(deck()); receive.evaluations([legacy({ evaluation_profile_id: profileId, evaluation_depth: 'detailed' })]); receive.profiles([SYSTEM_PROFILE_OPTION, { profile_id: 'profile', name: 'Custom' }]) } })
  let state = await fixture.settle()
  state.openReEvaluationModal()
  state = fixture.render()
  assert.equal(state.selectedReEvaluationProfileId, 'profile')
  assert.equal(state.showReEvaluation, true)
  profileId = 'archived'
  await state.fetchResults()
  fixture.render().openReEvaluationModal()
  assert.equal(fixture.render().selectedReEvaluationProfileId, SYSTEM_PROFILE_ID)
  fixture.unmount()
})

test('re-evaluation and resume schedule a delayed reload, and profile change sends useSameJudges false', async (t) => {
  const timers = []
  let loads = 0
  t.mock.method(globalThis, 'setTimeout', (callback, delay) => { timers.push({ callback, delay }); return timers.length })
  const fixture = controllerFixture({ async loadResults(id, receive) { loads++; receive.deck(deck()); receive.evaluations([legacy({ evaluation_profile_id: 'current' })]); receive.assignments({ assignmentCount: 1, pendingAiAssignmentCount: 0, failedAssignments: [{ assignment_id: 'failed', status: 'failed' }] }) } })
  let state = await fixture.settle()
  state.setSelectedReEvaluationProfileId('changed')
  state = fixture.render()
  await state.handleReEvaluate()
  assert.deepEqual(fixture.calls.find(row => row[0] === 'reEvaluate'), ['reEvaluate', 'deck-1', 'openai-gpt-oss-120b', { profileId: 'changed', depth: 'detailed', useSameJudges: false }])
  assert.deepEqual(fixture.notices, [['success', 'Re-evaluation started']])
  await fixture.render().handleResumeFailedEvaluations()
  assert.deepEqual(timers.map(timer => timer.delay), [2000, 2000])
  assert.equal(loads, 1)
  for (const timer of timers) await timer.callback()
  await fixture.settle()
  assert.equal(loads, 3)
  fixture.unmount()
})

test('generation failure logs only; re-evaluation failure retains open modal and shows error toast', async (t) => {
  const logs = []
  t.mock.method(console, 'error', (...args) => logs.push(args))
  const fixture = controllerFixture({ generate: async () => { throw new Error('Generate failed') }, reEvaluate: async () => { throw new Error('Re-evaluate failed') } })
  let state = await fixture.settle()
  await state.handleGenerateEvaluations()
  assert.deepEqual(fixture.notices, [])
  state = fixture.render()
  state.openReEvaluationModal()
  await fixture.render().handleReEvaluate()
  state = fixture.render()
  assert.equal(state.showReEvaluation, true)
  assert.equal(state.generating, false)
  assert.equal(state.reEvaluating, false)
  assert.deepEqual(fixture.notices, [['error', 'Re-evaluate failed']])
  assert.deepEqual(logs.map(row => row[0]), ['Error generating evaluations:', 'Error re-evaluating:'])
  fixture.unmount()
})

test('version form validation precedes persistence; success resets, closes, toasts and navigates', async () => {
  const fixture = controllerFixture()
  let prevented = 0, state = await fixture.settle()
  const event = { preventDefault() { prevented++ } }
  await state.handleAddVersion(event)
  state.setBranchName('Version 2')
  await fixture.render().handleAddVersion(event)
  assert.deepEqual(fixture.notices, [['error', 'Name this version'], ['error', 'Choose a PDF or image file']])
  state.setBranchFile(new File(['PDF'], 'Pitch.pdf'))
  state.setShowAddVersion(true)
  await fixture.render().handleAddVersion(event)
  state = fixture.render()
  assert.equal(prevented, 3)
  assert.equal(state.branchName, '')
  assert.equal(state.branchFile, null)
  assert.equal(state.showAddVersion, false)
  assert.equal(state.addingVersion, false)
  assert.deepEqual(fixture.navigate, ['/admin/decks/new-version/results'])
  assert.deepEqual(fixture.notices.at(-1), ['success', 'Version created'])
  fixture.unmount()
})

test('version failure retains draft and panel, with no navigation', async () => {
  const fixture = controllerFixture({ createVersion: async () => { throw new Error('Persistence failed') } })
  let state = await fixture.settle()
  state.setBranchName('Retry')
  state.setBranchFile(new File(['PDF'], 'Pitch.pdf'))
  state.setShowAddVersion(true)
  await fixture.render().handleAddVersion({ preventDefault() {} })
  state = fixture.render()
  assert.equal(state.branchName, 'Retry')
  assert.equal(state.showAddVersion, true)
  assert.equal(state.addingVersion, false)
  assert.deepEqual(fixture.navigate, [])
  assert.deepEqual(fixture.notices, [['error', 'Persistence failed']])
  fixture.unmount()
})

test('summary judge joins, numeric coercion and missing details preserve historical defaults', () => {
  const rows = summaryRead.comparisonSummaryJudges([{ judge_id: 'j1', panel_name: 'Panel', position: 1, judges: [{ name: 'First', years_in_vc: '4', current_workload: Infinity }, { name: 'Second' }] }, { judge_id: 'j2', judges: [] }])
  assert.equal(rows[0].name, 'First')
  assert.equal(rows[0].years_in_vc, 4)
  assert.equal(rows[0].current_workload, 0)
  assert.equal(rows[1].name, 'j2')
  assert.equal(rows[1].title, '')
  assert.deepEqual(summaryRead.comparisonSummaryJudges(null), [])
})

test('summary fallback uses recommend_vote before pass_fail and ignores unlinked legacy rows', () => {
  const result = summaryRead.comparisonGroupSummary(group(), [], [deck()], new Map(), [legacy({ recommend_vote: 'Y', pass_fail: false }), legacy({ recommend_vote: 'N', pass_fail: true, overall_score: '8' }), legacy({ assignments: null })], [])
  assert.equal(result.decks[0].average_score, 7)
  assert.equal(result.decks[0].evaluations_count, 2)
  assert.equal(result.decks[0].pass_votes, 1)
  assert.equal(result.decks[0].fail_votes, 1)
  assert.equal(result.decks[0].pass_rate, '1/2')
})

test('delegated summary replaces legacy totals even at zero; fail votes clamp at zero, no scale normalization', () => {
  const summaries = new Map([['deck-1', { average_score: 0, evaluation_count: 0, pass_count: 2, pass_rate: '', scale_max: 100 }]])
  const row = summaryRead.comparisonGroupSummary(group(), [], [deck()], summaries, [legacy({ pass_fail: true })], []).decks[0]
  assert.equal(row.average_score, 0)
  assert.equal(row.evaluations_count, 0)
  assert.equal(row.pass_votes, 2)
  assert.equal(row.fail_votes, 0)
  assert.equal(row.pass_rate, '2/0')
  assert.equal(row.rank, 1)
})

test('ranking sorts pass count, score, fail count, team name and assigns distinct ranks even to ties', () => {
  const decks = ['high-pass', 'high-score', 'low-fail', 'alpha', 'zed', 'tie'].map(id => deck({ deck_id: id, teams: { team_name: id === 'tie' ? 'zed' : id } }))
  const values = [[3, 1, 1], [2, 9, 1], [2, 8, 0], [2, 8, 1], [2, 8, 1], [2, 8, 1]]
  const summaries = new Map(decks.map((row, index) => [row.deck_id, { pass_count: values[index][0], average_score: values[index][1], evaluation_count: values[index][0] + values[index][2], pass_rate: 'stored' }]))
  const result = summaryRead.comparisonGroupSummary(group(), [], decks, summaries, [], [])
  assert.deepEqual(result.decks.map(row => row.deck_id), ['high-pass', 'high-score', 'low-fail', 'alpha', 'zed', 'tie'])
  assert.deepEqual(result.decks.map(row => row.rank), [1, 2, 3, 4, 5, 6])
})

test('unranked decks follow ranked decks newest-first; mixed content remains in totals and video last row wins', () => {
  const decks = [deck({ deck_id: 'old', created_at: '2025-01-01', status: 'failed', teams: [] }), deck({ deck_id: 'video', content_type: 'video', source_type: 'external_url', status: 'evaluating', created_at: '2026-01-01' }), deck({ deck_id: 'image', content_type: 'image', status: 'completed' })]
  const result = summaryRead.comparisonGroupSummary(group({ track: 'unknown', judge_assignment_mode: 'unknown' }), [], decks, new Map([['image', { average_score: 0, pass_count: 0, evaluation_count: 1, pass_rate: '0/1' }]]), [], [{ deck_id: 'video', status: 'completed', summary: 'First' }, { deck_id: 'video', status: 'failed', summary: '' }])
  assert.deepEqual(result.decks.map(row => row.deck_id), ['image', 'video', 'old'])
  assert.equal(result.decks[1].video_analysis_status, 'failed')
  assert.equal(result.decks[1].video_analysis_summary, null)
  assert.equal(result.decks[2].team_name, 'Unknown Team')
  assert.equal(result.decks[2].content_type, 'pdf')
  assert.deepEqual(result.totals, { total_decks: 3, uploaded: 0, assigned: 0, evaluating: 1, completed: 1, failed: 1, total_evaluations: 1 })
  assert.equal(result.group.track, 'Others')
  assert.equal(result.group.judge_assignment_mode, 'fixed')
})

for (const step of [{ data: null }, { data: group(), error: { message: 'Denied' } }]) {
  test(`summary root absence/error short-circuits downstream reads (${step.error ? 'error' : 'absence'})`, async () => {
    const fixture = scriptedDatabase([{ table: 'comparison_groups', ...step }])
    if (step.error) await assert.rejects(fetchComparisonGroupSummary(fixture.db, 'group-1'), /unavailable/)
    else assert.equal(await fetchComparisonGroupSummary(fixture.db, 'group-1'), null)
    fixture.done()
  })
}

test('empty group summary reads no evaluations or video analyses', async () => {
  const fixture = scriptedDatabase([{ table: 'comparison_groups', data: group() }, { table: 'comparison_group_judges', data: [], count: 0 }, { table: 'decks', data: [], count: 0 }])
  const result = await fetchComparisonGroupSummary(fixture.db, 'group-1')
  assert.equal(result.totals.total_decks, 0)
  assert.deepEqual(result.judges, [])
  assert.deepEqual(fixture.queries[0].steps, [['select', '*'], ['eq', 'group_id', 'group-1'], ['maybeSingle']])
  fixture.done()
})

test('summary reads exact scoped sources once and retains latest agent precedence', async () => {
  const fixture = scriptedDatabase([{ table: 'comparison_groups', data: group() }, { table: 'comparison_group_judges', data: [], count: 0 }, { table: 'decks', data: [deck()], count: 1 }, { table: 'evaluation_reports', data: [{ report_id: 'r1', deck_id: 'deck-1', average_score: 8, pass_count: 2, reviewer_count: 2 }], count: 1 }, { table: 'evaluations', data: [legacy({ overall_score: 10 })], count: 1 }, { table: 'video_analyses', data: [], count: 0 }])
  const result = await fetchComparisonGroupSummary(fixture.db, 'group-1')
  assert.equal(result.decks[0].average_score, 8)
  assert.equal(result.decks[0].evaluations_count, 2)
  assert.deepEqual(fixture.queries.map(row => row.table), ['comparison_groups', 'comparison_group_judges', 'decks', 'evaluation_reports', 'evaluations', 'video_analyses'])
  assert.ok(fixture.queries[3].steps.some(step => step[0] === 'eq' && step[1] === 'decks.comparison_group_id'))
  assert.ok(fixture.queries[4].steps.some(step => step[0] === 'eq' && step[1] === 'assignments.decks.comparison_group_id'))
  fixture.done()
})

function screenVm(patch = {}) {
  const noop = () => {}
  const names = ['handleGenerateEvaluations', 'openReEvaluationModal', 'handleReEvaluate', 'handleResumeFailedEvaluations', 'exportToCSV', 'openAddVersionModal', 'handleAddVersion', 'setBranchName', 'setBranchNotes', 'setBranchFile', 'setShowAddVersion', 'setSelectedEvaluationId', 'setShowDeckPanel', 'setShowVersionsPanel', 'setShowRawData', 'setShowReEvaluation', 'setSelectedReEvaluationProfileId']
  return { ...Object.fromEntries(names.map(name => [name, noop])), deck: deck(), versions: [], evaluations: [], resultReports: [], failedAssignments: [], loading: false, generating: false, reEvaluating: false, addingVersion: false, assignmentCount: 0, pendingAiAssignmentCount: 0, evaluationProfiles: [SYSTEM_PROFILE_OPTION], selectedReEvaluationProfileId: SYSTEM_PROFILE_ID, currentReportProfileId: SYSTEM_PROFILE_ID, versionInputRef: { current: null }, branchName: '', branchNotes: '', branchFile: null, ...patch }
}
function renderScreen(vm, props = {}) {
  const { AdminResultsScreen } = loadWebSource('components/admin/results/admin-results-screen.tsx', { 'next/navigation': { useRouter: () => ({ push: forbidden }) }, '@/lib/evaluation/admin-results/use-admin-results': { useAdminResults: () => vm } })
  return renderToStaticMarkup(React.createElement(AdminResultsScreen, { deckId: 'deck-1', checking: false, authorized: true, autoGenerateRequested: false, ...props }))
}

test('admin screen gates checking, unauthorized, loading and absent deck without rendering protected content', () => {
  assert.ok(renderScreen(screenVm(), { checking: true }).includes('Checking access'))
  assert.equal(renderScreen(screenVm(), { authorized: false }), '')
  assert.ok(renderScreen(screenVm({ loading: true })).includes('Loading results'))
  assert.ok(renderScreen(screenVm({ deck: null })).includes('Deck not found.'))
})

for (const [status, count, expected] of [['assigned', 1, 'Generate evaluations'], ['evaluating', 1, 'Evaluations in progress'], ['failed', 0, 'Text extraction failed'], ['failed', 1, 'Evaluation run incomplete'], ['uploaded', 0, 'No judges assigned']]) {
  test(`admin screen preserves ${status}/${count} panel`, () => {
    const html = renderScreen(screenVm({ deck: deck({ status }), assignmentCount: count, pendingAiAssignmentCount: count }))
    assert.ok(html.includes(expected))
    if (status === 'evaluating') assert.ok(!html.includes('Re-evaluate</button>'))
  })
}

test('failed-assignment panel retains human entries and re-evaluation modal shows profile-change warning', () => {
  const html = renderScreen(screenVm({ failedAssignments: [{ assignment_id: 'human', assignment_type: 'human', status: 'failed', judges: { name: 'Human judge' } }], showReEvaluation: true, selectedReEvaluationProfileId: 'custom', evaluationProfiles: [SYSTEM_PROFILE_OPTION, { profile_id: 'custom', name: 'Custom' }] }))
  assert.ok(html.includes('Human judge'))
  assert.ok(html.includes('Custom'))
  assert.ok(!html.includes('Evaluation depth'))
  assert.ok(html.includes('Judges will be selected from this profile instead of reusing the previous panel.'))
})

test('admin and summary ownership boundaries keep pure reads free of transport, clients free of UI and route gates unchanged', () => {
  const source = path => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8')
  const route = source('app/admin/decks/[id]/results/page.tsx')
  assert.match(route, /useRequireRole\(\['super_admin'\]\)/)
  assert.match(route, /get\('auto_generate'\) === '1'/)
  assert.doesNotMatch(route, /supabase|authFetch|useEffect|setInterval|\.from\(/)
  for (const path of ['lib/evaluation/admin-results/read.ts', 'lib/evaluation/admin-results/export.ts', 'lib/workspace/comparison/summary-read.ts']) {
    assert.doesNotMatch(source(path), /from ['"](?:react|sonner|@\/components|@\/lib\/supabase|@supabase\/supabase-js)|\b(authFetch|fetch)\(/)
  }
  for (const path of ['lib/evaluation/admin-results/client.ts', 'lib/workspace/comparison/summary-client.ts']) {
    assert.doesNotMatch(source(path), /from ['"](?:react|sonner|@\/components)/)
  }
  for (const name of ['raw-data-modal', 'add-version-modal', 're-evaluation-modal', 'admin-results-header']) {
    assert.doesNotMatch(source(`components/admin/results/${name}.tsx`), /from ['"](?:@\/lib\/supabase|@\/lib\/api-client)|\b(authFetch|fetch)\(|\.from\(/)
  }
})

test('comparison compatibility entry forwards summary and preserves first-row and configuration exports', async () => {
  const calls = []
  const entry = loadWebSource('lib/workspace/comparison-groups.ts', { './comparison/summary-client': { fetchComparisonGroupSummary: async (...args) => { calls.push(args); return 'summary' } } })
  const db = {}
  assert.equal(await entry.fetchComparisonGroupSummary(db, 'group-1'), 'summary')
  assert.deepEqual(calls, [[db, 'group-1']])
  const first = { id: 'first' }
  assert.equal(entry.asSingle([first, { id: 'ignored' }]), first)
  assert.equal(entry.asSingle([]), null)
  assert.equal(entry.normalizeComparisonGroupJudgeAssignmentMode('unknown'), 'fixed')
  assert.equal(typeof entry.getPanelName, 'function')
  assert.equal(typeof entry.isAllowedComparisonProvider, 'function')
  assert.ok(Array.isArray(entry.COMPARISON_GROUP_STATUSES))
})

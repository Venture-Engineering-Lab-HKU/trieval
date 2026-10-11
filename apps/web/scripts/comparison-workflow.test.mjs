import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'
import { scriptedDatabase } from './test-support/scripted-database.mjs'

const read = loadWebSource('lib/workspace/comparison/read.ts')
const queue = loadWebSource('lib/workspace/comparison/queue.ts')
const csv = loadWebSource('lib/workspace/comparison/export.ts')
const config = loadWebSource('lib/workspace/comparison/config.ts')
const { createComparisonClient } = loadWebSource('lib/workspace/comparison/client.ts')
const stamp = '2026-01-01T00:00:00Z'
const judge = (patch = {}) => ({ judge_id: 'judge-1', name: 'First judge', current_workload: 0, comparison_tracks: ['Others'], ...patch })
const deck = (patch = {}) => ({ deck_id: 'deck-1', team_id: 'team-1', team_name: 'First pitch', version: 'before', content_type: 'pdf', source_type: 'upload', status: 'uploaded', file_url: null, evaluations_count: 0, average_score: null, pass_votes: 0, fail_votes: 0, pass_rate: '0/0', rank: null, created_at: stamp, ...patch })
const group = (patch = {}) => ({ group_id: 'group-1', name: 'Review group', track: 'Others', judge_assignment_mode: 'fixed', status: 'draft', llm_provider: 'openai-gpt-oss-120b', created_at: stamp, updated_at: stamp, ...patch })
const details = (patch = {}) => ({ group: group(), judges: [judge({ panel_name: 'Panel 1', position: 1 })], decks: [deck()], totals: { total_decks: 1, uploaded: 1, assigned: 0, evaluating: 0, completed: 0, failed: 0, total_evaluations: 0 }, ...patch })
const item = (patch = {}) => ({ id: 'queue-1', teamName: 'Pitch', version: 'before', sourceKind: 'file', contentType: 'pdf', sourceType: 'upload', sourceLabel: 'Pitch.pdf', originalFilename: 'Pitch.pdf', status: 'pending', file: new File(['%PDF-fixture'], 'Pitch.pdf', { type: 'application/pdf', lastModified: 7 }), ...patch })
const reviewer = (patch = {}) => ({ reviewer_evaluation_id: 'reviewer-1', overall_score: 8, pass_fail: true, created_at: stamp, ...patch })
const legacy = (patch = {}) => ({ evaluation_id: 'legacy-1', overall_score: 6, pass_fail: false, created_at: stamp, ...patch })
const ok = (table, data) => ({ table, data })
const fail = (table, message = 'Fixture failure') => ({ table, error: { message } })
const json = (payload, status = 200) => new Response(JSON.stringify(payload), { status })
const tick = () => new Promise(resolve => setImmediate(resolve))
const frozen = value => { if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); for (const child of Object.values(value)) frozen(child) } return value }

test('empty analytics preserve the entire zero/null shape', () => {
  assert.deepEqual(read.comparisonGroupAnalytics(null), { pdfDecks: [], rankedDecks: [], avgScore: null, completedRate: 0, passVoteRate: 0, totalVotes: 0, completedDecks: 0, failedDecks: 0, inReviewDecks: 0, readyDecks: 0, reviewedDecks: 0, scoreBarData: [], coverageBarData: [], decisionPieData: [], statusPieData: [], scoreDistributionData: [] })
})
test('analytics filter PDFs, respect server ranks and retain the assigned ready/in-review overlap', () => {
  const payload = frozen(details({ decks: [deck({ deck_id: 'assigned', status: 'assigned', average_score: 0, evaluations_count: 1, rank: 2, pass_votes: 1 }), deck({ deck_id: 'done', status: 'completed', average_score: 9, evaluations_count: 2, rank: 1, fail_votes: 2 }), deck({ deck_id: 'failed', status: 'failed' }), deck({ deck_id: 'video', content_type: 'video', average_score: 100, pass_votes: 20 })] }))
  const view = read.comparisonGroupAnalytics(payload)
  assert.deepEqual(view.rankedDecks.map(d => d.deck_id), ['done', 'assigned', 'failed'])
  assert.equal(view.avgScore, 4.5)
  assert.equal(view.readyDecks, 1)
  assert.equal(view.inReviewDecks, 1)
  assert.equal(view.failedDecks, 1)
  assert.equal(view.completedRate, 33.3)
  assert.equal(view.passVoteRate, 33.3)
  assert.equal(view.totalVotes, 3)
  assert.equal(view.scoreBarData[1].score, 0)
  assert.deepEqual(payload.decks.map(d => d.deck_id), ['assigned', 'done', 'failed', 'video'])
})
test('analytics retain five inclusive-last histogram buckets and equal-score collapse', () => {
  const values = [0, 2, 4, 6, 8, 10]
  const view = read.comparisonGroupAnalytics(details({ decks: values.map((score, i) => deck({ deck_id: String(i), average_score: score })) }))
  assert.deepEqual(view.scoreDistributionData.map(b => b.submissions), [1, 1, 1, 1, 2])
  assert.deepEqual(read.comparisonGroupAnalytics(details({ decks: [deck({ average_score: 7 }), deck({ average_score: 7 })] })).scoreDistributionData, [{ bucket: '7.0', submissions: 2 }])
})
test('chart series cap at twelve while aggregates include every PDF', () => {
  const view = read.comparisonGroupAnalytics(details({ decks: Array.from({ length: 15 }, (_, i) => deck({ deck_id: String(i), average_score: i, evaluations_count: 1 })) }))
  assert.equal(view.scoreBarData.length, 12)
  assert.equal(view.coverageBarData.length, 12)
  assert.equal(view.reviewedDecks, 15)
  assert.equal(view.avgScore, 7)
})
test('review drawer combines all agent panels then legacy rows without deduplication', () => {
  const input = frozen([{ report_id: 'latest', reviewer_evaluations: [reviewer()] }, { report_id: 'older', reviewer_evaluations: [reviewer({ overall_score: 3 })] }, { report_id: 'empty', reviewer_evaluations: null }])
  const results = read.comparisonDeckResults('deck-1', input, [legacy()], [{ assignment_id: 'a', status: 'failed' }, { assignment_id: 'b', status: 'pending' }])
  assert.deepEqual(results.evaluations.map(e => e.id), ['reviewer-1', 'reviewer-1', 'legacy-1'])
  assert.equal(results.assignmentCount, 2)
  assert.equal(results.failedCount, 1)
  assert.deepEqual(read.comparisonDeckResults('empty', null, null, null), { deckId: 'empty', evaluations: [], assignmentCount: 0, failedCount: 0 })
})
test('review identity retains joined first-row, snapshot, subtitle and raw vote fallbacks', () => {
  const mapped = read.mapAgentReviewer(reviewer({ judges: [judge({ title: 'Partner', firm: '' }), judge({ name: 'Ignored' })], judge_snapshot: { name: 'Snapshot', firm: 'Firm' }, pros: ['One', '', 'Two'], cons: [], recommendations: null, recommend_vote: null, criterion_scores: { proof: 0 } }))
  assert.equal(mapped.judgeName, 'First judge')
  assert.equal(mapped.judgeSubtitle, 'Partner / Firm')
  assert.equal(mapped.pros, 'One. Two')
  assert.equal(mapped.cons, '')
  assert.equal(mapped.recommendVote, null)
  assert.deepEqual(mapped.criterionScores, { proof: 0 })
  assert.equal(read.mapAgentReviewer(reviewer({ judges: [], judge_snapshot: { name: 'Snapshot', expertise: 'Evidence' } })).judgeName, 'Snapshot')
  const old = read.mapLegacyEvaluation(legacy({ assignments: [{ judges: { name: 'Human', expertise: 'Science' } }], feedback_pros: 'Raw note', overall_score: 0 }))
  assert.equal(old.judgeName, 'Human')
  assert.equal(old.judgeSubtitle, 'Science')
  assert.equal(old.pros, 'Raw note')
  assert.equal(old.overallScore, 0)
})
test('comparison formatting retains finite criteria, ordering, fixed scale and missing-value policies', () => {
  assert.deepEqual(read.getCriterionRows({ zero: 0, low: 3, high: 8, invalid: NaN, infinite: Infinity, string: '9' }), [['high', 8], ['low', 3], ['zero', 0]])
  assert.equal(read.formatScore(0), '0.0')
  assert.equal(read.formatScore(null), '-')
  assert.equal(read.compactFeedback(' '), 'No written note provided.')
  assert.equal(read.compactLabel('', 18), 'Untitled')
  assert.equal(read.deckEmbedUrl('https://fixture.invalid/a.pdf#page=2'), 'https://fixture.invalid/a.pdf#page=2&view=FitH&toolbar=0&navpanes=0')
  assert.equal(read.deckEmbedUrl(null), null)
})
test('create/add filename fallback policies remain distinct and both force the initial version', () => {
  const files = [new File(['pdf'], '.pdf', { type: 'application/pdf' }), new File(['pdf'], 'Pitch-after.pdf', { type: 'application/pdf' }), new File(['image'], 'Image.png', { type: 'image/png' })]
  const create = queue.comparisonPdfItems(files, 'create')
  const add = queue.comparisonPdfItems(files, 'add', ' Fallback ')
  assert.equal(create.length, 2)
  assert.equal(create[0].teamName, '')
  assert.equal(add[0].teamName, 'Fallback')
  assert.equal(create[1].teamName, 'Pitch')
  assert.equal(create[1].version, 'before')
  assert.deepEqual(queue.comparisonPdfItems(null, 'add'), [])
})
test('queue fingerprint filtering preserves same-batch duplicates and does not mutate inputs', () => {
  const existing = item(), other = item({ id: 'other', file: new File(['new'], 'Other.pdf', { lastModified: 8 }) })
  const incoming = [existing, other, { ...other, id: 'duplicate-in-same-batch' }]
  assert.deepEqual(queue.uniqueQueueAdditions([existing], incoming).map(i => i.id), ['other', 'duplicate-in-same-batch'])
  assert.equal(incoming.length, 3)
})
test('queue summaries include successful/processing rows as ready but exclude failed rows', () => {
  const rows = [item(), item({ id: 'success', status: 'success' }), item({ id: 'failed', status: 'failed' }), item({ id: 'unnamed', teamName: ' ' }), item({ id: 'processing', status: 'processing' })]
  assert.deepEqual(queue.comparisonQueueSummary(rows), { total: 5, readyCount: 3, needsTeamCount: 1, addedCount: 1 })
  assert.deepEqual(queue.comparisonQueueSummary(rows, 'Fallback'), { total: 5, readyCount: 4, needsTeamCount: 0, addedCount: 1 })
  assert.equal(queue.isQueueItemPending(rows[2]), true)
  assert.equal(queue.isQueueItemPending(rows[4]), false)
})
test('comparison config retains unknown-mode default and dynamic panel names', () => {
  for (const input of [null, undefined, '', 'unknown']) assert.equal(config.normalizeComparisonGroupJudgeAssignmentMode(input), 'fixed')
  for (const input of ['fixed', 'all', 'flexible']) assert.equal(config.normalizeComparisonGroupJudgeAssignmentMode(input), input)
  assert.equal(config.getPanelName(8), 'Panel 9')
})

test('group HTTP loading preserves generic non-OK error and complete JSON payload', async () => {
  const calls = [], payload = details()
  const client = createComparisonClient({}, async (...args) => { calls.push(args); return json(payload) })
  assert.deepEqual(await client.loadGroup('group-1'), payload)
  assert.deepEqual(calls, [['/api/comparison-groups/group-1']])
  await assert.rejects(createComparisonClient({}, async () => json({ error: 'Private reason' }, 403)).loadGroup('group-1'), /Failed to load review group/)
})
test('judge SDK load preserves projection and workload/ID ordering', async () => {
  const fixture = scriptedDatabase([ok('judges', [judge()])])
  const loaded = await createComparisonClient(fixture.db, () => assert.fail('Unexpected HTTP')).loadJudges()
  assert.equal(loaded.data[0].judge_id, 'judge-1')
  assert.equal(loaded.error, null)
  assert.deepEqual(fixture.queries[0].steps, [['select', 'judge_id, name, current_workload, title, firm, expertise, years_in_vc, comparison_tracks, traits'], ['order', 'current_workload', { ascending: true }], ['order', 'judge_id', { ascending: true }]])
  fixture.done()
})
test('index loading retains cohort URL, judge hydration before group errors, and mode normalization', async () => {
  const fixture = scriptedDatabase([ok('judges', [judge()])]), received = [], calls = []
  const client = createComparisonClient(fixture.db, async url => { calls.push(url); return json({ data: [group({ judge_assignment_mode: null })] }) })
  const groups = await client.loadIndex('cohort-1', value => received.push(value))
  assert.equal(groups[0].judge_assignment_mode, 'fixed')
  assert.deepEqual(calls, ['/api/comparison-groups?cohort_id=cohort-1'])
  assert.equal(received[0][0].name, 'First judge')
  const bad = scriptedDatabase([ok('judges', [judge()])])
  await assert.rejects(createComparisonClient(bad.db, async () => json({}, 500)).loadIndex(null, value => received.push(value)), /Failed to fetch review groups/)
  assert.equal(received.length, 2)
})
test('index judge errors prevent hydration while HTTP is still started', async () => {
  const fixture = scriptedDatabase([fail('judges')]), calls = []
  await assert.rejects(createComparisonClient(fixture.db, async url => { calls.push(url); return json({ data: [] }) }).loadIndex(null, () => assert.fail('Unexpected hydration')), /Failed to fetch judges/)
  assert.deepEqual(calls, ['/api/comparison-groups'])
  const errorFixture = scriptedDatabase([fail('judges')])
  assert.equal((await createComparisonClient(errorFixture.db, () => assert.fail()).loadJudges()).error.message, 'Fixture failure')
})
test('create HTTP keeps body, rejects missing ID, and retains server/fallback errors', async () => {
  const body = { name: 'Pitch', track: 'Others', llm_provider: 'openai-gpt-oss-120b', judge_assignment_mode: 'fixed', judge_ids: ['judge-1'] }, calls = []
  const client = createComparisonClient({}, async (...args) => { calls.push(args); return json({ group: { group_id: 'new' } }, 201) })
  assert.equal(await client.createGroup(body), 'new')
  assert.deepEqual(calls, [['/api/comparison-groups', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }]])
  await assert.rejects(createComparisonClient({}, async () => json({})).createGroup(body), /did not return an id/)
  await assert.rejects(createComparisonClient({}, async () => json({ error: 'Denied' }, 403)).createGroup(body), /Denied/)
  await assert.rejects(createComparisonClient({}, async () => new Response('not json', { status: 500 })).createGroup(body), /Failed to create review group/)
})
test('run client sends all three modes and distinguishes absent/empty judge overrides', async () => {
  const calls = [], client = createComparisonClient({}, async (...args) => { calls.push(args); return json({ message: 'Queued' }) })
  for (const mode of ['pending', 'failed', 'all']) assert.equal((await client.run('g', mode)).message, 'Queued')
  await client.run('g', 'all', [])
  await client.run('g', 'all', ['judge-1'])
  assert.deepEqual(calls.map(c => JSON.parse(c[1].body)), [{ mode: 'pending' }, { mode: 'failed' }, { mode: 'all' }, { mode: 'all', judge_ids: [] }, { mode: 'all', judge_ids: ['judge-1'] }])
  assert.ok(calls.every(c => c[0] === '/api/comparison-groups/g/run' && c[1].method === 'POST'))
})
test('run client retains malformed success fallback and server/fallback failure messages', async () => {
  assert.deepEqual(await createComparisonClient({}, async () => new Response('not json')).run('g', 'pending'), {})
  await assert.rejects(createComparisonClient({}, async () => json({ error: 'Locked' }, 409)).run('g', 'all'), /Locked/)
  await assert.rejects(createComparisonClient({}, async () => new Response('bad', { status: 500 })).run('g', 'failed'), /Failed to start evaluation/)
})
test('export client returns untouched bytes and rejects non-OK responses', async () => {
  const calls = [], client = createComparisonClient({}, async url => { calls.push(url); return new Response('CSV bytes') })
  assert.equal(await (await client.exportCsv('g', 'detailed')).text(), 'CSV bytes')
  assert.deepEqual(calls, ['/api/comparison-groups/g/export?type=detailed'])
  await assert.rejects(createComparisonClient({}, async () => json({}, 500)).exportCsv('g', 'summary'), /Failed to export CSV/)
})
test('drawer SDK reads preserve three queries, order and ignored assignment errors', async () => {
  const fixture = scriptedDatabase([ok('evaluations', [legacy()]), ok('evaluation_reports', [{ report_id: 'panel', reviewer_evaluations: [reviewer()] }]), fail('assignments')])
  const result = await createComparisonClient(fixture.db, () => assert.fail()).loadDeckResults('deck-1')
  assert.deepEqual(result.evaluations.map(e => e.id), ['reviewer-1', 'legacy-1'])
  assert.equal(result.assignmentCount, 0)
  assert.deepEqual(fixture.queries.map(q => q.table), ['evaluations', 'evaluation_reports', 'assignments'])
  assert.deepEqual(fixture.queries[0].steps.at(-1), ['eq', 'assignments.deck_id', 'deck-1'])
  assert.deepEqual(fixture.queries[1].steps.slice(-2), [['eq', 'deck_id', 'deck-1'], ['order', 'created_at', { ascending: false }]])
  assert.deepEqual(fixture.queries[2].steps, [['select', 'assignment_id, status'], ['eq', 'deck_id', 'deck-1']])
  fixture.done()
})
test('drawer starts all reads and retains legacy-before-agent error precedence', async () => {
  const fixture = scriptedDatabase([fail('evaluations', 'Legacy failed'), fail('evaluation_reports', 'Agent failed'), ok('assignments', [])])
  await assert.rejects(createComparisonClient(fixture.db, () => assert.fail()).loadDeckResults('deck-1'), e => e.message === 'Legacy failed')
  assert.equal(fixture.queries.length, 3)
  fixture.done()
})

test('PDF persistence uses one transaction, unique storage path and fire-and-forget extraction', async () => {
  const fixture = scriptedDatabase([], [{}], [{ data: { team_id: 'team-1', deck_id: 'created' } }]), calls = [], cache = new Map(), row = item()
  const client = createComparisonClient(fixture.db, (...args) => { calls.push(args); return new Promise(() => {}) }, () => 1000)
  assert.equal(await client.createPdfSubmission(row, 4, cache, 'group-1'), 'created')
  assert.equal(cache.get('Pitch'), 'team-1')
  assert.deepEqual(fixture.queries, [])
  assert.match(fixture.storageCalls[0][2], /^comparison-groups\/group-1\/pdfs\/1000-4-[0-9a-f-]{36}\.pdf$/)
  assert.equal(fixture.storageCalls[0][3], row.file)
  assert.deepEqual(fixture.rpcCalls, [{ name: 'create_workspace_material', args: { p_command: {
    kind: 'managed', title: 'Pitch', comparison_group_id: 'group-1', file_url: 'https://storage.invalid/pitch-decks/' + fixture.storageCalls[0][2],
    content_type: 'pdf', source_type: 'upload', version_name: 'Initial pitch',
  } } }])
  assert.deepEqual(calls, [['/api/decks/created/extract-text', { method: 'POST' }]])
  fixture.done()
})
test('PDF persistence delegates team resolution to each transaction and retains the returned batch identity', async () => {
  const fixture = scriptedDatabase([], [{}, {}], [{ data: { team_id: 'new-team', deck_id: 'first' } }, { data: { team_id: 'new-team', deck_id: 'second' } }]), cache = new Map()
  const client = createComparisonClient(fixture.db, async () => json({}), () => 2)
  await client.createPdfSubmission(item({ teamName: ' ' }), 0, cache, 'g', ' Fallback ')
  await client.createPdfSubmission(item({ teamName: 'Fallback' }), 1, cache, 'g')
  assert.deepEqual(fixture.queries, [])
  assert.deepEqual(fixture.rpcCalls.map(call => call.args.p_command.title), ['Fallback', 'Fallback'])
  assert.equal(cache.get('Fallback'), 'new-team')
  fixture.done()
})
test('PDF persistence validates names and files before any SDK or HTTP operation', async () => {
  const fixture = scriptedDatabase(), client = createComparisonClient(fixture.db, () => assert.fail())
  await assert.rejects(client.createPdfSubmission(item({ teamName: ' ' }), 0, new Map(), 'g'), /Submission name is required/)
  await assert.rejects(client.createPdfSubmission(item({ file: undefined }), 0, new Map(), 'g'), /PDF file is missing/)
  fixture.done()
})
test('PDF persistence stops after storage/RPC errors; only a confirmed SQL rejection removes its fresh upload', async () => {
  const cases = [
    { rpcs: [], uploads: [{ error: { message: 'Bucket denied' } }], removals: [], error: /Bucket denied/ },
    { rpcs: [{ error: { code: '23514' } }], uploads: [{}], removals: [{}], error: /no changes were saved/ },
    { rpcs: [{ data: null }], uploads: [{}], removals: [], error: /acknowledgement unavailable/ },
    { rpcs: [{ reject: new Error('Lost response') }], uploads: [{}], removals: [], error: /files were retained/ },
  ]
  for (const scenario of cases) {
    const fixture = scriptedDatabase([], scenario.uploads, scenario.rpcs, scenario.removals)
    await assert.rejects(createComparisonClient(fixture.db, () => assert.fail()).createPdfSubmission(item(), 0, new Map(), 'g'), scenario.error)
    assert.deepEqual(fixture.queries, [])
    assert.equal(fixture.storageCalls.filter(call => call[0] === 'remove').length, scenario.removals.length)
    fixture.done()
  }
})
test('CSV download retains group-name filename and create/click/revoke ordering', () => {
  const { downloadComparisonCsv } = loadWebSource('lib/workspace/comparison/download.ts'), events = [], anchor = { href: '', download: '', click() { events.push(['click', this.href, this.download]) } }, blob = new Blob(['bytes'])
  const target = { urls: { createObjectURL(value) { assert.equal(value, blob); events.push('create'); return 'blob:fixture' }, revokeObjectURL(url) { events.push(['revoke', url]) } }, anchor: () => anchor }
  downloadComparisonCsv(blob, 'Group name', 'detailed', target)
  assert.deepEqual(events, ['create', ['click', 'blob:fixture', 'Group name-detailed.csv'], ['revoke', 'blob:fixture']])
  downloadComparisonCsv(blob, '', 'summary', target)
  assert.equal(anchor.download, 'review-group-summary.csv')
})

test('summary CSV preserves header order, quoted escaping, empty rank and zero scores', () => {
  const text = csv.comparisonSummaryCsv(details({ decks: [deck({ team_name: 'Comma, "quote"\nline', rank: 0, average_score: 0 })] }))
  assert.equal(text, 'rank,team_name,deck_id,version,status,evaluations_count,average_score,pass_votes,fail_votes,pass_rate,created_at\n"","Comma, ""quote""\nline","deck-1","before","uploaded","0","0","0","0","0/0","2026-01-01T00:00:00Z"')
})
test('detailed CSV preserves sorted dynamic columns, numeric coercion, defaults and reason membership', () => {
  const text = csv.comparisonDetailedCsv(details(), [legacy({ criterion_scores: { z: '8', a: null, invalid: 'bad' }, metrics_config: [{ id: ' z ' }, { id: 'missing' }], rejection_reasons: [' Reason ', 'Reason'], comments: 'Quote "here"' })])
  const [headers, line] = text.split('\n')
  assert.ok(headers.endsWith('score_a,score_invalid,score_missing,score_z,rejection_reason:Reason,criterion_scores_json'))
  assert.match(line, /"Unknown Team","General"/)
  assert.match(line, /"openai-gpt-oss-120b","6","","Reject","N"/)
  assert.match(line, /"Quote ""here"""/)
  assert.match(line, /"0","","","8","1"/)
})
test('detailed CSV namespaces reasons so dynamic fields cannot overwrite fixed columns', () => {
  const text = csv.comparisonDetailedCsv(details(), [legacy({ criterion_scores: { ' padded ': 5 }, rejection_reasons: ['overall_score', ' Reason '] })])
  const [header, row] = text.split('\n')
  assert.equal(header.split(',').filter(h => h === 'overall_score').length, 1)
  assert.match(row, /"6",""/)
  assert.ok(header.endsWith('score_padded,rejection_reason:overall_score,rejection_reason:Reason,criterion_scores_json'))
  assert.match(row, /"","1",""/)
})

function exportRoute({ summary = details(), rows = [], error = null, denied = false } = {}) {
  const fixture = scriptedDatabase(summary.decks.length ? [{ table: 'evaluations', data: rows, count: rows.length, error }] : [])
  const authCalls = [], summaryCalls = []
  const route = loadWebSource('app/api/comparison-groups/[id]/export/route.ts', {
    '@/lib/server-auth': { superAdminOnly: () => ['super_admin'], requireRole: async (...args) => { authCalls.push(args); return denied ? { response: json({ error: 'Forbidden' }, 403) } : { supabase: fixture.db } } },
    '@/lib/workspace/comparison-groups': { fetchComparisonGroupSummary: async (_db, id) => { summaryCalls.push(id); return summary } },
  })
  return { ...fixture, authCalls, summaryCalls, get: (type, id = 'group-1') => route.GET({ nextUrl: new URL(`https://fixture.invalid/export${type == null ? '' : `?type=${type}`}`) }, { params: Promise.resolve({ id }) }) }
}
test('export route keeps super-admin gate and reads nothing on denied/missing ID', async () => {
  const denied = exportRoute({ denied: true })
  assert.equal((await denied.get('detailed')).status, 403)
  assert.deepEqual(denied.authCalls[0][1], ['super_admin'])
  assert.equal(denied.summaryCalls.length, 0)
  assert.equal(denied.queries.length, 0)
  const missing = exportRoute()
  assert.equal((await missing.get('summary', '')).status, 400)
  assert.equal(missing.summaryCalls.length, 0)
})
test('export route summary defaults, bytes and response headers are unchanged', async () => {
  const fixture = exportRoute(), response = await fixture.get()
  assert.equal(response.status, 200)
  assert.equal(await response.text(), csv.comparisonSummaryCsv(details()))
  assert.equal(response.headers.get('content-type'), 'text/csv; charset=utf-8')
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="comparison-group-group-1-summary.csv"')
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(fixture.queries.length, 0)
})
test('non-summary export types retain detailed legacy-only query and byte contract', async () => {
  const rows = [legacy({ comments: 'Fixture' })], fixture = exportRoute({ rows }), response = await fixture.get('unknown')
  assert.equal(await response.text(), csv.comparisonDetailedCsv(details(), rows))
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename="comparison-group-group-1-detailed.csv"')
  assert.equal(fixture.queries[0].table, 'evaluations')
  assert.deepEqual(fixture.queries[0].steps.slice(-4), [['eq', 'assignments.decks.comparison_group_id', 'group-1'], ['order', 'created_at', { ascending: false }], ['order', 'evaluation_id', { ascending: false }], ['range', 0, 499]])
  assert.match(fixture.queries[0].steps[0][1], /metrics_config, assignments!inner/)
  fixture.done()
})
test('empty detailed export stays empty body; populated group with no legacy rows keeps headers', async () => {
  const fixture = exportRoute({ summary: details({ decks: [] }) }), response = await fixture.get('detailed')
  assert.equal(await response.text(), '')
  fixture.done()
  assert.ok((await (await exportRoute().get('detailed')).text()).startsWith('evaluation_id,created_at,'))
})
test('export query errors stay unavailable instead of successful partial CSV', async () => {
  const response = await exportRoute({ error: { message: 'Query denied' } }).get('detailed')
  assert.equal(response.status, 503)
  assert.match((await response.json()).error, /unavailable or incomplete/)
})

function commands(kind = 'detail', overrides = {}, authorized = true) {
  const calls = [], notices = [], downloads = [], intervals = new Map(), cleared = []
  const client = {
    async loadGroup(id) { calls.push(['loadGroup', id]); return details() },
    async loadJudges() { calls.push(['loadJudges']); return { data: [judge()], error: null } },
    async loadIndex(cohort, receive) { calls.push(['loadIndex', cohort]); receive([judge()]); return [group()] },
    async run(...args) { calls.push(['run', ...args]); return { message: 'Queued' } },
    async createGroup(body) { calls.push(['createGroup', body]); return 'created-group' },
    async createPdfSubmission(...args) { calls.push(['createPdfSubmission', ...args]); return `created-${args[1]}` },
    async loadDeckResults(id) { calls.push(['loadDeckResults', id]); return read.comparisonDeckResults(id, [], [], []) },
    async exportCsv(...args) { calls.push(['exportCsv', ...args]); return new Blob(['CSV']) },
    ...overrides,
  }
  const toast = value => notices.push(['notice', value])
  toast.error = value => notices.push(['error', value])
  toast.success = value => notices.push(['success', value])
  const path = `lib/workspace/comparison/use-comparison-${kind === 'detail' ? 'group' : 'groups'}.ts`
  const props = { groupId: 'group-1', authorized, client, navigate: url => calls.push(['navigate', url]) }
  const hooks = hookCommandFixture(path, kind === 'detail' ? 'useComparisonGroup' : 'useComparisonGroups', props, {
    'sonner': { toast },
    './browser-client': { comparisonClient: client },
    './download': { downloadComparisonCsv: (...args) => downloads.push(args) },
  })
  const originalWindow = globalThis.window
  globalThis.window = { setInterval(callback, ms) { intervals.set(intervals.size + 1, { callback, ms }); return intervals.size }, clearInterval(id) { cleared.push(id); intervals.delete(id) } }
  return { ...hooks, calls, notices, downloads, intervals, cleared, client, props, async finish() { hooks.unmount(); globalThis.window = originalWindow } }
}
test('unauthorized controllers perform no initial I/O', async () => {
  for (const kind of ['detail', 'list']) {
    const fixture = commands(kind, {}, false)
    try { const state = await fixture.settle(); assert.equal(state.loading, true); assert.deepEqual(fixture.calls, []) } finally { await fixture.finish() }
  }
})
test('fixed panel initializes once per group and refresh preserves edited judge selection', async () => {
  const fixture = commands()
  try {
    let state = await fixture.settle()
    assert.deepEqual(state.selectedJudgeIds, ['judge-1'])
    state.toggleJudge('judge-2')
    state = fixture.render()
    assert.equal(state.judgeSelectionChanged, true)
    await state.loadGroup()
    state = await fixture.settle()
    assert.deepEqual(state.selectedJudgeIds, ['judge-1', 'judge-2'])
    state.setSelectedJudgeIds([])
    assert.equal(fixture.render().judgeSelectionChanged, false)
    fixture.client.loadGroup = async () => details({ group: group({ group_id: 'other', judge_assignment_mode: 'all' }) })
    await state.loadGroup()
    assert.deepEqual((await fixture.settle()).selectedJudgeIds, [])
  } finally { await fixture.finish() }
})
test('running group locks all run controls and polling is cleaned on authorization loss', async () => {
  const fixture = commands('detail', { loadGroup: async () => details({ group: group({ status: 'running' }) }) })
  try {
    const state = await fixture.settle()
    assert.equal(state.canRunReady, false)
    assert.equal(state.canRetryFailed, false)
    assert.equal(state.canRerunAll, false)
    assert.equal(fixture.intervals.size, 1)
    assert.equal([...fixture.intervals.values()][0].ms, 3000)
    await fixture.settle({ ...fixture.props, authorized: false })
    assert.equal(fixture.intervals.size, 0)
    assert.equal(fixture.cleared.length, 1)
  } finally { await fixture.finish() }
})
test('drawer cache avoids repeat reads and a successful run invalidates it before reloading', async () => {
  const fixture = commands()
  try {
    let state = await fixture.settle()
    state.openDeckResults(deck())
    await tick()
    state = fixture.render()
    state.openDeckResults(deck())
    assert.equal(fixture.calls.filter(c => c[0] === 'loadDeckResults').length, 1)
    await state.handleRun('all', ['judge-2'])
    state = fixture.render()
    assert.deepEqual(state.resultDetailsByDeck, {})
    assert.equal(state.runningMode, null)
    assert.deepEqual(fixture.calls.filter(c => c[0] === 'run'), [['run', 'group-1', 'all', ['judge-2']]])
    assert.deepEqual(fixture.notices.at(-1), ['success', 'Queued'])
  } finally { await fixture.finish() }
})
test('failed run preserves cached results and always clears the starting state', async () => {
  const fixture = commands('detail', { run: async () => { throw new Error('Run denied') } })
  try {
    let state = await fixture.settle(); state.openDeckResults(deck()); await tick(); state = fixture.render()
    await state.handleRun('failed')
    const next = fixture.render()
    assert.equal(next.runningMode, null)
    assert.ok(next.resultDetailsByDeck['deck-1'])
    assert.deepEqual(fixture.notices.at(-1), ['error', 'Run denied'])
    assert.equal(fixture.calls.filter(c => c[0] === 'loadGroup').length, 1)
  } finally { await fixture.finish() }
})
test('add-PDF batch retains sequential partial success, named-failure retry and missing-name failures', async () => {
  const fixture = commands('detail', { createPdfSubmission: async (...args) => { fixture.calls.push(['upload', ...args]); if (args[1] === 0) throw new Error('Storage denied'); return `created-${args[1]}` } })
  try {
    let state = await fixture.settle()
    state.handleFiles([new File(['pdf'], 'Fail.pdf'), new File(['pdf'], 'Pass.pdf'), new File(['pdf'], '.pdf', { type: 'application/pdf' })])
    state = fixture.render()
    await state.handleUploadExtraDecks()
    state = fixture.render()
    assert.deepEqual(state.uploadQueue.map(i => i.status), ['failed', 'success', 'failed'])
    assert.equal(state.uploadQueue[2].error, 'Submission name is required')
    assert.equal(state.uploadingDecks, false)
    assert.deepEqual(fixture.calls.filter(c => c[0] === 'upload').map(c => c[2]), [0, 1])
    assert.deepEqual(fixture.notices.at(-1), ['success', 'Added 1 PDF to this group'])
    // Successful rows still count as ready, allowing failed named rows to retry.
    await state.handleUploadExtraDecks()
    assert.equal(fixture.calls.filter(c => c[0] === 'upload').length, 3)
    assert.equal(fixture.calls.filter(c => c[0] === 'upload').at(-1)[2], 0)
  } finally { await fixture.finish() }
})
test('create batch serializes provider/mode, continues after failure, resets and navigates after partial success', async () => {
  const fixture = commands('list', { createPdfSubmission: async (...args) => { fixture.calls.push(['upload', ...args]); if (args[1] === 0) throw new Error('Storage denied'); return 'created' } })
  try {
    let state = await fixture.settle()
    state.setGroupName(' Finalists '); state.setJudgeAssignmentMode('all'); state.setShowCreateModal(true)
    state.handleFiles([new File(['pdf'], 'Fail.pdf'), new File(['pdf'], 'Pass.pdf')])
    state = fixture.render()
    await state.handleCreateGroup()
    state = fixture.render()
    assert.deepEqual(fixture.calls.find(c => c[0] === 'createGroup')[1], { name: 'Finalists', track: 'Others', llm_provider: 'openai-gpt-oss-120b', judge_assignment_mode: 'all' })
    assert.deepEqual(fixture.calls.filter(c => c[0] === 'upload').map(c => c[2]), [0, 1])
    assert.equal(state.showCreateModal, false)
    assert.equal(state.groupName, '')
    assert.equal(state.judgeAssignmentMode, 'fixed')
    assert.deepEqual(state.queue, [])
    assert.deepEqual(fixture.calls.at(-1), ['navigate', '/admin/comparison-groups/created-group'])
  } finally { await fixture.finish() }
})
test('zero-success creation keeps draft/failed queue and still refreshes/navigates to the created group', async () => {
  const fixture = commands('list', { createPdfSubmission: async () => { throw new Error('Storage denied') } })
  try {
    let state = await fixture.settle(); state.setGroupName('Draft'); state.toggleJudge('judge-1'); state.setShowCreateModal(true); state.handleFiles([new File(['pdf'], 'Fail.pdf')])
    state = fixture.render(); await state.handleCreateGroup(); state = fixture.render()
    assert.equal(state.groupName, 'Draft')
    assert.equal(state.showCreateModal, true)
    assert.equal(state.queue[0].status, 'failed')
    assert.equal(state.creating, false)
    assert.deepEqual(fixture.notices.at(-1), ['error', 'Group created, but no PDFs were added'])
    assert.deepEqual(fixture.calls.at(-1), ['navigate', '/admin/comparison-groups/created-group'])
  } finally { await fixture.finish() }
})
test('create gate and queue edits retain validation, failed-only readiness and fingerprint notifications', async () => {
  const fixture = commands('list')
  try {
    let state = await fixture.settle(); await state.handleCreateGroup()
    assert.deepEqual(fixture.notices.at(-1), ['error', 'Group name is required'])
    state.setGroupName('Group'); state = fixture.render(); await state.handleCreateGroup()
    assert.deepEqual(fixture.notices.at(-1), ['error', 'Select at least one judge for a fixed panel'])
    state.toggleJudge('judge-1'); const file = new File(['pdf'], 'Pitch.pdf', { lastModified: 10 }); state.handleFiles([file]); state = fixture.render(); state.handleFiles([file])
    assert.deepEqual(fixture.notices.at(-1), ['error', 'These PDFs are already in the queue'])
    state.updateQueueItem(state.queue[0].id, { status: 'failed' }); state = fixture.render()
    assert.equal(state.createDisabled, true)
    await state.handleCreateGroup()
    assert.deepEqual(fixture.notices.at(-1), ['error', 'Add at least one PDF with a submission name'])
    state.fileInputRef.current = { value: 'selected' }; state.clearQueue()
    assert.equal(state.fileInputRef.current.value, '')
    assert.deepEqual(fixture.render().queue, [])
  } finally { await fixture.finish() }
})
test('export controller closes only on success and uses the current group name', async () => {
  const fixture = commands()
  try {
    let state = await fixture.settle(); state.setShowExportPanel(true); state = fixture.render(); await state.handleExport('summary'); state = fixture.render()
    assert.equal(state.showExportPanel, false)
    assert.equal(state.exportingType, null)
    assert.deepEqual(fixture.downloads[0].slice(1), ['Review group', 'summary'])
  } finally { await fixture.finish() }
})

test('failed group refresh keeps the previous payload and ends the loading state', async t => {
  t.mock.method(console, 'error', () => {})
  const fixture = commands()
  try {
    let state = await fixture.settle()
    const previous = state.payload
    fixture.client.loadGroup = async () => { throw new Error('Unavailable') }
    await state.loadGroup(true)
    state = fixture.render()
    assert.equal(state.payload, previous)
    assert.equal(state.loading, false)
    assert.deepEqual(fixture.notices.at(-1), ['error', 'Failed to load review group'])
    assert.equal(console.error.mock.callCount(), 1)
  } finally { await fixture.finish() }
})
test('failed drawer read clears its spinner without caching an empty successful result', async t => {
  t.mock.method(console, 'error', () => {})
  let attempts = 0
  const fixture = commands('detail', { loadDeckResults: async () => { attempts++; throw new Error('Query denied') } })
  try {
    let state = await fixture.settle(); state.openDeckResults(deck()); await tick(); state = fixture.render()
    assert.equal(state.loadingResultDeckId, null)
    assert.deepEqual(state.resultDetailsByDeck, {})
    assert.equal(state.resultDeck.deck_id, 'deck-1')
    state.openDeckResults(deck()); await tick()
    assert.equal(attempts, 2)
    assert.deepEqual(fixture.notices.at(-1), ['error', 'Failed to load deck results'])
  } finally { await fixture.finish() }
})
test('failed export leaves its modal open, clears progress, and performs no download', async t => {
  t.mock.method(console, 'error', () => {})
  const fixture = commands('detail', { exportCsv: async () => { throw new Error('Export denied') } })
  try {
    let state = await fixture.settle(); state.setShowExportPanel(true); state = fixture.render(); await state.handleExport('detailed'); state = fixture.render()
    assert.equal(state.showExportPanel, true)
    assert.equal(state.exportingType, null)
    assert.deepEqual(fixture.downloads, [])
    assert.deepEqual(fixture.notices.at(-1), ['error', 'Export failed'])
  } finally { await fixture.finish() }
})
test('failed group creation preserves the draft and does not upload or navigate', async t => {
  t.mock.method(console, 'error', () => {})
  const fixture = commands('list', { createGroup: async () => { throw new Error('Group denied') } })
  try {
    let state = await fixture.settle(); state.setGroupName('Draft'); state.toggleJudge('judge-1'); state.setShowCreateModal(true); state.handleFiles([new File(['pdf'], 'Pitch.pdf')])
    state = fixture.render(); await state.handleCreateGroup(); state = fixture.render()
    assert.equal(state.groupName, 'Draft')
    assert.equal(state.showCreateModal, true)
    assert.equal(state.creating, false)
    assert.equal(state.queue[0].status, 'pending')
    assert.ok(!fixture.calls.some(c => ['createPdfSubmission', 'navigate'].includes(c[0])))
    assert.deepEqual(fixture.notices.at(-1), ['error', 'Group denied'])
  } finally { await fixture.finish() }
})
test('create uploads only named pending/failed rows, keeps original indexes, and shares one batch cache', async () => {
  const fixture = commands('list')
  try {
    let state = await fixture.settle(); state.setGroupName('Group'); state.toggleJudge('judge-1')
    state.handleFiles(['Pending', 'Retry', 'Success', 'Processing'].map(name => new File(['pdf'], `${name}.pdf`)))
    state = fixture.render()
    state.updateQueueItem(state.queue[1].id, { status: 'failed' })
    state.updateQueueItem(state.queue[2].id, { status: 'success' })
    state.updateQueueItem(state.queue[3].id, { status: 'processing' })
    state = fixture.render(); await state.handleCreateGroup()
    const uploads = fixture.calls.filter(c => c[0] === 'createPdfSubmission')
    assert.deepEqual(uploads.map(c => c[2]), [0, 1])
    assert.equal(uploads[0][3], uploads[1][3])
    assert.deepEqual(fixture.calls.find(c => c[0] === 'createGroup')[1].judge_ids, ['judge-1'])
  } finally { await fixture.finish() }
})
test('poll callback refreshes the group and completion removes its timer', async () => {
  let loads = 0
  const fixture = commands('detail', { loadGroup: async () => { loads++; return details({ group: group({ status: loads === 1 ? 'running' : 'completed' }) }) } })
  try {
    await fixture.settle()
    const interval = [...fixture.intervals.values()][0]
    interval.callback()
    await tick()
    const state = await fixture.settle()
    assert.equal(loads, 2)
    assert.equal(state.payload.group.status, 'completed')
    assert.equal(fixture.intervals.size, 0)
    assert.equal(state.canRunReady, true)
  } finally { await fixture.finish() }
})

function findElement(tree, predicate) {
  if (!tree || typeof tree !== 'object') return null
  if (Array.isArray(tree)) { for (const child of tree) { const result = findElement(child, predicate); if (result) return result } return null }
  return predicate(tree) ? tree : findElement(tree.props?.children, predicate)
}
test('drawer selection retains a valid reviewer across refresh and falls back when it disappears', async () => {
  const first = read.mapLegacyEvaluation(legacy()), second = read.mapAgentReviewer(reviewer())
  const props = { deck: deck(), details: { deckId: 'deck-1', evaluations: [first, second], assignmentCount: 2, failedCount: 0 }, loading: false, onClose() {}, onPreview() {} }
  const fixture = hookCommandFixture('components/admin/comparison/deck-results-drawer.tsx', 'DeckResultsDrawer', props)
  const selected = tree => findElement(tree, e => e.type?.name === 'EvaluationReportWorkspace')?.props.evaluation
  let tree = await fixture.settle()
  assert.equal(selected(tree).id, first.id)
  const selector = findElement(tree, e => e.props['aria-pressed'] !== undefined && e.props.children?.[0] === second.judgeName)
  assert.equal(selector.props['aria-pressed'], false)
  selector.props.onClick()
  tree = await fixture.settle()
  assert.equal(selected(tree).id, second.id)
  tree = await fixture.settle({ ...props, details: { ...props.details, evaluations: [{ ...first }, { ...second, overallScore: 0 }] } })
  assert.equal(selected(tree).overallScore, 0)
  tree = await fixture.settle({ ...props, details: { ...props.details, evaluations: [first] } })
  assert.equal(selected(tree).id, first.id)
  tree = await fixture.settle({ ...props, details: { ...props.details, evaluations: [] } })
  assert.equal(selected(tree), undefined)
  fixture.unmount()
})

const render = (file, name, props, overrides = {}) => renderToStaticMarkup(React.createElement(loadWebSource(`components/admin/comparison/${file}.tsx`, overrides)[name], props))
test('actual React views preserve empty/loading results, legacy feedback and zero-score rendering', () => {
  const props = { deck: deck(), loading: false, onClose() {}, onPreview() {} }
  assert.match(render('deck-results-drawer', 'DeckResultsDrawer', props), /Reviewer results unavailable/)
  assert.doesNotMatch(render('deck-results-drawer', 'DeckResultsDrawer', props), /No reviewer results yet/)
  assert.match(render('deck-results-drawer', 'DeckResultsDrawer', { ...props, details: { deckId: 'deck-1', evaluations: [], assignmentCount: 0, failedCount: 0 } }), /No reviewer results yet/)
  assert.match(render('deck-results-drawer', 'DeckResultsDrawer', { ...props, loading: true }), /Loading results/)
  const evaluations = read.comparisonDeckResults('deck-1', [], [legacy({ overall_score: 0, feedback_pros: 'Legacy proof', criterion_scores: { proof: 0 } })], [])
  const markup = render('deck-results-drawer', 'DeckResultsDrawer', { ...props, details: evaluations })
  assert.match(markup, /Legacy proof/)
  assert.match(markup, /0\.0/)
  assert.match(markup, /proof/)
  assert.match(markup, /\/admin\/decks\/deck-1\/results/)
})
test('actual React PDF preview retains missing-URL and embedded download/open contracts', () => {
  assert.match(render('pdf-preview-modal', 'PdfPreviewModal', { deck: deck(), onClose() {} }), /No PDF is attached/)
  const markup = render('pdf-preview-modal', 'PdfPreviewModal', { deck: deck({ file_url: 'https://fixture.invalid/pitch.pdf' }), onClose() {} })
  assert.match(markup, /view=FitH/)
  assert.match(markup, /download="First pitch.pdf"/)
  assert.match(markup, /rel="noreferrer"/)
})
test('actual React panel summary and modal keep fixed/all/flexible controls distinct', () => {
  for (const [mode, text] of [['fixed', 'Judge panel'], ['all', 'All judges mode'], ['flexible', 'Auto assigned judges']]) {
    assert.match(render('panel-summary', 'PanelSummary', { payload: details({ group: group({ judge_assignment_mode: mode }) }), availableJudges: [judge()], onManage() {} }), new RegExp(text))
  }
  const markup = render('judge-panel-modal', 'JudgePanelModal', { currentJudges: [], availableJudges: [judge()], selectedJudgeIds: [], judgeSelectionChanged: false, running: false, runLocked: false, onToggleJudge() {}, onSelectAll() {}, onReset() {}, onClear() {}, onApply() {}, onClose() {} })
  assert.match(markup, /disabled=""/)
  assert.match(markup, /Apply panel and re-evaluate/)
})
test('routes retain role gates; presentation has no HTTP/SDK access; client has no server/job runtime imports', () => {
  for (const route of ['page.tsx', '[id]/page.tsx']) {
    const text = readFileSync(new URL(`../src/app/admin/comparison-groups/${route}`, import.meta.url), 'utf8')
    assert.match(text, /useRequireRole\(\['super_admin'\]\)/)
    assert.doesNotMatch(text, /authFetch|supabase|useState/)
  }
  const root = new URL('../src/components/admin/comparison/', import.meta.url)
  for (const name of readdirSync(root)) assert.doesNotMatch(readFileSync(new URL(name, root), 'utf8'), /authFetch|\bsupabase\b|\.from\(|\bfetch\(/)
  const client = readFileSync(new URL('../src/lib/workspace/comparison/client.ts', import.meta.url), 'utf8')
  assert.doesNotMatch(client, /from ['"](?:react|sonner|@\/components|@\/lib\/server-auth|@\/lib\/evaluation-agent|@\/lib\/workspace\/comparison-groups)/)
})

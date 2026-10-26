import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { scriptedDatabase } from './test-support/scripted-database.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// Saved-record fixtures only. No database, provider, scraper or browser session.
const { groupCategoryRankings, latestRankingReports } = loadWebSource('lib/workspace/comparison/ranking-read.ts')
const { fetchComparisonGroupSummary } = loadWebSource('lib/workspace/comparison/summary-client.ts')
const componentPath = 'components/admin/comparison/category-ranking.tsx'
const contract = 'judge-owned-pitch-report-v5'
const date = '2026-10-22T10:00:00Z'
const job = (patch = {}) => ({ status: 'completed', model_snapshot: { report_contract_version: contract, aggregation: 'none', reviewer: 'saved-model', reviewer_provider: 'openai-direct-pdf-lab' }, rubric_snapshot: { metrics: [{ id: 'readiness', name: 'Readiness' }, { id: 'traction', name: 'Traction' }] }, prompt_snapshot: 'Saved instructions', evaluation_profile_snapshot: {}, evaluation_depth: 'fast', user_notes: null, ...patch })
const report = (id, patch = {}) => ({ report_id: `r-${id}`, job_id: `j-${id}`, deck_id: id, created_at: date, evaluation_jobs: job(), ...patch })
const deck = (id, patch = {}) => ({ deck_id: id, team_id: `team-${id}`, teams: { team_name: `Pitch ${id}` }, content_type: 'pdf', status: 'completed', version: 'before', created_at: date, ...patch })
const cell = (id, score = 8, patch = {}) => ({ reviewer_rubric_evaluation_id: `cell-${id}`, report_id: `r-${id}`, job_id: `j-${id}`, judge_id: 'J101', judge_snapshot: { judge_id: 'J101', name: 'Judge One', expertise: 'Technology', current_workload: 0 }, rubric_id: 'readiness', rubric_name: 'Readiness', overall_score: score, error: null, ...patch })
const rank = (cells = [cell('a'), cell('b')], reports = [report('a'), report('b')], decks = [deck('a'), deck('b')]) => groupCategoryRankings(decks, reports, cells)

test('rank descending on saved category scores with shared competition ranks and deterministic tie ordering', () => {
  const ids = ['d', 'c', 'b', 'a'], cells = ids.map((id, i) => cell(id, [6, 7, 9, 9][i]))
  const original = structuredClone(cells)
  const [pool] = rank(cells, ids.map(id => report(id)), ids.map(id => deck(id)))
  assert.deepEqual(pool.rows.map(row => [row.deck_id, row.score, row.rank, row.tied]), [['a', 9, 1, true], ['b', 9, 1, true], ['c', 7, 3, false], ['d', 6, 4, false]])
  assert.deepEqual(cells, original)
  assert.equal(pool.model, 'saved-model')
  assert.equal(pool.depth, 'fast')
})

test('rank uses the v5 category scale even when provider metadata describes legacy 100-point outputs', () => {
  const [pool] = rank([cell('a', 1), cell('b', 10)])
  assert.deepEqual(pool.rows.map(row => row.score), [10, 1])
  assert.ok(!JSON.stringify(pool).includes('prompt_snapshot'))
})

for (const score of [null, undefined, 0, -1, 11, 80, '8', NaN, Infinity, 8.01, 8.000000000000002]) {
  test(`invalid or missing category score is excluded instead of coerced: ${String(score)}`, () => {
    assert.deepEqual(rank([cell('a'), cell('b', score, { overall_score: score })]), [])
  })
}

test('single eligible submission never becomes rank one; all tied scores remain rank one', () => {
  assert.deepEqual(rank([cell('a')]), [])
  assert.deepEqual(rank()[0].rows.map(row => [row.rank, row.tied]), [[1, true], [1, true]])
})

test('different categories and judges have separate rankings; singleton pools are withheld', () => {
  const cells = [cell('a'), cell('b'), ...['a', 'b'].map(id => cell(id, 7, { rubric_id: 'traction', rubric_name: 'Traction', reviewer_rubric_evaluation_id: `traction-${id}` })), cell('a', 9, { judge_id: 'J102', judge_snapshot: { name: 'Another judge' } })]
  const pools = rank(cells)
  assert.equal(pools.length, 2)
  assert.deepEqual(pools.map(pool => pool.category), ['Readiness', 'Traction'])
  assert.ok(pools.every(pool => pool.judge === 'Judge One'))
})

test('model, rubric, instructions, profile, notes and depth changes never enter the same ranking', () => {
  const changes = [
    { model_snapshot: { ...job().model_snapshot, reviewer: 'different-model' } },
    { rubric_snapshot: { metrics: [{ id: 'readiness', name: 'Different criterion', weight: 99 }] } },
    { prompt_snapshot: 'Different instructions' }, { evaluation_profile_snapshot: { version: 2 } },
    { user_notes: 'Different input' }, { evaluation_depth: 'detailed' },
  ]
  for (const change of changes) assert.deepEqual(rank(undefined, [report('a'), report('b', { evaluation_jobs: job(change) })]), [], JSON.stringify(change))
  assert.deepEqual(rank([cell('a'), cell('b', 8, { judge_snapshot: { ...cell('a').judge_snapshot, expertise: 'Health' } })]), [])
})

test('operational judge workload and JSON key order do not split comparable saved reports', () => {
  const cells = [cell('a'), cell('b', 8, { judge_snapshot: { current_workload: 103, expertise: 'Technology', name: 'Judge One', judge_id: 'J101', status: 'archived' } })]
  const j = job(), reordered = { ...j, model_snapshot: Object.fromEntries(Object.entries(j.model_snapshot).reverse()) }
  const reports = [report('a'), report('b', { evaluation_jobs: [reordered] })]
  assert.equal(rank(cells, reports).length, 1)
  assert.equal(rank(cells, reports)[0].id, rank()[0].id)
})

test('latest report wins deterministically; a newer unsupported or incomplete report blocks stale score fallback', () => {
  for (const evaluation_jobs of [job(), job({ model_snapshot: { report_contract_version: 'legacy-panel-report' } })]) {
    const latest = report('b', { report_id: 'new', created_at: '2026-10-23T10:00:00Z', evaluation_jobs })
    assert.deepEqual(rank(undefined, [report('b'), report('a'), latest]), [])
  }
  const reports = [report('a'), report('a', { report_id: 'z-report' })]
  assert.deepEqual(latestRankingReports(reports).map(row => row.report_id), ['z-report'])
  assert.deepEqual(latestRankingReports([report('a'), report('a', { created_at: 'invalid' })]), [])
})

test('partial jobs can contribute successful categories but error cells, stale jobs and duplicate cells cannot rank', () => {
  assert.equal(rank(undefined, [report('a'), report('b', { evaluation_jobs: job({ status: 'partial' }) })]).length, 1)
  for (const change of [{ error: 'Source incomplete' }, { job_id: 'unrelated-job' }, { judge_snapshot: {} }, { judge_snapshot: { name: 'Judge One' } }, { judge_id: 'mismatched-judge' }, { judge_id: null }, { rubric_id: 'unknown' }]) {
    assert.deepEqual(rank([cell('a'), cell('b', 8, change)]), [])
  }
  assert.deepEqual(rank([cell('a'), cell('b'), cell('b', 9, { reviewer_rubric_evaluation_id: 'duplicate' })]), [])
})

for (const version of ['v6', 'v7']) {
  test(`${version} reports rank, but never in the same pool as earlier contracts`, () => {
    const current = job({ model_snapshot: { ...job().model_snapshot, report_contract_version: `judge-owned-pitch-report-${version}` } })
    const [pool] = rank([cell('a', 7), cell('b', 9)], [report('a', { evaluation_jobs: current }), report('b', { evaluation_jobs: current })])
    assert.deepEqual(pool.rows.map(row => [row.deck_id, row.rank]), [['b', 1], ['a', 2]])
    for (const earlier of version === 'v7' ? ['v5', 'v6'] : ['v5']) {
      const previous = job({ model_snapshot: { ...job().model_snapshot, report_contract_version: `judge-owned-pitch-report-${earlier}` } })
      assert.deepEqual(rank([cell('a'), cell('b')], [report('a', { evaluation_jobs: previous }), report('b', { evaluation_jobs: current })]), [])
    }
  })
}

test('missing provenance and unknown contracts withhold a ranking rather than guess settings or scale', () => {
  for (const change of [{ prompt_snapshot: null }, { evaluation_profile_snapshot: null }, { evaluation_depth: null }, { rubric_snapshot: {} }, { status: 'running' }, { model_snapshot: { ...job().model_snapshot, reviewer: null } }, { model_snapshot: { ...job().model_snapshot, report_contract_version: 'judge-owned-pitch-report-v8' } }]) {
    assert.deepEqual(rank(undefined, [report('a'), report('b', { evaluation_jobs: job(change) })]), [])
    assert.deepEqual(rank(undefined, [report('a', { evaluation_jobs: job(change) }), report('b', { evaluation_jobs: job(change) })]), [])
  }
})

test('only completed PDFs present in the authorized group enter a ranking', () => {
  for (const change of [{ content_type: 'video' }, { content_type: 'image' }, { content_type: null }, { status: 'evaluating' }, { status: 'failed' }]) {
    assert.deepEqual(rank(undefined, undefined, [deck('a'), deck('b', change)]), [])
  }
  assert.deepEqual(rank(undefined, undefined, [deck('a')]), [])
})

function summarySteps(categoryStep = { data: [cell('a'), cell('b')], count: 2 }) {
  return [
    { table: 'comparison_groups', data: { group_id: 'group', name: 'Group' } },
    { table: 'comparison_group_judges', data: [], count: 0 },
    { table: 'decks', data: [deck('a'), deck('b')], count: 2 },
    { table: 'evaluation_reports', data: [report('a'), report('b')], count: 2 },
    { table: 'evaluations', data: [], count: 0 },
    { table: 'video_analyses', data: [], count: 0 },
    { table: 'reviewer_rubric_evaluations', ...categoryStep },
  ]
}

test('ranking reads a bounded group-scoped category source without to-many embeds or leaking saved instructions', async () => {
  const f = scriptedDatabase(summarySteps())
  const result = await fetchComparisonGroupSummary(f.db, 'group', { includeCategoryRankings: true })
  assert.equal(result.category_rankings.length, 1)
  const query = f.queries.at(-1)
  assert.ok(query.steps.some(step => step[0] === 'eq' && step[1] === 'evaluation_reports.decks.comparison_group_id' && step[2] === 'group'))
  assert.ok(query.steps.some(step => step[0] === 'range' && step[1] === 0 && step[2] === 499))
  assert.ok(query.steps.some(step => step[0] === 'select' && step[2].count === 'exact'))
  assert.ok(!JSON.stringify(result).includes('Saved instructions'))
  assert.ok(!JSON.stringify(result).includes('model_snapshot'))
  f.done()
})

for (const badSource of [{ data: null, error: { message: 'Unavailable' } }, { data: [], count: null }, { data: [cell('a')], count: 2 }]) {
  test('failed or incomplete category read rejects the result instead of publishing a partial rank: ' + JSON.stringify(badSource), async () => {
    const f = scriptedDatabase(summarySteps(badSource))
    await assert.rejects(fetchComparisonGroupSummary(f.db, 'group', { includeCategoryRankings: true }))
    f.done()
  })
}

test('ordinary summary and export reads do not load ranking inputs', async () => {
  const f = scriptedDatabase(summarySteps().slice(0, -1))
  const result = await fetchComparisonGroupSummary(f.db, 'group')
  assert.equal(result.category_rankings, undefined)
  assert.ok(!JSON.stringify(f.queries).includes('prompt_snapshot'))
  f.done()
})

test('ranking category reads page beyond 1,000 rows without silently dropping the qualifying rows', async () => {
  const f = scriptedDatabase(summarySteps().slice(0, -1)), windows = []
  const rows = [...Array.from({ length: 1199 }, (_, i) => cell(`historical-${i}`)), cell('a'), cell('b')]
  let start = 0, end = 499
  const query = { select() { return this }, eq() { return this }, order() { return this }, range(from, to) { start = from; end = to; windows.push([from, to]); return this }, then(resolve, reject) { return Promise.resolve({ data: rows.slice(start, end + 1), count: rows.length, error: null }).then(resolve, reject) } }
  const db = { from(table) { return table === 'reviewer_rubric_evaluations' ? query : f.db.from(table) } }
  const result = await fetchComparisonGroupSummary(db, 'group', { includeCategoryRankings: true })
  assert.equal(result.category_rankings[0].rows.length, 2)
  assert.deepEqual(windows, [[0, 499], [500, 999], [1000, 1499]])
  f.done()
})

const { CategoryRanking } = loadWebSource(componentPath)
test('ranking table explains scope, scale, ties and coverage; empty state never invents rank one', () => {
  const html = renderToStaticMarkup(React.createElement(CategoryRanking, { rankings: rank(), totalPdfs: 5, onResults() {} }))
  for (const text of ['Category ranking', '2 of 5 PDFs', 'Score / 10', '1 (tied)', 'Pitch a', 'global startup standing']) assert.ok(html.includes(text), text)
  assert.ok(html.includes('aria-label="View results for Pitch a"'))
  const empty = renderToStaticMarkup(React.createElement(CategoryRanking, { rankings: [], totalPdfs: 1, onResults() {} }))
  assert.ok(empty.includes('at least two completed PDFs'))
  assert.ok(!empty.includes('<table'))
})

function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!React.isValidElement(value)) return []
  return [value, ...nodes(value.props.children)]
}
test('ranking selection opens the matching submission and recovers when refreshed settings disappear', () => {
  const first = rank()[0], second = { ...first, id: 'other', category: 'Other category', rows: first.rows.map(row => ({ ...row, deck_id: `other-${row.deck_id}` })) }
  const opened = [], props = { rankings: [first, second], totalPdfs: 4, onResults: id => opened.push(id) }
  const f = hookCommandFixture(componentPath, 'CategoryRanking', props)
  let tree = f.render()
  const field = nodes(tree).find(node => node.props.label === 'Rank by')
  field.props.children({}).props.onChange({ currentTarget: { value: second.id } })
  tree = f.render()
  nodes(tree).find(node => node.props['aria-label'] === 'View results for Pitch a').props.onClick()
  assert.deepEqual(opened, ['other-a'])
  tree = f.render({ ...props, rankings: [first] })
  assert.equal(nodes(tree).find(node => node.props.label === 'Rank by').props.children({}).props.value, first.id)
  f.unmount()
})

test('group endpoint keeps the super-admin check before reading ranking inputs', async () => {
  let read = false
  const { GET } = loadWebSource('app/api/comparison-groups/[id]/route.ts', {
    '@/lib/server-auth': { requireRole: async () => ({ response: new Response('Denied', { status: 403 }) }), superAdminOnly: () => ['super_admin'] },
    '@/lib/workspace/comparison-groups': { fetchComparisonGroupSummary: async () => { read = true } },
  })
  assert.equal((await GET({}, { params: Promise.resolve({ id: 'group' }) })).status, 403)
  assert.equal(read, false)
})

test('authorized group detail explicitly requests ranking; export/default summaries remain unchanged', async () => {
  const calls = [], db = {}
  const { GET } = loadWebSource('app/api/comparison-groups/[id]/route.ts', {
    '@/lib/server-auth': { requireRole: async () => ({ supabase: db }), superAdminOnly: () => ['super_admin'] },
    '@/lib/workspace/comparison-groups': { fetchComparisonGroupSummary: async (...args) => { calls.push(args); return { category_rankings: rank() } } },
  })
  const response = await GET({}, { params: Promise.resolve({ id: 'group' }) })
  assert.equal(response.status, 200)
  assert.equal((await response.json()).category_rankings.length, 1)
  assert.deepEqual(calls, [[db, 'group', { includeCategoryRankings: true }]])
})

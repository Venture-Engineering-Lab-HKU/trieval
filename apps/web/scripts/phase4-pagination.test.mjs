import assert from 'node:assert/strict'
import test from 'node:test'
import { loadWebSource } from './test-support/load-web-source.mjs'

const { readAnalyticsPages } = loadWebSource('lib/workspace/analytics/read-pages.ts')
const valid = row => row && typeof row.id === 'string'
const page = (start, length) => Array.from({ length }, (_, i) => ({ id: String(start + i) }))
test('complete rows are read beyond a typical SDK row cap using finite 500-row pages', async () => {
  const calls = [], rows = page(0, 1201)
  const result = await readAnalyticsPages(async (from, to) => { calls.push([from, to]); return { data: rows.slice(from, to + 1), count: rows.length, error: null } }, valid, 'id')
  assert.deepEqual(result, rows); assert.deepEqual(calls, [[0, 499], [500, 999], [1000, 1499]])
})
for (const data of [null, []]) test('an exact successful empty read remains genuinely empty: ' + data, async () => {
  assert.deepEqual(await readAnalyticsPages(async () => ({ data, count: 0, error: null }), valid, 'id'), [])
})
for (const count of [null, -1, 1.5, Infinity, '5', 10_001]) test('unknown/invalid/oversized totals are unavailable, not silently truncated: ' + count, async () => {
  await assert.rejects(readAnalyticsPages(async () => ({ data: [], count, error: null }), valid, 'id'))
})
test('a successful but row-capped short page is rejected when exact totals require more rows', async () => {
  await assert.rejects(readAnalyticsPages(async () => ({ data: page(0, 100), count: 1201, error: null }), valid, 'id'), /truncated/)
})
test('changing counts across pages require a fresh read', async () => {
  await assert.rejects(readAnalyticsPages(async from => ({ data: page(from, from ? 1 : 500), count: from ? 502 : 501, error: null }), valid, 'id'), /changed while reading/)
})
test('duplicate rows across pages are rejected rather than counted twice or silently deduplicated', async () => {
  await assert.rejects(readAnalyticsPages(async from => ({ data: from ? [{ id: '499' }] : page(0, 500), count: 501, error: null }), valid, 'id'), /overlap/)
})
test('data/count disagreement is unavailable even when all returned rows validate', async () => {
  await assert.rejects(readAnalyticsPages(async () => ({ data: page(0, 2), count: 1, error: null }), valid, 'id'), /count does not match/)
})
test('later-page errors discard the entire partial snapshot', async () => {
  await assert.rejects(readAnalyticsPages(async from => ({ data: from ? [] : page(0, 500), count: 501, error: from ? { message: 'Denied' } : null }), valid, 'id'))
})
test('prototype-shaped source keys cannot corrupt platform aggregation dictionaries', () => {
  const model = loadWebSource('lib/workspace/analytics/platform-analytics-model.ts')
  const result = model.projectPlatformAnalytics({ totalDecks: 1, totalJobs: 1, totalReports: 1,
    reports: [{ score_max: 10, report_id: 'r', deck_id: 'd', average_score: 5, pass_rate: 1, decision: '__proto__', created_at: '2026-10-10' }],
    reviewerEvals: [{ score_max: 10, reviewer_evaluation_id: 'v', judge_id: '__proto__', overall_score: 5, criterion_scores: JSON.parse('{"__proto__":5,"constructor":6}') }],
    jobs: [{ job_id: 'j', mode: '__proto__', status: 'constructor' }],
  })
  assert.equal(result.judgeUtilization[0].evaluations, 1); assert.equal(result.criteriaPerformance.length, 2); assert.equal(result.decisionBreakdown[0].count, 1)
  assert.equal(result.jobModes[0].count, 1); assert.equal(result.jobStatuses[0].count, 1)
})

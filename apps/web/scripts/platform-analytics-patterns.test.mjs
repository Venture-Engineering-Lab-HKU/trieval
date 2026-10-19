import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { compile } from 'tailwindcss'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

// No live database, authorization, browser or providers. Query builders are
// inspectable SDK doubles; hooks use the explicit command scheduler, not React
// concurrency. Separate tsc and actual React SSR/Tailwind gates remain required.
const noop = () => {}, mounted = []
const tick = () => new Promise(resolve => setImmediate(resolve))
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
const report = (id = 'r1', patch = {}) => ({ score_max: 10, evaluation_jobs: { model_snapshot: { score_max: 10 } }, report_id: id, deck_id: 'deck-' + id, average_score: 7.125, pass_rate: 0.5, decision: 'recommended', created_at: '2026-10-01T12:00:00Z', teams: { team_name: 'Pitch ' + id }, ...patch })
const reviewer = (id = 'v1', patch = {}) => ({ score_max: 10, evaluation_jobs: { model_snapshot: { score_max: 10 } }, reviewer_evaluation_id: id, judge_id: 'judge-' + id, custom_judge_id: null, overall_score: 6.25, criterion_scores: { market_fit: 7, feasibility: '5.25' }, judge_snapshot: { name: 'Judge ' + id }, created_at: '2026-10-01T12:00:00Z', ...patch })
const job = (id = 'j1', patch = {}) => ({ job_id: id, mode: 'standard', status: 'completed', created_at: '2026-10-01T12:00:00Z', ...patch })
const team = (id = 'c1', patch = {}) => ({ cohort_id: id, name: 'Team ' + id, ...patch })
const model = loadWebSource('lib/workspace/analytics/platform-analytics-model.ts')
const input = (patch = {}) => ({ totalDecks: 11, totalJobs: 12, totalReports: 13, reports: [report()], reviewerEvals: [reviewer()], jobs: [job()], ...patch })
const data = (patch = {}) => model.projectPlatformAnalytics(input(patch))
const ready = value => ({ state: 'ready', data: value, error: null })
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props))
const Screen = loadWebSource('components/analytics/platform/platform-analytics-screen.tsx').PlatformAnalyticsScreen
const Filters = loadWebSource('components/analytics/platform/platform-analytics-filters.tsx').PlatformAnalyticsFilters
const Charts = loadWebSource('components/analytics/platform/platform-analytics-charts.tsx')
const Plots = loadWebSource('components/analytics/platform/platform-analytics-plots.tsx')
const shell = loadWebSource('components/analytics/analytics-shell.tsx')
const filterProps = (patch = {}) => ({ timeRange: '30d', cohortFilter: null, teams: ready([team()]), onTimeRangeChange: noop, onCohortChange: noop, onRetryTeams: noop, ...patch })
const screenProps = (patch = {}) => ({ analytics: ready(data()), filters: React.createElement(Filters, filterProps()), cohortFiltered: false, onRetry: noop, ...patch })
function associations(html) {
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id)
  assert.equal(new Set(ids).size, ids.length)
  for (const control of html.match(/<select\b[^>]*>/g) || []) { const id = control.match(/\bid="([^"]+)"/)?.[1]; assert.ok(id); assert.ok(html.includes('for="' + id + '"')) }
  for (const [, values] of html.matchAll(/aria-(?:labelledby|describedby)="([^"]+)"/g)) for (const id of values.split(' ')) assert.ok(ids.includes(id), 'Missing association: ' + id)
}
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!React.isValidElement(value)) return []
  return [value, ...['children', 'actions', 'action'].flatMap(key => nodes(value.props[key]))]
}
test('original aggregation, pass threshold, decision and precision policies remain separate from all-time counts', () => {
  const result = data({ reports: [report('a', { average_score: 0, pass_rate: 0.499, decision: 'partial' }), report('b', { average_score: 10, pass_rate: 0.5 }), report('c', { average_score: 4, pass_rate: 1, decision: 'not_recommended' })] })
  assert.equal(result.averageScore, 4.67); assert.equal(result.passRate, 66.7); assert.equal(result.recommendedRate, 33.3)
  assert.deepEqual([result.totalDecks, result.totalJobs, result.totalReports], [11, 12, 13])
  assert.deepEqual(result.decisionBreakdown.map(row => [row.label, row.count]), [['Partial', 1], ['Recommended', 1], ['Not recommended', 1]])
})
test('empty successful projection distinguishes null rates/scores from real count zero', () => {
  const result = data({ totalDecks: 0, totalJobs: 0, totalReports: 0, reports: [], reviewerEvals: [], jobs: [] })
  assert.deepEqual(result, { scoreScaleMax: null, reviewerScoreScaleMax: null, scoreScaleNote: 'Raw scores; no normalization.', totalDecks: 0, totalJobs: 0, totalReports: 0, averageScore: null, passRate: null, recommendedRate: null, scoreTrend: [], criteriaPerformance: [], judgeUtilization: [], decisionBreakdown: [], jobModes: [], jobStatuses: [], recentReports: [] })
})
test('trend retains source timestamp-prefix grouping, chronological order, last fourteen observed dates and two-decimal means', () => {
  const rows = Array.from({ length: 20 }, (_, i) => report('r' + i, { average_score: 6.255, created_at: `2026-09-${String(i + 1).padStart(2, '0')}T23:55:00-07:00` })).reverse()
  rows.push(report('extra', { average_score: 3.125, created_at: '2026-09-20T01:00:00Z' }))
  const result = data({ reports: rows })
  assert.equal(result.scoreTrend.length, 14); assert.equal(result.scoreTrend[0].date, '09-07'); assert.deepEqual(result.scoreTrend[13], { date: '09-20', avgScore: 4.69, reports: 2 })
  assert.equal(result.recentReports[0].report_id, 'r19'); assert.equal(result.recentReports.length, 8)
})
test('criterion numeric strings remain valid, while null/boolean/empty values are not fabricated zeros', () => {
  const result = data({ reviewerEvals: [reviewer('one', { criterion_scores: { market_fit: '4.5', zero: null, truth: true, empty: '', invalid: 'bad', infinity: Infinity } }), reviewer('two', { criterion_scores: { market_fit: 5.5, zero: 2, other: 8 } })] })
  assert.deepEqual(result.criteriaPerformance, [{ criterion: 'Other', average: 8 }, { criterion: 'Market Fit', average: 5 }, { criterion: 'Zero', average: 2 }])
})
test('judge keys favor custom ID, preserve first snapshot/type, descending count and top-ten cap', () => {
  const rows = Array.from({ length: 12 }, (_, i) => reviewer('v' + i, { custom_judge_id: i === 0 ? 'custom' : null }))
  rows.push(reviewer('ignored', { custom_judge_id: 'custom', judge_id: 'other', judge_snapshot: { name: 'Later snapshot' }, overall_score: 3.75 }))
  const result = data({ reviewerEvals: rows })
  assert.equal(result.judgeUtilization.length, 10); assert.deepEqual(result.judgeUtilization[0], { name: 'Judge v0', evaluations: 2, avgScore: 5, isCustom: true })
})
for (const [patch, expected] of [[{ judge_snapshot: null, judge_id: null, custom_judge_id: 'custom' }, 'Custom judge'], [{ judge_snapshot: null, judge_id: 'system', custom_judge_id: null }, 'system'], [{ judge_snapshot: {}, judge_id: null, custom_judge_id: null }, 'Unknown'], [{ judge_snapshot: { name: '' } }, '']]) test('judge snapshot/name fallback remains nullish, not truthy: ' + expected, () => assert.equal(data({ reviewerEvals: [reviewer('v1', patch)] }).judgeUtilization[0].name, expected))
for (const [teams, expected] of [[null, 'Unknown'], [[], 'Unknown'], [[null], 'Unknown'], [[{ team_name: 'First' }, { team_name: 'Ignored' }], 'First'], [{ team_name: '' }, '']]) test('recent reports retain first joined team/nullish fallback: ' + JSON.stringify(teams), () => assert.equal(data({ reports: [report('r1', { teams })] }).recentReports[0].team_name, expected))
test('job grouping retains encountered order, raw mode/status capitalization and no policy merging', () => {
  const result = data({ jobs: [job('one', { mode: 'research', status: 'running' }), job('two'), job('three', { mode: 'research', status: 'failed' })] })
  assert.deepEqual(result.jobModes, [{ mode: 'Research', count: 2 }, { mode: 'Standard', count: 1 }]); assert.deepEqual(result.jobStatuses, [{ status: 'Running', count: 1 }, { status: 'Completed', count: 1 }, { status: 'Failed', count: 1 }])
})
for (const [score, expected] of [[null, '—'], [undefined, '—'], [0, '0.0'], [7.125, '7.1']]) test('one-decimal card/table formatter retains zero and missing values: ' + score, () => assert.equal(model.formatScore(score), expected))

function sdkFixture(config = {}) {
  const calls = []
  const supabase = { from(table) {
    const q = { table, operations: [] }
    const builder = {
      select(...args) { q.operations.push(['select', ...args]); q.head = args[1]?.head === true; return builder },
      eq(...args) { q.operations.push(['eq', ...args]); return builder }, gte(...args) { q.operations.push(['gte', ...args]); return builder }, order(...args) { q.operations.push(['order', ...args]); return builder },
      range(...args) { q.operations.push(['range', ...args]); return builder },
      then(yes, no) {
        calls.push(q)
        const source = q.head ? 'count:' + table : table
        const fallback = q.head ? { count: { decks: 11, evaluation_jobs: 12, evaluation_reports: 13 }[table], error: null, data: null } : { data: { evaluation_reports: [report()], reviewer_evaluations: [reviewer()], evaluation_jobs: [job()] }[table], error: null }
        return Promise.resolve().then(() => config.result?.(source, q, calls.length) ?? fallback)
          .then(result => q.head ? result : { count: Array.isArray(result.data) ? result.data.length : 0, ...result }).then(yes, no)
      },
    }
    return builder
  } }
  const overrides = { '@/lib/supabase': { supabase }, '@/lib/api-client': { authFetch: config.fetch ?? (() => { throw new Error('Unexpected option read') }) } }
  const readers = loadWebSource('lib/workspace/analytics/platform-analytics-read.ts', overrides)
  return { calls, readers, overrides }
}
for (const range of ['7d', '30d', '90d', 'all']) for (const cohort of [null, 'c1']) test('original six SDK selects/order/filters/time/count asymmetry stay exact: ' + range + '/' + cohort, async t => {
  const now = Date.parse('2026-10-10T12:00:00Z'); t.mock.method(Date, 'now', () => now)
  const f = sdkFixture(); assert.deepEqual(await f.readers.readPlatformAnalytics({ timeRange: range, cohortFilter: cohort }), data())
  assert.equal(f.calls.length, 6); assert.deepEqual(f.calls.map(q => [q.table, q.head]), [['decks', true], ['evaluation_jobs', true], ['evaluation_reports', true], ['evaluation_reports', false], ['reviewer_evaluations', false], ['evaluation_jobs', false]])
  const cutoff = range === 'all' ? null : new Date(now - Number(range.slice(0, -1)) * 86_400_000).toISOString()
  for (const [index, q] of f.calls.entries()) {
    const eq = q.operations.filter(op => op[0] === 'eq'), gte = q.operations.filter(op => op[0] === 'gte')
    assert.deepEqual(eq, [...([2,3,4].includes(index) ? [['eq','evaluation_jobs.status','completed']] : []), ...(cohort ? [['eq', index === 4 ? 'evaluation_jobs.decks.cohort_id' : index === 2 || index === 3 ? 'decks.cohort_id' : 'cohort_id', cohort]] : [])])
    assert.deepEqual(gte, cutoff && index >= 3 ? [['gte', 'created_at', cutoff]] : [])
    if (index < 3) assert.deepEqual(q.operations[0], ['select', index === 2 ? '*, evaluation_jobs!inner(status)' + (cohort ? ', decks!inner(cohort_id)' : '') : '*', { count: 'exact', head: true }])
  }
  assert.deepEqual(f.calls[3].operations[0], ['select', 'report_id, deck_id, team_id, average_score, pass_rate, decision, created_at, teams(team_name), evaluation_jobs!inner(status, model_snapshot)' + (cohort ? ', decks!inner(cohort_id)' : ''), { count: 'exact' }])
  assert.deepEqual(f.calls[3].operations[2], ['order', 'created_at', { ascending: false }])
  assert.deepEqual(f.calls[4].operations[0], ['select', 'reviewer_evaluation_id, judge_id, custom_judge_id, overall_score, criterion_scores, judge_snapshot, created_at, evaluation_jobs!inner(status, model_snapshot' + (cohort ? ', decks!inner(cohort_id)' : '') + ')', { count: 'exact' }])
  assert.deepEqual(f.calls[5].operations[0], ['select', 'job_id, mode, status, created_at', { count: 'exact' }])
})
for (const source of ['count:decks', 'count:evaluation_jobs', 'count:evaluation_reports', 'evaluation_reports', 'reviewer_evaluations', 'evaluation_jobs']) for (const failure of ['error', 'reject']) test('every required query failure rejects the full result, never produces a zero/empty snapshot: ' + source + '/' + failure, async () => {
  const f = sdkFixture({ result: requested => requested === source ? failure === 'reject' ? Promise.reject(new Error('SDK rejected')) : { error: { message: 'Query denied' }, count: 0, data: [] } : undefined })
  await assert.rejects(() => f.readers.readPlatformAnalytics({ timeRange: '30d', cohortFilter: 'c1' }))
})
for (const source of ['count:decks', 'count:evaluation_jobs', 'count:evaluation_reports']) for (const count of [null, undefined, -1, 1.5, Infinity, '2']) test('unknown/malformed exact count is unavailable, not a fake zero: ' + source + '/' + count, async () => {
  const f = sdkFixture({ result: requested => requested === source ? { count, error: null } : undefined })
  await assert.rejects(() => f.readers.readPlatformAnalytics({ timeRange: 'all', cohortFilter: null }))
})
for (const source of ['evaluation_reports', 'reviewer_evaluations', 'evaluation_jobs']) for (const rows of [null, []]) test('successful null/empty SDK row result retains original empty semantics: ' + source + '/' + rows, async () => {
  const f = sdkFixture({ result: requested => requested === source ? { data: rows, error: null } : undefined }); const result = await f.readers.readPlatformAnalytics({ timeRange: 'all', cohortFilter: null })
  assert.equal(source === 'evaluation_reports' ? result.recentReports.length : source === 'reviewer_evaluations' ? result.judgeUtilization.length : result.jobModes.length, 0)
})
test('platform analytics counts judge-owned reports but excludes compatibility scores and reviewer totals', async () => {
  const marker = { model_snapshot: { report_contract_version: 'judge-owned-pitch-report-v5', aggregation: 'none', score_max: 10 } }
  const f = sdkFixture({ result: source => source === 'evaluation_reports'
    ? { data: [report('judge-owned', { evaluation_jobs: marker })], error: null }
    : source === 'reviewer_evaluations'
      ? { data: [reviewer('judge-owned', { evaluation_jobs: marker })], error: null }
      : undefined })
  const result = await f.readers.readPlatformAnalytics({ timeRange: 'all', cohortFilter: null })
  assert.equal(result.totalReports, 13)
  assert.equal(result.averageScore, null)
  assert.deepEqual(result.recentReports, [])
  assert.deepEqual(result.judgeUtilization, [])
})
for (const [source, patch] of [['evaluation_reports', { report_id: null }], ['evaluation_reports', { created_at: {} }], ['evaluation_reports', { average_score: '7' }], ['evaluation_reports', { average_score: Infinity }], ['evaluation_reports', { pass_rate: null }], ['evaluation_reports', { decision: {} }], ['evaluation_reports', { teams: [{ team_name: {} }] }], ['reviewer_evaluations', { overall_score: '4' }], ['reviewer_evaluations', { judge_id: {} }], ['reviewer_evaluations', { custom_judge_id: {} }], ['reviewer_evaluations', { judge_snapshot: { name: [] } }], ['evaluation_jobs', { mode: null }], ['evaluation_jobs', { status: {} }]]) test('malformed consumed row fails whole source instead of silently dropping it: ' + source + '/' + Object.keys(patch), async () => {
  const sample = source === 'evaluation_reports' ? report() : source === 'reviewer_evaluations' ? reviewer() : job()
  const f = sdkFixture({ result: requested => requested === source ? { data: [sample, { ...sample, ...patch }], error: null } : undefined })
  await assert.rejects(() => f.readers.readPlatformAnalytics({ timeRange: '30d', cohortFilter: null }))
})
for (const source of ['evaluation_reports', 'reviewer_evaluations', 'evaluation_jobs']) for (const malformed of [undefined, {}, [null]]) test('malformed successful SDK envelope is unavailable: ' + source + '/' + JSON.stringify(malformed), async () => {
  const f = sdkFixture({ result: requested => requested === source ? { data: malformed, error: null } : undefined })
  await assert.rejects(() => f.readers.readPlatformAnalytics({ timeRange: '30d', cohortFilter: null }))
})
test('exact active-team endpoint keeps no-store policy and preserves returned order/extra metadata', async () => {
  const calls = [], rows = [team('second', { extra: 'metadata' }), team('first')]
  const f = sdkFixture({ fetch: async (...args) => { calls.push(args); return { ok: true, json: async () => ({ cohorts: rows }) } } })
  assert.deepEqual(await f.readers.readPlatformTeamOptions(), rows); assert.deepEqual(calls, [['/api/cohorts?status=active', { cache: 'no-store' }]]); assert.equal(f.calls.length, 0)
})
test('consumed-shape validation accepts nullable legacy joins/IDs/snapshots and extra metadata without changing their projection', async () => {
  const rows = {
    evaluation_reports: [report('one', { teams: [null], extra: 'kept' }), report('two', { teams: [{ team_name: null }, { team_name: 'Ignored' }] })],
    reviewer_evaluations: [reviewer('one', { judge_id: null, custom_judge_id: null, judge_snapshot: null, criterion_scores: null, extra: true }), reviewer('two', { judge_snapshot: {}, criterion_scores: [3, '4'] })],
    evaluation_jobs: [job('one', { extra: { ignored: true } })],
  }
  const f = sdkFixture({ result: source => rows[source] ? { error: null, data: rows[source] } : undefined })
  assert.deepEqual(await f.readers.readPlatformAnalytics({ timeRange: '30d', cohortFilter: null }), data({ reports: rows.evaluation_reports, reviewerEvals: rows.reviewer_evaluations, jobs: rows.evaluation_jobs }))
})
for (const failure of ['HTTP', 'network', 'JSON', 'envelope', 'row']) test('team-option read failures are explicit, not indistinguishable from no teams: ' + failure, async () => {
  const f = sdkFixture({ fetch: async () => { if (failure === 'network') throw new Error('Offline'); return { ok: failure !== 'HTTP', json: async () => { if (failure === 'JSON') throw new Error('Invalid JSON'); return failure === 'envelope' ? {} : { cohorts: failure === 'row' ? [null] : [] } } } } })
  await assert.rejects(() => f.readers.readPlatformTeamOptions())
})

for (const state of ['loading', 'unavailable', 'ready']) test('common analytics frame has associated filters, truthful counts, recovery and no stale charts: ' + state, () => {
  const html = render(Screen, screenProps({ analytics: state === 'ready' ? ready(data()) : { state, data: null, error: 'Fixture read failed' } }))
  associations(html); assert.equal((html.match(/<h1\b/g) || []).length, 1); assert.doesNotMatch(html, /<main|Live insights|truncate|<a[^>]*><button|<button[^>]*><a/)
  assert.match(html, /Headline totals are all-time counts/); assert.match(html, /selected range and team scope/); assert.match(html, /chart axes follow verified score scales/)
  assert.equal(html.includes('Retry analytics'), state === 'unavailable'); assert.equal(html.includes('Pitch r1'), state === 'ready'); assert.equal(html.includes('View score trend data'), state === 'ready')
  assert.match(html, /aria-pressed="true"/); assert.match(html, /<fieldset/); assert.match(html, /<legend[^>]*>Time range/)
  if (state !== 'ready') assert.ok(html.includes('>' + (state === 'loading' ? 'Loading' : 'Unavailable') + '</dd>'))
})
test('successful empty analytics contains true zero and null scores, distinct empty panels and no false failures', () => {
  const html = render(Screen, screenProps({ analytics: ready(data({ totalDecks: 0, totalJobs: 0, totalReports: 0, reports: [], reviewerEvals: [], jobs: [] })) }))
  assert.match(html, />0</); assert.match(html, /—/); assert.match(html, /No reports in this range/); assert.match(html, /No evaluations in this range/); assert.doesNotMatch(html, /Retry analytics|Analytics unavailable|View score trend data/)
})
test('all five chart counterparts expose actual values, scoped captions, header/row semantics and no color-only type', () => {
  const html = render(Screen, screenProps({ cohortFiltered: true }))
  assert.equal((html.match(/<details\b/g) || []).length, 5); assert.equal((html.match(/<table\b/g) || []).length, 6)
  for (const caption of ['Score trend', 'Criteria performance', 'Judge utilization', 'Decision breakdown', 'Jobs by evaluation mode']) assert.ok(html.includes('<caption class="sr-only">' + caption + '</caption>'))
  assert.match(html, /scope="col"/); assert.match(html, /scope="row"/); assert.match(html, /Selected time range and selected team/)
  assert.match(html, /7\.13/); assert.match(html, /System/); assert.match(html, /Recommended/); assert.match(html, /role="region"/); assert.match(html, /tabindex="0"/)
  assert.match(html, /role="status"[^>]*>Loading Score trend visual/); assert.doesNotMatch(html, /#[a-f0-9]{6}|420px|640px/)
})
test('native chart tables share chart data, eight-item plots and original numeric axes without new aggregations', () => {
  const projected = data({ reviewerEvals: Array.from({ length: 12 }, (_, i) => reviewer('v' + i, { criterion_scores: { ['criterion_' + i]: i } })) })
  const chartTree = Charts.PlatformAnalyticsCharts({ data: projected, cohortFiltered: true })
  const elements = nodes(chartTree)
  const deferred = elements.filter(node => node.type?.name === 'DeferredChart')
  assert.equal(deferred.length, 4)
  const plotElements = deferred.flatMap((node, i) => nodes([Plots.ScoreTrendPlot, Plots.CriteriaPlot, Plots.JudgeUtilizationPlot, Plots.DecisionPlot][i](node.props.chartProps)))
  const plots = plotElements.filter(node => Array.isArray(node.props.data))
  assert.equal(plots.length, 4); assert.ok(plots.every(node => node.props.accessibilityLayer === false))
  assert.deepEqual(plots.map(node => node.props.data), [projected.scoreTrend, projected.criteriaPerformance.slice(0, 8), projected.judgeUtilization.slice(0, 8), projected.decisionBreakdown])
  const tables = elements.filter(node => node.type?.name === 'AnalyticsDataTable')
  assert.deepEqual(tables[0].props.rows, projected.scoreTrend.map(point => [point.date, point.avgScore, point.reports]))
  assert.deepEqual(tables[1].props.rows, projected.criteriaPerformance.slice(0, 8).map(point => [point.criterion, point.average]))
  assert.deepEqual(tables[2].props.rows, projected.judgeUtilization.slice(0, 8).map(point => [point.name, point.isCustom ? 'Custom' : 'System', point.evaluations, point.avgScore]))
  assert.ok(plotElements.filter(node => node.props.domain).every(node => JSON.stringify(node.props.domain) === '[0,10]'))
  const modeTree = nodes(Charts.PlatformJobModeChart({ modes: projected.jobModes }))
  assert.deepEqual(modeTree.find(node => node.type?.name === 'AnalyticsDataTable').props.rows, projected.jobModes.map(mode => [mode.mode, mode.count]))
})
for (const state of ['loading', 'unavailable', 'ready']) test('team filter preserves current selection while options load/fail/disappear: ' + state, () => {
  const html = render(Filters, filterProps({ cohortFilter: 'archived-team', teams: state === 'ready' ? ready([]) : { state, data: null, error: 'Option read failed' } }))
  associations(html); assert.match(html, /value="archived-team" selected=""/); assert.match(html, /Selected team \(not in current options\)/)
  assert.equal(html.includes('disabled=""'), state === 'loading'); assert.equal(html.includes('Retry team options'), state === 'unavailable'); assert.match(html, /All Teams/)
})
test('raw filter and recovery callbacks preserve range values, empty-to-null team reset and source-only retries', () => {
  const events = [], props = filterProps({ teams: { state: 'unavailable', data: null, error: 'Unavailable' }, onCohortChange: value => events.push(value), onTimeRangeChange: value => events.push(value), onRetryTeams: () => events.push('teams') })
  const tree = Filters(props), field = nodes(tree).find(node => node.type?.name === 'Field')
  field.props.children({ id: 'fixture-team' }).props.onChange({ target: { value: 'team-new' } }); field.props.children({ id: 'fixture-team' }).props.onChange({ target: { value: '' } })
  const range = nodes(tree).find(node => node.type?.name === 'AnalyticsRangeTabs'); const buttons = nodes(range.type(range.props)).filter(node => node.type?.name === 'Button')
  for (const button of buttons) button.props.onClick()
  nodes(tree).find(node => node.type?.name === 'Button')?.props.onClick()
  const screen = Screen(screenProps({ analytics: { state: 'unavailable', data: null, error: null }, onRetry: () => events.push('analytics') }))
  const state = nodes(screen).find(node => node.type?.name === 'ContentState'); state.props.action.props.onClick()
  assert.deepEqual(events, ['team-new', null, '7d', '30d', '90d', 'all', 'teams', 'analytics'])
})
test('shared metrics/panels/range controls retain adapter props and semantic theme styling', () => {
  const html = render(shell.AnalyticsMetricCard, { label: 'Long label '.repeat(20), value: '1234567890'.repeat(8), detail: 'Detail', icon: React.createElement('svg') })
  assert.match(html, /<dl/); assert.match(html, /<dt/); assert.match(html, /<dd/); assert.match(html, /aria-hidden="true"/); assert.doesNotMatch(html, /truncate|#[a-f0-9]{6}/)
  const panel = render(shell.AnalyticsChartPanel, { title: 'Chart', subtitle: 'Description', children: 'Contents' }); assert.match(panel, /<h2/); assert.match(panel, /Description/)
})

test.afterEach(() => { for (const fixture of mounted.splice(0)) fixture.unmount() })
for (const [label, auth, expected, redirects] of [
  ['hydration', { loading: true, user: { id: 'a' }, profile: { role: 'super_admin', roles: ['super_admin'] } }, { checking: true, authorized: false }, []],
  ['anonymous', { loading: false, user: null, profile: null }, { checking: false, authorized: false }, ['/auth/login']],
  ['missing profile', { loading: false, user: { id: 'a' }, profile: null }, { checking: false, authorized: false }, []],
  ['legacy super-admin', { loading: false, user: { id: 'a' }, profile: { role: 'super_admin', roles: ['super_admin'] } }, { checking: false, authorized: true }, []],
  ['multi-role super-admin', { loading: false, user: { id: 'a' }, profile: { role: 'user', roles: ['user', 'super_admin'], active_role: 'user' } }, { checking: false, authorized: true }, []],
  ['admin', { loading: false, user: { id: 'a' }, profile: { role: 'admin', roles: ['admin'], active_role: 'admin' } }, { checking: false, authorized: false }, ['/admin/submissions']],
  ['evaluator', { loading: false, user: { id: 'a' }, profile: { role: 'evaluator', roles: ['evaluator'], active_role: 'evaluator' } }, { checking: false, authorized: false }, ['/user']],
  ['profile error unauthorized', { loading: false, user: { id: 'a' }, profile: { role: 'user', roles: ['user'] }, profileError: 'Profile unavailable' }, { checking: false, authorized: false }, []],
  ['profile error authorized snapshot', { loading: false, user: { id: 'a' }, profile: { role: 'super_admin', roles: ['super_admin'] }, profileError: 'Profile unavailable' }, { checking: false, authorized: false }, []],
]) test('role helper preserves membership/redirect policy while failing closed during hydration and permission failures: ' + label, async () => {
  const destinations = [], router = { replace: destination => destinations.push(destination) }
  const verifiedAuth = { ...auth, profile: auth.profile ? { user_id: 'a', is_active: true, ...auth.profile } : null }
  const fixture = hookCommandFixture('hooks/use-require-role.ts', 'useRequireRole', ['super_admin'], {
    '@/components/layout/auth-provider': { useAuth: () => verifiedAuth }, 'next/navigation': { useRouter: () => router },
  })
  mounted.push(fixture); assert.deepEqual(await fixture.settle(), expected); assert.deepEqual(destinations, redirects)
})
for (const source of ['count:decks', 'count:evaluation_jobs', 'count:evaluation_reports', 'evaluation_reports', 'reviewer_evaluations', 'evaluation_jobs']) test('actual route/hook/reader integration exposes each SDK failure and recovers without refetching ready options: ' + source, async () => {
  let fail = true, optionReads = 0
  const f = sdkFixture({
    result: requested => fail && requested === source ? { error: { message: 'SDK rejected scope' }, count: 0, data: [] } : undefined,
    fetch: async () => { optionReads++; return { ok: true, json: async () => ({ cohorts: [team()] }) } },
  })
  const fixture = hookCommandFixture('app/admin/analytics/page.tsx', 'default', undefined, {
    ...f.overrides, '@/components/layout/auth-provider': { useAuth: () => ({ user: { id: 'actor-a' }, loading: false }) },
    '@/hooks/use-require-role': { useRequireRole: () => ({ checking: false, authorized: true }) },
  })
  mounted.push(fixture); let props = (await fixture.settle()).props
  assert.equal(props.analytics.state, 'unavailable'); assert.equal(props.analytics.data, null); assert.equal(props.filters.props.teams.state, 'ready')
  assert.match(render(Screen, props), /Analytics unavailable/)
  fail = false; props.onRetry(); props = (await fixture.settle()).props
  assert.deepEqual(props.analytics, ready(data())); assert.equal(optionReads, 1)
  assert.equal(f.calls.filter(q => (q.head ? 'count:' + q.table : q.table) === source).length, 2)
})
function command(config = {}) {
  const calls = [], gateCalls = [], auth = config.auth ?? { loading: false, user: { id: 'actor-a' } }, gate = config.gate ?? { checking: false, authorized: true }
  const fixture = hookCommandFixture('app/admin/analytics/page.tsx', 'default', undefined, {
    '@/components/layout/auth-provider': { useAuth: () => auth }, '@/hooks/use-require-role': { useRequireRole: roles => { gateCalls.push(roles); return gate } },
    '../platform-analytics-read': {
      readPlatformAnalytics: async scope => { calls.push({ source: 'analytics', scope, actor: auth.user?.id }); return config.analytics?.(scope, calls.length) ?? data() },
      readPlatformTeamOptions: async () => { calls.push({ source: 'teams', actor: auth.user?.id }); return config.teams?.(calls.length) ?? [team()] },
    },
  })
  mounted.push(fixture); return { fixture, calls, auth, gate, gateCalls, config, props: () => fixture.render()?.props }
}
for (const state of ['checking', 'unauthorized', 'auth-loading']) test('original super-admin route gate and auth hydration prevent data IO: ' + state, async () => {
  const c = command({ auth: { loading: state === 'auth-loading', user: { id: 'actor-a' } }, gate: { checking: state === 'checking', authorized: state !== 'unauthorized' } }); const tree = await c.fixture.settle()
  assert.equal(c.calls.length, 0); assert.ok(c.gateCalls.every(roles => JSON.stringify(roles) === '["super_admin"]'))
  if (state === 'unauthorized') assert.equal(tree, null); else assert.equal(tree.props.label, 'Opening analytics')
})
test('signed-in default is 30d and all teams, with one independent analytics/options read', async () => {
  const c = command(); await c.fixture.settle(); assert.deepEqual(c.calls, [{ source: 'analytics', scope: { timeRange: '30d', cohortFilter: null }, actor: 'actor-a' }, { source: 'teams', actor: 'actor-a' }])
  assert.equal(c.props().analytics.state, 'ready'); assert.equal(c.props().filters.props.teams.state, 'ready')
})
for (const source of ['analytics', 'teams']) for (const outcome of ['pending', 'failed']) test('analytics and team-options sources do not block or misclassify one another: ' + source + '/' + outcome, async () => {
  const pending = deferred(), c = command({ [source]: () => outcome === 'pending' ? pending.promise : Promise.reject(new Error('Private SDK error')) }); await c.fixture.settle()
  const props = c.props(), selected = source === 'analytics' ? props.analytics : props.filters.props.teams, other = source === 'analytics' ? props.filters.props.teams : props.analytics
  assert.equal(selected.state, outcome === 'pending' ? 'loading' : 'unavailable'); assert.equal(other.state, 'ready'); assert.doesNotMatch(selected.error ?? '', /Private/)
  if (outcome === 'pending') { pending.resolve(source === 'analytics' ? data() : [team()]); await tick(); await c.fixture.settle() }
})
for (const source of ['analytics', 'teams']) test('explicit source-only retry recovers, preserves filters and does not refetch the other source: ' + source, async () => {
  let fail = true
  const c = command({ [source]: () => fail ? Promise.reject(new Error('Unavailable')) : undefined }); await c.fixture.settle()
  fail = false; if (source === 'analytics') c.props().onRetry(); else c.props().filters.props.onRetryTeams()
  await c.fixture.settle(); assert.equal(source === 'analytics' ? c.props().analytics.state : c.props().filters.props.teams.state, 'ready')
  assert.equal(c.calls.length, 3); assert.equal(c.calls[2].source, source); assert.equal(c.props().filters.props.timeRange, '30d'); assert.equal(c.props().filters.props.cohortFilter, null)
})
for (const change of ['range', 'cohort']) for (const failure of [true, false]) test('selection change masks old analytics before effects and suppresses obsolete completion without refetching options: ' + change + '/' + failure, async () => {
  const pending = deferred(), c = command({ analytics: (_scope, count) => count === 1 ? pending.promise : data({ totalDecks: 99 }) }); await c.fixture.settle()
  if (change === 'range') c.props().filters.props.onTimeRangeChange('7d'); else c.props().filters.props.onCohortChange('c2')
  assert.equal(c.props().analytics.state, 'loading'); assert.equal(c.props().analytics.data, null); await c.fixture.settle(); assert.equal(c.props().analytics.data.totalDecks, 99)
  if (failure) pending.reject(new Error('Old selection')); else pending.resolve(data({ totalDecks: 1 }))
  await tick(); await c.fixture.settle(); assert.equal(c.props().analytics.data.totalDecks, 99); assert.equal(c.calls.filter(call => call.source === 'teams').length, 1)
})
for (const change of ['range', 'cohort']) test('a ready previous selection is masked while its replacement is pending, with options retained: ' + change, async () => {
  const pending = deferred(), c = command({ analytics: (_scope, count) => count > 2 ? pending.promise : undefined }); await c.fixture.settle()
  assert.equal(c.props().analytics.state, 'ready')
  if (change === 'range') c.props().filters.props.onTimeRangeChange('90d'); else c.props().filters.props.onCohortChange('c2')
  assert.equal(c.props().analytics.state, 'loading'); assert.equal(c.props().analytics.data, null); assert.equal(c.props().filters.props.teams.state, 'ready')
  await c.fixture.settle(); assert.equal(c.props().analytics.state, 'loading'); assert.equal(c.calls.length, 3)
  pending.resolve(data({ totalDecks: 77 })); await tick(); await c.fixture.settle(); assert.equal(c.props().analytics.data.totalDecks, 77)
})
for (const source of ['analytics', 'teams']) for (const failure of [true, false]) test('actor changes mask all old output immediately and ignore obsolete read results: ' + source + '/' + failure, async () => {
  const pending = deferred(), c = command({ [source]: (...args) => args.at(-1) <= 2 ? pending.promise : undefined }); await c.fixture.settle()
  c.auth.user = { id: 'actor-b' }; assert.equal(c.props().analytics.state, 'loading'); assert.equal(c.props().filters.props.teams.state, 'loading')
  await c.fixture.settle(); assert.equal(c.props().analytics.state, 'ready'); assert.equal(c.props().filters.props.teams.state, 'ready')
  if (failure) pending.reject(new Error('Old actor')); else pending.resolve(source === 'analytics' ? data({ totalDecks: 1 }) : [team('obsolete')])
  await tick(); await c.fixture.settle(); assert.equal(c.props().analytics.data.totalDecks, 11); assert.deepEqual(c.props().filters.props.teams.data, [team()])
})
for (const source of ['analytics', 'teams']) for (const failure of [true, false]) test('overlapping retries commit only the newest source result: ' + source + '/' + failure, async () => {
  const pending = deferred(), c = command({ [source]: (...args) => args.at(-1) === 3 ? pending.promise : undefined }); await c.fixture.settle()
  const retry = () => source === 'analytics' ? c.props().onRetry() : c.props().filters.props.onRetryTeams()
  retry(); await c.fixture.settle(); assert.equal(source === 'analytics' ? c.props().analytics.state : c.props().filters.props.teams.state, 'loading')
  retry(); await c.fixture.settle(); if (failure) pending.reject(new Error('Old retry')); else pending.resolve(source === 'analytics' ? data({ totalDecks: 1 }) : [])
  await tick(); await c.fixture.settle(); assert.equal(c.props().analytics.data.totalDecks, 11); assert.deepEqual(c.props().filters.props.teams.data, [team()]); assert.equal(c.calls.length, 4)
})
test('simultaneous recovery is independent and starts one read per failed source', async () => {
  let fail = true
  const failRead = () => fail ? Promise.reject(new Error('Unavailable')) : undefined
  const c = command({ analytics: failRead, teams: failRead }); await c.fixture.settle()
  assert.equal(c.props().analytics.state, 'unavailable'); assert.equal(c.props().filters.props.teams.state, 'unavailable')
  fail = false; c.props().onRetry(); c.props().filters.props.onRetryTeams(); await c.fixture.settle()
  assert.equal(c.props().analytics.state, 'ready'); assert.equal(c.props().filters.props.teams.state, 'ready')
  assert.deepEqual(c.calls.map(call => call.source), ['analytics', 'teams', 'analytics', 'teams'])
})
for (const source of ['analytics', 'teams']) for (const cleanup of ['unmount', 'auth-loading', 'role-loss', 'sign-out']) for (const failure of [true, false]) test('cleanup/hydration/role loss/sign-out suppress late completion and stale retry callbacks: ' + source + '/' + cleanup + '/' + failure, async () => {
  const pending = deferred(), c = command({ [source]: () => pending.promise }); await c.fixture.settle(); const retry = source === 'analytics' ? c.props().onRetry : c.props().filters.props.onRetryTeams
  if (cleanup === 'unmount') c.fixture.unmount(); else { if (cleanup === 'auth-loading') c.auth.loading = true; else if (cleanup === 'sign-out') c.auth.user = null; else c.gate.authorized = false; await c.fixture.settle() }
  retry(); assert.equal(c.calls.length, 2); if (failure) pending.reject(new Error('Late')); else pending.resolve(source === 'analytics' ? data() : [team()])
  await tick(); if (cleanup === 'unmount' || cleanup === 'sign-out') assert.equal(source === 'analytics' ? c.props().analytics.state : c.props().filters.props.teams.state, 'loading'); else assert.equal(c.props()?.analytics, undefined)
})
for (const pause of ['auth-loading', 'role-loss', 'sign-out']) test('same-actor reactivation cannot re-expose previous ready data before new read effects: ' + pause, async () => {
  const c = command(); await c.fixture.settle(); if (pause === 'auth-loading') c.auth.loading = true; else if (pause === 'sign-out') c.auth.user = null; else c.gate.authorized = false
  await c.fixture.settle(); c.auth.loading = false; c.gate.authorized = true; c.auth.user = { id: 'actor-a' }; assert.equal(c.props().analytics.state, 'loading'); assert.equal(c.props().filters.props.teams.state, 'loading')
  await c.fixture.settle(); assert.equal(c.calls.length, 4)
})
test('same actor object identity does not reload; A-to-B-to-A before effects does not revive old results', async () => {
  const c = command(); await c.fixture.settle(); c.auth.user = { id: 'actor-a', email: 'new@example.test' }; await c.fixture.settle(); assert.equal(c.calls.length, 2)
  c.auth.user = { id: 'actor-b' }; c.props(); c.auth.user = { id: 'actor-a' }; assert.equal(c.props().analytics.state, 'loading'); assert.equal(c.props().filters.props.teams.state, 'loading')
})
test('model and presentation own no network/session/effects/permissions; route owns no SDK queries or aggregates', () => {
  for (const file of ['lib/workspace/analytics/platform-analytics-model.ts', 'components/analytics/platform/platform-analytics-screen.tsx', 'components/analytics/platform/platform-analytics-filters.tsx', 'components/analytics/platform/platform-analytics-charts.tsx', 'components/analytics/platform/platform-analytics-panels.tsx', 'components/analytics/platform/analytics-data-table.tsx']) assert.doesNotMatch(readFileSync(path.resolve(import.meta.dirname, '../src', file), 'utf8'), /supabase|authFetch|fetch\(|useAuth|useEffect|useState|useRouter|createObjectURL/)
  assert.doesNotMatch(readFileSync(path.resolve(import.meta.dirname, '../src/app/admin/analytics/page.tsx'), 'utf8'), /supabase|\.reduce\(|\.from\(|BarChart|LineChart/)
})
test('analytics pane sizes, theme tokens and shared control focus compile without fixed grid minimums or local palettes', async () => {
  const source = ['components/analytics/analytics-shell.tsx', 'components/analytics/platform/platform-analytics-screen.tsx', 'components/analytics/platform/platform-analytics-filters.tsx', 'components/analytics/platform/platform-analytics-charts.tsx', 'components/analytics/platform/platform-analytics-panels.tsx', 'components/analytics/platform/analytics-data-table.tsx'].map(file => readFileSync(path.resolve(import.meta.dirname, '../src', file), 'utf8')).join('\n')
  assert.doesNotMatch(source, /#[a-f0-9]{6}|bg-white|text-white|truncate|420px|640px/)
  const candidates = [...source.matchAll(/[\w@:[\]().%#/,\-]+/g)].map(match => match[0])
  const compiler = await compile('@theme { --container-lg: 32rem; --container-xl: 36rem; --container-5xl: 64rem; --color-primary: #163300; --color-card: #ffffff; --color-ring: #163300; --color-border: #eeeeee; --color-success-surface: #eeeeee; --color-danger-surface: #eeeeee; --color-warning: #eeeeee; --radius-panel: 1rem; } @tailwind utilities;')
  const css = compiler.build(candidates)
  for (const width of ['32rem', '36rem', '64rem']) assert.match(css, new RegExp('@container[^}]*' + width))
  for (const token of ['card', 'border', 'ring', 'success-surface', 'warning', 'danger-surface']) assert.ok(css.includes('var(--color-' + token + ')'))
  assert.ok(css.includes('minmax(0,1.4fr)')); assert.ok(css.includes('minmax(0,0.8fr)'))
})

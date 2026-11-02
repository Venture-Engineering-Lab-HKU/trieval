import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import picomatch from 'next/dist/compiled/picomatch/index.js'
import React from 'react'
import { renderToStaticMarkup, renderToString } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'
import { loadReleaseEnvironment, releaseConfigurationErrors, releaseStages, verifyRelease } from './verify-release.mjs'
import { measureClientBundles, routeClientFiles } from './measure-client-bundles.mjs'

// Actual React SSR/lazy and source functions; explicit hook/SDK scheduling
// doubles. No browser, React concurrent scheduling, live credentials or APIs.
const tick = () => new Promise(resolve => setImmediate(resolve))
function deferred() { let resolve; const promise = new Promise(yes => { resolve = yes }); return { promise, resolve } }
function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes)
  if (!React.isValidElement(value)) return []
  return [value, ...['children', 'action', 'actions'].flatMap(key => nodes(value.props[key]))]
}
const ui = loadWebSource('components/ui/deferred-chart.tsx')
test('server rendering reserves chart geometry without loading its module or hiding the loading status', () => {
  let loads = 0
  const html = renderToStaticMarkup(React.createElement(ui.DeferredChart, {
    load: async () => { loads++; return { default: () => null } }, chartProps: {}, label: 'Score', className: 'h-[300px]',
  }))
  assert.equal(loads, 0); assert.match(html, /h-\[300px\]/); assert.match(html, /role="status"/)
  assert.match(html, /Loading Score visual/); assert.doesNotMatch(html, /aria-hidden="true"/)
})
test('mounted lazy visuals consume the latest data; retry creates a fresh lazy identity without a data request', async t => {
  const pending = deferred(), calls = []
  const load = () => { calls.push('module'); return pending.promise }
  const f = hookCommandFixture('components/ui/deferred-chart.tsx', 'DeferredChart', { load, chartProps: { value: 'old' }, label: 'Score', className: 'h-[300px]' })
  t.after(() => f.unmount())
  await f.settle()
  const initial = f.render(), oldLazy = nodes(initial).find(node => node.type?._payload)?.type
  assert.ok(oldLazy)
  assert.match(renderToString(initial).replace(/<!--.*?-->/g, ''), /Loading Score visual/)
  assert.deepEqual(calls, ['module'])
  const next = f.render({ load, chartProps: { value: 'new' }, label: 'Score', className: 'h-[300px]' })
  pending.resolve({ default: ({ value }) => React.createElement('span', null, value) }); await tick()
  const ready = renderToStaticMarkup(next)
  assert.match(ready, /aria-hidden="true"/); assert.match(ready, />new</); assert.doesNotMatch(ready, />old</)
  nodes(next).find(node => node.type?.name === 'ChartErrorBoundary').props.onRetry()
  const retried = f.render(), newLazy = nodes(retried).find(node => node.type?._payload)?.type
  assert.notEqual(newLazy, oldLazy)
  renderToString(retried); await tick()
  assert.deepEqual(calls, ['module', 'module'])
})
test('chart failure recovery is named, keyboard-accessible and local to the optional visual', () => {
  let retried = 0
  const props = { children: React.createElement('svg'), label: 'Team scores', onRetry: () => { retried++ } }
  const boundary = new ui.ChartErrorBoundary(props)
  assert.equal(boundary.render(), props.children)
  boundary.state = ui.ChartErrorBoundary.getDerivedStateFromError(new Error('Chunk missing'))
  const tree = boundary.render(), html = renderToStaticMarkup(tree)
  assert.match(html, /data table remains available/); assert.match(html, /aria-label="Retry Team scores chart"/)
  assert.doesNotMatch(html, /aria-hidden|Chunk missing|href=/)
  nodes(tree).find(node => node.type?.name === 'Button').props.onClick(); assert.equal(retried, 1)
})

const plotCases = [
  ['analytics/platform/platform-analytics-plots.tsx', 'ScoreTrendPlot', [{ date: '10-01', avgScore: 0, reports: 2 }], 'avgScore'],
  ['analytics/platform/platform-analytics-plots.tsx', 'CriteriaPlot', [{ criterion: 'Test', average: 0 }], 'average'],
  ['analytics/platform/platform-analytics-plots.tsx', 'JudgeUtilizationPlot', [{ name: 'Test', evaluations: 1, isCustom: true }], 'evaluations'],
  ['analytics/platform/platform-analytics-plots.tsx', 'DecisionPlot', [{ label: 'Recommended', count: 2, color: 'var(--primary)' }], 'count'],
  ['analytics/platform/platform-analytics-plots.tsx', 'JobModePlot', [{ mode: 'Research', count: 2 }], 'count'],
  ['teams/workspace/team-score-trend-plot.tsx', 'TeamScoreTrendPlot', [{ date: '10-01', avgScore: 0, reports: 2 }], 'avgScore'],
  ['admin/comparison/group-analytics-plots.tsx', 'LeaderboardPlot', [{ name: 'Test', fullName: 'Full name', score: 0, rank: 1, passRate: '100%' }], 'score'],
  ['admin/comparison/group-analytics-plots.tsx', 'StatusMixPlot', [{ name: 'Completed', value: 2, color: 'var(--primary)' }], 'value'],
  ['admin/comparison/group-analytics-plots.tsx', 'DecisionMixPlot', [{ name: 'Recommended', value: 2, color: 'var(--primary)' }], 'value'],
  ['admin/comparison/group-analytics-plots.tsx', 'ReviewerCoveragePlot', [{ name: 'Test', fullName: 'Full name', evaluations: 2 }], 'evaluations'],
  ['admin/comparison/group-analytics-plots.tsx', 'ScoreDistributionPlot', [{ bucket: '0–5', submissions: 2 }], 'submissions'],
  ['admin/comparison/deck-results-plots.tsx', 'ReviewerScoresPlot', [{ name: 'Test', fullName: 'Full name', score: 0 }], 'score'],
  ['admin/comparison/deck-results-plots.tsx', 'ReviewerDecisionsPlot', [{ name: 'Recommended', value: 2, color: 'var(--primary)' }], 'value'],
  ['research/research-era-plot.tsx', 'ResearchEraPlot', [{ era: 'Pilot', complete: 1, complete_with_caveats: 2, partial: 3, planned: 4, blocked: 5, invalidated: 6 }], 'complete'],
]
for (const [file, name, data, key] of plotCases) test('deferred plot retains source data, dimensions and plotted key: ' + name, () => {
  const Plot = loadWebSource('components/' + file)[name], tree = Plot({ data, scoreScaleMax: 100, scoreMax: 100 })
  const children = nodes(tree)
  const container = children.find(node => node.props.height === '100%' && node.props.width === '100%')
  assert.ok(container, 'The plot must retain a full-size responsive chart container, including inside a layout wrapper')
  assert.ok(children.some(node => node.props.data === data)); assert.ok(children.some(node => node.props.dataKey === key))
  const plot = children.find(node => Object.hasOwn(node.props, 'accessibilityLayer'))
  assert.ok(plot); assert.equal(plot.props.accessibilityLayer, false)
  if (name === 'TeamScoreTrendPlot') assert.deepEqual(children.find(node => node.props.domain).props.domain, [0, 100])
  if (['LeaderboardPlot', 'ReviewerScoresPlot'].includes(name)) assert.deepEqual(children.find(node => node.props.domain).props.domain, [0, 10])
  if (['ScoreTrendPlot', 'CriteriaPlot'].includes(name)) assert.deepEqual(children.find(node => node.props.domain).props.domain, [0, 100])
})
test('research plot preserves all six evidence statuses rather than collapsing caveated/invalidated work', () => {
  const { ResearchEraPlot } = loadWebSource('components/research/research-era-plot.tsx')
  const bars = nodes(ResearchEraPlot({ data: [] })).filter(node => node.props.stackId === 'status')
  assert.deepEqual(bars.map(node => node.props.dataKey), ['complete', 'complete_with_caveats', 'partial', 'planned', 'blocked', 'invalidated'])
})
for (const file of ['components/analytics/platform/platform-analytics-charts.tsx', 'components/admin/comparison/group-analytics.tsx', 'components/admin/comparison/deck-results-drawer.tsx', 'components/research/research-catalog-screen.tsx', 'app/user/teams/[id]/analysis/page.tsx']) test('feature owner retains immediate data tables and only asynchronously imports its plot module: ' + file, () => {
  const source = readFileSync(new URL('../src/' + file, import.meta.url), 'utf8')
  assert.doesNotMatch(source, /from ['"]recharts['"]|from ['"][^'"]*-plots?['"]|from ['"][^'"]*-plot['"]/)
  assert.match(source, /import\(/); assert.match(source, /<DeferredChart/); assert.match(source, /<ChartDataTable|<AnalyticsDataTable|<table|<Table /)
})

const report = { evaluation_jobs: { model_snapshot: { score_max: 10 } }, report_id: 'r1', deck_id: 'd1', average_score: 7, pass_rate: 0.5, decision: 'recommended', created_at: '2026-10-01T12:00:00Z' }
function analyticsFixture({ scope = null, held = [], fail = null, denied = false, responses = {} } = {}) {
  const started = [], queries = [], gates = new Map(held.map(name => [name, deferred()]))
  const defaults = (name, query) => {
    if (Object.hasOwn(responses, name)) return typeof responses[name] === 'function' ? responses[name](query) : responses[name]
    if (name.startsWith('count:')) return { count: 3, data: null, error: null }
    return { count: 1, error: fail === name ? { message: 'private source failure' } : null, data: {
      scope: [{ deck_id: 'd1' }], reports: [report], reviewers: [{ reviewer_evaluation_id: 'v1', report_id: 'r1', judge_id: 'J101', custom_judge_id: null, overall_score: 6, criterion_scores: { test: 6 }, created_at: report.created_at }],
      legacy: [{ evaluation_id: 'e1', overall_score: 8, evaluation_source: 'human', criterion_scores: { test: 8 }, created_at: report.created_at }],
      metadata: [{ deck_id: 'd1', teams: { team_name: 'Test team' } }],
      activity: [{ deck_id: 'd1', version: 'v1', status: 'completed', created_at: report.created_at, teams: { team_name: 'Test team' } }],
    }[name] }
  }
  const db = { from(table) {
    const q = { table, ops: [] }; queries.push(q)
    const builder = {}
    for (const name of ['select', 'eq', 'in', 'order', 'limit', 'range']) builder[name] = (...args) => { q.ops.push([name, ...args]); return builder }
    builder.then = (resolve, reject) => {
      const select = q.ops.find(op => op[0] === 'select')
      const name = select?.[2]?.head ? 'count:' + table + (table === 'cohort_members' ? ':' + q.ops.find(op => op[0] === 'eq')[2] : '')
        : { evaluation_reports: 'reports', reviewer_evaluations: 'reviewers', evaluations: 'legacy' }[table]
          ?? (select[1] === 'deck_id' ? 'scope' : select[1] === 'deck_id, teams(team_name)' ? 'metadata' : 'activity')
      started.push(name)
      return (gates.has(name) ? gates.get(name).promise : Promise.resolve()).then(() => defaults(name, q)).then(resolve, reject)
    }
    return builder
  } }
  const api = loadWebSource('app/api/admin/analytics/route.ts', {
    '@/lib/server-auth': { adminRoles: () => ['super_admin', 'team_admin'], requireRole: async () => ({ role: scope ? 'team_admin' : 'super_admin', user: { id: 'actor' }, supabase: db }) },
    '@/lib/workspace/cohort-utils': { assertCohortOwnership: async () => !denied, getAdminCohortIds: async () => scope ? [scope] : [] },
  })
  return { started, queries, release: name => gates.get(name)?.resolve(), run: compact => api.GET(new Request('https://example.invalid/api/admin/analytics?' + (scope ? 'cohort_id=' + scope + '&' : '') + (compact ? 'compact=1' : ''))) }
}
test('scoped count requests start in one wave and report reads wait until every required count completes', async () => {
  const names = ['count:decks', 'count:evaluation_jobs', 'count:assignments', 'count:cohort_members:entrepreneur', 'count:cohort_members:evaluator']
  const f = analyticsFixture({ scope: 'c1', held: names }), response = f.run(true)
  await tick(); assert.deepEqual(f.started, names)
  for (const name of names.slice(0, -1)) f.release(name)
  await tick(); assert.deepEqual(f.started, names)
  f.release(names.at(-1)); assert.equal((await response).status, 200)
  for (const q of f.queries.slice(0, 5)) assert.ok(q.ops.some(op => op[0] === 'in' && op[1] === 'cohort_id' && op[2][0] === 'c1'))
})
test('reviewers, legacy evaluations, names and recent activity all start before any one source finishes', async () => {
  const names = ['reviewers', 'legacy', 'metadata', 'activity'], f = analyticsFixture({ held: names }), response = f.run(false)
  await tick(); assert.deepEqual(f.started.slice(-4).sort(), [...names].sort())
  f.release('activity'); f.release('metadata'); f.release('legacy'); await tick()
  f.release('reviewers')
  const result = await response, data = await result.json()
  assert.equal(result.status, 200); assert.equal(data.totalReports, 1); assert.equal(data.averageScore, 7); assert.equal(data.scoreScaleMax, 10)
  assert.deepEqual(data.criteriaPerformance, [], 'Unproven legacy scale must not be blended with agent rubric scores')
  assert.equal(data.recentReports[0].team_name, 'Test team'); assert.equal(data.recentActivity[0].team_name, 'Test team')
  assert.ok(f.queries.find(q => q.table === 'evaluation_reports').ops.some(op => op[0] === 'limit' && op[1] === 200))
  assert.ok(f.queries.find(q => q.table === 'evaluations').ops.some(op => op[0] === 'limit' && op[1] === 1000))
})
for (const source of ['reviewers', 'legacy', 'metadata', 'activity']) test('a parallel required-source failure is unavailable, not partial success or leaked diagnostics: ' + source, async () => {
  const f = analyticsFixture({ fail: source }), response = await f.run(false), data = await response.json()
  assert.equal(response.status, 503); assert.deepEqual(data, { error: 'Analytics unavailable. Please retry.' })
})
test('compact dashboard responses still omit detailed reviewer/legacy/metadata reads and preserve their envelope', async () => {
  const f = analyticsFixture(), response = await f.run(true), data = await response.json()
  assert.equal(response.status, 200); assert.equal(data.scoreScaleMax, 10); assert.equal(data.averageScore, 7)
  assert.deepEqual(data.criteriaPerformance, []); assert.deepEqual(data.recentReports, [])
  assert.ok(!f.started.some(name => ['reviewers', 'legacy', 'metadata'].includes(name)))
  assert.equal(f.started.length, 5)
})
test('ownership denial occurs before any source query is created or started', async () => {
  const f = analyticsFixture({ scope: 'foreign', denied: true })
  assert.equal((await f.run(false)).status, 403); assert.deepEqual(f.queries, []); assert.deepEqual(f.started, [])
})

test('Scout and discovery runtime imports survive production trace exclusions', () => {
  const webRoot = fileURLToPath(new URL('../', import.meta.url))
  const config = JSON.parse(execFileSync(process.execPath, [
    '--experimental-strip-types', '--no-warnings', '--input-type=module', '-e',
    'import config from "./next.config.ts"; console.log(JSON.stringify(config))',
  ], { cwd: webRoot, encoding: 'utf8' }))
  const routes = {
    '/api/user/dashboard-assistant': ['groq-sdk/index.js', 'groq-sdk/index.mjs'],
    '/api/user/evaluation-profile-assistant': ['groq-sdk/index.js', 'groq-sdk/index.mjs', 'pdf-parse-fork/index.js'],
    '/api/user/versions/[versionId]/growth/competitors/research': ['groq-sdk/index.js', 'groq-sdk/index.mjs', 'pdf-parse-fork/index.js', 'openai/index.mjs'],
  }
  // Use Next's matcher/options, including route globs and absolute file globs.
  // Check logical package paths: pnpm needs these links even if real files remain.
  for (const [route, imports] of Object.entries(routes)) {
    const excludes = Object.entries(config.outputFileTracingExcludes ?? {})
      .filter(([glob]) => picomatch(glob, { dot: true, contains: true })(route))
      .flatMap(([, globs]) => globs.map(glob => path.join(webRoot, glob)))
    const excluded = picomatch(excludes, { dot: true, contains: true })
    for (const file of imports) {
      assert.equal(excluded(path.join(webRoot, 'node_modules', file)), false, `${route} must retain ${file}`)
    }
  }
})

// Deliberately non-credential strings only; no authentication call uses them.
const configuration = { NEXT_PUBLIC_SUPABASE_URL: 'https://project.example.invalid', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'configuration-fixture' }
test('release environment loading delegates production precedence to Next, scoped to the web app without value logging', () => {
  const calls = []
  loadReleaseEnvironment((...args) => { calls.push(args) })
  assert.equal(calls.length, 1); assert.ok(calls[0][0].endsWith('/apps/web')); assert.equal(calls[0][1], false)
  assert.equal(typeof calls[0][2].info, 'function'); assert.equal(typeof calls[0][2].error, 'function')
})
test('release checks fail before running commands when required configuration is absent', () => {
  const logs = []
  assert.equal(verifyRelease({ environment: {}, run: () => assert.fail('Unexpected command'), report: line => logs.push(line) }), 2)
  assert.ok(logs.some(line => line.includes('NEXT_PUBLIC_SUPABASE_URL'))); assert.ok(logs.some(line => line.includes('NEXT_PUBLIC_SUPABASE_ANON_KEY')))
})
for (const url of ['', 'not a URL', 'http://project.example.invalid', 'https://user:password@project.example.invalid', 'https://project.example.invalid?key=secret', 'https://project.example.invalid#secret']) test('release URL checks reject unsafe/missing input without echoing its value: ' + url.split(':')[0], () => {
  const errors = releaseConfigurationErrors({ ...configuration, NEXT_PUBLIC_SUPABASE_URL: url })
  assert.ok(errors.length); if (url) assert.ok(!errors.join(' ').includes(url))
})
for (const url of ['https://project.example.invalid', 'http://localhost:54321', 'http://127.0.0.1:54321']) test('release configuration permits a normal HTTPS or explicit local Supabase URL: ' + new URL(url).hostname, () => assert.deepEqual(releaseConfigurationErrors({ ...configuration, NEXT_PUBLIC_SUPABASE_URL: url }), []))
for (const key of ['sb_secret_private-fixture', 'header.' + Buffer.from(JSON.stringify({ role: 'service_role' })).toString('base64url') + '.signature']) test('privileged key cannot be included in a public build variable: ' + key.split('.')[0], () => {
  const errors = releaseConfigurationErrors({ ...configuration, NEXT_PUBLIC_SUPABASE_ANON_KEY: key })
  assert.ok(errors.some(error => error.includes('privileged'))); assert.ok(!errors.join(' ').includes(key))
})
test('release runner preserves failing status and does not execute subsequent stages', () => {
  const calls = []
  assert.equal(verifyRelease({ environment: configuration, report: () => {}, run: (...args) => { calls.push(args); return { status: calls.length === 2 ? 9 : 0 } } }), 9)
  assert.equal(calls.length, 2); assert.equal(calls[0][2].env.NEXT_TELEMETRY_DISABLED, '1')
})
test('release runner checks all offline stages and build; a killed process is not a successful check', () => {
  let calls = 0
  assert.equal(verifyRelease({ environment: configuration, report: () => {}, run: () => { calls++; return { status: 0 } } }), 0)
  assert.equal(calls, releaseStages.length); assert.deepEqual(releaseStages.at(-1), ['npm', ['run', 'build']])
  assert.equal(verifyRelease({ environment: configuration, report: () => {}, run: () => ({ status: null, signal: 'SIGTERM' }) }), 1)
})
test('bundle measurement includes every ancestor layout and deduplicates shared assets', () => {
  const manifest = { pages: { '/layout': ['root.js', 'shared.js'], '/user/layout': ['user.js', 'shared.js'], '/user/teams/[id]/layout': ['team.js'], '/user/teams/[id]/page': ['route.js', 'shared.js', 'style.css'] } }
  assert.deepEqual(routeClientFiles(manifest, '/user/teams/[id]/page'), ['root.js', 'route.js', 'shared.js', 'team.js', 'user.js'])
  const reads = [], result = measureClientBundles(manifest, file => { reads.push(file); return Buffer.from('test data') })
  assert.equal(result.length, 1); assert.equal(result[0].files, 5); assert.equal(result[0].rawBytes, 45); assert.equal(reads.length, 5)
})
test('missing compiler entries/assets fail measurement instead of reporting a smaller successful bundle', () => {
  assert.throws(() => routeClientFiles({ pages: {} }, '/missing/page'))
  assert.throws(() => measureClientBundles({ pages: { '/page': ['missing.js'] } }, () => { throw new Error('Missing asset') }))
})

test('team analytics scopes reports and legacy rows through FK joins rather than capped deck ID discovery', async () => {
  const f = analyticsFixture({ scope: 'c1' })
  assert.equal((await f.run(false)).status, 200)
  const reports = f.queries.find(q => q.table === 'evaluation_reports').ops
  const legacy = f.queries.find(q => q.table === 'evaluations').ops
  assert.match(reports.find(op => op[0] === 'select')[1], /decks!inner\(cohort_id\)/)
  assert.ok(reports.some(op => op[0] === 'in' && op[1] === 'decks.cohort_id' && op[2][0] === 'c1'))
  assert.match(legacy.find(op => op[0] === 'select')[1], /assignments!inner\(deck_id, decks!inner\(cohort_id\)\)/)
  assert.ok(legacy.some(op => op[0] === 'in' && op[1] === 'assignments.decks.cohort_id'))
  assert.ok(!f.queries.some(q => q.table === 'decks' && q.ops.some(op => op[0] === 'select' && op[1] === 'deck_id')))
})
test('sample coverage discloses complete report/legacy windows, exact available totals and unchanged score policy', async () => {
  const reports = Array.from({ length: 200 }, (_, i) => ({ ...report, report_id: `r${i}` }))
  const legacy = Array.from({ length: 1000 }, (_, i) => ({ evaluation_id: `e${i}`, overall_score: 8, created_at: report.created_at }))
  const f = analyticsFixture({ responses: {
    reports: { data: reports, count: 350, error: null }, legacy: { data: legacy, count: 1200, error: null },
  } })
  const response = await f.run(false), data = await response.json()
  assert.equal(response.status, 200); assert.equal(data.totalReports, 200); assert.equal(data.averageScore, 7)
  assert.deepEqual(data.coverage, { reportLimit: 200, reportsReturned: 200, reportsAvailable: 350, reportsSampled: true,
    legacyLimit: 1000, legacyReturned: 1000, legacyAvailable: 1200, legacySampled: true,
    reviewerRows: 1, reviewerDetailsIncluded: true, scoresNormalized: false, scoreScaleMax: 10, scoreAggregatesWithheld: false,
    judgeOwnedReportsExcluded: 0, snapshot: 'independent_reads' })
})
test('reviewer detail pages include rows beyond the Supabase page boundary', async () => {
  const rows = Array.from({ length: 501 }, (_, i) => ({ reviewer_evaluation_id: `v${i}`, report_id: 'r1', judge_id: 'J101', overall_score: 6, created_at: report.created_at }))
  const ranges = []
  const f = analyticsFixture({ responses: { reviewers: q => {
    const [, from, to] = q.ops.filter(op => op[0] === 'range').at(-1)
    ranges.push([from, to]); return { data: rows.slice(from, to + 1), count: rows.length, error: null }
  } } })
  const response = await f.run(false), data = await response.json()
  assert.equal(response.status, 200); assert.equal(data.coverage.reviewerRows, 501)
  assert.deepEqual(ranges, [[0, 499], [500, 999]])
})
for (const [name, responses] of [
  ['missing report count', { reports: { data: [report], count: null, error: null } }],
  ['truncated report window', { reports: { data: [report], count: 2, error: null } }],
  ['truncated legacy window', { legacy: { data: [{ evaluation_id: 'e1' }], count: 2, error: null } }],
  ['truncated reviewer page', { reviewers: { data: [{ reviewer_evaluation_id: 'v1' }], count: 2, error: null } }],
]) test('incomplete team analytics fail explicitly rather than masquerading as a valid sample: ' + name, async () => {
  const f = analyticsFixture({ responses }), response = await f.run(false)
  assert.equal(response.status, 503); assert.deepEqual(await response.json(), { error: 'Analytics unavailable. Please retry.' })
})

import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

const contracts = loadWebSource('lib/workspace/submissions/growth/contracts.ts')
const actions = loadWebSource('lib/workspace/submissions/growth/actions.ts')
const competitors = loadWebSource('lib/workspace/submissions/growth/competitors.ts')
const discovery = loadWebSource('lib/workspace/submissions/growth/competitor-research.ts')
const opportunities = loadWebSource('lib/workspace/submissions/growth/opportunities.ts')
const A = '11111111-1111-4111-8111-111111111111', V = '22222222-2222-4222-8222-222222222222'
const T = '2026-10-26T18:43:53.000Z'
const context = { name: 'Our startup', description: 'Software to help university program managers review startup applications.', customer: 'University program managers', market: 'Startup evaluation software', geography: 'Worldwide' }
const report = (patch = {}) => ({ evaluation_id: 'judge-a', raw_response: { pipeline: 'judge_owned_shared_evidence' },
  visual_evidence: [{ rubric_id: 'evidence_traction', rubric_name: 'Evidence and traction', score: 4,
    criterion_scores: { quant_metrics: null, customer_validation: 4 }, criterion_reasoning: { quant_metrics: 'A source was unreadable.', customer_validation: 'No interviews shown.' }, slide_references: [{ slide_number: 'page-2' }] }], ...patch })
const local = (patch = {}) => ({ id: 'manual-one', companyName: 'Example', sourceUrl: 'https://example.com', companySummary: 'Manual description', similarity: 'Similar customer', difference: 'A hypothesis', nextTest: 'Interview customers', updatedAt: T, ...patch })
const resource = (section, patch = {}) => ({ data: contracts.emptySection(section), revision: 0, updatedAt: null, ready: true, loaded: true, loading: false, saving: false, error: null, blocked: false, save: async () => true, reload() {}, ...patch })
const render = (Component, props) => renderToStaticMarkup(React.createElement(Component, props))

test('actions preserve unavailable criteria alongside assessed criteria, all priorities and judge provenance', () => {
  const result = actions.evaluationActionCandidates([report(), report({ evaluation_id: 'judge-b' })])
  assert.equal(result.length, 2)
  assert.equal(result[0].criterionId, 'quant_metrics')
  assert.equal(result[0].priority, 'High')
  assert.match(result[0].title, /readable evidence/)
  assert.deepEqual(result[0].reportIds, ['judge-a', 'judge-b'])
  assert.deepEqual(result[0].references, ['Category reference: Page 2'])
  assert.equal(result[1].criterionId, 'customer_validation')
  assert.deepEqual(actions.evaluationActionCandidates([report({ raw_response: {} })]), [])
})
test('feedback merge never changes completion, user edits or older report references', () => {
  const candidate = actions.evaluationActionCandidates([report()])[0]
  const saved = { ...candidate, title: 'My revised task', status: 'done', notes: 'Evidence collected', reportIds: ['earlier-run'] }
  const merged = actions.mergeEvaluationActions([saved], [candidate])
  assert.equal(merged.length, 1); assert.equal(merged[0].status, 'done'); assert.equal(merged[0].title, 'My revised task')
  assert.deepEqual(merged[0].reportIds, ['earlier-run', 'judge-a'])
  assert.deepEqual(saved.reportIds, ['earlier-run'])
})
test('growth contracts reject impossible dates, unsafe sources, duplicates and corrupted documents', () => {
  const task = actions.newGrowthAction({ id: 'a', title: 'A task', origin: 'manual', sourceId: '' })
  assert.throws(() => contracts.parseSection('actions', { items: [task, task] }))
  assert.throws(() => contracts.parseSection('actions', { items: [{ ...task, dueDate: '2027-02-30' }] }))
  assert.throws(() => contracts.parseSection('actions', { items: [{ ...task, status: 'unknown' }] }))
  for (const url of ['javascript:alert(1)', 'file:///tmp/a', 'http://127.0.0.1/x', 'http://169.254.169.254', 'http://localhost/x', 'https://name:secret@example.com', 'http://[::1]/', 'https://example.com:8080']) assert.equal(contracts.publicSourceUrl(url), false)
  assert.equal(contracts.publicSourceUrl('https://vendor.example.com/product'), true)
})
test('local-note import preserves saved edits and refuses to truncate over-limit imports', () => {
  const saved = competitors.upgradeLocalComparison(local({ companySummary: 'Saved server edit' }))
  assert.equal(competitors.mergeLocalComparisons([saved], [local()])[0].companySummary, 'Saved server edit')
  const entries = Array.from({ length: 5 }, (_, i) => local({ id: String(i), companyName: `Company ${i}` }))
  assert.throws(() => competitors.mergeLocalComparisons([saved], entries), /Nothing was removed/)
  assert.equal(saved.companySummary, 'Saved server edit')
})
const quote = 'Our platform helps university teams manage applications and reviews.'
const documents = [{ id: 'S1', title: 'Vendor product', url: 'https://vendor.example.com/product', content: quote + ' Plans start at $40 per month.' }]
const company = (patch = {}) => ({ name: 'Vendor', website: 'https://vendor.example.com', kind: 'Direct',
  summary: { text: 'Application and review software for university teams.', sourceId: 'S1', quote }, pricing: null,
  reason: 'Serves the same program managers.', proposedDifference: 'Our workflow may offer a more specialized evaluation.', nextTest: 'Ask managers to compare the workflows.', supportingSourceIds: [], ...patch })
const result = (companies) => discovery.groundedCompetitorResult({ output: { companies }, documents, context, requestId: V, checkedAt: T, queries: ['public query'], warnings: [] })
test('discovery retains matching company-site evidence, removes duplicate companies and rejects invented sources/quotes', () => {
  const output = result([company(), company({ name: 'Same vendor' }), company({ name: 'Fake', website: 'https://fake.example.com' }), company({ name: 'No quote', website: 'https://other.example.com', summary: { text: 'Unsupported', sourceId: 'invented', quote } })])
  assert.equal(output.candidates.length, 1)
  assert.equal(output.candidates[0].sources[0].quote, quote)
  assert.equal(output.candidates[0].origin, 'research')
  assert.match(output.candidates[0].pricing, /Unknown/)
  assert.equal(result([company({ summary: { text: 'Invented claim', sourceId: 'S1', quote: 'This sentence never occurred in the retrieved page.' } })]).candidates.length, 0)
})
test('unsupported pricing stays unknown and the startup itself is excluded', () => {
  const pricing = { text: '$1 per month', sourceId: 'S1', quote: 'This is not the price in the source document.' }
  assert.match(result([company({ pricing })]).candidates[0].pricing, /Unknown/)
  const citedPrice = { text: 'An invented $1 per month', sourceId: 'S1', quote: 'Plans start at $40 per month.' }
  assert.equal(result([company({ pricing: citedPrice })]).candidates[0].pricing, 'Plans start at $40 per month.')
  assert.equal(result([company({ name: context.name })]).candidates.length, 0)
  assert.equal(discovery.competitorQueries(context).length, 3)
  assert.ok(discovery.competitorQueries(context).every(query => query.length <= 700))
})
test('opportunity snapshots retain application history after expiry and stale sources stop being suggested', () => {
  const catalog = loadWebSource('lib/workspace/submissions/startup-opportunities.ts')
  const at = new Date('2026-10-27T00:00:00Z')
  const profile = { sector: 'health', stage: 'prototype', attendance: 'anywhere', impact: true }
  const matches = opportunities.currentOpportunitySuggestions(profile, at)
  assert.ok(matches.some(item => item.id === 'mit-solve-health-2027'))
  const snapshot = opportunities.snapshotOpportunity(matches[0])
  const saved = { opportunity: snapshot, status: 'applied', notes: 'Submitted' }
  assert.match(opportunities.savedOpportunityState(saved, Date.parse('2027-01-01')), /Deadline passed/)
  assert.equal(saved.status, 'applied')
  const stale = [{ ...matches[0], verifiedAt: '2026-01-01T00:00:00.000Z' }]
  assert.deepEqual(opportunities.currentOpportunitySuggestions(profile, at, stale), [])
  assert.equal(catalog.STARTUP_OPPORTUNITIES.length, 6)
})

function sectionFixture(fetcher, props = {}) {
  return hookCommandFixture('lib/workspace/submissions/growth/use-growth-section.ts', 'useGrowthSection', { actorId: A, versionId: V, section: 'actions', ...props }, { '@/lib/api-client': { authFetch: fetcher } })
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const emptyResponse = () => json({ data: { items: [] }, revision: 0, updatedAt: null })
test('section hook saves acknowledged server data and blocks rapid duplicate commands', async t => {
  let writes = 0, resolve
  const pending = new Promise(done => { resolve = done })
  const f = sectionFixture(async (_url, init) => {
    if (init.method !== 'PATCH') return emptyResponse()
    writes++; await pending
    const request = JSON.parse(init.body)
    return json({ data: request.data, revision: request.revision + 1, updatedAt: T, write_committed: true })
  })
  t.after(() => f.unmount())
  let state = await f.settle()
  const task = actions.newGrowthAction({ id: 'task', title: 'Collect proof', origin: 'manual', sourceId: '' })
  const saving = state.save({ items: [task] })
  assert.equal(await state.save({ items: [task] }), false)
  resolve(); assert.equal(await saving, true)
  state = f.render(); assert.equal(writes, 1); assert.equal(state.data.items[0].title, 'Collect proof'); assert.equal(state.revision, 1)
})
for (const mode of ['conflict', 'lost-response', 'bad-ack']) test('section hook retains saved state and requires reload after '+mode, async t => {
  let reads = 0
  const f = sectionFixture(async (_url, init) => {
    if (init.method !== 'PATCH') { reads++; return emptyResponse() }
    if (mode === 'lost-response') throw new Error('connection lost')
    return mode === 'conflict' ? json({ error: 'Changed elsewhere', write_committed: false }, 409) : json({ data: { items: [] }, revision: 1 })
  })
  t.after(() => f.unmount())
  const ready = await f.settle()
  assert.equal(await ready.save({ items: [] }), false)
  assert.equal(f.render().blocked, true); assert.equal(f.render().data.items.length, 0)
  assert.equal(await ready.save({ items: [] }), false)
  f.render().reload(); assert.equal((await f.settle()).ready, true); assert.equal(reads, 2)
})
test('known transaction rejection can retry; unreadable reads never become editable empty documents', async t => {
  const rejected = sectionFixture(async (_url, init) => init.method === 'PATCH' ? json({ error: 'Invalid details', write_committed: false }, 400) : emptyResponse())
  const failed = sectionFixture(async () => json({ data: { items: [{}] }, revision: 1, updatedAt: T }))
  t.after(() => { rejected.unmount(); failed.unmount() })
  const good = await rejected.settle(); assert.equal(await good.save({ items: [] }), false); assert.equal(rejected.render().ready, true)
  const bad = await failed.settle(); assert.equal(bad.ready, false); assert.equal(await bad.save({ items: [] }), false)
})
test('actor/version changes, A-to-B-to-A and unmounts invalidate old save callbacks', async () => {
  let writes = 0
  const f = sectionFixture(async (_url, init) => { if (init.method === 'PATCH') writes++; return emptyResponse() })
  const original = await f.settle()
  const newProps = { actorId: V, versionId: V, section: 'actions' }
  assert.equal(f.render(newProps).loaded, false)
  await f.settle()
  assert.equal(await original.save({ items: [] }), false)
  await f.settle({ actorId: A, versionId: V, section: 'actions' })
  assert.equal(await original.save({ items: [] }), false)
  const latest = f.render(); f.unmount(); assert.equal(await latest.save({ items: [] }), false); assert.equal(writes, 0)
})
test('action UI displays provenance, saved completion and real edit controls without invoking a provider', () => {
  const { SubmissionActionPlan } = loadWebSource('components/submissions/submission-action-plan.tsx')
  const task = { ...actions.evaluationActionCandidates([report()])[0], status: 'done', notes: 'Recorded evidence' }
  const html = render(SubmissionActionPlan, { reports: [report()], resource: resource('actions', { data: { items: [task] } }), materialUrl: 'https://example.com/pitch.pdf' })
  assert.match(html, /Action plan/); assert.match(html, /1 of 2 completed/); assert.match(html, /Update action/)
  assert.match(html, /Open submission evidence/); assert.doesNotMatch(html, /ArrowUpRight/)
})
test('competitor UI shows source-backed manual rows and safely escaped text', () => {
  const { CompetitorComparisons } = loadWebSource('components/submissions/competitor-comparisons.tsx')
  const entry = competitors.upgradeLocalComparison(local({ companyName: '<script>name</script>' }))
  const html = render(CompetitorComparisons, { actorId: A, versionId: V, resource: resource('competitors', { data: { context, entries: [entry], dismissed: [] } }), addAction: async () => true })
  assert.match(html, /&lt;script&gt;name/); assert.match(html, /Company source/); assert.match(html, /Add validation task/)
  assert.doesNotMatch(html, /Saved only in this browser/)
})
test('opportunity UI retains saved applications even while no current suggestions are available', () => {
  const { StartupOpportunities } = loadWebSource('components/submissions/startup-opportunities.tsx')
  const catalog = loadWebSource('lib/workspace/submissions/startup-opportunities.ts')
  const opportunity = opportunities.snapshotOpportunity({ ...catalog.STARTUP_OPPORTUNITIES[0], reason: 'Sector and stage match' })
  const html = render(StartupOpportunities, { resource: resource('opportunities', { data: { profile: { sector: '', stage: '', attendance: '', impact: false }, shortlist: [{ opportunity, status: 'applied', notes: 'Our saved note' }] } }), addAction: async () => true })
  assert.match(html, /Saved applications/); assert.match(html, /Applied/); assert.match(html, /Our saved note/)
})

test('research uses only the fixed search endpoint, tolerates partial search failures and validates model citations', async t => {
  const priorSearchKey = process.env.TAVILY_API_KEY, priorModelKey = process.env.GROQ_API_KEY
  process.env.TAVILY_API_KEY = 'offline-search-fixture'; process.env.GROQ_API_KEY = 'offline-model-fixture'
  t.after(() => {
    if (priorSearchKey === undefined) delete process.env.TAVILY_API_KEY; else process.env.TAVILY_API_KEY = priorSearchKey
    if (priorModelKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = priorModelKey
  })
  let requests = 0, modelCalls = 0
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url, 'https://api.tavily.com/search')
    assert.equal(init.redirect, 'error')
    const body = JSON.parse(init.body)
    assert.equal(body.include_answer, false); assert.equal(body.auto_parameters, false); assert.equal(body.max_results, 6)
    if (++requests === 2) return new Response('', { status: 429 })
    return json({ results: [{ url: documents[0].url, title: documents[0].title, raw_content: documents[0].content }] })
  })
  const provider = loadWebSource('lib/workspace/submissions/growth/research-provider.ts', {
    'groq-sdk': { __esModule: true, default: class { chat = { completions: { create: async () => { modelCalls++; return { choices: [{ message: { content: JSON.stringify({ companies: [company()] }) }, finish_reason: 'stop' }] } } } } } },
  })
  const output = await provider.discoverCompetitors(context, V)
  assert.equal(requests, 3); assert.equal(modelCalls, 1); assert.equal(output.candidates.length, 1)
  assert.match(output.warnings.join(' '), /One search failed/)
})
test('all search failures do not become successful empty research or invoke the model', async t => {
  const priorSearchKey = process.env.TAVILY_API_KEY, priorModelKey = process.env.GROQ_API_KEY
  process.env.TAVILY_API_KEY = 'offline'; process.env.GROQ_API_KEY = 'offline'
  t.after(() => { if (priorSearchKey === undefined) delete process.env.TAVILY_API_KEY; else process.env.TAVILY_API_KEY = priorSearchKey; if (priorModelKey === undefined) delete process.env.GROQ_API_KEY; else process.env.GROQ_API_KEY = priorModelKey })
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }))
  let modelCalls = 0
  const provider = loadWebSource('lib/workspace/submissions/growth/research-provider.ts', { 'groq-sdk': { __esModule: true, default: class { constructor() { modelCalls++ } } } })
  await assert.rejects(provider.discoverCompetitors(context, V), /All web searches failed/)
  assert.equal(modelCalls, 0)
})
test('API denies unauthorized growth access before reads or research and does not trust the client actor', async () => {
  const { NextRequest } = await import('next/server.js')
  let reads = 0
  const db = { rpc: async () => ({ data: false, error: null }), from: () => { reads++; throw Error('unexpected read') } }
  const route = loadWebSource('app/api/user/versions/[versionId]/growth/[section]/route.ts', { '@/lib/server-auth': { requireAuth: async () => ({ user: { id: A }, supabase: db }) } })
  const response = await route.GET(new NextRequest('https://app.example.com/api/read'), { params: Promise.resolve({ versionId: V, section: 'actions' }) })
  assert.equal(response.status, 403); assert.equal(reads, 0)
})
test('API saves enforce server validation and reject unknown commit acknowledgements', async () => {
  const { NextRequest } = await import('next/server.js')
  let saves = 0
  const db = { rpc: async name => name === 'workspace_security_deck' ? { data: true } : (++saves, { data: { revision: 1 } }) }
  const route = loadWebSource('app/api/user/versions/[versionId]/growth/[section]/route.ts', { '@/lib/server-auth': { requireAuth: async () => ({ user: { id: A }, supabase: db }) } })
  const request = data => new NextRequest('https://app.example.com/api/save', { method: 'PATCH', body: JSON.stringify(data) })
  const params = { params: Promise.resolve({ versionId: V, section: 'actions' }) }
  assert.equal((await route.PATCH(request({ revision: 0, data: { items: [{}] } }), params)).status, 400)
  assert.equal(saves, 0)
  const response = await route.PATCH(request({ revision: 0, data: { items: [] } }), params)
  assert.equal(response.status, 503); assert.equal((await response.json()).write_committed, 'unknown'); assert.equal(saves, 1)
})
test('comparison editor keeps the entered draft open after a failed save', async () => {
  let closed = 0, saved
  const initial = competitors.upgradeLocalComparison(local())
  const f = hookCommandFixture('components/submissions/competitor-comparison-editor.tsx', 'CompetitorComparisonEditor', {
    initial, pending: false, error: 'Save failed', save: async entry => { saved = entry; return false }, onClose: () => { closed++ },
  })
  const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : React.isValidElement(value) ? [value, ...nodes(value.props.children)] : []
  let tree = f.render()
  const description = nodes(tree).find(node => node.props.label === 'What they do').props.children({})
  description.props.onChange({ target: { value: 'My unsaved new description' } })
  tree = f.render()
  await nodes(tree).find(node => node.type === 'form').props.onSubmit({ preventDefault() {} })
  assert.equal(closed, 0); assert.equal(saved.companySummary, 'My unsaved new description')
  assert.equal(nodes(f.render()).find(node => node.props.label === 'What they do').props.children({}).props.value, 'My unsaved new description')
  f.unmount()
})
test('saved comparison CSV retains research provenance and protects spreadsheet formulas', () => {
  const entry = { ...result([company()]).candidates[0], companyName: '=DANGER()', pricing: '@price' }
  const csv = competitors.growthCompetitorsCsv([entry])
  assert.ok(csv.includes("'=DANGER()")); assert.ok(csv.includes("'@price"))
  assert.ok(csv.includes(documents[0].url)); assert.ok(csv.includes(quote)); assert.ok(csv.includes(V))
})
test('action evidence uses criterion anchors when available and labels category-only fallbacks', () => {
  const row = report()
  row.visual_evidence[0].raw_response = { canonical_evidence: { criteria: [{ criterion_id: 'quant_metrics', evidence_ids: ['page-7'] }] } }
  const items = actions.evaluationActionCandidates([row])
  assert.deepEqual(items.find(item => item.criterionId === 'quant_metrics').references, ['Page 7'])
  assert.deepEqual(items.find(item => item.criterionId === 'customer_validation').references, ['Category reference: Page 2'])
})

import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

const A = '11111111-1111-4111-8111-111111111111', V = '22222222-2222-4222-8222-222222222222'
const T = '2026-10-27T00:00:00.000Z'
const context = { name: 'Startup', description: 'A platform helping clinics manage patient appointments.', customer: 'Clinics', market: 'Health software', geography: '' }
const contracts = loadWebSource('lib/workspace/submissions/growth/contracts.ts')
const { contextFromEvidence } = loadWebSource('lib/workspace/submissions/growth/submission-context.ts')
const programs = loadWebSource('lib/workspace/submissions/growth/program-research.ts')
const result = (patch = {}) => ({ candidates: [], opportunities: [], brief: context, queries: [], warnings: [], checkedAt: T, ...patch })
const search = (patch = {}) => ({ request_id: V, deck_id: V, actor_id: A, context, status: 'completed', result: result(), started_at: T, finished_at: T, error: null, ...patch })
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const nodes = value => Array.isArray(value) ? value.flatMap(nodes) : React.isValidElement(value) ? [value, ...nodes(value.props.children)] : []
const resource = (section, patch = {}) => ({ data: contracts.emptySection(section), revision: 0, updatedAt: null, ready: true, loaded: true, loading: false, saving: false, error: null, blocked: false, save: async () => true, reload() {}, ...patch })
const research = (patch = {}) => ({ searches: [search()], configured: true, loading: false, running: false, error: null, now: Date.parse(T), needsReload: false, requestInFlight: false, run: async () => true, reload() {}, ...patch })

test('default evaluator placeholders are replaced by saved canonical observations, never shown as a business', () => {
  const structured_evidence = { startup_name: 'Clinic team', summary: 'The original uploaded material is reviewed directly by the configured vision model in the reviewer step.', market: 'Reviewed directly from the attached original material.' }
  const extracted = contextFromEvidence({ structured_evidence, shared_evidence_ledger: { categories: [{ criteria: [
    { criterion_id: 'customer_problem', status: 'assessable', observation: 'Clinics struggle with scheduling patient appointments.' },
    { criterion_id: 'solution', status: 'assessable', observation: 'An appointment platform sends reminders and manages the queue.' },
    { criterion_id: 'missing', status: 'source_incomplete', observation: 'Not available' },
  ] }] } })
  assert.match(extracted.description, /Clinics struggle/)
  assert.match(extracted.description, /appointment platform/)
  assert.doesNotMatch(extracted.description, /reviewed directly|Not available/i)
  assert.equal(extracted.market, '')
  assert.equal(contextFromEvidence({ structured_evidence }).description, '')
  assert.equal(contextFromEvidence(null).description, '')
  assert.equal(contextFromEvidence({ structured_evidence: { summary: context.description } }).description, context.description)
})

const quote = 'Our accelerator supports teams building better health technology.'
const deadlineQuote = 'Applications close November 18, 2026.'
const documents = [{ id: 'S1', title: 'Organizer application page', url: 'https://organizer.example.org/health', content: `${quote} ${deadlineQuote}` }]
const program = (patch = {}) => ({ name: 'Health Accelerator', kind: 'Accelerator', website: documents[0].url, sourceId: 'S1', quote, deadlineDate: '2026-11-18', deadlineQuote, requirements: 'Health technology teams with a prototype; confirm participation.', reason: 'May suit a clinic software startup.', ...patch })
test('program discovery accepts only matching source excerpts and explicit current application dates', () => {
  const found = programs.groundedPrograms([program(), program(), program({ sourceId: 'invented' }), program({ website: 'https://fake.example.org' }), program({ quote: 'A quote that was never in the source document.' }), program({ deadlineDate: '2027-11-18' }), program({ deadlineDate: '2026-02-30' })], documents, T)
  assert.equal(found.length, 1)
  assert.equal(found[0].deadlineQuote, deadlineQuote)
  assert.equal(found[0].opportunity.sourceUrl, documents[0].url)
  assert.equal(contracts.researchResultSchema.parse(result({ opportunities: found })).opportunities.length, 1)
  assert.deepEqual(programs.groundedPrograms([program()], documents, '2026-11-19T00:00:00.000Z'), [])
  const opens = 'Applications open November 18, 2026.'
  assert.deepEqual(programs.groundedPrograms([program({ deadlineQuote: opens })], [{ ...documents[0], content: `${quote} ${opens}` }], T), [])
})
for (const [date, text, valid] of [
  ['2026-11-18', '18 November 2026', true], ['2026-11-18', 'Nov 18, 2026 at noon', true],
  ['2026-11-18', '2026-11-18', true], ['2026-11-18', 'November 18', false],
  ['2026-11-18', 'November 19, 2026', false], ['2026-11-18', '18 November 2027', false],
]) test(`program date ${date} is supported by its actual quote: ${text}`, () => assert.equal(programs.quotedDeadlineMatches(date, text), valid))

test('older saved research remains readable when it predates program discovery', () => {
  const old = result(); delete old.opportunities; delete old.brief
  const parsed = contracts.searchRecordSchema.parse(search({ result: old }))
  assert.deepEqual(parsed.result.opportunities, [])
})

function researchFixture(fetcher, props = [A, V, true]) {
  return hookCommandFixture('lib/workspace/submissions/growth/use-competitor-research.ts', 'useCompetitorResearch', props, { '@/lib/api-client': { authFetch: fetcher } }, { spreadArguments: true })
}
test('discovery starts automatically with no client description, saves once, and reuses the saved result on reopening', async t => {
  let posts = 0, saved = null
  const fetcher = async (_url, init) => {
    if (init.method !== 'POST') return json({ searches: saved ? [saved] : [], configured: true })
    posts++
    assert.deepEqual(Object.keys(JSON.parse(init.body)).sort(), ['refresh', 'requestId'])
    assert.equal(JSON.parse(init.body).refresh, false)
    saved = search()
    return json({ search: saved })
  }
  const f = researchFixture(fetcher); t.after(() => f.unmount())
  let state = await f.settle(); state = await f.settle()
  assert.equal(posts, 1); assert.equal(state.searches[0].status, 'completed')
  state.reload(); await f.settle(); assert.equal(posts, 1)
  const reopened = researchFixture(fetcher); t.after(() => reopened.unmount()); await reopened.settle(); assert.equal(posts, 1)
})
test('discovery never auto-repeats failed attempts and an old actor cannot refresh another version', async t => {
  let posts = 0
  const f = researchFixture(async (_url, init) => {
    if (init.method === 'POST') { posts++; return json({ error: 'Source unavailable' }, 503) }
    return json({ searches: [], configured: true })
  }); t.after(() => f.unmount())
  let state = await f.settle(); await f.settle()
  assert.equal(posts, 1); state = f.render(); assert.equal(state.needsReload, true)
  state.reload(); await f.settle(); await f.settle(); assert.equal(posts, 1)
  const old = f.render()
  await f.settle([V, A, false])
  assert.equal(await old.run(true), false)
  assert.equal(posts, 1)
})
test('disabled discovery performs no research reads or provider commands', async t => {
  const f = researchFixture(async () => { throw Error('unexpected network') }, [A, V, false]); t.after(() => f.unmount())
  const state = await f.settle(); assert.equal(await state.run(), false)
})

function database(rows, calls) {
  return {
    rpc: async (name, args) => {
      calls.push({ name, args })
      if (name === 'workspace_security_deck') return { data: true }
      if (name === 'start_submission_competitor_search') return { data: { claimed: true, search: search({ status: 'running', result: null, finished_at: null }) } }
      return { data: { ...search(), write_committed: true } }
    },
    from: table => {
      const query = { select() { return this }, eq(key, value) { calls.push({ table, key, value }); return this }, in() { return this }, order() { return this }, limit() { return this }, then(resolve) { return Promise.resolve({ data: rows[table] || [], error: null }).then(resolve) } }
      return query
    },
  }
}
test('API gets context from scoped saved evidence, claims before model work and persists the combined result', async () => {
  const { NextRequest } = await import('next/server.js')
  const calls = [], db = database({ evaluation_evidence: [{ structured_evidence: { startup_name: 'Startup', summary: context.description } }] }, calls)
  let providerCalls = 0
  const route = loadWebSource('app/api/user/versions/[versionId]/growth/competitors/research/route.ts', {
    '@/lib/server-auth': { requireAuth: async () => ({ user: { id: A }, supabase: db }) },
    '@/lib/workspace/submissions/growth/research-provider': { researchConfiguration: () => true, discoverCompetitors: async (business, id) => {
      assert.equal(calls.at(-1).name, 'start_submission_competitor_search'); assert.match(business.description, /patient appointments/); assert.equal(id, V); providerCalls++; return result()
    } },
  })
  const request = body => new NextRequest('https://app.example.org/research', { method: 'POST', body: JSON.stringify(body) })
  const params = { params: Promise.resolve({ versionId: V }) }
  assert.equal((await route.POST(request({ requestId: V, context }), params)).status, 400)
  assert.equal(providerCalls, 0)
  const response = await route.POST(request({ requestId: V }), params)
  assert.equal(response.status, 200); assert.equal(providerCalls, 1)
  assert.equal(calls.at(-1).name, 'finish_submission_competitor_search')
  assert.ok(calls.some(call => call.table === 'evaluation_evidence' && call.key === 'deck_id' && call.value === V))
})
test('API reuses persisted discovery without another provider call or quota claim', async () => {
  const { NextRequest } = await import('next/server.js')
  const calls = [], db = database({ submission_competitor_searches: [search()] }, calls)
  const route = loadWebSource('app/api/user/versions/[versionId]/growth/competitors/research/route.ts', {
    '@/lib/server-auth': { requireAuth: async () => ({ user: { id: A }, supabase: db }) },
    '@/lib/workspace/submissions/growth/research-provider': { researchConfiguration: () => true, discoverCompetitors: async () => { throw Error('unexpected provider') } },
  })
  const response = await route.POST(new NextRequest('https://app.example.org/research', { method: 'POST', body: JSON.stringify({ requestId: A }) }), { params: Promise.resolve({ versionId: V }) })
  assert.equal(response.status, 200); assert.equal((await response.json()).search.request_id, V)
  assert.deepEqual(calls.filter(call => call.name).map(call => call.name), ['workspace_security_deck'])
})

test('action completion is one acknowledged command and does not overwrite notes or provenance', async t => {
  const { newGrowthAction } = loadWebSource('lib/workspace/submissions/growth/actions.ts')
  const task = newGrowthAction({ id: 'task', title: 'Interview your target customers', origin: 'competitor', sourceId: 'vendor', notes: 'Retain this', references: ['Page 3'] })
  let saved
  const f = hookCommandFixture('components/submissions/submission-action-plan.tsx', 'SubmissionActionPlan', { reports: [], resource: resource('actions', { data: { items: [task] }, save: async data => { saved = data; return true } }) })
  t.after(() => f.unmount())
  const button = nodes(f.render()).find(node => node.props['aria-label'] === `Mark done: ${task.title}`)
  await button.props.onClick()
  assert.equal(saved.items[0].status, 'done'); assert.equal(saved.items[0].notes, 'Retain this'); assert.deepEqual(saved.items[0].references, ['Page 3'])
})
test('the shared workspace exposes keyboard-accessible tabs and zero competitor inputs', () => {
  const { SubmissionGrowthWorkspace } = loadWebSource('components/submissions/submission-growth-workspace.tsx', {
    '@/lib/workspace/submissions/growth/use-growth-section': { useGrowthSection: ({ section }) => resource(section) },
    '@/lib/workspace/submissions/growth/use-competitor-research': { useCompetitorResearch: () => research() },
    '@/components/evaluation/evaluation-results-view': { EvaluationResultsView: () => null },
  })
  const html = renderToStaticMarkup(React.createElement(SubmissionGrowthWorkspace, { actorId: A, versionId: V, reports: [], onReportSelect() {} }))
  assert.match(html, /role="tablist"/); assert.equal((html.match(/role="tabpanel"/g) || []).length, 3)
  assert.match(html, /aria-selected="true"/); assert.match(html, /Your next move/)
  assert.match(html, /Evaluate this version to discover competitors automatically/)
  assert.doesNotMatch(html, /<form|<input|<select|<textarea|Add competitor|Keep in comparison/)
})

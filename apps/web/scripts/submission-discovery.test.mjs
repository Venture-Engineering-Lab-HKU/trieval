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
  await button.props.onChange()
  assert.equal(saved.items[0].status, 'done'); assert.equal(saved.items[0].notes, 'Retain this'); assert.deepEqual(saved.items[0].references, ['Page 3'])
})
test('existing pitches use the shared report selector and allow discovery without evaluations', () => {
  let enabled
  const { SubmissionGrowthWorkspace } = loadWebSource('components/submissions/submission-growth-workspace.tsx', {
    '@/lib/workspace/submissions/growth/use-growth-section': { useGrowthSection: ({ section }) => resource(section) },
    '@/lib/workspace/submissions/growth/use-competitor-research': { useCompetitorResearch: (_actor, _version, value) => { enabled = value; return research() } },
    '@/components/evaluation/evaluation-results-view': { EvaluationResultsView: () => null },
  })
  const html = renderToStaticMarkup(React.createElement(SubmissionGrowthWorkspace, { actorId: A, versionId: V, reports: [], onReportSelect() {} }))
  assert.match(html, /aria-label="Submission next steps"/); assert.equal((html.match(/role="region"/g) || []).length, 3)
  assert.equal(enabled, true); assert.match(html, /aria-pressed="true"/)
  assert.doesNotMatch(html, /Evaluate this version|Your next move|FROM YOUR DECK|lucide-sparkles|lucide-compass|lucide-trophy/)
  assert.doesNotMatch(html, /<form|<input|<select|<textarea|Add competitor|Keep in comparison/)
})

test('existing pitches with extracted text need no evaluation evidence or new evaluation', async () => {
  const calls = []
  const { readSubmissionSource } = loadWebSource('lib/workspace/submissions/growth/submission-context.ts')
  const source = await readSubmissionSource(database({ decks: [{ file_url: 'https://project.supabase.co/storage/v1/object/public/pitch-decks/pitch.pdf', content_type: 'pdf', extracted_text: context.description, teams: { team_name: 'Clinic pitch' } }] }, calls), V)
  assert.equal(source.sourceText, context.description)
  assert.equal(source.context.name, 'Clinic pitch')
  assert.equal(source.material, undefined)
  assert.ok(calls.some(call => call.table === 'decks' && call.key === 'deck_id' && call.value === V))
  assert.ok(!calls.some(call => call.name?.includes('evaluation')))
})
test('older direct-provider reports supply source observations without a shared evidence ledger', async () => {
  const calls = []
  const { readSubmissionSource } = loadWebSource('lib/workspace/submissions/growth/submission-context.ts')
  const source = await readSubmissionSource(database({ decks: [{ content_type: 'pdf' }], reviewer_rubric_evaluations: [{ visual_grounding: context.description }] }, calls), V)
  assert.equal(source.context.description, context.description)
  assert.ok(calls.some(call => call.table === 'reviewer_rubric_evaluations' && call.key === 'evaluation_reports.deck_id' && call.value === V))
})
test('saved parsed pitch documents and video transcripts are usable before evaluation', async () => {
  const { readSubmissionSource } = loadWebSource('lib/workspace/submissions/growth/submission-context.ts')
  const parsed = await readSubmissionSource(database({ decks: [{ content_type: 'pdf' }], deck_parse_jobs: [{ combined_markdown: context.description }] }, []), V)
  assert.equal(parsed.sourceText, context.description)
  const video = await readSubmissionSource(database({ decks: [{ content_type: 'video' }], video_analyses: [{ transcript_text: context.description }] }, []), V)
  assert.equal(video.sourceText, context.description)
})
test('a stored file remains eligible for discovery even without any reports, extracted text or parse jobs', async () => {
  const { readSubmissionSource } = loadWebSource('lib/workspace/submissions/growth/submission-context.ts')
  const url = 'https://project.supabase.co/storage/v1/object/public/pitch-decks/pitch.pdf'
  const source = await readSubmissionSource(database({ decks: [{ content_type: 'pdf', file_url: url }] }, []), V)
  assert.deepEqual(source.material, { url, contentType: 'pdf' })
  assert.equal(source.context.description, '')
  const preferred = await readSubmissionSource(database({ decks: [{ content_type: 'pdf', file_url: url }], reviewer_rubric_evaluations: [{ visual_grounding: 'No customer validation or useful business context was shown in the evaluation.' }] }, []), V)
  assert.equal(preferred.material.url, url)
})

const projectUrl = 'https://project.supabase.co'
const materialUrl = `${projectUrl}/storage/v1/object/public/pitch-decks/owner/pitch.pdf`
const signedUrl = `${projectUrl}/storage/v1/object/sign/pitch-decks/owner/pitch.pdf?token=offline`
function materialEnvironment(t) {
  const project = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.OPENAI_API_KEY
  process.env.NEXT_PUBLIC_SUPABASE_URL = projectUrl
  delete process.env.OPENAI_API_KEY
  t.after(() => {
    if (project === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL; else process.env.NEXT_PUBLIC_SUPABASE_URL = project
    if (key === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = key
  })
}
function materialDatabase() {
  return { storage: { from: bucket => { assert.equal(bucket, 'pitch-decks'); return { createSignedUrl: async (path, seconds) => { assert.equal(path, 'owner/pitch.pdf'); assert.equal(seconds, 60); return { data: { signedUrl }, error: null } } } } } }
}
test('material reads accept only canonical workspace storage paths and reject arbitrary or credential-bearing URLs', () => {
  const { pitchStoragePath } = loadWebSource('lib/workspace/submissions/growth/material-context.ts')
  assert.equal(pitchStoragePath(materialUrl, projectUrl), 'owner/pitch.pdf')
  assert.equal(pitchStoragePath(signedUrl, projectUrl), 'owner/pitch.pdf')
  for (const url of ['https://other.example.org/file.pdf', 'http://169.254.169.254/', `${projectUrl}/storage/v1/object/public/other-bucket/pitch.pdf`, `${projectUrl}/storage/v1/object/public/pitch-decks/owner/%2e%2e%2fpitch.pdf`, 'https://name:secret@project.supabase.co/storage/v1/object/public/pitch-decks/pitch.pdf']) assert.throws(() => pitchStoragePath(url, projectUrl))
})
test('original PDF text is extracted after claim without invoking a vision provider or creating evaluations', async t => {
  materialEnvironment(t)
  let reads = 0
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    reads++; assert.equal(url, reads === 1 ? signedUrl : materialUrl); assert.equal(init.redirect, 'error')
    return new Response('%PDF-offline fixture', { headers: { 'Content-Type': 'application/pdf' } })
  })
  const { prepareResearchSource } = loadWebSource('lib/workspace/submissions/growth/material-context.ts', {
    'pdf-parse-fork': { __esModule: true, default: async (_bytes, options) => { assert.equal(options.max, 60); return { text: context.description } } },
    openai: { __esModule: true, default: class { constructor() { throw Error('unexpected vision provider') } } },
  })
  const source = await prepareResearchSource(materialDatabase(), { context: contracts.emptyStartupContext(), material: { url: materialUrl, contentType: 'pdf' } })
  assert.equal(source.sourceText, context.description); assert.equal(reads, 1)
  const publicDb = { storage: { from: () => ({ createSignedUrl: async () => ({ data: null, error: { message: 'Signing unavailable' } }) }) } }
  const olderPublic = await prepareResearchSource(publicDb, { context: contracts.emptyStartupContext(), material: { url: materialUrl, contentType: 'pdf' } })
  assert.equal(olderPublic.sourceText, context.description); assert.equal(reads, 2)
})
test('oversized saved material fails within the download bound and never reaches a model', async t => {
  materialEnvironment(t)
  t.mock.method(globalThis, 'fetch', async () => new Response('%PDF-too large', { headers: { 'Content-Length': String(21 * 1024 * 1024) } }))
  const { prepareResearchSource } = loadWebSource('lib/workspace/submissions/growth/material-context.ts')
  await assert.rejects(prepareResearchSource(materialDatabase(), { context, material: { url: materialUrl, contentType: 'pdf' } }), /20 MB/)
})
test('scanned existing pitches use the configured image reader rather than demand a new evaluation', async t => {
  materialEnvironment(t); process.env.OPENAI_API_KEY = 'offline-model-key'
  t.mock.method(globalThis, 'fetch', async () => new Response('%PDF-scanned fixture', { headers: { 'Content-Type': 'application/pdf' } }))
  let visionReads = 0
  const { prepareResearchSource } = loadWebSource('lib/workspace/submissions/growth/material-context.ts', {
    'pdf-parse-fork': { __esModule: true, default: async () => ({ text: '' }) },
    openai: { __esModule: true, default: class { responses = { create: async body => {
      visionReads++; assert.equal(body.store, false); assert.equal(body.input[0].content[0].type, 'input_file')
      assert.match(body.instructions, /Do not score, evaluate/)
      return { output_text: JSON.stringify(context), status: 'completed' }
    } } } },
  })
  const prepared = await prepareResearchSource(materialDatabase(), { context: contracts.emptyStartupContext(), material: { url: materialUrl, contentType: 'pdf' } })
  assert.deepEqual(prepared.context, context); assert.equal(visionReads, 1)
})
test('discovery claims its quota before reading an original file, independent of evaluation existence', async () => {
  const { NextRequest } = await import('next/server.js')
  const calls = [], db = database({ decks: [{ file_url: materialUrl, content_type: 'pdf' }] }, calls)
  let materialReads = 0
  const route = loadWebSource('app/api/user/versions/[versionId]/growth/competitors/research/route.ts', {
    '@/lib/server-auth': { requireAuth: async () => ({ user: { id: A }, supabase: db }) },
    '@/lib/workspace/submissions/growth/material-context': { prepareResearchSource: async (_db, source) => {
      assert.equal(calls.at(-1).name, 'start_submission_competitor_search'); assert.equal(source.material.url, materialUrl); materialReads++; return { context }
    } },
    '@/lib/workspace/submissions/growth/research-provider': { researchConfiguration: () => true, discoverCompetitors: async () => result() },
  })
  const response = await route.POST(new NextRequest('https://app.example.org/research', { method: 'POST', body: JSON.stringify({ requestId: V }) }), { params: Promise.resolve({ versionId: V }) })
  assert.equal(response.status, 200); assert.equal(materialReads, 1)
  assert.equal(calls.at(-1).name, 'finish_submission_competitor_search')
})

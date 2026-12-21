import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { hookCommandFixture } from './test-support/hook-command-fixture.mjs'

const web = loadWebSource('lib/workspace/submissions/intelligence/web-companies.ts')
const transport = loadWebSource('lib/workspace/submissions/intelligence/web-search.ts')
const query = 'Clinic New builds scheduling software for independent clinics.'
const A = '11111111-1111-4111-8111-111111111111', V = '22222222-2222-4222-8222-222222222222'
const quote = 'Clinic Tool offers scheduling and appointment reminders for independent clinics.'
const document = { title: 'Clinic Tool | Clinic scheduling', url: 'https://clinic.example.com/product?utm_source=search', content: quote }
const candidate = { name: 'Clinic Tool', sourceId: 'S1', quote, relevance: 'May serve the same clinic scheduling need; compare the reminder workflow.' }
const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json' } })
const completion = value => json({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(value) } }] })
function keys(t) {
  const previous = { TAVILY_API_KEY: process.env.TAVILY_API_KEY, DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY }
  process.env.TAVILY_API_KEY = 'offline-search'; process.env.DEEPSEEK_API_KEY = 'offline-model'
  t.after(() => { for (const [name, value] of Object.entries(previous)) { if (value === undefined) delete process.env[name]; else process.env[name] = value } })
}
function fixture({ failSearch = false, noSources = false } = {}) {
  const calls = []; let models = 0, searches = 0
  return { calls, fetcher: async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), redirect: init.redirect })
    if (url === 'https://api.deepseek.com/chat/completions') return ++models === 1
      ? completion({ businessName: 'Clinic New', queries: ['clinic scheduling software providers', 'independent clinic appointment reminders software'] })
      : completion({ companies: [candidate] })
    assert.equal(url, 'https://api.tavily.com/search'); searches++
    if (failSearch && searches === 1) return json({ secret: 'provider diagnostics' }, 503)
    return json({ results: noSources ? [] : [document] })
  } }
}
test('web research uses two bounded searches and two models, with no Crunchbase request', async t => {
  keys(t); const f = fixture(), result = await web.findWebCompanies(query, f.fetcher)
  assert.equal(result.companies.length, 1); assert.equal(result.companies[0].source, 'web')
  assert.equal(result.companies[0].description, quote); assert.equal(result.companies[0].sourceUrl, 'https://clinic.example.com/product')
  assert.equal(result.companies[0].website, 'https://clinic.example.com'); assert.equal(result.consumedTokens, null)
  assert.equal(f.calls.length, 4)
  for (const call of f.calls) {
    assert.equal(call.redirect, 'error')
    if (call.url.includes('tavily')) { assert.equal(call.body.search_depth, 'basic'); assert.equal(call.body.max_results, 10); assert.equal(call.body.auto_parameters, false); assert.equal(call.body.include_answer, false) }
    else { assert.equal(call.body.model, 'deepseek-flash'); assert.doesNotMatch(call.body.model, /gpt/) }
  }
})
test('source grounding rejects made-up names/IDs, self-matches and duplicates, and uses only retrieved excerpts', () => {
  const sources = web.companySources([document, document, { ...document, url: 'javascript:alert(1)' }, { ...document, url: 'https://g2.com/products/test' }, { ...document, url: 'https://clinic.example.com/blog/alternatives' }])
  assert.equal(sources.length, 1)
  const result = web.groundedWebCompanies({ companies: [{ ...candidate, quote: 'Invented features that do not appear on the page.' }, candidate, { ...candidate, name: 'Invented Company' }, { ...candidate, sourceId: 'S99' }] }, sources)
  assert.equal(result.length, 1)
  assert.equal(result[0].description, quote, 'model-written quotes are ignored; the excerpt is copied from retrieval')
  assert.throws(() => web.groundedWebCompanies({ companies: [candidate] }, sources, 'Clinic Tool'), /could not be matched/)
  assert.deepEqual(web.groundedWebCompanies({ companies: [] }, sources), [])
  assert.throws(() => web.groundedWebCompanies({ broken: [] }, sources), /incomplete/)
  const repeated = web.groundedWebCompanies({ companies: [candidate] }, web.companySources([{ ...document, url: 'https://clinic.example.com/other-page' }]))
  assert.equal(repeated[0].id, result[0].id, 'watchlist identity survives a different source page')
})
test('partial search failures are disclosed; no usable source pages are an error, never an empty success', async t => {
  keys(t)
  assert.match((await web.findWebCompanies(query, fixture({ failSearch: true }).fetcher)).notices.join(' '), /One search was unavailable/)
  const f = fixture({ noSources: true })
  await assert.rejects(web.findWebCompanies(query, f.fetcher), /no usable company product pages/)
  assert.equal(f.calls.length, 3, 'no extraction call without sources')
})
test('web transport handles HTML, missing results, usage limits, credential errors and oversized bodies safely', async t => {
  keys(t)
  await assert.rejects(transport.searchWeb(query, { limit: 10 }, async () => new Response('<!DOCTYPE html>secret')), error => { assert.match(error.message, /unreadable/); assert.doesNotMatch(error.message, /DOCTYPE|secret|Unexpected/); return true })
  await assert.rejects(transport.searchWeb(query, { limit: 10 }, async () => json({ error: 'secret' })), /incomplete/)
  for (const status of [429, 432, 433]) await assert.rejects(transport.searchWeb(query, { limit: 10 }, async () => json({}, status)), error => error.code === 'quota')
  await assert.rejects(transport.searchWeb(query, { limit: 10 }, async () => json({}, 401)), error => error.code === 'configuration' && !/reconnect/.test(error.message))
  await assert.rejects(transport.searchWeb(query, { limit: 10 }, async () => new Response('x'.repeat(1_500_001))), /too much data/)
  await assert.rejects(transport.researchModel('test', {}, async () => json({ choices: [{ finish_reason: 'length', message: { content: '{' } }] })), /complete answer/)
})
test('program research remains independent and uses bounded organizer search transport', async t => {
  keys(t)
  const programs = loadWebSource('lib/workspace/submissions/intelligence/programs.ts')
  let calls = 0
  const result = await programs.findPrograms('Healthcare startups in Hong Kong', async (url, init) => {
    calls++; assert.equal(url, 'https://api.tavily.com/search')
    const body = JSON.parse(init.body); assert.equal(body.include_domains.length, 12); assert.equal(body.max_results, 16)
    return json({ results: [{ title: 'Apply to the Techstars accelerator', url: 'https://www.techstars.com/accelerators', content: 'Applications are accepted on a rolling basis.' }] })
  })
  assert.equal(calls, 1); assert.equal(result.programs.length, 1)
})
test('program results exclude company portfolios, organizer homepages, funding directories and archived articles', () => {
  const programs = loadWebSource('lib/workspace/submissions/intelligence/programs.ts')
  const results = [
    { title: 'Education Startups funded by Y Combinator 2026', url: 'https://www.ycombinator.com/companies/industry/education' },
    { title: '500Kobe Accelerator Program is back', url: 'https://500.co/content/500-kobe-accelerator-program-is-back' },
    { title: 'Directory | Startups & Tech Companies', url: 'https://www.hkstp.org/en/directory' },
    { title: 'Techstars Global Startup Accelerator', url: 'https://www.techstars.com/' },
    { title: 'Startup Funding Programmes', url: 'https://www.hkstp.org/en/programmes/funding' },
    { title: 'Cyberport Incubation Programme', url: 'https://www.cyberport.hk/en/entrepreneurship/cyberport_incubation_programme' },
  ].map(item => ({ ...item, content: 'Startup accelerator programs supporting founder applications and new businesses.' }))
  assert.deepEqual(programs.programsFromSearch({ results }).map(item => item.name), ['Cyberport Incubation Programme'])
})
test('web company snapshots and bookmarks retain source provenance and render grounded excerpts', () => {
  const company = web.groundedWebCompanies({ companies: [candidate] }, web.companySources([document]))[0]
  const growth = loadWebSource('lib/workspace/submissions/growth/contracts.ts')
  const saved = growth.parseSection('competitors', { ...growth.emptySection('competitors'), savedCompanies: [company] })
  assert.deepEqual(saved.savedCompanies[0], company)
  const { CompanyResults } = loadWebSource('components/submissions/intelligence-results.tsx')
  const html = renderToStaticMarkup(React.createElement(CompanyResults, { companies: [company], savedIds: [], disabled: false, onSave() {} }))
  assert.match(html, /Website excerpt/); assert.match(html, /<blockquote/); assert.match(html, /AI interpretation/); assert.doesNotMatch(html, /Crunchbase/)
})
test('company search is enabled without Crunchbase and its connection is an optional disclosure', () => {
  const growth = loadWebSource('lib/workspace/submissions/growth/contracts.ts')
  const { SubmissionIntelligenceWorkspace } = loadWebSource('components/submissions/submission-intelligence-workspace.tsx', {
    '@/lib/workspace/submissions/intelligence/use-discovery': { useDiscovery: () => ({ data: { state: { snapshot: null, attempt: null }, connected: false, available: true, crunchbaseAvailable: true }, query, loading: false, running: false, error: null, reload() {}, run() {}, setQuery() {} }) },
    '@/lib/workspace/submissions/growth/use-growth-section': { useGrowthSection: ({ section }) => ({ data: growth.emptySection(section), ready: true, loading: false, saving: false, error: null, updatedAt: null, reload() {}, save() {} }) },
  })
  const html = renderToStaticMarkup(React.createElement(SubmissionIntelligenceWorkspace, { actorId: A, versionId: V, addAction: async () => true }))
  const search = html.match(/<button[^>]*>Find competitors<\/button>/)?.[0]
  assert.ok(search); assert.doesNotMatch(search, /\sdisabled(?:=|\s|>)/)
  assert.doesNotMatch(html, /<textarea|contenteditable|Business brief|Program search|<aside/)
  assert.match(html, /<details[^>]*><summary[^>]*>Research settings/)
})
test('the client defaults to web even when connected; Crunchbase runs only when explicitly selected', async t => {
  const bodies = []
  const f = hookCommandFixture('lib/workspace/submissions/intelligence/use-discovery.ts', 'useDiscovery', [A, V, 'companies'], {
    '@/lib/api-client': { authFetch: async (_url, init) => {
      const state = { snapshot: null, attempt: null, recentRequests: [] }
      if (init.method === 'POST') { bodies.push(JSON.parse(init.body)); return json({ state }) }
      return json({ state, query, connected: true, available: true, crunchbaseAvailable: true })
    } },
  }, { spreadArguments: true })
  t.after(() => f.unmount())
  await (await f.settle()).run(); await f.render().run('crunchbase')
  assert.deepEqual(bodies.map(body => body.provider), ['web', 'crunchbase'])
  assert.ok(bodies.every(body => !Object.hasOwn(body, 'query')), 'the client never supplies an editable business description')
})

test('consumer previews bound long content and normalize source formatting without changing stored evidence', () => {
  const { researchPreview, researchText } = loadWebSource('lib/workspace/submissions/intelligence/presentation.ts')
  const source = '### Clinic Tool\n**Scheduling** for [clinics](https://clinic.example.com). ' + 'More detail. '.repeat(300)
  assert.ok(researchPreview(source).length <= 200)
  assert.doesNotMatch(researchPreview(source), /###|\*\*|https:/)
  assert.ok(researchText(source).includes('More detail.'))
  assert.equal(researchPreview('x'.repeat(2000)).length, 200)
  assert.match(source, /###/, 'the projection does not mutate source evidence')
})
test('company results have six compact rows, retain full evidence inside closed details, and safely wrap long tokens', () => {
  const { CompanyResults } = loadWebSource('components/submissions/intelligence-results.tsx')
  const company = web.groundedWebCompanies({ companies: [candidate] }, web.companySources([document]))[0]
  const companies = Array.from({ length: 12 }, (_, index) => ({ ...company, id: `company-${index}`, name: `Company${index}-${'x'.repeat(220)}`, description: `${'Long source evidence. '.repeat(70)}END-OF-SOURCE`, relevance: 'Potential clinic scheduling overlap. '.repeat(12) }))
  const html = renderToStaticMarkup(React.createElement(CompanyResults, { companies, savedIds: [], disabled: false, onSave() {} }))
  const collapsed = html.replace(/<details\b[^>]*>[\s\S]*?<\/details>/g, '')
  assert.equal((html.match(/<li /g) || []).length, 6)
  assert.match(html, /Show more competitors \(6\)/); assert.match(html, /END-OF-SOURCE/)
  assert.doesNotMatch(collapsed, /END-OF-SOURCE|Long source evidence/)
  assert.doesNotMatch(html, /<table|<textarea|<details[^>]*\sopen|min-w-(?:40|44|64)/)
  assert.match(html, /overflow-wrap:anywhere/)
  assert.ok(collapsed.length < html.length / 2)
})
test('show-more and save controls preserve the original company records', () => {
  const company = web.groundedWebCompanies({ companies: [candidate] }, web.companySources([document]))[0]
  const companies = Array.from({ length: 12 }, (_, index) => ({ ...company, id: `company-${index}`, name: `Clinic ${index}` }))
  let saved
  const f = hookCommandFixture('components/submissions/intelligence-results.tsx', 'CompanyResults', { companies, savedIds: [], disabled: false, onSave: item => { saved = item } })
  const elements = tree => !tree || typeof tree !== 'object' ? [] : Array.isArray(tree) ? tree.flatMap(elements) : [tree, ...elements(tree.props?.children)]
  let tree = f.render()
  const more = elements(tree).find(element => element.props?.children?.[0] === 'Show more competitors (')
  assert.ok(more); more.props.onClick()
  tree = f.render()
  assert.equal(elements(tree).filter(element => element.type === 'li').length, 12)
  const save = elements(tree).find(element => element.props?.['aria-label'] === 'Save Clinic 11')
  save.props.onClick(); assert.equal(saved, companies[11]); f.unmount()
})
test('program rows limit previews and hide long descriptions until expanded', () => {
  const { ProgramResults } = loadWebSource('components/submissions/intelligence-results.tsx')
  const program = { id: 'program', name: 'Long program title '.repeat(12), organizer: 'Organizer', kind: 'Accelerator', sourceUrl: 'https://www.techstars.com/accelerators', description: 'Application details. '.repeat(60) + 'FULL-PROGRAM-EVIDENCE', applicationStatus: 'Check application dates', applicationEvidence: '', deadlineDate: null }
  const html = renderToStaticMarkup(React.createElement(ProgramResults, { programs: Array.from({ length: 10 }, (_, i) => ({ ...program, id: `program-${i}` })), savedIds: [], disabled: false, onSave() {} }))
  const collapsed = html.replace(/<details\b[^>]*>[\s\S]*?<\/details>/g, '')
  assert.equal((html.match(/<li /g) || []).length, 6)
  assert.match(html, /Show more programs \(4\)/)
  assert.doesNotMatch(collapsed, /FULL-PROGRAM-EVIDENCE/); assert.match(html, /FULL-PROGRAM-EVIDENCE/)
  assert.match(collapsed, /Check application dates/)
})
test('submission context uses saved text first and can prepare the existing material without an editable form', async () => {
  let prepared = 0, source = { context: { name: 'Clinic New', description: query } }
  const { readResearchQuery } = loadWebSource('lib/workspace/submissions/intelligence/submission-query.ts', {
    '@/lib/workspace/submissions/growth/submission-context': { readSubmissionSource: async () => source },
    '@/lib/workspace/submissions/growth/material-context': { prepareResearchSource: async () => { prepared++; return { context: { description: query } } } },
  })
  assert.equal(await readResearchQuery({}, V), `Clinic New\n${query}`); assert.equal(prepared, 0)
  source = { context: { description: '' }, material: { url: 'https://storage.example.com/pitch.pdf', contentType: 'pdf' } }
  assert.equal(await readResearchQuery({}, V), query); assert.equal(prepared, 1)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadWebSource } from './test-support/load-web-source.mjs'

// Offline: model doubles only. No database, provider or browser session.
const core = loadWebSource('lib/evaluation-agent/blind-rubric/core.ts')
const { BLIND_RUBRIC_CONFIG, BLIND_RUBRIC_RUNS_PER_DECK } = loadWebSource('lib/evaluation-agent/blind-rubric/config.ts')
const { prepareDeck, scoreDeck, createDeepSeekRubricModel } = loadWebSource('lib/evaluation-agent/blind-rubric/run.ts', { 'pdf-parse': {}, 'pdf-parse/worker': {}, '@napi-rs/canvas': {} })
const { RubricTable, RubricSummary } = loadWebSource('components/teams/workspace/team-rubric.tsx')

const CRITERIA = BLIND_RUBRIC_CONFIG.criteria.map((criterion) => criterion.id)
const answer = (score = 4) => Object.fromEntries(CRITERIA.map((id) => [id, { reason: `Because of slide 2 (${id}).`, score }]))

test('six calls per deck: two criterion orders, three runs each', () => {
  assert.equal(BLIND_RUBRIC_RUNS_PER_DECK, 6)
  assert.deepEqual(BLIND_RUBRIC_CONFIG.orders.A.at(-1), 'overall')
  assert.deepEqual(BLIND_RUBRIC_CONFIG.orders.B[0], 'overall')
  assert.deepEqual([...BLIND_RUBRIC_CONFIG.orders.A].sort(), [...BLIND_RUBRIC_CONFIG.orders.B].sort())
})

test('hides venture names, people, emails, links and phones', () => {
  const result = core.hideNames([
    'Acme Robotics builds robots. Contact jane@acme.io or www.acme.io, +852 9123 4567.',
    'Team: Jane Doe (CEO), Wong Ka Chun (CTO). AcmeRobotics is the future. Follow @acmebot',
  ], { ventureNames: ['Acme Robotics', 'Acme'], personNames: ['Jane Doe', 'Wong Ka Chun'] })
  const text = result.pages.join('\n')
  for (const leak of ['Acme', 'jane@', 'acme.io', '9123', 'Jane', 'Wong', '@acmebot']) assert.ok(!text.includes(leak), `${leak} still shows`)
  assert.match(text, /\[VENTURE\] builds robots/)
  assert.match(text, /\[PERSON\] \(CEO\)/)
  assert.ok(result.hidden.venture >= 2 && result.hidden.person >= 2 && result.hidden.contact >= 4)
  assert.deepEqual(result.leftover, [])
})

test('common words in names are not hidden on their own', () => {
  const result = core.hideNames(['Law firms need this. Law Kam Fung leads. Our platform helps.'], { ventureNames: ['Platform'], personNames: ['Law Kam Fung'] })
  assert.equal(result.pages[0], 'Law firms need this. [PERSON] leads. Our platform helps.')
})

test('a team name keeps its reference code out of the names to hide', () => {
  assert.deepEqual(core.knownVentureNames('C8049 Unclonable Label'), ['C8049 Unclonable Label', 'Unclonable Label'])
  assert.deepEqual(core.knownVentureNames('SEED 035 kaa-i'), ['SEED 035 kaa-i', 'kaa-i'])
  assert.deepEqual(core.knownVentureNames('Orbit'), ['Orbit'])
})

test('the scoring prompt lists the criteria in the order asked, with the deck first', () => {
  const [system, user] = core.scoringMessages('--- Slide 1 ---\nHello', 'B')
  assert.equal(system.role, 'system')
  assert.match(system.content, /\[VENTURE\] and \[PERSON\]/)
  assert.ok(user.content.indexOf('<<<DECK_START>>>') < user.content.indexOf('RUBRIC'))
  const positions = BLIND_RUBRIC_CONFIG.orders.B.map((id) => user.content.indexOf(`. ${id} — `))
  assert.deepEqual([...positions].sort((a, b) => a - b), positions)
  assert.match(user.content, /1 = Strongly disagree, 2 = Disagree, 3 = Fair, 4 = Agree, 5 = Strongly agree\./)
  assert.throws(() => core.scoringMessages('x', 'Z'))
})

test('the scoring prompt tells the model the team\'s programme context', () => {
  const [, fallback] = core.scoringMessages('deck', 'A')
  assert.match(fallback.content, new RegExp(`^Context: ${BLIND_RUBRIC_CONFIG.defaultContext}\\.`))
  const [, thai] = core.scoringMessages('deck', 'A', 'an early-stage venture in a startup accelerator in Thailand in 2022')
  assert.match(thai.content, /^Context: an early-stage venture in a startup accelerator in Thailand in 2022\./)
  assert.doesNotMatch(thai.content, /Hong Kong/)
})

test('a programme context is saved as one line, and blank means the default', () => {
  assert.equal(core.cleanRubricContext('  a venture in\n Thailand.  '), 'a venture in Thailand')
  assert.equal(core.cleanRubricContext('   '), null)
  assert.equal(core.cleanRubricContext(null), null)
  assert.equal(core.cleanRubricContext(42), null)
  assert.equal(core.rubricContextError('x'.repeat(BLIND_RUBRIC_CONFIG.contextMaxLength)), null)
  assert.match(core.rubricContextError('x'.repeat(BLIND_RUBRIC_CONFIG.contextMaxLength + 1)), /under/)
})

test('a reply cut off at the token limit keeps its complete names', () => {
  assert.deepEqual(core.repairTruncatedJson('{"venture_names":["Orbit","Orbit AI","Orbit Lab'), { venture_names: ['Orbit', 'Orbit AI'] })
  assert.deepEqual(core.repairTruncatedJson('```json\n{"venture_names":["Orbit"],"person_names":["Ann Lee","Bo'), { venture_names: ['Orbit'], person_names: ['Ann Lee'] })
  assert.deepEqual(core.repairTruncatedJson('{"venture_names":["a \\"b\\"","c'), { venture_names: ['a "b"'] })
  assert.equal(core.repairTruncatedJson('{"venture_names":['), null)
  assert.equal(core.repairTruncatedJson('not json'), null)
})

test('found names longer than a name are not hidden', () => {
  const long = '仿'.repeat(BLIND_RUBRIC_CONFIG.hideNames.maxFoundNameLength + 1)
  assert.deepEqual(core.readFoundNames({ venture_names: ['Orbit', long], person_names: ['Ann Lee', 7] }), { ventureNames: ['Orbit'], personNames: ['Ann Lee'] })
})

test('the model call repairs only a reply cut off at the token limit', async () => {
  const reply = (content, finish_reason) => async () => new Response(JSON.stringify({ model: 'deepseek-flash', choices: [{ message: { content }, finish_reason }], usage: {} }), { status: 200 })
  const env = process.env.DEEPSEEK_API_KEY
  process.env.DEEPSEEK_API_KEY = 'test-key'
  try {
    const cut = createDeepSeekRubricModel(reply('{"venture_names":["Orbit","Orb', 'length'), async () => {})
    assert.deepEqual((await cut.json([], 0)).value, { venture_names: ['Orbit'] })
    const broken = createDeepSeekRubricModel(reply('{"venture_names":["Orbit","Orb', 'stop'), async () => {})
    await assert.rejects(broken.json([], 0), /did not return JSON/)
  } finally {
    if (env === undefined) delete process.env.DEEPSEEK_API_KEY
    else process.env.DEEPSEEK_API_KEY = env
  }
})

test('reads only complete answers on the 1-5 scale', () => {
  assert.equal(core.readScores(answer(4), 'A').overall.score, 4)
  assert.equal(core.readScores({ ...answer(4), novelty: { score: '5', reason: 'x' } }, 'A').novelty.score, 5)
  assert.equal(core.readScores({ ...answer(4), team_potential: { score: 6 } }, 'A'), null)
  assert.equal(core.readScores({ ...answer(4), overall: undefined }, 'A'), null)
  assert.equal(core.readScores({ ...answer(4), market_attractiveness: { score: 3.5 } }, 'A'), null)
})

test('deck summary: means over good calls, by order, and the spread of overall', () => {
  const run = (order, n, overall, status = 'ok') => ({ deck_id: 'd', order_key: order, run_number: n, status, scores: Object.fromEntries(CRITERIA.map((id) => [id, id === 'overall' ? overall : 3])) })
  const summary = core.summarizeDeck([run('A', 1, 4), run('A', 2, 2), run('B', 1, 3), { deck_id: 'd', order_key: 'B', run_number: 2, status: 'failed', scores: null }])
  assert.equal(summary.calls, 3)
  assert.equal(summary.means.overall, 3)
  assert.equal(summary.byOrder.A.overall, 3)
  assert.equal(summary.byOrder.B.overall, 3)
  assert.ok(Math.abs(summary.overallSpread - Math.sqrt(2 / 3)) < 1e-9)
})

test('spearman handles ties and matches known values', () => {
  assert.equal(core.spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1)
  assert.equal(core.spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1)
  assert.ok(Math.abs(core.spearman([1, 2, 2, 3], [1, 3, 2, 4]) - 0.9486832980505138) < 1e-9)
  assert.equal(core.spearman([1, 1, 1], [1, 2, 3]), null)
  assert.equal(core.spearman([1, 2], [1, 2]), null)
})

test('compares each criterion with its benchmark score', () => {
  const rows = [1, 2, 3, 4].map((value) => ({ means: Object.fromEntries(CRITERIA.map((id) => [id, value])), benchmark: { total: value * 10, team: 5 - value, innovativeness: value, business_development: value, research_development: value } }))
  const byLabel = Object.fromEntries(core.compareWithBenchmark(rows).map((row) => [row.label, row]))
  assert.equal(byLabel['Overall vs total'].spearman, 1)
  assert.equal(byLabel['Team vs team'].spearman, -1)
  assert.equal(byLabel['Overall vs total'].n, 4)
})

function fakeModel(handler) {
  const calls = []
  return { calls, configured: () => true, json: async (messages, temperature) => { calls.push({ messages, temperature }); return handler(messages, calls.length) } }
}

test('prepares a deck: reads image-only slides, finds names, hides them', async () => {
  const model = fakeModel((messages) => {
    const content = messages[0].content
    if (Array.isArray(content)) return { value: { text: 'Orbitly saves farmers water. Founder Mei Lin.' }, model: 'm', usage: null, raw: '' }
    return { value: { venture_names: ['Orbitly'], person_names: ['Mei Lin'] }, model: 'm', usage: null, raw: '' }
  })
  const prepared = await prepareDeck({
    deck: { pages: ['Orbitly: smart irrigation for small farms.', ''], images: new Map([[2, new Uint8Array([1, 2, 3])]]) },
    knownVentureNames: ['C8001 Orbitly'],
    knownPersonNames: ['Dr. Li test'],
    model,
  })
  assert.deepEqual(prepared.readFromImages, [2])
  assert.ok(!prepared.text.includes('Orbitly') && !prepared.text.includes('Mei'))
  assert.match(prepared.text, /--- Slide 2 ---\n\[VENTURE\] saves farmers water\. Founder \[PERSON\]\./)
  assert.ok(model.calls.every((call) => call.temperature === 0))
})

test('scores every missing run, retries a bad answer once, keeps failures', async () => {
  let n = 0
  const model = fakeModel(() => {
    n += 1
    return { value: n === 1 ? { nonsense: true } : answer(4), model: 'deepseek-flash', usage: { prompt_tokens: 10 }, raw: '{}' }
  })
  const missing = [{ order_key: 'A', run_number: 1 }, { order_key: 'B', run_number: 1 }]
  const results = await scoreDeck({ text: 'deck', missing, model })
  assert.equal(results.length, 2)
  assert.deepEqual(results.map((r) => r.status).sort(), ['ok', 'repaired'])
  assert.ok(model.calls.every((call) => call.temperature === BLIND_RUBRIC_CONFIG.model.temperature))

  const failing = fakeModel(() => ({ value: {}, model: 'm', usage: null, raw: '{}' }))
  const [failed] = await scoreDeck({ text: 'deck', missing: [{ order_key: 'A', run_number: 2 }], model: failing })
  assert.equal(failed.status, 'failed')
  assert.equal(failed.scores, null)
  assert.equal(failing.calls.length, 2)
})

test('the Rubric tab lists AI scores beside human scores, best overall first', () => {
  const board = {
    version: 'v', name: "Dr. Li's Rubric A (names hidden)", model: 'deepseek-flash', runsPerDeck: 6, remaining: 1,
    criteria: BLIND_RUBRIC_CONFIG.criteria.map((c) => ({ id: c.id, label: c.label })),
    benchmarkSources: ['Prof. Fanny Li'], orderMeans: { A: 3.2, B: 3.4 },
    comparisons: [{ label: 'Overall vs total', criterion: 'overall', benchmark: 'total', n: 2, spearman: 1 }],
    rows: [
      { deckId: 'd1', startup: 'Low Co', calls: 6, failed: 0, means: Object.fromEntries(CRITERIA.map((id) => [id, 2])), byOrder: {}, overallSpread: 0, hidden: null, leftover: [], pagesFromImages: [], benchmark: { source: 'Prof. Fanny Li', scale: '0-10', scores: { total: 20 }, recommended: false } },
      { deckId: 'd2', startup: 'High Co', calls: 5, failed: 1, means: Object.fromEntries(CRITERIA.map((id) => [id, 4.5])), byOrder: {}, overallSpread: 0.4, hidden: null, leftover: ['High'], pagesFromImages: [], benchmark: { source: 'Prof. Fanny Li', scale: '0-10', scores: { total: 60 }, recommended: true } },
    ],
  }
  const html = renderToStaticMarkup(React.createElement(RubricTable, { board }))
  assert.ok(html.indexOf('High Co') < html.indexOf('Low Co'))
  assert.match(html, />4\.5</)
  assert.match(html, />60\.0</)
  assert.match(html, /1 failed/)
  assert.match(html, /Name may show: High/)
  const summary = renderToStaticMarkup(React.createElement(RubricSummary, { board }))
  assert.match(summary, /Overall vs total/)
  assert.match(summary, /1\.00/)
  assert.match(summary, /Overall, asked first/)
})

test('deck text drops control characters Postgres cannot store', () => {
  const text = core.deckText(['Acme\u0000 builds\u0007 robots\nline two\ttab'])
  assert.ok(!/[\u0000\u0007]/.test(text))
  assert.match(text, /line two\ttab/)
})

test('comparisons follow the benchmark keys a team has', () => {
  const means = (overall, novelty) => ({ overall, novelty, market_attractiveness: 3, solution_potential: 3, team_potential: 3 })
  const seed = core.compareWithBenchmark([
    { means: means(4, 4), benchmark: { total: 80, innovativeness: 8 } },
    { means: means(2, 3), benchmark: { total: 20, innovativeness: 2 } },
  ])
  assert.deepEqual(seed.map((pair) => pair.label), ['Overall vs total', 'Novelty vs innovativeness'])
  const judges = core.compareWithBenchmark([
    { means: means(4, 2), benchmark: { overall: 4.5, novelty: 5, market: 3, solution: 3, team: 3 } },
    { means: means(2, 4), benchmark: { overall: 2, novelty: 1, market: 3, solution: 3, team: 3 } },
    { means: means(3, 3), benchmark: { overall: 3, novelty: 3, market: 3, solution: 3, team: 3 } },
  ])
  assert.deepEqual(judges.map((pair) => pair.label), ['Team vs team', 'Overall vs overall', 'Novelty vs novelty', 'Market vs market', 'Solution vs solution'])
  assert.equal(judges.find((pair) => pair.label === 'Overall vs overall').spearman, 1)
  assert.equal(judges.find((pair) => pair.label === 'Novelty vs novelty').spearman, -1)
})


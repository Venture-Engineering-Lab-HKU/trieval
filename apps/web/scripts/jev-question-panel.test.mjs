import assert from 'node:assert/strict'
import test from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { loadWebSource } from './test-support/load-web-source.mjs'

// The 'jev-questions' scoring method with scripted Jev and DeepSeek doubles.
// No provider, network, database, browser or development server is used.

const config = loadWebSource('lib/evaluation-agent/scoring-config.ts').PITCH_DECK_SCORING_CONFIG
const bank = loadWebSource('lib/evaluation-agent/question-panel/questions.ts')
const contract = loadWebSource('lib/evaluation-agent/question-panel/contract.ts')
const scoring = loadWebSource('lib/evaluation-agent/question-panel/scoring.ts')
const jev = loadWebSource('lib/evaluation-agent/question-panel/jev.ts')
const writer = loadWebSource('lib/evaluation-agent/question-panel/writer.ts')
const run = loadWebSource('lib/evaluation-agent/question-panel/run.ts')
const job = loadWebSource('lib/evaluation-agent/question-panel/job.ts')
const material = loadWebSource('lib/evaluation-agent/question-panel/material.ts')
const reportContract = loadWebSource('lib/evaluation/reports/report-contract.ts')
const ranking = loadWebSource('lib/workspace/comparison/ranking-read.ts')

const parity = JSON.parse(readFileSync(path.resolve('scripts/test-support/jev-question-panel-parity.json'), 'utf8'))
const ALL_JUDGE_IDS = bank.PANEL_JUDGES.map((judge) => judge.judgeId)
const ALL_QUESTION_IDS = scoring.questionIdsFor(bank.PANEL_JUDGES)

/** A Jev reply in the System One shape. */
function jevPayload(probabilities, confidence = 0.8) {
  return {
    model: 'jev-1.14.0',
    usage: { input_tokens: 51234, output_tokens: 0 },
    answers: Object.fromEntries(Object.entries(probabilities).map(([id, probs]) => [id, {
      type: 'score',
      probabilities: Object.fromEntries(probs.map((value, index) => [String(index), value])),
      confidence,
    }])),
  }
}

function answersFrom(probabilities) {
  return jev.parseJevAnswers(jevPayload(probabilities), Object.keys(probabilities)).answers
}

/** Every question answered at the same level fraction (0 = worst, 1 = best). */
function flatAnswers(fraction, ids = ALL_QUESTION_IDS) {
  return answersFrom(Object.fromEntries(ids.map((id) => {
    const levels = scoring.panelQuestion(id).levels.length
    const top = Math.round(fraction * (levels - 1))
    return [id, Array.from({ length: levels }, (_, index) => (index === top ? 1 : 0))]
  })))
}

const dbJudge = (judgeId, name) => ({
  judge_id: judgeId,
  name,
  role_label: `${name} role`,
  current_workload: 0,
  traits: { strictness: 3, risk_tolerance: 3, industry_focus: [] },
})
const DB_JUDGES = bank.PANEL_JUDGES.map((judge) => dbJudge(judge.judgeId, judge.key))

function scriptedReader(probabilities, calls = []) {
  return {
    name: 'Jev', model: 'jev-1.14.0', envKey: 'JEV_API_KEY', configured: () => true,
    async read(deck, questionIds) {
      calls.push({ deck, questionIds })
      const { answers, refused } = jev.parseJevAnswers(jevPayload(probabilities), questionIds)
      return { answers, refused, model: 'jev-1.14.0', usage: { inputTokens: 51234, outputTokens: 0 }, attempts: 1 }
    },
  }
}

function scriptedWriter(result, prompts = []) {
  return {
    name: 'DeepSeek', model: 'deepseek-flash', envKey: 'DEEPSEEK_API_KEY', configured: () => true,
    async write(prompt, keys, count) {
      prompts.push({ prompt, keys, count })
      if (result instanceof Error) throw result
      return { model: 'deepseek-flash', usage: { inputTokens: 9000, outputTokens: 800 }, ...result(keys, count) }
    },
  }
}

const TEXT_DECK = { text: 'GreenLoop turns restaurant food waste into animal feed.', slides: [], pageCount: 2, notes: [] }

test('production scores the default panel with the Jev question method; the previous method stays selectable', () => {
  assert.equal(config.method, 'jev-questions')
  const source = readFileSync(path.resolve('src/lib/evaluation-agent/scoring-config.ts'), 'utf8')
  assert.match(source, /export type PitchDeckScoringMethod = 'jev-questions' \| 'shared-evidence'/)
  assert.equal(config.jevQuestions.reader.model, 'jev-1.14.0')
  assert.equal(config.jevQuestions.writer.model, 'deepseek-flash')
  assert.equal(config.jevQuestions.scoring.sharedQuestionShare, 0.5)
})

test('the method reads only API keys from the environment, and never Anthropic', () => {
  const folder = path.resolve('src/lib/evaluation-agent/question-panel')
  const files = [...readdirSync(folder).map((name) => path.join(folder, name)), path.resolve('src/lib/evaluation-agent/scoring-config.ts')]
  const sources = files.map((file) => readFileSync(file, 'utf8')).join('\n')
  assert.deepEqual([...sources.matchAll(/process\.env(\.\w+|\[[^\]]+\])/g)].map((match) => match[0]), ['process.env[name]'])
  assert.deepEqual([...sources.matchAll(/apiKeyEnv: '(\w+)'/g)].map((match) => match[1]).sort(), ['DEEPSEEK_API_KEY', 'JEV_API_KEY'])
  assert.doesNotMatch(sources, /anthropic|claude/i)
})

test('the question bank is the tested one: 20 shared questions, each judge\'s own questions, four rubric parts', () => {
  assert.equal(bank.PANEL_QUESTIONS.length, 89)
  assert.equal(scoring.SHARED_QUESTION_IDS.length, 20)
  assert.deepEqual(ALL_JUDGE_IDS, ['J101', 'J102', 'J103', 'J104', 'J105', 'J106', 'J107', 'J108', 'J109', 'J110'])
  assert.deepEqual(bank.PANEL_PARTS.map((part) => part.id), [...contract.QUESTION_PANEL_PART_IDS])
  const own = bank.PANEL_JUDGES.flatMap((judge) => judge.ownQuestionIds)
  assert.equal(own.length, 69)
  assert.equal(new Set(own).size, own.length)
  assert.equal(new Set(bank.PANEL_QUESTIONS.map((question) => question.label)).size, 89)
  for (const question of bank.PANEL_QUESTIONS) {
    assert.ok(question.levels.length >= 2, question.id)
    assert.ok(contract.QUESTION_PANEL_PART_IDS.includes(question.part), question.id)
  }
  for (const judge of bank.PANEL_JUDGES) {
    assert.ok(Object.keys(judge.sharedWeights).every((id) => scoring.SHARED_QUESTION_IDS.includes(id)), judge.key)
    assert.ok(Object.values(judge.sharedWeights).every((weight) => [1, 3, 9].includes(weight)), judge.key)
  }
})

test('scores match the tested method on all 10 graded decks (final_result.py, text + slide images)', () => {
  assert.equal(parity.decks.length, 10)
  for (const deck of parity.decks) {
    const score = scoring.scorePanel(bank.PANEL_JUDGES, answersFrom(deck.probabilities))
    assert.ok(Math.abs(score.panel - deck.panel) < 1e-3, `${deck.deck} panel ${score.panel} vs ${deck.panel}`)
    assert.deepEqual(score.weakest.map((item) => item.questionId), deck.weakest, deck.deck)
    assert.deepEqual(score.unanswered, [])
    for (const judge of score.judges) {
      const expected = deck.judges[judge.key]
      assert.ok(Math.abs(judge.overall - expected.overall) < 1e-3, `${deck.deck} ${judge.key} ${judge.overall} vs ${expected.overall}`)
      for (const part of judge.parts) {
        assert.ok(Math.abs(part.score - expected.parts[part.part]) < 1e-3, `${deck.deck} ${judge.key} ${part.part}`)
      }
      // The overall score is exactly the weighted mean of the part scores.
      const weighted = judge.parts.reduce((sum, part) => sum + part.weight * part.score, 0)
      assert.ok(Math.abs(weighted - judge.overall) < 1e-9)
      assert.ok(Math.abs(judge.parts.reduce((sum, part) => sum + part.weight, 0) - 1) < 1e-9)
    }
  }
  // Same ranking as the test.
  const order = (scores) => parity.decks.map((deck, index) => [deck.deck, scores[index]]).sort((a, b) => b[1] - a[1]).map(([name]) => name)
  const computed = parity.decks.map((deck) => scoring.scorePanel(bank.PANEL_JUDGES, answersFrom(deck.probabilities)).panel)
  assert.deepEqual(order(computed), order(parity.decks.map((deck) => deck.panel)))
})

test('half shared, half own: a judge with perfect own answers and worst shared answers scores 5.5', () => {
  const maya = bank.PANEL_JUDGES[0]
  const answers = { ...flatAnswers(0, scoring.SHARED_QUESTION_IDS), ...flatAnswers(1, maya.ownQuestionIds) }
  const scored = scoring.scoreJudge(maya, answers)
  assert.ok(Math.abs(scored.overall - 5.5) < 1e-9)
  const shared = scored.parts.flatMap((part) => part.questions).filter((question) => question.kind === 'shared')
  assert.ok(Math.abs(shared.reduce((sum, question) => sum + question.share, 0) - 0.5) < 1e-9)
  assert.equal(shared.find((question) => question.questionId === 'n3').importance, 'critical')
})

test('an unanswered question is left out and its half is reweighted; a judge with no own answers scores on shared ones', () => {
  const maya = bank.PANEL_JUDGES[0]
  const answers = flatAnswers(1, scoring.SHARED_QUESTION_IDS)
  const scored = scoring.scoreJudge(maya, answers)
  assert.ok(Math.abs(scored.overall - 10) < 1e-9)
  const score = scoring.scorePanel([maya], answers)
  assert.deepEqual(score.unanswered, [...maya.ownQuestionIds])
  assert.deepEqual(score.weakest, [])
  assert.throws(() => scoring.scoreJudge(maya, {}), /none of Maya's questions/)
})

test('Jev answers: probabilities normalised, ties go to the lower level, malformed answers are refused', () => {
  const { answers, refused } = jev.parseJevAnswers({
    answers: {
      n1: { type: 'score', probabilities: { 0: 1, 1: 1, 2: 0, 3: 2 }, confidence: 0.7 },
      n2: { type: 'score', probabilities: { 0: 0, 1: 0.5, 2: 0.5, 3: 0 }, confidence: null },
      n3: { type: 'text', probabilities: { 0: 1 } },
      m1: { type: 'score', probabilities: {} },
    },
  }, ['n1', 'n2', 'n3', 'm1', 'm2'])
  assert.equal(answers.n1.option, 3)
  assert.deepEqual(answers.n1.probabilities, [0.25, 0.25, 0, 0.5])
  assert.equal(answers.n1.expected, 1.75)
  assert.ok(Math.abs(answers.n1.value - 1.75 / 3) < 1e-6)
  assert.equal(answers.n2.option, 1)
  assert.equal(answers.n2.confidence, null)
  assert.deepEqual(refused, ['n3', 'm1', 'm2'])
})

test('one Jev request per deck carries the text, the slides as images and the selected judges\' questions', () => {
  const judges = scoring.panelJudgesFor(['J101', 'J110'])
  const ids = scoring.questionIdsFor(judges)
  assert.equal(ids.length, 20 + judges[0].ownQuestionIds.length + judges[1].ownQuestionIds.length)
  const slide = { slide: 1, format: 'jpg', data: new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]) }
  const { body, headers } = jev.jevRequest({ ...TEXT_DECK, slides: [slide, { ...slide, slide: 2, data: new Uint8Array([0xff, 0xd8, 4]) }] }, ids)
  assert.equal(body.model, 'jev-1.14.0')
  assert.equal(body.state.pitch_deck_text, TEXT_DECK.text)
  assert.equal(body.state.slides.length, 2)
  const ref = body.state.slides[0].image
  assert.deepEqual(body.assets[ref], { type: 'image', format: 'jpg', data_base64: Buffer.from(slide.data).toString('base64') })
  assert.equal(headers['TypeSafe-Danger-Zone-Images'], 'true')
  assert.equal(headers['TypeSafe-Danger-Zone-Long-Context'], 'true')
  assert.equal(headers.Authorization, undefined)
  assert.deepEqual(Object.keys(body.questions), ids)
  assert.deepEqual(body.questions.maya_vision, {
    type: 'score',
    instructions: 'Does the deck describe a long-term vision beyond the first product? Answer from what the pitch deck actually shows. If unsure between two options, choose the lower one.',
    criteria: [...scoring.panelQuestion('maya_vision').levels],
  })
  const textOnly = jev.jevRequest(TEXT_DECK, ids)
  assert.equal(textOnly.body.assets, undefined)
  assert.equal(textOnly.headers['TypeSafe-Danger-Zone-Images'], undefined)
  assert.throws(() => jev.jevRequest({ text: ' ', slides: [], pageCount: null, notes: [] }, ids), /no readable text or slides/)
})

test('the Jev client sends the key, retries rate limits and stops on a bad request', async (t) => {
  const previous = process.env.JEV_API_KEY
  t.after(() => { if (previous === undefined) delete process.env.JEV_API_KEY; else process.env.JEV_API_KEY = previous })
  process.env.JEV_API_KEY = ' jev-test-key '
  const ids = scoring.questionIdsFor(scoring.panelJudgesFor(['J101']))
  const payload = jevPayload(Object.fromEntries(ids.map((id) => [id, scoring.panelQuestion(id).levels.map((_, index) => (index === 1 ? 1 : 0))])))
  const sent = []
  const replies = [
    { ok: false, status: 429, headers: new Headers({ 'retry-after': '1' }), text: async () => 'slow down' },
    { ok: true, status: 200, headers: new Headers(), json: async () => payload },
  ]
  const sleeps = []
  const reader = jev.createJevReader(async (url, init) => { sent.push({ url, init }); return replies.shift() }, async (ms) => { sleeps.push(ms) })
  const reading = await reader.read(TEXT_DECK, ids)
  assert.equal(reading.attempts, 2)
  assert.deepEqual(sleeps, [1000])
  assert.equal(sent[0].url, 'https://api.typesafe.ai/v1/systemone')
  assert.equal(sent[0].init.headers.Authorization, 'Bearer jev-test-key')
  assert.equal(Object.keys(reading.answers).length, ids.length)
  assert.deepEqual(reading.usage, { inputTokens: 51234, outputTokens: 0 })

  const bad = jev.createJevReader(async () => ({ ok: false, status: 400, headers: new Headers(), text: async () => 'bad request' }), async () => {})
  await assert.rejects(bad.read(TEXT_DECK, ids), /HTTP 400/)
  delete process.env.JEV_API_KEY
  await assert.rejects(jev.createJevReader(async () => { throw new Error('not sent') }).read(TEXT_DECK, ids), /JEV_API_KEY is not set/)
})

test('a full run builds judge-owned reports: four rubric parts per judge, DeepSeek words, panel score', async () => {
  const deck = parity.decks[0]
  const calls = []
  const prompts = []
  const result = await run.runQuestionPanel({
    judges: DB_JUDGES,
    material: TEXT_DECK,
    evaluationDepth: 'fast',
    reader: scriptedReader(deck.probabilities, calls),
    writer: scriptedWriter((keys, count) => ({
      comments: Object.fromEntries(keys.map((key) => [key, `I am ${key}: the deck shows a clear problem.`])),
      recommendations: Array.from({ length: count }, (_, index) => `Recommendation ${index + 1}: add evidence`),
    }), prompts),
  })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].questionIds.length, 89)
  assert.equal(result.reviewerEvaluations.length, 10)
  assert.ok(Math.abs(result.summary.average_score - Math.round(deck.panel * 100) / 100) < 1e-9)
  assert.equal(result.summary.recommendations.length, 5)
  for (const evaluation of result.reviewerEvaluations) {
    const expected = deck.judges[evaluation.raw_response.judge_key]
    assert.ok(reportContract.isJudgeOwnedReportPayload(evaluation))
    assert.equal(evaluation.overall_score, Math.round(expected.overall * 10) / 10)
    assert.equal(evaluation.pass_fail, evaluation.overall_score >= 7)
    assert.deepEqual(evaluation.rubric_evaluations.map((item) => item.rubric_id), ['novelty', 'market', 'solution', 'team'])
    assert.deepEqual(evaluation.rubric_evaluations.map((item) => item.rubric_name), ['Novelty', 'Market', 'Solution', 'Team'])
    assert.match(evaluation.comments, /^I am /)
    for (const rubric of evaluation.rubric_evaluations) {
      assert.equal(rubric.overall_score, Math.round(expected.parts[rubric.rubric_id] * 10) / 10)
      assert.ok(Object.values(rubric.criterion_scores).every((score) => score >= 1 && score <= 10))
      assert.ok(rubric.judge_specific_take.includes('/10 for'))
      // The action plan splits at the first ": " into the action and why.
      for (const item of rubric.recommendations) assert.match(item, /^Recommendation \d - add evidence: .+: the deck shows ".+"$/)
    }
  }
  // The writer is told the scores and asked only for words.
  assert.equal(prompts.length, 1)
  assert.match(prompts[0].prompt, /^You write the words of a pitch-deck evaluation\. The scores are already final/)
  assert.match(prompts[0].prompt, /Ten judges scored this deck/)
  assert.match(prompts[0].prompt, /The five answers that cost this deck the most points across all judges/)
  assert.match(prompts[0].prompt, /<deck>\nGreenLoop turns restaurant food waste/)
  assert.equal(result.ledger.scoring_method, 'jev-questions')
  assert.equal(result.ledger.reader.questions, 89)
  assert.equal(result.ledger.writer.comments_written, 10)
})

test('the words are optional: when DeepSeek fails, the scores are the same and plain answers fill in', async () => {
  const deck = parity.decks[3]
  const withWords = await run.runQuestionPanel({
    judges: DB_JUDGES, material: TEXT_DECK, evaluationDepth: 'fast', reader: scriptedReader(deck.probabilities),
    writer: scriptedWriter((keys, count) => ({ comments: { [keys[0]]: 'I like it.' }, recommendations: Array(count).fill('Add a slide.') })),
  })
  const failed = await run.runQuestionPanel({
    judges: DB_JUDGES, material: TEXT_DECK, evaluationDepth: 'fast', reader: scriptedReader(deck.probabilities),
    writer: scriptedWriter(new Error('DeepSeek request failed (HTTP 503)')),
  })
  const none = await run.runQuestionPanel({
    judges: DB_JUDGES, material: TEXT_DECK, evaluationDepth: 'fast', reader: scriptedReader(deck.probabilities), writer: null,
  })
  const scores = (result) => result.reviewerEvaluations.map((item) => [item.overall_score, item.rubric_evaluations.map((rubric) => rubric.overall_score)])
  assert.deepEqual(scores(failed), scores(withWords))
  assert.deepEqual(scores(none), scores(withWords))
  assert.equal(withWords.reviewerEvaluations[0].comments, 'I like it.')
  assert.match(withWords.reviewerEvaluations[1].comments, /^Daniel scores the deck \d+\.\d\/10\./)
  assert.match(failed.reviewerEvaluations[0].comments, /^Maya scores the deck \d+\.\d\/10\. Strongest of Maya's own questions: /)
  assert.equal(failed.ledger.writer.error, 'DeepSeek request failed (HTTP 503)')
  assert.ok(failed.summary.recommendations.every((text) => /aim for "/.test(text)))
})

test('a subset of the default judges asks only their own questions', async () => {
  const calls = []
  const judges = [DB_JUDGES[1], DB_JUDGES[8], DB_JUDGES[9]]
  const result = await run.runQuestionPanel({
    judges, material: TEXT_DECK, evaluationDepth: 'detailed', reader: scriptedReader(parity.decks[0].probabilities, calls), writer: null,
  })
  const own = judges.flatMap((judge) => scoring.panelJudgesFor([judge.judge_id])[0].ownQuestionIds)
  assert.deepEqual(calls[0].questionIds, [...scoring.SHARED_QUESTION_IDS, ...own])
  assert.deepEqual(result.reviewerEvaluations.map((item) => item.judge.judge_id), ['J102', 'J109', 'J110'])
  assert.equal(result.reviewerEvaluations[0].rubric_evaluations[0].run_mode, 'detailed')
  await assert.rejects(run.runQuestionPanel({
    judges: [dbJudge('custom:abc', 'Custom')], material: TEXT_DECK, evaluationDepth: 'fast', reader: scriptedReader({}), writer: null,
  }), /has no questions in the Jev question panel/)
})

test('DeepSeek writer: thinking off, JSON mode, comments of known judges only', async (t) => {
  const previous = process.env.DEEPSEEK_API_KEY
  t.after(() => { if (previous === undefined) delete process.env.DEEPSEEK_API_KEY; else process.env.DEEPSEEK_API_KEY = previous })
  process.env.DEEPSEEK_API_KEY = 'ds-key'
  const sent = []
  const client = writer.createDeepSeekWriter(async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body), headers: init.headers })
    return {
      ok: true, status: 200,
      json: async () => ({
        model: 'deepseek-flash',
        usage: { prompt_tokens: 9000, completion_tokens: 700 },
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ comments: { Maya: ' I   like the insight. ', Stranger: 'x' }, recommendations: ['Add a market slide.', 'Name your competitors.', 'extra', 'more', 'five', 'six'] }) } }],
      }),
    }
  }, async () => {})
  assert.equal(client.configured(), true)
  const written = await client.write('prompt', ['Maya', 'Daniel'], 5)
  assert.equal(sent[0].url, 'https://api.deepseek.com/chat/completions')
  assert.equal(sent[0].headers.Authorization, 'Bearer ds-key')
  assert.deepEqual(sent[0].body.thinking, { type: 'disabled' })
  assert.deepEqual(sent[0].body.response_format, { type: 'json_object' })
  assert.equal(sent[0].body.model, 'deepseek-flash')
  assert.deepEqual(written.comments, { Maya: 'I like the insight.' })
  assert.equal(written.recommendations.length, 5)
  assert.deepEqual(written.usage, { inputTokens: 9000, outputTokens: 700 })
  assert.throws(() => writer.parseWrittenWords('not json', ['Maya'], 5), /did not return JSON/)
  delete process.env.DEEPSEEK_API_KEY
  assert.equal(client.configured(), false)
})

test('new jobs record the method, so reports and retries keep the method they started with', () => {
  const snapshot = job.questionPanelModelSnapshot({ evaluationDepth: 'fast', configuredReviewerProvider: 'openai' })
  assert.equal(snapshot.scoring_method, 'jev-questions')
  assert.equal(snapshot.report_contract_version, contract.QUESTION_PANEL_REPORT_VERSION)
  assert.equal(snapshot.aggregation, 'none')
  assert.equal(snapshot.reviewer, 'jev-1.14.0')
  assert.equal(snapshot.score_max, 10)
  assert.ok(reportContract.isJudgeOwnedModelSnapshot(snapshot))
  assert.ok(job.isQuestionPanelSnapshot(snapshot))
  // Jobs of the previous method carry no scoring_method and keep it.
  assert.ok(!job.isQuestionPanelSnapshot({ report_contract_version: 'judge-owned-pitch-report-v7', aggregation: 'none' }))

  const runner = readFileSync(path.resolve('src/lib/evaluation-agent/job-runner.ts'), 'utf8')
  const panel = runner.indexOf('isQuestionPanelSnapshot(job.model_snapshot)) {')
  const shared = runner.indexOf('} else if (isJudgeOwnedModelSnapshot(job.model_snapshot)) {')
  assert.ok(panel > 0 && shared > panel)
  assert.ok(runner.indexOf('readSharedEvidence({', shared) > shared)
  assert.match(runner, /const scoringMethod = usesJudgeOwnedTemplate \? PITCH_DECK_SCORING_CONFIG\.method : undefined/)
  const persistence = readFileSync(path.resolve('src/lib/evaluation-agent/persistence.ts'), 'utf8')
  assert.match(persistence, /input\.usesJudgeOwnedTemplate && input\.scoringMethod === 'jev-questions'\s+\? questionPanelModelSnapshot/)
  assert.match(persistence, /report_contract_version: input\.usesJudgeOwnedTemplate \? JUDGE_OWNED_REPORT_VERSION : 'legacy-panel-report'/)
})

test('rankings include Jev question panel reports, scored per rubric part, apart from the previous method', () => {
  const date = '2026-12-15T10:00:00Z'
  const model = job.questionPanelModelSnapshot({ evaluationDepth: 'fast' })
  const jobFor = (snapshot) => ({ status: 'completed', model_snapshot: snapshot, rubric_snapshot: { metrics: [{ id: 'investor_readiness', name: 'Investor readiness' }] }, prompt_snapshot: 'Saved instructions', evaluation_profile_snapshot: {}, evaluation_depth: 'fast', user_notes: null })
  const report = (id, snapshot = model) => ({ report_id: `r-${id}`, job_id: `j-${id}`, deck_id: id, created_at: date, evaluation_jobs: jobFor(snapshot) })
  const deck = (id) => ({ deck_id: id, team_id: `t-${id}`, teams: { team_name: `Pitch ${id}` }, content_type: 'pdf', status: 'completed', created_at: date })
  const cell = (id, score, rubric = 'market') => ({ reviewer_rubric_evaluation_id: `c-${id}-${rubric}`, report_id: `r-${id}`, job_id: `j-${id}`, judge_id: 'J101', judge_snapshot: { judge_id: 'J101', name: 'Maya' }, rubric_id: rubric, rubric_name: rubric, overall_score: score, error: null })
  const pools = ranking.groupCategoryRankings(['a', 'b', 'c'].map(deck), ['a', 'b', 'c'].map((id) => report(id)), [cell('a', 6.2), cell('b', 8.1), cell('c', 7.4), cell('a', 5, 'investor_readiness'), cell('b', 6, 'investor_readiness')])
  assert.equal(pools.length, 1)
  assert.equal(pools[0].category, 'market')
  assert.equal(pools[0].model, 'jev-1.14.0')
  assert.deepEqual(pools[0].rows.map((row) => row.deck_id), ['b', 'c', 'a'])
  const previous = { report_contract_version: 'judge-owned-pitch-report-v7', aggregation: 'none', reviewer: 'gpt-6-luna' }
  const mixed = ranking.groupCategoryRankings(['a', 'b'].map(deck), [report('a'), report('b', previous)], [cell('a', 6, 'investor_readiness'), cell('b', 7, 'investor_readiness'), cell('a', 6), cell('b', 7)])
  assert.deepEqual(mixed, [])
})

test('a PDF becomes its text plus one 1024-pixel JPEG per slide', async () => {
  const bytes = new Uint8Array(readFileSync(path.resolve('public/examples/blossomtech.pdf')))
  const deck = await job.questionPanelMaterial({ mimeType: 'application/pdf', bytes })
  assert.ok(deck.text.length > 1000)
  assert.equal(deck.pageCount, 20)
  assert.equal(deck.slides.length, 20)
  assert.deepEqual(deck.slides.map((slide) => slide.slide), Array.from({ length: 20 }, (_, index) => index + 1))
  for (const slide of deck.slides) {
    assert.equal(slide.format, 'jpg')
    assert.deepEqual([...slide.data.slice(0, 2)], [0xff, 0xd8])
  }
  assert.deepEqual(deck.notes, [])
  const image = material.imageMaterial(new Uint8Array([1, 2, 3]), 'image/png')
  assert.deepEqual([image.text, image.slides[0].format], ['', 'png'])
  await assert.rejects(job.questionPanelMaterial({ mimeType: null, text: '  ' }), /No readable material/)
})

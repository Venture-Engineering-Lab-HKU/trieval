import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { validateJudgeSpec } from '../src/lib/evaluation-agent/custom-judges/judge-spec.ts'
import {
  buildCriterionPrompt,
  criterionResponseSchema,
  parseCriterionResponse,
  scoreOverall,
} from '../src/lib/evaluation-agent/custom-judges/judge-prompt.ts'
import { runCustomJudge, estimateCalls, NEUTRAL_DECK_FILE_NAME } from '../src/lib/evaluation-agent/custom-judges/judge-runner.ts'
import { calibrateCustomJudge, formatCalibrationReport, spearman } from '../src/lib/evaluation-agent/custom-judges/judge-calibration.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const EXAMPLES = path.join(ROOT, 'docs/reference/custom-judges')
const readJson = (file) => JSON.parse(fs.readFileSync(path.join(EXAMPLES, file), 'utf8'))
const spec = readJson('example-judge.json')
const golden = readJson('example-golden-set.json')
const clone = (value) => JSON.parse(JSON.stringify(value))

test('example spec is valid with no warnings', () => {
  assert.deepEqual(validateJudgeSpec(spec), [])
})

test('validator requires a human author, reasons on anchors and non-overlapping bands', () => {
  const broken = clone(spec)
  broken.author = ''
  broken.criteria[0].anchors[0].reason = ''
  broken.criteria[0].levels[1].min_score = 2
  const errors = validateJudgeSpec(broken).filter((issue) => issue.severity === 'error').map((issue) => issue.path)
  assert.ok(errors.includes('author'))
  assert.ok(errors.includes('criteria[0].anchors[0]'))
  assert.ok(errors.includes('criteria[0].levels[1]'))
})

test('validator warns on thin anchors and repeated anchor scores', () => {
  const thin = clone(spec)
  thin.criteria[1].anchors = [thin.criteria[1].anchors[0]]
  const magnet = clone(spec)
  magnet.criteria[1].anchors = [0, 1, 2].map(() => ({ ...spec.criteria[1].anchors[1] }))
  assert.ok(validateJudgeSpec(thin).some((issue) => issue.severity === 'warning' && issue.path === 'criteria[1].anchors'))
  assert.ok(validateJudgeSpec(magnet).some((issue) => /score magnets/.test(issue.message)))
})

test('anchor scores must sit in their level band', () => {
  const broken = clone(spec)
  broken.criteria[0].anchors[0].score = 3
  assert.ok(validateJudgeSpec(broken).some((issue) => issue.path === 'criteria[0].anchors[0]' && /band/.test(issue.message)))
})

test('prompt scores one criterion, quotes first, levels then number, and carries no deck metadata', () => {
  const prompt = buildCriterionPrompt(spec, spec.criteria[1])
  assert.match(prompt, /Criterion: Traction/)
  assert.doesNotMatch(prompt, /Criterion: Team/)
  assert.ok(prompt.indexOf('1. Quote') < prompt.indexOf('2. Pick the one level') && prompt.indexOf('2. Pick') < prompt.indexOf('3. Pick a score'))
  assert.match(prompt, /set judgeable to false/)
  assert.match(prompt, /Why: Growth, churn/)
  assert.doesNotMatch(prompt, /\.pdf/)
  const schema = criterionResponseSchema(spec.criteria[1])
  assert.deepEqual(schema.required, ['judgeable', 'quotes', 'level', 'score', 'reason'])
})

test('parser clamps the score into the chosen level and rejects unknown levels', () => {
  const traction = spec.criteria[1]
  assert.equal(parseCriterionResponse(traction, { judgeable: true, quotes: ['q'], level: 4, score: 9.5, reason: 'r' }).score, 8.5)
  assert.equal(parseCriterionResponse(traction, { judgeable: true, quotes: ['q'], level: 2, score: null, reason: 'r' }).score, 3.75)
  assert.throws(() => parseCriterionResponse(traction, { judgeable: true, quotes: [], level: 9, score: 5, reason: '' }), /not one of/)
  const flagged = parseCriterionResponse(traction, { judgeable: false, quotes: [], level: null, score: null, reason: 'Not a deck' })
  assert.equal(flagged.judgeable, false)
  assert.equal(flagged.score, null)
})

test('overall is weighted, capped by deal-breakers, and refuses to score unjudgeable decks', () => {
  const j = (criterion_id, score, judgeable = true) => ({ criterion_id, judgeable, quotes: [], level: 1, score, reason: '' })
  assert.deepEqual(scoreOverall(spec, [j('team', 8), j('traction', 9), j('go_to_market', 6.5)]), { overall: 8.08, would_back: true, capped_by: [], unjudgeable: [] })
  const capped = scoreOverall(spec, [j('team', 2), j('traction', 9), j('go_to_market', 8)])
  assert.equal(capped.overall, 5)
  assert.deepEqual(capped.capped_by, ['team'])
  assert.equal(capped.would_back, false)
  assert.equal(scoreOverall(spec, [j('team', null, false), j('traction', 9), j('go_to_market', 8)]).overall, null)
})

// A fake model: each deck has a hidden "true" score per criterion; the fake
// returns the level whose band holds it, with a little repeat-to-repeat jitter.
const TRUTH = {
  Front: { team: 8, traction: 9, go_to_market: 6.5 },
  Buffer: { team: 7.5, traction: 7.5, go_to_market: 6 },
  ChangeJar: { team: 5, traction: 5.5, go_to_market: 3.5 },
  Kompyte: { team: 1.5, traction: 6, go_to_market: 1 },
  TouristEye: { team: 1.5, traction: 5, go_to_market: 3 },
}
function fakeModel(calls) {
  return async ({ fileBytes, fileName, prompt, label }) => {
    calls.push({ fileName, label })
    const deck = Buffer.from(fileBytes).toString('utf8')
    const criterion = spec.criteria.find((entry) => prompt.includes(`Criterion: ${entry.name}\n`))
    const jitter = label.endsWith('r2') ? 0.25 : 0
    const value = Math.min(10, TRUTH[deck][criterion.id] + jitter)
    const band = criterion.levels.find((level) => value >= level.min_score && value <= level.max_score)
      || criterion.levels.reduce((best, level) => Math.abs(level.min_score - value) < Math.abs(best.min_score - value) ? level : best)
    return { judgeable: true, quotes: ['slide 3: example'], level: band.level, score: value, reason: 'fake' }
  }
}
const decks = Object.keys(TRUTH).map((deck) => ({ deck, bytes: new Uint8Array(Buffer.from(deck)) }))

test('runner makes one call per deck x criterion x repeat, under a neutral file name', async () => {
  const calls = []
  const result = await runCustomJudge({ spec, decks, model: 'fake', callModel: fakeModel(calls), now: () => new Date('2026-11-15T00:00:00Z') })
  assert.equal(calls.length, estimateCalls(spec, decks.length))
  assert.equal(calls.length, 5 * 3 * 2)
  assert.ok(calls.every((call) => call.fileName === NEUTRAL_DECK_FILE_NAME))
  assert.equal(result.runs.length, 10)
  assert.equal(result.runs.find((entry) => entry.deck === 'Kompyte').capped_by[0], 'team')
})

test('runner records a failed call without losing the rest of the run', async () => {
  let count = 0
  const flaky = async (input) => {
    count += 1
    if (count === 1) throw new Error('rate limited')
    return fakeModel([])(input)
  }
  const result = await runCustomJudge({ spec, decks: decks.slice(0, 1), repeats: 1, model: 'fake', callModel: flaky, concurrency: 1 })
  assert.equal(result.runs[0].errors.length, 1)
  assert.equal(result.runs[0].overall, null)
  assert.equal(result.runs[0].judgements.length, 2)
})

test('calibration measures ranking, repeats, backing and pairs against the owner', async () => {
  const run = await runCustomJudge({ spec, decks, model: 'fake', callModel: fakeModel([]) })
  const report = calibrateCustomJudge({ spec, run, golden })
  const overall = report.agreement.find((row) => row.target === 'overall')
  assert.equal(overall.n, 5)
  assert.ok(overall.spearman >= 0.9)
  assert.ok(report.repeat_consistency[0].mean_abs_change <= 0.25)
  assert.deepEqual(report.backing, { n: 5, agree: 5 })
  assert.equal(report.pairs.agree, 2)
  assert.equal(report.verdict.ready, true, report.verdict.reasons.join('; '))
  assert.match(formatCalibrationReport(report), /Verdict: ready/)
})

test('calibration flags a judge that ranks against the owner and rescales a 1-5 golden set', async () => {
  const run = await runCustomJudge({ spec, decks, model: 'fake', callModel: fakeModel([]) })
  const reversed = {
    rater: 'Owner',
    scale: { min: 1, max: 5 },
    decks: golden.decks.map((deck) => ({ deck: deck.deck, overall: 6 - (1 + (deck.overall - 1) * 4 / 9) })),
  }
  const report = calibrateCustomJudge({ spec, run, golden: reversed })
  assert.ok(report.agreement[0].spearman < 0)
  assert.equal(report.verdict.ready, false)
  assert.match(report.verdict.reasons[0], /Ranks decks differently/)
})

test('calibration detects a score magnet', () => {
  const runs = Array.from({ length: 12 }, (_, index) => ({
    deck: `D${index}`, repeat: 1, errors: [], overall: 5, would_back: false, capped_by: [], unjudgeable: [],
    judgements: [{ criterion_id: 'traction', judgeable: true, quotes: [], level: 3, score: index < 10 ? 6 : 8, reason: '' }],
  }))
  const report = calibrateCustomJudge({ spec, run: { spec_id: spec.id, spec_version: spec.version, model: 'x', started_at: '', repeats: 1, runs }, golden: { rater: 'O', decks: [] } })
  assert.equal(report.magnets[0].score, 6)
})

test('spearman handles ties', () => {
  assert.equal(spearman([1, 2, 3], [1, 2, 3]), 1)
  assert.equal(spearman([1, 1, 2], [3, 3, 1]), -1)
})

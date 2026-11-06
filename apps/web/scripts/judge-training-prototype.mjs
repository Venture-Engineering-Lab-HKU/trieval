// Judge training prototype: learn a reviewer's judgement from a short session of
// choices, then score real decks with the learned judge.
//
// No provider calls. Inputs are shared-evidence ledgers already read by
// scripts/score-sample-decks.mjs, plus the default panel's compiled priorities
// (used as the starting point for training). Reviewers are simulated: each has
// a hidden profile and answers with human-like noise, so we can check whether
// training recovers who they are.
//
//   node scripts/judge-training-prototype.mjs --ledger-dir <dir> \
//     --priors <compiled-judge-priorities.json> [--default-scores <scores.json>] \
//     [--out <dir>] [--seeds 5]
import fs from 'node:fs'
import path from 'node:path'

// ---------------------------------------------------------------------------
// Factors: the 26 ledger criteria grouped into the ten things a reviewer
// actually weighs. Each factor's level is the mean of its criteria (0 to 4).
export const FACTORS = [
  ['team', 'Team', ['team_execution']],
  ['traction', 'Traction', ['traction_validation', 'quant_metrics', 'commercial_proof', 'customer_validation', 'experiment_proof']],
  ['model', 'Business model', ['business_model', 'repeatability']],
  ['market', 'Market size', ['market_scale']],
  ['problem', 'Problem and customer', ['pain_urgency', 'customer_empathy']],
  ['moat', 'Moat', ['moat_competition', 'defensibility']],
  ['gtm', 'Go-to-market', ['gtm', 'milestones']],
  ['plan', 'Ask and plan', ['fundraising_ask', 'risk_mitigation', 'feasibility']],
  ['story', 'Story', ['story_flow', 'confidence', 'clarity']],
  ['design', 'Design', ['slide_design', 'information_hierarchy', 'demo_quality', 'visual_evidence', 'brand_trust']],
]
const K = FACTORS.length
const LEVEL_POSITIONS = [2, 4.5, 7, 9, 10] // v7 scale: evidence level -> 1..10
const DEAL_BREAKER_PENALTY = 2 // soft cap: a missing deal-breaker factor costs 2 points
const CHOICE_NOISE = 0.6 // reviewer noise when picking between two decks (score points)
const BAR_NOISE = 0.5 // reviewer noise on "would you take a meeting?"

// ---------------------------------------------------------------------------
// Simulated reviewers. `weights` and `dealBreakers` are hidden; `stated` is what
// they say in the warm-up form, deliberately not identical to how they choose.
export const REVIEWERS = [
  { id: 'ana', name: 'Ana', type: 'Operator angel',
    weights: { team: 3, problem: 2, traction: 1.5, model: 0.5, market: 0.3, moat: 0.5, gtm: 1, plan: 0.3, story: 0.8, design: 0 },
    dealBreakers: ['team'], bar: 5.2,
    stated: ['team', 'problem', 'market', 'traction', 'gtm', 'story', 'moat', 'model', 'plan', 'design'], statedDealBreakers: ['team'] },
  { id: 'victor', name: 'Victor', type: 'Numbers-first VC',
    weights: { team: 1, problem: 0.3, traction: 3, model: 2.5, market: 0.4, moat: 0.8, gtm: 1, plan: 1.2, story: 0, design: 0 },
    dealBreakers: ['traction'], bar: 6.4,
    stated: ['traction', 'market', 'model', 'team', 'moat', 'plan', 'gtm', 'problem', 'story', 'design'], statedDealBreakers: [] },
  { id: 'hana', name: 'Hana', type: 'Accelerator program manager',
    weights: { team: 2, problem: 2.5, traction: 0.8, model: 0.5, market: 0.5, moat: 0.2, gtm: 0.8, plan: 0.5, story: 2.5, design: 1.5 },
    dealBreakers: [], bar: 5.6,
    stated: ['team', 'problem', 'story', 'traction', 'design', 'gtm', 'market', 'model', 'plan', 'moat'], statedDealBreakers: [] },
  { id: 'theo', name: 'Theo', type: 'Deep-tech investor',
    weights: { team: 1.5, problem: 0.5, traction: 0.5, model: 0.5, market: 2.5, moat: 3, gtm: 0.3, plan: 1, story: 0.3, design: 0 },
    dealBreakers: ['moat'], bar: 5.8,
    stated: ['moat', 'team', 'market', 'plan', 'traction', 'problem', 'model', 'gtm', 'story', 'design'], statedDealBreakers: ['moat'] },
  { id: 'grace', name: 'Grace', type: 'Go-to-market operator',
    weights: { team: 0.8, problem: 1, traction: 2, model: 2, market: 0.5, moat: 0.3, gtm: 3, plan: 1.5, story: 0.5, design: 0.2 },
    dealBreakers: ['gtm'], bar: 6.0,
    stated: ['gtm', 'traction', 'model', 'team', 'plan', 'problem', 'market', 'story', 'moat', 'design'], statedDealBreakers: [] },
]

// ---------------------------------------------------------------------------
// Small utilities
function rngFrom(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const sigmoid = (x) => 1 / (1 + Math.exp(-x))
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d
function gauss(rng) {
  const u = Math.max(rng(), 1e-12)
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng())
}
function ranks(values) {
  const order = values.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0])
  const out = new Array(values.length)
  for (let i = 0; i < order.length;) {
    let j = i
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j += 1
    for (let k = i; k <= j; k += 1) out[order[k][1]] = (i + j) / 2
    i = j + 1
  }
  return out
}
function pearson(a, b) {
  const ma = mean(a), mb = mean(b)
  let n = 0, da = 0, db = 0
  for (let i = 0; i < a.length; i += 1) { n += (a[i] - ma) * (b[i] - mb); da += (a[i] - ma) ** 2; db += (b[i] - mb) ** 2 }
  return da && db ? n / Math.sqrt(da * db) : 0
}
const spearman = (a, b) => pearson(ranks(a), ranks(b))
function meanPairwise(vectors, fn) {
  const values = []
  for (let i = 0; i < vectors.length; i += 1) for (let j = i + 1; j < vectors.length; j += 1) values.push(fn(vectors[i], vectors[j]))
  return mean(values)
}

// ---------------------------------------------------------------------------
// Scoring: the same formula for hidden reviewers and learned judges.
function position(level) {
  const lo = Math.max(0, Math.min(3, Math.floor(level)))
  const t = Math.max(0, Math.min(1, level - lo))
  return LEVEL_POSITIONS[lo] * (1 - t) + LEVEL_POSITIONS[lo + 1] * t
}
function cardPositions(levels) { return levels.map(position) }
function scoreWith(weights, dealBreakers, levels, positions) {
  let total = 0, weight = 0
  for (let k = 0; k < K; k += 1) { total += weights[k] * positions[k]; weight += weights[k] }
  let score = weight ? total / weight : 5.5
  for (let k = 0; k < K; k += 1) if (dealBreakers[k] && levels[k] <= 1) { score -= DEAL_BREAKER_PENALTY; break }
  return Math.max(1, Math.min(10, score))
}
const vec = (byId, fallback = 0) => FACTORS.map(([id]) => byId[id] ?? fallback)
const flags = (ids) => FACTORS.map(([id]) => ids.includes(id))

function hiddenPerson(reviewer) {
  const weights = vec(reviewer.weights)
  const dealBreakers = flags(reviewer.dealBreakers)
  const score = (card) => scoreWith(weights, dealBreakers, card.levels, card.positions)
  return {
    reviewer, weights, dealBreakers, bar: reviewer.bar, score,
    pChoose: (a, b) => sigmoid((score(a) - score(b)) / CHOICE_NOISE),
    pYes: (card) => sigmoid((score(card) - reviewer.bar) / BAR_NOISE),
  }
}

// ---------------------------------------------------------------------------
// Cards: a deck as ten factor levels. Synthetic cards for training, real
// ledgers for the test.
function makeCard(levels) { return { levels, positions: cardPositions(levels) } }
function randomCard(rng) {
  // Correlated like real decks: a common quality plus per-factor variation.
  const quality = 0.6 + rng() * 2.6
  return makeCard(FACTORS.map(() => Math.max(0, Math.min(4, Math.round(quality + gauss(rng) * 0.9)))))
}
function variantOf(card, rng) {
  const levels = card.levels.slice()
  const k = Math.floor(rng() * K)
  levels[k] = levels[k] >= 2 ? levels[k] - 2 : levels[k] + 2
  return makeCard(levels)
}
function ledgerCard(ledger) {
  const byCriterion = new Map(ledger.categories.flatMap((c) => c.criteria.map((x) => [x.criterion_id, x])))
  const levels = FACTORS.map(([, , ids]) => mean(ids.map((id) => byCriterion.get(id)?.level).filter((v) => typeof v === 'number')))
  return { ...makeCard(levels), byCriterion }
}

// ---------------------------------------------------------------------------
// Learner: a particle posterior over (weights, deal-breakers, bar).
function defaultJudgeFactorVectors(priorsPath) {
  const raw = JSON.parse(fs.readFileSync(priorsPath, 'utf8'))
  const byJudge = new Map()
  for (const [key, value] of Object.entries(raw)) {
    const [run, judge] = key.split('|')
    if (run !== '1') continue
    const map = byJudge.get(judge) || {}
    for (const row of value.criteria) map[row.criterion_id] = row.importance_to_me
    byJudge.set(judge, map)
  }
  return [...byJudge.entries()].map(([judge, map]) => ({ judge, vector: FACTORS.map(([, , ids]) => mean(ids.map((id) => map[id] ?? 0))) }))
}
function cosine(a, b) {
  let n = 0, da = 0, db = 0
  for (let i = 0; i < a.length; i += 1) { n += a[i] * b[i]; da += a[i] ** 2; db += b[i] ** 2 }
  return n / Math.sqrt(da * db || 1)
}

class Learner {
  constructor({ rng, stated, statedDealBreakers, defaults, n = 6000 }) {
    this.rng = rng
    this.n = n
    const sv = statedVector(stated)
    const nearest = defaults.slice().sort((a, b) => cosine(b.vector, sv) - cosine(a.vector, sv))[0]
    this.startingVector = nearest.vector
    this.startingJudge = nearest.judge
    // Mixture prior: the person's own form answers, the nearest default judge,
    // and a broad spread. Their choices decide which of the three fits.
    this.particles = Array.from({ length: n }, () => {
      const u = rng()
      const center = u < 0.45 ? sv : u < 0.75 ? nearest.vector : null
      const weights = center ? center.map((c) => Math.max(0, c + gauss(rng) * 0.9)) : FACTORS.map(() => rng() * 3)
      const dealBreakers = FACTORS.map(([id]) => rng() < (statedDealBreakers.includes(id) ? 0.6 : 0.06))
      return { weights, dealBreakers, bar: 4 + rng() * 3.5, w: 1 / n }
    })
  }
  score(p, card) { return scoreWith(p.weights, p.dealBreakers, card.levels, card.positions) }
  probs(card, other) {
    // P(choose card over other) per particle, or P(yes) when other is null.
    return this.particles.map((p) => other
      ? sigmoid((this.score(p, card) - this.score(p, other)) / CHOICE_NOISE)
      : sigmoid((this.score(p, card) - p.bar) / BAR_NOISE))
  }
  infoGain(card, other) {
    const ps = this.probs(card, other)
    const h = (x) => (x <= 0 || x >= 1 ? 0 : -x * Math.log(x) - (1 - x) * Math.log(1 - x))
    let pm = 0, eh = 0
    this.particles.forEach((p, i) => { pm += p.w * ps[i]; eh += p.w * h(ps[i]) })
    return h(pm) - eh
  }
  observe(card, other, answer) {
    const ps = this.probs(card, other)
    let total = 0
    this.particles.forEach((p, i) => { p.w *= answer ? ps[i] : 1 - ps[i]; total += p.w })
    this.particles.forEach((p) => { p.w /= total })
    const ess = 1 / this.particles.reduce((s, p) => s + p.w * p.w, 0)
    if (ess < this.n / 3) this.resample()
  }
  resample() {
    const { rng, n } = this
    const out = []
    let c = this.particles[0].w, i = 0
    const step = 1 / n, start = rng() * step
    for (let m = 0; m < n; m += 1) {
      const u = start + m * step
      while (u > c && i < n - 1) { i += 1; c += this.particles[i].w }
      const p = this.particles[i]
      out.push({
        weights: p.weights.map((x) => Math.max(0, x + gauss(rng) * 0.12)),
        dealBreakers: p.dealBreakers.map((d) => (rng() < 0.015 ? !d : d)),
        bar: p.bar + gauss(rng) * 0.08,
        w: 1 / n,
      })
    }
    this.particles = out
  }
  pChoose(a, b) { const ps = this.probs(a, b); return this.particles.reduce((s, p, i) => s + p.w * ps[i], 0) }
  expectedScore(card) { return this.particles.reduce((s, p) => s + p.w * this.score(p, card), 0) }
  pBacks(card) { return this.particles.reduce((s, p) => s + p.w * (this.score(p, card) >= p.bar ? 1 : 0), 0) }
  summary() {
    const weights = FACTORS.map((_, k) => this.particles.reduce((s, p) => s + p.w * p.weights[k], 0))
    const dealBreakers = FACTORS.map((_, k) => this.particles.reduce((s, p) => s + p.w * (p.dealBreakers[k] ? 1 : 0), 0))
    const bar = this.particles.reduce((s, p) => s + p.w * p.bar, 0)
    return { weights, dealBreakers, bar }
  }
}

// ---------------------------------------------------------------------------
// One training session.
const SESSION = { pairs: 20, barChecks: 6, repeats: 3 }

function trainSession({ person, reviewer, defaults, seed, adaptive, pairs = SESSION.pairs, checkpoints = [] }) {
  const rng = rngFrom(seed)
  const answerRng = rngFrom(seed * 7919 + 1)
  const learner = new Learner({ rng, stated: reviewer.stated, statedDealBreakers: reviewer.statedDealBreakers, defaults })
  const asked = []
  const curve = []
  const pool = (withVariants) => {
    const cards = Array.from({ length: 160 }, () => randomCard(rng))
    const pairsPool = cards.slice(0, 120).map((c, i) => [c, cards[(i + 1) % cards.length]])
    if (withVariants) cards.slice(120).forEach((c) => pairsPool.push([c, variantOf(c, rng)]))
    return pairsPool
  }
  for (let q = 0; q < pairs; q += 1) {
    const candidates = pool(true)
    let best = candidates[0]
    if (adaptive) {
      let bestGain = -1
      for (const pair of candidates) { const g = learner.infoGain(pair[0], pair[1]); if (g > bestGain) { bestGain = g; best = pair } }
    } else best = candidates[Math.floor(rng() * candidates.length)]
    const answer = answerRng() < person.pChoose(best[0], best[1])
    learner.observe(best[0], best[1], answer)
    asked.push({ kind: 'pair', a: best[0], b: best[1], answer })
    if (checkpoints.includes(q + 1)) curve.push({ answered: q + 1, learner: cloneSummaryProbe(learner) })
  }
  for (let q = 0; q < SESSION.barChecks; q += 1) {
    const cards = Array.from({ length: 120 }, () => randomCard(rng))
    let best = cards[0]
    if (adaptive) {
      let bestGain = -1
      for (const card of cards) { const g = learner.infoGain(card, null); if (g > bestGain) { bestGain = g; best = card } }
    } else best = cards[Math.floor(rng() * cards.length)]
    const answer = answerRng() < person.pYes(best)
    learner.observe(best, null, answer)
    asked.push({ kind: 'bar', a: best, answer })
  }
  // Repeats: ask three earlier pairs again to measure the person's own consistency.
  const firstPairs = asked.filter((x) => x.kind === 'pair').slice(0, SESSION.repeats)
  const repeatAgreement = firstPairs.map((x) => ((answerRng() < person.pChoose(x.a, x.b)) === x.answer ? 1 : 0))
  return { learner, asked, curve, repeatAgreement }
}
// Freeze a learner's predictions for the learning curve without copying particles.
function cloneSummaryProbe(learner) {
  const particles = learner.particles.map((p) => ({ ...p, weights: p.weights.slice(), dealBreakers: p.dealBreakers.slice() }))
  return { pChoose: (a, b) => particles.reduce((s, p) => s + p.w * sigmoid((scoreWith(p.weights, p.dealBreakers, a.levels, a.positions) - scoreWith(p.weights, p.dealBreakers, b.levels, b.positions)) / CHOICE_NOISE), 0) }
}

// Held-out test pairs. Most random pairs differ so much in overall quality
// that any sensible judge picks the same deck, so we also keep "contested"
// pairs: ones where the five reviewers do not all prefer the same deck. Those
// are the pairs where personality decides the answer.
function testPairs(seed, n = 400) {
  const rng = rngFrom(seed)
  const people = REVIEWERS.map(hiddenPerson)
  const all = [], contested = []
  while (all.length < n || contested.length < n) {
    const a = randomCard(rng), b = randomCard(rng)
    const prefersA = people.map((p) => p.score(a) > p.score(b))
    if (all.length < n) all.push([a, b])
    if (contested.length < n && prefersA.some(Boolean) && !prefersA.every(Boolean)) contested.push([a, b])
  }
  return { all, contested }
}
function heldOut(person, predictor, pairs) {
  let judge = 0, oracle = 0, self = 0
  for (const [a, b] of pairs) {
    const p = person.pChoose(a, b)
    const q = predictor.pChoose(a, b)
    judge += (q >= 0.5 ? p : 1 - p) // chance the judge's pick matches the person's actual pick
    oracle += Math.max(p, 1 - p) // best any judge could do
    self += p * p + (1 - p) * (1 - p) // chance the person picks the same way twice
  }
  const n = pairs.length
  return { judge: round(judge / n, 3), oracle: round(oracle / n, 3), self: round(self / n, 3) }
}
// Fixed judges with no training, for comparison.
function fixedJudge(weights, dealBreakers = FACTORS.map(() => false)) {
  const score = (c) => scoreWith(weights, dealBreakers, c.levels, c.positions)
  return { pChoose: (a, b) => sigmoid((score(a) - score(b)) / CHOICE_NOISE), score }
}
const statedVector = (stated) => FACTORS.map(([id]) => 3 * (1 - stated.indexOf(id) / (K - 1)))

// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const args = { seeds: 5 }
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i]
    if (flag === '--ledger-dir') args.ledgerDir = argv[++i]
    else if (flag === '--priors') args.priors = argv[++i]
    else if (flag === '--default-scores') args.defaultScores = argv[++i]
    else if (flag === '--out') args.out = argv[++i]
    else if (flag === '--seeds') args.seeds = Number(argv[++i])
    else throw new Error(`Unknown argument ${flag}`)
  }
  if (!args.ledgerDir || !args.priors) throw new Error('--ledger-dir and --priors are required')
  args.out = path.resolve(args.out || path.join('reports/judge-training', new Date().toISOString().slice(0, 10)))
  return args
}

function explain(learnerSummary, deck, label) {
  // Top two factors this judge weighs, with what the deck shows for each.
  const order = learnerSummary.weights.map((w, k) => [w, k]).sort((a, b) => b[0] - a[0]).slice(0, 2)
  const parts = order.map(([, k]) => {
    const [, name, ids] = FACTORS[k]
    const level = deck.card.levels[k]
    const strongest = ids.map((id) => deck.card.byCriterion.get(id)).filter(Boolean).sort((a, b) => b.level - a.level)[0]
    const verdict = level >= 2.5 ? 'shown well' : level >= 1.5 ? 'partly shown' : 'mostly missing'
    return `${name} ${verdict}${strongest?.observation ? ` (${strongest.observation.replace(/\.$/, '')})` : ''}`
  })
  return `${label}. ${parts.join('; ')}.`
}

function main() {
  const args = parseArgs(process.argv.slice(2))
  fs.mkdirSync(args.out, { recursive: true })
  const defaults = defaultJudgeFactorVectors(args.priors)
  const deckFiles = fs.readdirSync(args.ledgerDir).filter((f) => f.endsWith('.json')).sort()
  const decks = deckFiles.map((f) => ({ name: path.basename(f, '.json'), card: ledgerCard(JSON.parse(fs.readFileSync(path.join(args.ledgerDir, f), 'utf8'))) }))
  const checkpoints = [5, 10, 15, 20, 30]
  const seedTests = Array.from({ length: args.seeds }, (_, i) => testPairs(99 + i + 1, 300))
  const finalTest = testPairs(4242, 600)

  const results = []
  for (const reviewer of REVIEWERS) {
    const person = hiddenPerson(reviewer)
    const runs = { adaptive: [], random: [] }
    for (let s = 1; s <= args.seeds; s += 1) {
      const test = seedTests[s - 1]
      for (const mode of ['adaptive', 'random']) {
        const seed = 1000 * s + REVIEWERS.indexOf(reviewer) * 17 + (mode === 'adaptive' ? 0 : 5)
        const session = trainSession({ person, reviewer, defaults, seed, adaptive: mode === 'adaptive', pairs: 30, checkpoints })
        const summary = session.learner.summary()
        const curve = session.curve.map((point) => ({ answered: point.answered, ...heldOut(person, point.learner, test.contested) }))
        runs[mode].push({ session, summary, curve, final: heldOut(person, session.learner, test.contested) })
      }
    }
    // The headline judge: adaptive run with seed 1, after the standard 20 pairs.
    const headline = trainSession({ person, reviewer, defaults, seed: 1000 + REVIEWERS.indexOf(reviewer) * 17, adaptive: true })
    const hs = headline.learner.summary()
    const baselines = {
      generic: fixedJudge(FACTORS.map(() => 1)),
      defaultJudge: fixedJudge(headline.learner.startingVector),
      formOnly: fixedJudge(statedVector(reviewer.stated), flags(reviewer.statedDealBreakers)),
      trained: headline.learner,
    }
    const compare = (pairs) => Object.fromEntries(Object.entries(baselines).map(([k, j]) => [k, heldOut(person, j, pairs).judge]).concat([['oracle', heldOut(person, baselines.trained, pairs).oracle], ['self', heldOut(person, baselines.trained, pairs).self]]))
    const deckRows = decks.map((deck) => {
      const human = person.score(deck.card)
      const judge = headline.learner.expectedScore(deck.card)
      const humanBacks = human >= reviewer.bar
      const judgeBacks = headline.learner.pBacks(deck.card) >= 0.5
      return { deck: deck.name, human: round(human, 1), judge: round(judge, 1), formOnly: round(baselines.formOnly.score(deck.card), 1), humanBacks, judgeBacks, why: explain(hs, deck, judgeBacks ? 'Would back it' : 'Not convinced yet') }
    })
    const avg = (mode, pick) => round(mean(runs[mode].map(pick)), 3)
    const dbHits = (summary) => FACTORS.every(([id], k) => (summary.dealBreakers[k] >= 0.5) === reviewer.dealBreakers.includes(id)) ? 1 : 0
    results.push({
      reviewer: { id: reviewer.id, name: reviewer.name, type: reviewer.type, bar: reviewer.bar, dealBreakers: reviewer.dealBreakers, stated: reviewer.stated, statedDealBreakers: reviewer.statedDealBreakers },
      startingJudge: headline.learner.startingJudge,
      trueWeights: Object.fromEntries(FACTORS.map(([id], k) => [id, person.weights[k]])),
      learnedWeights: Object.fromEntries(FACTORS.map(([id], k) => [id, round(hs.weights[k])])),
      learnedDealBreakers: FACTORS.filter((_, k) => hs.dealBreakers[k] >= 0.5).map(([id]) => id),
      learnedBar: round(hs.bar, 1),
      weightCorrelation: round(pearson(person.weights, hs.weights)),
      statedCorrelation: round(pearson(person.weights, statedVector(reviewer.stated))),
      selfConsistencyMeasured: round(mean(headline.repeatAgreement), 2),
      contestedPairs: compare(finalTest.contested),
      allPairs: compare(finalTest.all),
      seeds: {
        adaptive30: { judge: avg('adaptive', (r) => r.final.judge), oracle: avg('adaptive', (r) => r.final.oracle), self: avg('adaptive', (r) => r.final.self), weightCorrelation: avg('adaptive', (r) => pearson(person.weights, r.summary.weights)), dealBreakersExact: avg('adaptive', (r) => dbHits(r.summary)), barError: avg('adaptive', (r) => Math.abs(r.summary.bar - reviewer.bar)) },
        random30: { judge: avg('random', (r) => r.final.judge), weightCorrelation: avg('random', (r) => pearson(person.weights, r.summary.weights)), dealBreakersExact: avg('random', (r) => dbHits(r.summary)), barError: avg('random', (r) => Math.abs(r.summary.bar - reviewer.bar)) },
        curve: checkpoints.map((n, i) => ({ answered: n, adaptive: avg('adaptive', (r) => r.curve[i].judge), random: avg('random', (r) => r.curve[i].judge), oracle: avg('adaptive', (r) => r.curve[i].oracle) })),
      },
      decks: deckRows,
    })
  }

  // Panel comparisons on the five real decks.
  const humanVectors = results.map((r) => r.decks.map((d) => d.human))
  const judgeVectors = results.map((r) => r.decks.map((d) => d.judge))
  // Cross-match: how far each trained judge's scores are from each human's.
  const crossGap = results.map((_, i) => results.map((__, j) => round(mean(judgeVectors[i].map((v, d) => Math.abs(v - humanVectors[j][d]))), 2)))
  const spread = (vectors, d) => round(Math.max(...vectors.map((v) => v[d])) - Math.min(...vectors.map((v) => v[d])), 1)
  const panel = {
    humansAgreeWithEachOther: round(meanPairwise(humanVectors, spearman)),
    trainedJudgesAgreeWithEachOther: round(meanPairwise(judgeVectors, spearman)),
    judgeMatchesItsHuman: round(mean(results.map((r, i) => spearman(humanVectors[i], judgeVectors[i])))),
    meanAbsScoreGap: round(mean(results.flatMap((r) => r.decks.map((d) => Math.abs(d.human - d.judge)))), 2),
    formOnlyMeanAbsGap: round(mean(results.flatMap((r) => r.decks.map((d) => Math.abs(d.human - d.formOnly)))), 2),
    backingCallsMatch: `${results.flatMap((r) => r.decks).filter((d) => d.humanBacks === d.judgeBacks).length} of ${results.length * decks.length}`,
    crossGap: { rows: 'trained judge', cols: 'human', names: results.map((r) => r.reviewer.name), gap: crossGap },
    closestHumanIsOwn: `${crossGap.filter((row, i) => row.indexOf(Math.min(...row)) === i).length} of ${results.length}`,
    deckSpread: decks.map((d, k) => ({ deck: d.name, humans: spread(humanVectors, k), trainedJudges: spread(judgeVectors, k) })),
  }
  if (args.defaultScores) {
    const scores = JSON.parse(fs.readFileSync(args.defaultScores, 'utf8'))
    const names = scores[0].judges.map((j) => j.judge)
    const byDeck = Object.fromEntries(scores.map((s) => [s.deck, Object.fromEntries(s.judges.map((j) => [j.judge, j.average]))]))
    const vectors = names.map((name) => decks.map((d) => byDeck[d.name][name]))
    panel.defaultJudgesAgreeWithEachOther = round(meanPairwise(vectors, spearman))
    panel.deckSpread.forEach((row, k) => { row.defaultJudges = spread(vectors, k); row.defaultMean = round(mean(vectors.map((v) => v[k])), 1) })
  }
  const output = { decks: decks.map((d) => ({ deck: d.name, factorLevels: Object.fromEntries(FACTORS.map(([id], k) => [id, round(d.card.levels[k], 1)])) })), panel, reviewers: results }
  fs.writeFileSync(path.join(args.out, 'results.json'), JSON.stringify(output, null, 2))
  console.log(JSON.stringify(panel))
  for (const r of results) console.log(JSON.stringify({ name: r.reviewer.name, start: r.startingJudge, weightCorr: [r.statedCorrelation, r.weightCorrelation], db: [r.reviewer.dealBreakers, r.learnedDealBreakers], bar: [r.reviewer.bar, r.learnedBar], contested: r.contestedPairs, all: r.allPairs, a30: r.seeds.adaptive30, r30: r.seeds.random30, curve: r.seeds.curve.map((c) => [c.answered, c.adaptive, c.random]), decks: r.decks.map((d) => `${d.deck} ${d.human}/${d.judge}/${d.formOnly} ${d.humanBacks ? 'B' : '-'}${d.judgeBacks ? 'B' : '-'}`) }))
}

main()

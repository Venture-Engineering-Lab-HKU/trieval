// Experiment: each judge forms their own opinion on each rubric category.
//
// The shared evidence ledger (what the deck shows) stays common to every judge,
// so judges cannot invent facts. Each judge × category is then one independent
// text call that sees only that judge's full profile and that one category's
// evidence: no other category, no other judge and no earlier score.
//
// Provider-backed: 50 OpenAI text calls per deck (10 judges × 5 categories),
// times --repeats. Needs OPENAI_API_KEY and explicit owner approval. Reads the
// ledgers cached by score-sample-decks.mjs; it makes no PDF calls.
//
//   node --experimental-strip-types --experimental-loader ./scripts/ts-path-loader.mjs \
//     scripts/judge-opinion-experiment.mjs --ledger-dir <dir> [--out <dir>] [--repeats 1] [--model gpt-5.4-mini] [--decks A,B]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import OpenAI from 'openai'
import { GEMINI_DIRECT_RUBRICS } from '../src/lib/evaluation-agent/gemini-direct-pdf-lab.ts'
import { PITCH_DECK_EVIDENCE_ANCHORS } from '../src/lib/evaluation-agent/pitch-deck-evidence-anchors.ts'
import { buildJudgeOwnedReviewerEvaluations } from '../src/lib/evaluation-agent/judge-owned-scoring.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const JUDGE_SQL = path.resolve(ROOT, '../../infra/supabase/migrations/42_judge_identity_default_pool.sql')
const PROFILE_FIELDS = ['name', 'role_label', 'title', 'firm', 'expertise', 'personality', 'investment_strategy']

function parseArgs(argv) {
  const args = { repeats: 1, model: 'gpt-5.4-mini', concurrency: 8 }
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--ledger-dir') args.ledgerDir = argv[++index]
    else if (flag === '--out') args.out = argv[++index]
    else if (flag === '--repeats') args.repeats = Number(argv[++index])
    else if (flag === '--model') args.model = argv[++index]
    else if (flag === '--concurrency') args.concurrency = Number(argv[++index])
    else if (flag === '--decks') args.decks = argv[++index].split(',')
    else throw new Error(`Unknown argument ${flag}`)
  }
  if (!args.ledgerDir) throw new Error('--ledger-dir is required')
  args.out = path.resolve(args.out || path.join(ROOT, 'reports/judge-opinions', new Date().toISOString().slice(0, 10)))
  return args
}

// Default panel profiles, read from the seed migration so the experiment uses
// exactly what production judges carry.
function loadJudges() {
  const sql = fs.readFileSync(JUDGE_SQL, 'utf8')
  return [...sql.matchAll(/\(\s*\n\s*'(J1\d\d)',([\s\S]*?)'synthetic'\s*\)/g)].map(([, judgeId, body]) => {
    const strings = [...body.matchAll(/'((?:[^']|'')*)'/g)].map((match) => match[1].replace(/''/g, "'"))
    const traits = JSON.parse(strings.find((value) => value.startsWith('{"strictness')))
    return { judge_id: judgeId, ...Object.fromEntries(PROFILE_FIELDS.map((field, index) => [field, strings[index]])), traits }
  })
}

const OPINION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    score: { type: 'number', minimum: 1, maximum: 10 },
    would_back: { type: 'boolean' },
    what_i_weighed_most: { type: 'string' },
    reasoning: { type: 'string' },
    biggest_concern: { type: 'string' },
    ask_of_founders: { type: 'string' },
  },
  required: ['score', 'would_back', 'what_i_weighed_most', 'reasoning', 'biggest_concern', 'ask_of_founders'],
}

function opinionPrompt(judge, rubric, category) {
  const byId = new Map(category.criteria.map((criterion) => [criterion.criterion_id, criterion]))
  const evidence = rubric.criteria.map((criterion) => {
    const item = byId.get(criterion.id)
    const anchors = PITCH_DECK_EVIDENCE_ANCHORS[criterion.id] || []
    return [
      `- ${criterion.name} (${criterion.id}): ${criterion.description}`,
      `  Shared evidence level: ${typeof item?.level === 'number' ? `${item.level}/4 — "${anchors[item.level]}"` : 'unavailable'}`,
      `  Observed: ${item?.observation || 'n/a'}`,
      `  Limitation: ${item?.reason || 'n/a'}`,
      `  Cited pages: ${(item?.evidence_ids || []).join(', ') || 'none'}`,
    ].join('\n')
  }).join('\n')

  return `You are ${judge.name}, ${judge.role_label} (${judge.title}). You are one judge on a panel reviewing an early-stage startup pitch deck. Other judges have different priorities; you are not trying to agree with them. Give your own honest opinion as this person would.

Your profile:
- Expertise: ${judge.expertise}
- Personality: ${judge.personality}
- What you invest in / how you decide: ${judge.investment_strategy}
- Strictness: ${judge.traits.strictness}/5. Risk tolerance: ${judge.traits.risk_tolerance}/5.

You are scoring ONE category only: ${rubric.name}. ${rubric.purpose}

A neutral evidence reader has already recorded what the deck shows for this category. Treat it as the facts: do not invent evidence beyond it, but interpret it as you personally would. Levels run 0-4; level 4 needs externally traceable proof that a deck alone rarely has, so judge the deck against what a strong early-stage pitch can show.

${evidence}

Score this category from 1 to 10 (one decimal) as ${judge.name}. Use the whole range: 7 or above means you would personally back the pitch on this category, 9+ is exceptional, below 5 is a clear no. Decide which of these criteria matter most to you and say so. Return JSON only.`
}

async function mapWithConcurrency(items, limit, mapper) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next
      next += 1
      await mapper(items[index])
    }
  }))
}

async function callOpinion(client, model, prompt) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await client.responses.create({
        model,
        input: prompt,
        reasoning: { effort: 'low' },
        text: { format: { type: 'json_schema', name: 'judge_opinion', schema: OPINION_SCHEMA, strict: true } },
      })
      return JSON.parse(response.output_text)
    } catch (error) {
      if (attempt >= 3) throw error
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt))
    }
  }
}

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length
function ranks(values) {
  const order = values.map((value, index) => [value, index]).sort((a, b) => a[0] - b[0])
  const output = new Array(values.length)
  for (let start = 0; start < order.length;) {
    let end = start
    while (end + 1 < order.length && order[end + 1][0] === order[start][0]) end += 1
    for (let index = start; index <= end; index += 1) output[order[index][1]] = (start + end) / 2
    start = end + 1
  }
  return output
}
function pearson(x, y) {
  const mx = mean(x); const my = mean(y)
  let sxy = 0; let sxx = 0; let syy = 0
  x.forEach((value, index) => { sxy += (value - mx) * (y[index] - my); sxx += (value - mx) ** 2; syy += (y[index] - my) ** 2 })
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null
}
const spearman = (x, y) => pearson(ranks(x), ranks(y))
function pairwiseMean(vectors, fn) {
  const values = []
  for (let a = 0; a < vectors.length; a += 1) for (let b = a + 1; b < vectors.length; b += 1) {
    const value = fn(vectors[a], vectors[b])
    if (value !== null) values.push(value)
  }
  return values.length ? mean(values) : null
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  fs.mkdirSync(args.out, { recursive: true })
  const judges = loadJudges()
  const ledgerDir = path.resolve(args.ledgerDir)
  const decks = fs.readdirSync(ledgerDir).filter((file) => file.endsWith('.json')).map((file) => path.basename(file, '.json'))
    .filter((deck) => !args.decks || args.decks.includes(deck)).sort()
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  const cachePath = path.join(args.out, 'opinions.json')
  const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, 'utf8')) : {}

  const jobs = []
  for (const deck of decks) {
    const ledger = JSON.parse(fs.readFileSync(path.join(ledgerDir, `${deck}.json`), 'utf8'))
    for (let repeat = 1; repeat <= args.repeats; repeat += 1) {
      for (const judge of judges) {
        for (const rubric of GEMINI_DIRECT_RUBRICS) {
          const key = `${deck}|${repeat}|${judge.judge_id}|${rubric.id}`
          if (cache[key]) continue
          const category = ledger.categories.find((item) => item.category_id === rubric.id)
          jobs.push({ key, prompt: opinionPrompt(judge, rubric, category) })
        }
      }
    }
  }
  console.error(`[opinions] ${jobs.length} calls to make with ${args.model}`)
  let done = 0
  await mapWithConcurrency(jobs, args.concurrency, async (job) => {
    try {
      cache[job.key] = await callOpinion(client, args.model, job.prompt)
    } catch (error) {
      console.error(`[opinions] ${job.key} failed: ${error instanceof Error ? error.message : error}`)
    }
    done += 1
    if (done % 25 === 0) {
      fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2))
      console.error(`[opinions] ${done}/${jobs.length}`)
    }
  })
  fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2))

  // Compare with the formula judges (current judge-owned scoring) on the same ledgers.
  const cells = []
  for (const deck of decks) {
    const ledger = JSON.parse(fs.readFileSync(path.join(ledgerDir, `${deck}.json`), 'utf8'))
    const formula = buildJudgeOwnedReviewerEvaluations({ judges, rubrics: GEMINI_DIRECT_RUBRICS, ledger, evaluationDepth: 'standard' })
    for (const evaluation of formula) {
      for (const row of evaluation.rubric_evaluations) {
        const opinions = Array.from({ length: args.repeats }, (_, index) => cache[`${deck}|${index + 1}|${evaluation.judge.judge_id}|${row.rubric_id}`]).filter(Boolean)
        cells.push({ deck, judge: evaluation.judge.name, category: row.rubric_id, formula: row.overall_score, opinions: opinions.map((item) => item.score), backs: opinions.map((item) => item.would_back) })
      }
    }
  }

  const judgeNames = judges.map((judge) => judge.name)
  const vectorFor = (key) => judgeNames.map((name) => cells.filter((cell) => cell.judge === name).map(key))
  const opinionFirst = (cell) => cell.opinions[0] ?? null
  const usable = cells.every((cell) => typeof opinionFirst(cell) === 'number')
  const deckAverages = (key) => judgeNames.map((name) => decks.map((deck) => mean(cells.filter((cell) => cell.judge === name && cell.deck === deck).map(key))))
  const summary = {
    model: args.model,
    decks,
    calls: Object.keys(cache).length,
    judge_agreement: {
      note: 'Mean pairwise correlation between judges. 1 = identical opinions. The cohort-4 human evaluators sit at 0.08-0.28.',
      formula_cells_pearson: pairwiseMean(vectorFor((cell) => cell.formula), pearson),
      opinion_cells_pearson: usable ? pairwiseMean(vectorFor(opinionFirst), pearson) : null,
      formula_deck_rank_spearman: pairwiseMean(deckAverages((cell) => cell.formula), spearman),
      opinion_deck_rank_spearman: usable ? pairwiseMean(deckAverages(opinionFirst), spearman) : null,
    },
    run_to_run: args.repeats > 1 ? {
      note: 'Same judge, same category, same evidence, repeated call. Lower is more stable.',
      mean_abs_difference: mean(cells.filter((cell) => cell.opinions.length > 1).map((cell) => Math.abs(cell.opinions[0] - cell.opinions[1]))),
      max_abs_difference: Math.max(...cells.filter((cell) => cell.opinions.length > 1).map((cell) => Math.abs(cell.opinions[0] - cell.opinions[1]))),
    } : null,
    per_deck: decks.map((deck) => {
      const deckCells = cells.filter((cell) => cell.deck === deck)
      const perJudge = judgeNames.map((name) => {
        const own = deckCells.filter((cell) => cell.judge === name)
        return {
          judge: name,
          formula_avg: Number(mean(own.map((cell) => cell.formula)).toFixed(1)),
          opinion_avg: usable ? Number(mean(own.map(opinionFirst)).toFixed(1)) : null,
          opinion_backs_pitch: usable ? own.filter((cell) => cell.backs[0]).length > own.length / 2 : null,
        }
      })
      return { deck, judges: perJudge, backers: perJudge.filter((row) => row.opinion_backs_pitch).length }
    }),
  }
  fs.writeFileSync(path.join(args.out, 'summary.json'), JSON.stringify(summary, null, 2))
  fs.writeFileSync(path.join(args.out, 'cells.json'), JSON.stringify(cells, null, 2))
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

// Experiment: each judge forms their own opinion on each rubric category.
//
// Every judge × category is one independent call that sees only that judge's
// presentation and that one category: no other category, no other judge and no
// earlier score. The evidence is either the shared evidence ledger (facts common
// to every judge) or, with --source pdf, the original PDF read by the judge.
//
// Judge presentations (--variant):
//   profile       the seeded profile fields and traits only
//   rules         profile plus explicit decision rules (judge-persona-variants.mjs)
//   person        a first-person character with a track record, no rule list
//   person_rules  the character plus the decision rules
//
// --mode score asks the judge for a 1-10 score directly. --mode structured asks
// for how much each criterion matters to this judge (0-3) and how convinced the
// judge is by it (1-5); the script turns that into a score with a fixed scale,
// so the model supplies the opinion and the code supplies the calibration.
//
// Provider-backed: 50 OpenAI calls per deck per repeat. Needs OPENAI_API_KEY and
// explicit owner approval. Ledger mode reads the ledgers cached by
// score-sample-decks.mjs and makes no PDF calls; pdf mode sends the PDF on every call.
//
//   node --experimental-strip-types --experimental-loader ./scripts/ts-path-loader.mjs \
//     scripts/judge-opinion-experiment.mjs --ledger-dir <dir> --out <dir> \
//     [--variant rules] [--source ledger|pdf --pdf-dir <dir>] [--model gpt-6-luna] \
//     [--effort low] [--repeats 1] [--decks A,B] [--concurrency 8]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import OpenAI from 'openai'
import { GEMINI_DIRECT_RUBRICS } from '../src/lib/evaluation-agent/gemini-direct-pdf-lab.ts'
import { PITCH_DECK_EVIDENCE_ANCHORS } from '../src/lib/evaluation-agent/pitch-deck-evidence-anchors.ts'
import { UNTRUSTED_CONTENT_WARNING } from '../src/lib/evaluation-agent/constants.ts'
import {
  buildJudgeOwnedReviewerEvaluations,
  FIXED_PROFILE_PRIORITIES,
} from '../src/lib/evaluation-agent/judge-owned-scoring.ts'
import { JUDGE_PERSONS, rulesBlock } from './judge-persona-variants.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const JUDGE_SQL = path.resolve(ROOT, '../../infra/supabase/migrations/42_judge_identity_default_pool.sql')
const PROFILE_FIELDS = ['name', 'role_label', 'title', 'firm', 'expertise', 'personality', 'investment_strategy']
const VARIANTS = new Set(['profile', 'rules', 'person', 'person_rules'])

function parseArgs(argv) {
  const args = { repeats: 1, model: 'gpt-6-luna', effort: 'low', concurrency: 8, variant: 'profile', source: 'ledger', mode: 'score' }
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--ledger-dir') args.ledgerDir = argv[++index]
    else if (flag === '--pdf-dir') args.pdfDir = argv[++index]
    else if (flag === '--out') args.out = argv[++index]
    else if (flag === '--repeats') args.repeats = Number(argv[++index])
    else if (flag === '--model') args.model = argv[++index]
    else if (flag === '--effort') args.effort = argv[++index]
    else if (flag === '--variant') args.variant = argv[++index]
    else if (flag === '--source') args.source = argv[++index]
    else if (flag === '--mode') args.mode = argv[++index]
    else if (flag === '--concurrency') args.concurrency = Number(argv[++index])
    else if (flag === '--decks') args.decks = argv[++index].split(',')
    else throw new Error(`Unknown argument ${flag}`)
  }
  if (!args.ledgerDir) throw new Error('--ledger-dir is required (pdf mode still uses it for the formula comparison)')
  if (!VARIANTS.has(args.variant)) throw new Error(`--variant must be one of ${[...VARIANTS].join(', ')}`)
  if (!['score', 'structured'].includes(args.mode)) throw new Error('--mode must be score or structured')
  if (args.source === 'pdf' && !args.pdfDir) throw new Error('--source pdf requires --pdf-dir')
  args.out = path.resolve(args.out || path.join(ROOT, 'reports/judge-opinions', `${args.variant}-${args.source}-${args.model}`))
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

function structuredSchema(rubric) {
  return {
    type: 'object',
    additionalProperties: false,
    properties: {
      criteria: {
        type: 'array',
        minItems: rubric.criteria.length,
        maxItems: rubric.criteria.length,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            criterion_id: { type: 'string', enum: rubric.criteria.map((criterion) => criterion.id) },
            importance_to_me: { type: 'integer', minimum: 0, maximum: 3 },
            conviction: { type: 'integer', minimum: 1, maximum: 5 },
            note: { type: 'string' },
          },
          required: ['criterion_id', 'importance_to_me', 'conviction', 'note'],
        },
      },
      reasoning: { type: 'string' },
      biggest_concern: { type: 'string' },
      ask_of_founders: { type: 'string' },
    },
    required: ['criteria', 'reasoning', 'biggest_concern', 'ask_of_founders'],
  }
}

// Conviction 1-5 onto the same positions the v7 formula gives evidence levels
// 0-4, weighted by how much each criterion matters to this judge. A critical
// criterion the judge is unconvinced by caps the category at 5.
const CONVICTION_POSITIONS = [null, 2, 4.5, 7, 9, 10]
function structuredScore(raw) {
  const rows = (raw.criteria || []).filter((row) => row.importance_to_me > 0)
  if (!rows.length) return null
  const total = rows.reduce((sum, row) => sum + row.importance_to_me * CONVICTION_POSITIONS[row.conviction], 0)
  const weight = rows.reduce((sum, row) => sum + row.importance_to_me, 0)
  const capped = rows.some((row) => row.importance_to_me === 3 && row.conviction <= 2)
  return Math.round(Math.min(total / weight, capped ? 5 : 10) * 10) / 10
}

function judgeBlock(judge, variant) {
  const profile = `You are ${judge.name}, ${judge.role_label} (${judge.title}).

Your profile:
- Expertise: ${judge.expertise}
- Personality: ${judge.personality}
- What you invest in / how you decide: ${judge.investment_strategy}
- Strictness: ${judge.traits.strictness}/5. Risk tolerance: ${judge.traits.risk_tolerance}/5.`
  const person = `${JUDGE_PERSONS[judge.judge_id]}\n\nYou are ${judge.name}. Stay in character: score as you would, not as a neutral analyst.`
  if (variant === 'profile') return profile
  if (variant === 'rules') return `${profile}\n\n${rulesBlock(judge.judge_id)}`
  if (variant === 'person') return person
  return `${person}\n\n${rulesBlock(judge.judge_id)}`
}

function ledgerEvidence(rubric, category) {
  const byId = new Map(category.criteria.map((criterion) => [criterion.criterion_id, criterion]))
  return rubric.criteria.map((criterion) => {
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
}

function opinionPrompt({ judge, variant, rubric, category, source, mode }) {
  const evidence = source === 'pdf'
    ? `The original pitch deck PDF is attached. Read it yourself and focus on what matters to you for this category. Criteria in this category:\n${rubric.criteria.map((criterion) => `- ${criterion.name}: ${criterion.description}`).join('\n')}\n\nCite slide numbers for what you rely on. Do not credit claims the deck does not make.`
    : `A neutral evidence reader has already recorded what the deck shows for this category. Treat it as the facts: do not invent evidence beyond it, but interpret it as you personally would. Levels run 0-4; level 4 needs externally traceable proof that a deck alone rarely has.\n\n${ledgerEvidence(rubric, category)}`

  return `${judgeBlock(judge, variant)}

You are one judge on a panel reviewing an early-stage startup pitch deck. Other judges have different priorities; you are not trying to agree with them or to be balanced. Give your own honest opinion.

You are scoring ONE category only: ${rubric.name}. ${rubric.purpose}

${evidence}

${mode === 'structured'
    ? `For every criterion, as ${judge.name}, give:
- importance_to_me: 0 = I ignore it, 1 = minor for me, 2 = important to me, 3 = critical, a deal-breaker if weak. Other judges care about different things; be honest about what you personally ignore.
- conviction: how convinced you personally are by what the deck shows, judged against what a strong early-stage pitch can show: 1 = not at all, 2 = weakly, 3 = reasonably convinced, 4 = convinced, 5 = fully convinced.
- note: one sentence in your own voice.
Then give your reasoning, biggest concern and one ask of the founders. Return JSON only.`
    : `Score this category from 1 to 10 (one decimal) as ${judge.name}. Use the whole range: 7 or above means you would personally back the pitch on this category, 9+ is exceptional, below 5 is a clear no. Judge against what a strong early-stage pitch can show. Say what you weighed most. Return JSON only.`}`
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

async function callOpinion(client, args, prompt, pdf, rubric) {
  const content = pdf
    ? [{ type: 'input_file', filename: pdf.name, file_data: pdf.dataUrl, detail: 'high' }, { type: 'input_text', text: prompt }]
    : [{ type: 'input_text', text: prompt }]
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await client.responses.create({
        model: args.model,
        instructions: UNTRUSTED_CONTENT_WARNING,
        input: [{ role: 'user', content }],
        reasoning: { effort: args.effort },
        text: { format: { type: 'json_schema', name: 'judge_opinion', schema: args.mode === 'structured' ? structuredSchema(rubric) : OPINION_SCHEMA, strict: true } },
      })
      const parsed = JSON.parse(response.output_text)
      if (args.mode !== 'structured') return parsed
      const score = structuredScore(parsed)
      return { ...parsed, score, would_back: typeof score === 'number' && score >= 7 }
    } catch (error) {
      if (attempt >= 3) throw error
      await new Promise((resolve) => setTimeout(resolve, 3000 * attempt))
    }
  }
}

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length
const variance = (values) => { const m = mean(values); return mean(values.map((value) => (value - m) ** 2)) }
const round = (value, digits = 2) => typeof value === 'number' && Number.isFinite(value) ? Number(value.toFixed(digits)) : null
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

// One method's metrics. score(cell, repeatIndex) returns that cell's score.
function metrics({ cells, decks, judges, repeats, score, backs }) {
  const names = judges.map((judge) => judge.name)
  const first = (cell) => score(cell, 0)
  const byJudge = names.map((name) => cells.filter((cell) => cell.judge === name))
  const deckMeans = names.map((name) => decks.map((deck) => mean(cells.filter((cell) => cell.judge === name && cell.deck === deck).map(first))))
  const groups = new Map()
  for (const cell of cells) {
    const key = `${cell.deck}|${cell.category}`
    groups.set(key, [...(groups.get(key) || []), cell])
  }
  // Profile signal: when a judge's decisive criterion is stronger than the
  // category's other evidence, does that judge score above the panel?
  const deviations = []
  const drivers = []
  for (const group of groups.values()) {
    const panelMean = mean(group.map(first))
    for (const cell of group) {
      if (typeof cell.decisive_gap !== 'number') continue
      deviations.push(first(cell) - panelMean)
      drivers.push(cell.decisive_gap)
    }
  }
  const repeatPairs = repeats > 1 ? cells.filter((cell) => typeof score(cell, 1) === 'number') : []
  const withinVariance = repeatPairs.length ? mean(repeatPairs.map((cell) => ((score(cell, 0) - score(cell, 1)) ** 2) / 2)) : null
  const betweenVariance = mean([...groups.values()].map((group) => variance(group.map(first))))
  return {
    judge_agreement_cells_pearson: round(pairwiseMean(byJudge.map((list) => list.map(first)), pearson)),
    judge_agreement_deck_rank_spearman: round(pairwiseMean(deckMeans, spearman)),
    spread_sd_between_judges: round(Math.sqrt(betweenVariance)),
    profile_signal: round(pearson(deviations, drivers)),
    run_to_run_mean_abs_diff: repeatPairs.length ? round(mean(repeatPairs.map((cell) => Math.abs(score(cell, 0) - score(cell, 1))))) : null,
    disagreement_to_noise: withinVariance ? round(betweenVariance / withinVariance, 1) : null,
    per_deck: decks.map((deck) => {
      const averages = names.map((name) => mean(cells.filter((cell) => cell.judge === name && cell.deck === deck).map(first)))
      const backers = names.filter((name) => {
        const own = cells.filter((cell) => cell.judge === name && cell.deck === deck)
        return own.filter((cell) => backs(cell)).length > own.length / 2
      }).length
      return { deck, panel_mean: round(mean(averages), 1), min: round(Math.min(...averages), 1), max: round(Math.max(...averages), 1), backers }
    }),
  }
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
  const ledgers = Object.fromEntries(decks.map((deck) => [deck, JSON.parse(fs.readFileSync(path.join(ledgerDir, `${deck}.json`), 'utf8'))]))
  const pdfs = args.source === 'pdf'
    ? Object.fromEntries(decks.map((deck) => [deck, { name: `${deck}.pdf`, dataUrl: `data:application/pdf;base64,${fs.readFileSync(path.join(path.resolve(args.pdfDir), `${deck}.pdf`)).toString('base64')}` }]))
    : {}

  const jobs = []
  for (const deck of decks) {
    for (let repeat = 1; repeat <= args.repeats; repeat += 1) {
      for (const judge of judges) {
        for (const rubric of GEMINI_DIRECT_RUBRICS) {
          const key = `${deck}|${repeat}|${judge.judge_id}|${rubric.id}`
          if (cache[key]) continue
          const category = ledgers[deck].categories.find((item) => item.category_id === rubric.id)
          jobs.push({ key, deck, rubric, prompt: opinionPrompt({ judge, variant: args.variant, rubric, category, source: args.source, mode: args.mode }) })
        }
      }
    }
  }
  console.error(`[opinions] ${args.variant}/${args.source}/${args.model}: ${jobs.length} calls`)
  let done = 0
  await mapWithConcurrency(jobs, args.concurrency, async (job) => {
    try {
      cache[job.key] = await callOpinion(client, args, job.prompt, pdfs[job.deck], job.rubric)
    } catch (error) {
      console.error(`[opinions] ${job.key} failed: ${error instanceof Error ? error.message : error}`)
    }
    done += 1
    if (done % 50 === 0) {
      fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2))
      console.error(`[opinions] ${done}/${jobs.length}`)
    }
  })
  fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2))

  const cells = []
  for (const deck of decks) {
    const ledger = ledgers[deck]
    const formula = buildJudgeOwnedReviewerEvaluations({ judges, rubrics: GEMINI_DIRECT_RUBRICS, ledger, evaluationDepth: 'standard' })
    for (const evaluation of formula) {
      for (const row of evaluation.rubric_evaluations) {
        const category = ledger.categories.find((item) => item.category_id === row.rubric_id)
        const levels = new Map(category.criteria.map((criterion) => [criterion.criterion_id, criterion.level]))
        const decisive = FIXED_PROFILE_PRIORITIES[evaluation.judge.judge_id]?.[row.rubric_id]?.decisive
        const known = [...levels.values()].filter((level) => typeof level === 'number')
        const opinions = Array.from({ length: args.repeats }, (_, index) => cache[`${deck}|${index + 1}|${evaluation.judge.judge_id}|${row.rubric_id}`] || null)
        cells.push({
          deck,
          judge: evaluation.judge.name,
          category: row.rubric_id,
          decisive_gap: typeof levels.get(decisive) === 'number' && known.length ? levels.get(decisive) - mean(known) : null,
          formula: row.overall_score,
          opinions: opinions.map((item) => item?.score ?? null),
          backs: opinions.map((item) => item?.would_back ?? null),
        })
      }
    }
  }
  const complete = cells.filter((cell) => typeof cell.formula === 'number' && typeof cell.opinions[0] === 'number')
  const summary = {
    variant: args.variant,
    source: args.source,
    mode: args.mode,
    model: args.model,
    effort: args.effort,
    repeats: args.repeats,
    decks,
    opinion_calls_cached: Object.keys(cache).length,
    missing_cells: cells.length - complete.length,
    formula: metrics({ cells: complete, decks, judges, repeats: 1, score: (cell) => cell.formula, backs: (cell) => cell.formula >= 7 }),
    opinions: metrics({ cells: complete, decks, judges, repeats: args.repeats, score: (cell, index) => cell.opinions[index], backs: (cell) => cell.backs[0] === true }),
  }
  fs.writeFileSync(path.join(args.out, 'summary.json'), JSON.stringify(summary, null, 2))
  fs.writeFileSync(path.join(args.out, 'cells.json'), JSON.stringify(cells, null, 2))
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

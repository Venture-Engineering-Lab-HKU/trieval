// Prototype of the "opinionated judge" architecture.
//
//   compile  One call per judge × category, with no deck in view: the judge
//            (seeded profile + decision rules + first-person character) says
//            how much each criterion matters to them (0 ignore … 3 critical).
//            Provider-backed: 50 calls per run (--runs N repeats them).
//   score    No provider calls. Scores cached shared-evidence ledgers with the
//            compiled priorities: level positions (v7 scale) weighted
//            critical 9 / important 1 / minor and ignored 0, plus the judge's
//            strictness/risk stance, capped at 5 when a critical criterion is
//            only asserted or not shown. Also runs counterfactual profile tests.
//   voice    One call per judge × category for the given decks: the judge writes
//            their opinion for the computed score in their own voice.
//
//   node --experimental-strip-types --experimental-loader ./scripts/ts-path-loader.mjs \
//     scripts/opinionated-judges.mjs compile --out <dir> [--runs 2]
//   ... score --out <dir> --ledger-dir <dir> [--run 1]
//   ... voice --out <dir> --ledger-dir <dir> --decks A,B
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import OpenAI from 'openai'
import { GEMINI_DIRECT_RUBRICS } from '../src/lib/evaluation-agent/gemini-direct-pdf-lab.ts'
import { PITCH_DECK_EVIDENCE_ANCHORS } from '../src/lib/evaluation-agent/pitch-deck-evidence-anchors.ts'
import { JUDGE_PERSONS, rulesBlock } from './judge-persona-variants.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const JUDGE_SQL = path.resolve(ROOT, '../../infra/supabase/migrations/42_judge_identity_default_pool.sql')
const PROFILE_FIELDS = ['name', 'role_label', 'title', 'firm', 'expertise', 'personality', 'investment_strategy']
const LEVEL_POSITIONS = [2, 4.5, 7, 9, 10]
const IMPORTANCE_WEIGHTS = [0, 0, 1, 9]

function parseArgs(argv) {
  const args = { command: argv[0], runs: 1, run: 1, model: 'gpt-6-luna', effort: 'low', concurrency: 10 }
  for (let index = 1; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--out') args.out = path.resolve(argv[++index])
    else if (flag === '--ledger-dir') args.ledgerDir = path.resolve(argv[++index])
    else if (flag === '--runs') args.runs = Number(argv[++index])
    else if (flag === '--run') args.run = Number(argv[++index])
    else if (flag === '--model') args.model = argv[++index]
    else if (flag === '--decks') args.decks = argv[++index].split(',')
    else throw new Error(`Unknown argument ${flag}`)
  }
  if (!['compile', 'score', 'voice'].includes(args.command)) throw new Error('command must be compile, score or voice')
  if (!args.out) throw new Error('--out is required')
  return args
}

function loadJudges() {
  const sql = fs.readFileSync(JUDGE_SQL, 'utf8')
  return [...sql.matchAll(/\(\s*\n\s*'(J1\d\d)',([\s\S]*?)'synthetic'\s*\)/g)].map(([, judgeId, body]) => {
    const strings = [...body.matchAll(/'((?:[^']|'')*)'/g)].map((match) => match[1].replace(/''/g, "'"))
    const traits = JSON.parse(strings.find((value) => value.startsWith('{"strictness')))
    return { judge_id: judgeId, ...Object.fromEntries(PROFILE_FIELDS.map((field, index) => [field, strings[index]])), traits }
  })
}

function judgeBlock(judge) {
  return `${JUDGE_PERSONS[judge.judge_id]}

Your profile: ${judge.role_label} (${judge.title}). Expertise: ${judge.expertise}. Personality: ${judge.personality}. How you decide: ${judge.investment_strategy}

${rulesBlock(judge.judge_id)}`
}

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length
const round = (value, digits = 2) => Number(value.toFixed(digits))
const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value))
function pearson(x, y) {
  const mx = mean(x); const my = mean(y)
  let sxy = 0; let sxx = 0; let syy = 0
  x.forEach((value, index) => { sxy += (value - mx) * (y[index] - my); sxx += (value - mx) ** 2; syy += (y[index] - my) ** 2 })
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null
}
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
const spearman = (x, y) => pearson(ranks(x), ranks(y))
function pairwise(vectors, fn) {
  const values = []
  for (let a = 0; a < vectors.length; a += 1) for (let b = a + 1; b < vectors.length; b += 1) {
    const value = fn(vectors[a], vectors[b])
    if (value !== null) values.push(value)
  }
  return mean(values)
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

async function callJson(client, args, prompt, name, schema) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await client.responses.create({
        model: args.model,
        input: prompt,
        reasoning: { effort: args.effort },
        text: { format: { type: 'json_schema', name, schema, strict: true } },
      })
      return JSON.parse(response.output_text)
    } catch (error) {
      if (attempt >= 3) throw error
      await new Promise((resolve) => setTimeout(resolve, 3000 * attempt))
    }
  }
}

function compileSchema(rubric) {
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
            why: { type: 'string' },
          },
          required: ['criterion_id', 'importance_to_me', 'why'],
        },
      },
    },
    required: ['criteria'],
  }
}

async function compile(args) {
  const judges = loadJudges()
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  fs.mkdirSync(args.out, { recursive: true })
  const cachePath = path.join(args.out, 'priorities.json')
  const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, 'utf8')) : {}
  const jobs = []
  for (let run = 1; run <= args.runs; run += 1) {
    for (const judge of judges) {
      for (const rubric of GEMINI_DIRECT_RUBRICS) {
        const key = `${run}|${judge.judge_id}|${rubric.id}`
        if (cache[key]) continue
        jobs.push({ key, rubric, prompt: `${judgeBlock(judge)}

You are setting up how you, ${judge.name}, will judge early-stage pitch decks in one rubric category. You have not seen any deck yet.

Category: ${rubric.name}. ${rubric.purpose}
Criteria:
${rubric.criteria.map((criterion) => `- ${criterion.id}: ${criterion.name}. ${criterion.description}`).join('\n')}

For each criterion, say how much it matters to you personally: 0 = I ignore it, 1 = minor, 2 = important, 3 = critical (a weak showing here is a deal-breaker for me in this category). Be opinionated: most investors have only one or two critical criteria per category and ignore some entirely. Other judges on the panel cover what you ignore. Return JSON only.` })
      }
    }
  }
  console.error(`[compile] ${jobs.length} calls`)
  await mapWithConcurrency(jobs, args.concurrency, async (job) => {
    cache[job.key] = await callJson(client, args, job.prompt, 'judge_priorities', compileSchema(job.rubric))
  })
  fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2))
  const flat = (run) => judges.flatMap((judge) => GEMINI_DIRECT_RUBRICS.flatMap((rubric) =>
    cache[`${run}|${judge.judge_id}|${rubric.id}`].criteria.map((row) => row.importance_to_me)))
  const vectors = judges.map((judge) => GEMINI_DIRECT_RUBRICS.flatMap((rubric) =>
    cache[`1|${judge.judge_id}|${rubric.id}`].criteria.map((row) => row.importance_to_me)))
  const counts = [0, 1, 2, 3].map((level) => flat(1).filter((value) => value === level).length)
  console.log(JSON.stringify({
    importance_counts_0_to_3: counts,
    judges_priority_correlation: round(pairwise(vectors, pearson)),
    ...(args.runs > 1 ? { repeat_identical_share: round(mean(flat(1).map((value, index) => value === flat(2)[index] ? 1 : 0))), critical_repeat_identical_share: round(mean(flat(1).map((value, index) => (value === 3) === (flat(2)[index] === 3) ? 1 : 0))) } : {}),
  }, null, 2))
}

function priorityMap(out, run) {
  const cache = JSON.parse(fs.readFileSync(path.join(out, 'priorities.json'), 'utf8'))
  return (judgeId, rubricId) => Object.fromEntries(cache[`${run}|${judgeId}|${rubricId}`].criteria.map((row) => [row.criterion_id, row.importance_to_me]))
}

function stance(judge) {
  return (3 - judge.traits.strictness) * 0.4075 + (judge.traits.risk_tolerance - 3) * 0.37775
}

export function opinionatedScore(judge, priorities, category) {
  const levels = new Map(category.criteria.map((criterion) => [criterion.criterion_id, criterion.level]))
  let total = 0
  let weight = 0
  let capped = false
  for (const [criterionId, importance] of Object.entries(priorities)) {
    const level = levels.get(criterionId)
    if (typeof level !== 'number') continue
    total += IMPORTANCE_WEIGHTS[importance] * LEVEL_POSITIONS[level]
    weight += IMPORTANCE_WEIGHTS[importance]
    if (importance === 3 && level <= 1) capped = true
  }
  if (!weight) return null
  const raw = total / weight + stance(judge)
  return round(clamp(capped ? Math.min(raw, 5) : raw, 1, 10), 1)
}

function scoreAll(judges, priorities, ledgers) {
  return Object.fromEntries(Object.entries(ledgers).map(([deck, ledger]) => [deck, Object.fromEntries(judges.map((judge) => [judge.name,
    Object.fromEntries(GEMINI_DIRECT_RUBRICS.map((rubric) => [rubric.id, opinionatedScore(judge, priorities(judge.judge_id, rubric.id), ledger.categories.find((item) => item.category_id === rubric.id))]))]))]))
}

function loadLedgers(dir, decks) {
  return Object.fromEntries(fs.readdirSync(dir).filter((file) => file.endsWith('.json')).map((file) => path.basename(file, '.json'))
    .filter((deck) => !decks || decks.includes(deck)).sort()
    .map((deck) => [deck, JSON.parse(fs.readFileSync(path.join(dir, `${deck}.json`), 'utf8'))]))
}

function panelMetrics(judges, scores) {
  const decks = Object.keys(scores)
  const categories = GEMINI_DIRECT_RUBRICS.map((rubric) => rubric.id)
  const average = (deck, name) => mean(categories.map((id) => scores[deck][name][id]).filter((value) => typeof value === 'number'))
  const cellVectors = judges.map((judge) => decks.flatMap((deck) => categories.map((id) => scores[deck][judge.name][id] ?? 0)))
  const deckVectors = judges.map((judge) => decks.map((deck) => average(deck, judge.name)))
  const spread = mean(decks.flatMap((deck) => categories.map((id) => {
    const values = judges.map((judge) => scores[deck][judge.name][id]).filter((value) => typeof value === 'number')
    const m = mean(values)
    return Math.sqrt(mean(values.map((value) => (value - m) ** 2)))
  })))
  return {
    judge_cell_agreement: round(pairwise(cellVectors, pearson)),
    judge_deck_rank_agreement: round(pairwise(deckVectors, spearman)),
    spread_sd: round(spread),
    per_deck: decks.map((deck) => {
      const averages = judges.map((judge) => average(deck, judge.name))
      const backers = judges.filter((judge) => categories.filter((id) => (scores[deck][judge.name][id] ?? 0) >= 7).length > categories.length / 2).map((judge) => judge.name)
      return { deck, panel_mean: round(mean(averages), 1), min: round(Math.min(...averages), 1), max: round(Math.max(...averages), 1), backers }
    }),
  }
}

// Counterfactuals: raise or lower one criterion by one level on every deck and
// see which judges move. A profile works when the judges who call it critical
// move most.
function counterfactuals(judges, priorities, ledgers) {
  const results = []
  for (const rubric of GEMINI_DIRECT_RUBRICS) {
    for (const criterion of rubric.criteria) {
      const moves = Object.fromEntries(judges.map((judge) => [judge.name, []]))
      for (const ledger of Object.values(ledgers)) {
        const category = ledger.categories.find((item) => item.category_id === rubric.id)
        const original = category.criteria.find((item) => item.criterion_id === criterion.id)
        if (typeof original?.level !== 'number') continue
        const shifted = {
          ...category,
          criteria: category.criteria.map((item) => item.criterion_id === criterion.id ? { ...item, level: Math.min(4, item.level + 1) } : item),
        }
        for (const judge of judges) {
          const before = opinionatedScore(judge, priorities(judge.judge_id, rubric.id), category)
          const after = opinionatedScore(judge, priorities(judge.judge_id, rubric.id), shifted)
          if (typeof before === 'number' && typeof after === 'number') moves[judge.name].push(after - before)
        }
      }
      const byJudge = judges.map((judge) => ({ judge: judge.name, importance: priorities(judge.judge_id, rubric.id)[criterion.id], move: round(mean(moves[judge.name]), 2) }))
      results.push({ category: rubric.id, criterion: criterion.id, ...byJudge.reduce((summary, row) => {
        summary[`importance_${row.importance}`] = [...(summary[`importance_${row.importance}`] || []), row.move]
        return summary
      }, {}), by_judge: byJudge })
    }
  }
  const allMoves = results.flatMap((row) => row.by_judge)
  return {
    mean_move_by_importance: Object.fromEntries([0, 1, 2, 3].map((importance) => {
      const values = allMoves.filter((row) => row.importance === importance).map((row) => row.move)
      return [importance, values.length ? round(mean(values), 2) : null]
    })),
    examples: results.filter((row) => ['business_model', 'pain_urgency', 'team_execution', 'risk_mitigation', 'quant_metrics'].includes(row.criterion))
      .map((row) => ({ criterion: row.criterion, moves: Object.fromEntries(row.by_judge.map((item) => [item.judge, `${item.move >= 0 ? '+' : ''}${item.move} (imp ${item.importance})`])) })),
  }
}

function score(args) {
  const judges = loadJudges()
  const ledgers = loadLedgers(args.ledgerDir, args.decks)
  const priorities = priorityMap(args.out, args.run)
  const scores = scoreAll(judges, priorities, ledgers)
  const summary = { run: args.run, panel: panelMetrics(judges, scores), profile_tests: counterfactuals(judges, priorities, ledgers) }
  fs.writeFileSync(path.join(args.out, `scores-run${args.run}-${path.basename(path.dirname(args.ledgerDir))}.json`), JSON.stringify({ scores, summary }, null, 2))
  console.log(JSON.stringify(summary, null, 2))
}

async function voice(args) {
  const judges = loadJudges()
  const ledgers = loadLedgers(args.ledgerDir, args.decks)
  const priorities = priorityMap(args.out, args.run)
  const scores = scoreAll(judges, priorities, ledgers)
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })
  const cachePath = path.join(args.out, 'voice.json')
  const cache = fs.existsSync(cachePath) ? JSON.parse(fs.readFileSync(cachePath, 'utf8')) : {}
  const names = { 0: 'I ignore this', 1: 'minor for me', 2: 'important to me', 3: 'critical for me' }
  const schema = {
    type: 'object',
    additionalProperties: false,
    properties: { opinion: { type: 'string' }, biggest_concern: { type: 'string' }, ask_of_founders: { type: 'string' } },
    required: ['opinion', 'biggest_concern', 'ask_of_founders'],
  }
  const jobs = []
  for (const [deck, ledger] of Object.entries(ledgers)) {
    for (const judge of judges) {
      for (const rubric of GEMINI_DIRECT_RUBRICS) {
        const key = `${deck}|${judge.judge_id}|${rubric.id}`
        if (cache[key]) continue
        const category = ledger.categories.find((item) => item.category_id === rubric.id)
        const own = priorities(judge.judge_id, rubric.id)
        const value = scores[deck][judge.name][rubric.id]
        const evidence = rubric.criteria.map((criterion) => {
          const item = category.criteria.find((row) => row.criterion_id === criterion.id)
          return `- ${criterion.name} [${names[own[criterion.id]]}]: level ${item?.level ?? 'n/a'}/4 (${PITCH_DECK_EVIDENCE_ANCHORS[criterion.id]?.[item?.level] || 'unavailable'}). ${item?.observation || ''} Limitation: ${item?.reason || ''}`
        }).join('\n')
        jobs.push({ key, prompt: `${judgeBlock(judge)}

You scored a pitch deck ${value}/10 on ${rubric.name}. ${value >= 7 ? 'You would back it on this category.' : 'You would not back it on this category yet.'} The score comes from the evidence below weighted by your own priorities. Write your opinion in your own voice (3-4 sentences) that explains this score: lead with what you personally care about, mention what you ignored if relevant, and do not restate the number differently or invent evidence.

${evidence}

Return JSON only.` })
      }
    }
  }
  console.error(`[voice] ${jobs.length} calls`)
  await mapWithConcurrency(jobs, args.concurrency, async (job) => {
    cache[job.key] = await callJson(client, args, job.prompt, 'judge_voice', schema)
  })
  fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2))
  console.log(`wrote ${Object.keys(cache).length} opinions to ${cachePath}`)
}

const args = parseArgs(process.argv.slice(2))
const commands = { compile, score, voice }
Promise.resolve(commands[args.command](args)).catch((error) => {
  console.error(error)
  process.exitCode = 1
})

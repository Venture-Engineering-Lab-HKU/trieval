// Calibrate judge-owned pitch scores against the cohort-4 A8 evaluator workbook.
//
// Runs the production shared-evidence reader (three GPT PDF reads per deck) on
// each deck that matches a team in the evaluator sheets, caches every ledger,
// then scores the ledgers with the v6 math (current code) and the v5 math
// (reproduced below) and compares both with the evaluator scores.
//
// Provider-backed: needs OPENAI_API_KEY and explicit owner approval to run.
// Re-scoring from cached ledgers (--score-only) makes no provider calls.
//
//   node --experimental-strip-types --experimental-loader ./scripts/ts-path-loader.mjs \
//     scripts/calibrate-against-human-scores.mjs --pdf-dir <dir> [--out <dir>] [--limit N] [--concurrency 2] [--score-only]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildJudgeOwnedReviewerEvaluations,
  FIXED_PROFILE_PRIORITIES,
} from '../src/lib/evaluation-agent/judge-owned-scoring.ts'
import { GEMINI_DIRECT_RUBRICS } from '../src/lib/evaluation-agent/gemini-direct-pdf-lab.ts'
import { readSharedEvidence } from '../src/lib/evaluation-agent/shared-evidence-reader.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const EVIDENCE_DIR = path.resolve(ROOT, '../../research/studies/a5-a8/reports/legacy-pitch-workspace/cohort4_a8_scores_provenance_2026-08-04/evidence')

// Default panel traits as seeded by infra/supabase/migrations/42_judge_identity_default_pool.sql.
const JUDGE_TRAITS = {
  J101: [2, 5], J102: [5, 1], J103: [4, 3], J104: [3, 4], J105: [4, 3],
  J106: [3, 4], J107: [4, 2], J108: [3, 4], J109: [3, 4], J110: [4, 3],
}
const JUDGES = Object.entries(JUDGE_TRAITS).map(([judge_id, [strictness, risk_tolerance]]) => ({
  judge_id,
  name: judge_id,
  traits: { strictness, risk_tolerance },
}))

// Eight criteria shared by all three tabs (column indexes). Scott's extra
// Size/Growth/Competitiveness column (index 8) is excluded.
const SHEETS = {
  Fanny: { file: 'sheet_1_Fanny.csv', columns: [3, 4, 5, 6, 7, 8, 9, 10] },
  Scott: { file: 'sheet_2_Scott.csv', columns: [2, 3, 4, 5, 6, 7, 9, 10] },
  Hoss: { file: 'sheet_3_Hoss.csv', columns: [3, 4, 5, 6, 7, 8, 9, 10] },
}

function parseArgs(argv) {
  const args = { concurrency: 2, limit: Infinity, scoreOnly: false }
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--score-only') args.scoreOnly = true
    else if (flag === '--pdf-dir') args.pdfDir = argv[++index]
    else if (flag === '--out') args.out = argv[++index]
    else if (flag === '--limit') args.limit = Number(argv[++index])
    else if (flag === '--concurrency') args.concurrency = Number(argv[++index])
    else throw new Error(`Unknown argument ${flag}`)
  }
  args.out = path.resolve(args.out || path.join(ROOT, 'reports/score-calibration', new Date().toISOString().slice(0, 10)))
  return args
}

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index += 1 }
      else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') { row.push(field); field = '' }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1
      row.push(field); rows.push(row); row = []; field = ''
    } else field += char
  }
  if (field || row.length) { row.push(field); rows.push(row) }
  return rows
}

const normalizeName = (value) => value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '')

function loadHumanScores() {
  const teams = new Map()
  for (const [evaluator, sheet] of Object.entries(SHEETS)) {
    const rows = parseCsv(fs.readFileSync(path.join(EVIDENCE_DIR, sheet.file), 'utf8')).slice(2)
    for (const row of rows) {
      const team = row[1]?.trim()
      if (!team) continue
      const values = sheet.columns.map((column) => Number(row[column])).filter((value) => Number.isFinite(value) && value >= 1 && value <= 5)
      if (!values.length) continue
      const key = normalizeName(team)
      const entry = teams.get(key) || { team, evaluators: {} }
      entry.evaluators[evaluator] = mean(values)
      teams.set(key, entry)
    }
  }
  return teams
}

function matchPdfs(pdfDir, teams) {
  const files = fs.readdirSync(pdfDir).filter((file) => file.toLowerCase().endsWith('.pdf'))
  const matches = []
  for (const [key, entry] of teams) {
    const candidates = files.filter((file) => normalizeName(path.basename(file, '.pdf')).includes(key))
    if (candidates.length === 1) matches.push({ key, ...entry, pdf: path.join(pdfDir, candidates[0]) })
    else console.warn(`[calibration] ${entry.team}: ${candidates.length} matching PDFs, skipped`)
  }
  return matches
}

// v5 category math, reproduced from judge-owned-scoring.ts before report contract v6.
function v5CategoryScore(judge, category, rubric) {
  const clamp = (value, minimum, maximum) => Math.max(minimum, Math.min(maximum, value))
  const position = (level) => typeof level === 'number' ? 1 + clamp(level, 0, 4) * 2.25 : null
  const byId = new Map(category.criteria.map((criterion) => [criterion.criterion_id, criterion]))
  const priorities = FIXED_PROFILE_PRIORITIES[judge.judge_id]?.[rubric.id]
  const decisive = byId.get(priorities.decisive)?.level
  const secondary = byId.get(priorities.secondary)?.level
  let total = 0
  let weight = 0
  for (const criterion of rubric.criteria) {
    const value = position(byId.get(criterion.id)?.level ?? null)
    if (value === null) return null
    total += value * criterion.weight
    weight += criterion.weight
  }
  if (typeof decisive !== 'number' || typeof secondary !== 'number' || !weight) return null
  const state = decisive === 0 || (decisive <= 1 && secondary <= 1) ? 'failed'
    : decisive <= 2 || secondary <= 1 ? 'partial'
      : decisive === 4 && secondary === 4 ? 'exceeded' : 'satisfied'
  const adjustment = { failed: -2, partial: -1, satisfied: 0, exceeded: 1 }[state]
  const strictness = clamp(judge.traits.strictness, 1, 5)
  const risk = clamp(judge.traits.risk_tolerance, 1, 5)
  const severity = (3 - strictness) * 0.4075 + (risk - 3) * 0.37775
  const raw = 0.5 * position(decisive) + 0.25 * position(secondary) + 0.25 * (total / weight) + severity + adjustment
  const ceiling = state === 'exceeded' ? 10 : 9
  return Math.round(clamp(raw, 1, ceiling) * 10) / 10
}

function scoreLedger(ledger) {
  const v6 = buildJudgeOwnedReviewerEvaluations({ judges: JUDGES, rubrics: GEMINI_DIRECT_RUBRICS, ledger, evaluationDepth: 'standard' })
    .flatMap((evaluation) => evaluation.rubric_evaluations.map((row) => row.overall_score))
    .filter((score) => typeof score === 'number')
  const categories = new Map(ledger.categories.map((category) => [category.category_id, category]))
  const v5 = JUDGES.flatMap((judge) => GEMINI_DIRECT_RUBRICS.map((rubric) => v5CategoryScore(judge, categories.get(rubric.id), rubric)))
    .filter((score) => typeof score === 'number')
  return { v5: v5.length ? mean(v5) : null, v6: v6.length ? mean(v6) : null, scored_cells: v6.length }
}

function mean(values) { return values.reduce((sum, value) => sum + value, 0) / values.length }
function sd(values) { const m = mean(values); return Math.sqrt(mean(values.map((value) => (value - m) ** 2))) }
function quantile(values, q) { const sorted = [...values].sort((a, b) => a - b); return sorted[Math.round(q * (sorted.length - 1))] }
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
const round = (value, digits = 2) => value === null ? null : Number(value.toFixed(digits))

function distribution(values) {
  return { n: values.length, mean: round(mean(values)), sd: round(sd(values)), p10: round(quantile(values, 0.1)), p50: round(quantile(values, 0.5)), p90: round(quantile(values, 0.9)), max: round(Math.max(...values)) }
}

async function mapWithConcurrency(items, limit, mapper) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next
      next += 1
      await mapper(items[index], index)
    }
  }))
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const ledgerDir = path.join(args.out, 'ledgers')
  fs.mkdirSync(ledgerDir, { recursive: true })
  const humans = loadHumanScores()
  const decks = args.pdfDir
    ? matchPdfs(path.resolve(args.pdfDir), humans).slice(0, args.limit)
    : [...humans].map(([key, entry]) => ({ key, ...entry }))

  await mapWithConcurrency(decks, args.concurrency, async (deck, index) => {
    const ledgerPath = path.join(ledgerDir, `${deck.key}.json`)
    if (fs.existsSync(ledgerPath) || args.scoreOnly || !deck.pdf) return
    const started = Date.now()
    try {
      const ledger = await readSharedEvidence({
        rubrics: GEMINI_DIRECT_RUBRICS,
        settings: {},
        material: { fileUrl: '', fileName: path.basename(deck.pdf), mimeType: 'application/pdf' },
        pdfBytes: new Uint8Array(fs.readFileSync(deck.pdf)),
      })
      fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2))
      console.log(`[calibration] ${index + 1}/${decks.length} ${deck.team} read in ${Math.round((Date.now() - started) / 1000)}s`)
    } catch (error) {
      console.error(`[calibration] ${deck.team} failed: ${error instanceof Error ? error.message : error}`)
    }
  })

  const rows = []
  const levelCounts = [0, 0, 0, 0, 0]
  const criterionLevels = new Map()
  let unavailable = 0
  for (const deck of decks) {
    const ledgerPath = path.join(ledgerDir, `${deck.key}.json`)
    if (!fs.existsSync(ledgerPath)) continue
    const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
    for (const category of ledger.categories) {
      for (const criterion of category.criteria) {
        if (typeof criterion.level !== 'number') { unavailable += 1; continue }
        levelCounts[criterion.level] += 1
        const list = criterionLevels.get(criterion.criterion_id) || []
        list.push(criterion.level)
        criterionLevels.set(criterion.criterion_id, list)
      }
    }
    const scores = scoreLedger(ledger)
    const evaluatorValues = Object.values(deck.evaluators)
    rows.push({ team: deck.team, ...deck.evaluators, human_mean_10: evaluatorValues.length ? mean(evaluatorValues) * 2 : null, ...scores })
  }
  if (!rows.length) throw new Error('No cached ledgers to score. Pass --pdf-dir to read decks first.')

  const complete = rows.filter((row) => row.v5 !== null && row.v6 !== null && row.human_mean_10 !== null)
  const human = complete.map((row) => row.human_mean_10)
  const agreement = (key) => ({
    pearson_vs_human_mean: round(pearson(complete.map((row) => row[key]), human)),
    spearman_vs_human_mean: round(spearman(complete.map((row) => row[key]), human)),
    mean_offset_vs_human: round(mean(complete.map((row) => row[key] - row.human_mean_10))),
    ...Object.fromEntries(Object.keys(SHEETS).map((evaluator) => {
      const paired = complete.filter((row) => typeof row[evaluator] === 'number')
      return [`pearson_vs_${evaluator}`, round(pearson(paired.map((row) => row[key]), paired.map((row) => row[evaluator])))]
    })),
  })
  const humanPairs = Object.fromEntries([['Fanny', 'Scott'], ['Fanny', 'Hoss'], ['Scott', 'Hoss']].map(([a, b]) => {
    const paired = complete.filter((row) => typeof row[a] === 'number' && typeof row[b] === 'number')
    return [`${a}-${b}`, round(pearson(paired.map((row) => row[a]), paired.map((row) => row[b])))]
  }))
  const totalLevels = levelCounts.reduce((sum, count) => sum + count, 0)
  const summary = {
    decks_scored: complete.length,
    team_mean_distribution: {
      human_mean_x2: distribution(human),
      v5: distribution(complete.map((row) => row.v5)),
      v6: distribution(complete.map((row) => row.v6)),
    },
    agreement: { v5: agreement('v5'), v6: agreement('v6'), human_vs_human_pearson: humanPairs },
    evidence_levels: {
      share_by_level: levelCounts.map((count) => round(count / totalLevels, 3)),
      unavailable_criteria: unavailable,
      lowest_mean_level_criteria: [...criterionLevels]
        .map(([criterion, levels]) => ({ criterion, mean_level: round(mean(levels)), share_level_4: round(levels.filter((level) => level === 4).length / levels.length, 3) }))
        .sort((a, b) => a.mean_level - b.mean_level)
        .slice(0, 10),
    },
  }

  fs.writeFileSync(path.join(args.out, 'summary.json'), JSON.stringify(summary, null, 2))
  const header = ['team', 'Fanny', 'Scott', 'Hoss', 'human_mean_10', 'v5', 'v6', 'scored_cells']
  fs.writeFileSync(path.join(args.out, 'teams.csv'), [header.join(','), ...rows.map((row) =>
    header.map((key) => key === 'team' ? JSON.stringify(row.team) : row[key] === undefined || row[key] === null ? '' : round(row[key])).join(','))].join('\n') + '\n')
  console.log(JSON.stringify(summary, null, 2))
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

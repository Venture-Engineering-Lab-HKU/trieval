// Score a small folder of pitch-deck PDFs with the production shared-evidence
// reader and the default ten-judge panel, then print a judge × category table.
//
// Provider-backed: each uncached deck costs three OpenAI PDF reads, and the
// script needs OPENAI_API_KEY plus explicit owner approval. Ledgers are cached
// next to the output, so --score-only re-scores them with no provider calls.
//
//   node --experimental-strip-types --experimental-loader ./scripts/ts-path-loader.mjs \
//     scripts/score-sample-decks.mjs --pdf-dir <dir> [--out <dir>] [--score-only]
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildJudgeOwnedReviewerEvaluations } from '../src/lib/evaluation-agent/judge-owned-scoring.ts'
import { GEMINI_DIRECT_RUBRICS } from '../src/lib/evaluation-agent/gemini-direct-pdf-lab.ts'
import { readSharedEvidence } from '../src/lib/evaluation-agent/shared-evidence-reader.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// Default panel as seeded by infra/supabase/migrations/42_judge_identity_default_pool.sql.
const JUDGES = [
  ['J101', 'Maya', 2, 5], ['J102', 'Daniel', 5, 1], ['J103', 'Priya', 4, 3], ['J104', 'Elena', 3, 4],
  ['J105', 'Marcus', 4, 3], ['J106', 'Nora', 3, 4], ['J107', 'Isaac', 4, 2], ['J108', 'Sofia', 3, 4],
  ['J109', 'Omar', 3, 4], ['J110', 'Lina', 4, 3],
].map(([judge_id, name, strictness, risk_tolerance]) => ({ judge_id, name, traits: { strictness, risk_tolerance } }))

function parseArgs(argv) {
  const args = { scoreOnly: false }
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--score-only') args.scoreOnly = true
    else if (flag === '--pdf-dir') args.pdfDir = argv[++index]
    else if (flag === '--out') args.out = argv[++index]
    else throw new Error(`Unknown argument ${flag}`)
  }
  if (!args.pdfDir) throw new Error('--pdf-dir is required')
  args.out = path.resolve(args.out || path.join(ROOT, 'reports/sample-decks', new Date().toISOString().slice(0, 10)))
  return args
}

const mean = (values) => values.reduce((sum, value) => sum + value, 0) / values.length
const fixed = (value) => typeof value === 'number' ? value.toFixed(1) : '  — '

async function main() {
  const args = parseArgs(process.argv.slice(2))
  const ledgerDir = path.join(args.out, 'ledgers')
  fs.mkdirSync(ledgerDir, { recursive: true })
  const pdfDir = path.resolve(args.pdfDir)
  const decks = fs.readdirSync(pdfDir).filter((file) => file.toLowerCase().endsWith('.pdf')).sort()

  await Promise.all(decks.map(async (file) => {
    const ledgerPath = path.join(ledgerDir, `${path.basename(file, '.pdf')}.json`)
    if (fs.existsSync(ledgerPath) || args.scoreOnly) return
    const started = Date.now()
    try {
      const ledger = await readSharedEvidence({
        rubrics: GEMINI_DIRECT_RUBRICS,
        settings: {},
        material: { fileUrl: '', fileName: file, mimeType: 'application/pdf' },
        pdfBytes: new Uint8Array(fs.readFileSync(path.join(pdfDir, file))),
      })
      fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2))
      console.error(`[sample] ${file} read in ${Math.round((Date.now() - started) / 1000)}s`)
    } catch (error) {
      console.error(`[sample] ${file} failed: ${error instanceof Error ? error.message : error}`)
    }
  }))

  const results = []
  for (const file of decks) {
    const deck = path.basename(file, '.pdf')
    const ledgerPath = path.join(ledgerDir, `${deck}.json`)
    if (!fs.existsSync(ledgerPath)) continue
    const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'))
    const levels = ledger.categories.flatMap((category) => category.criteria.map((criterion) => criterion.level)).filter((level) => typeof level === 'number')
    const evaluations = buildJudgeOwnedReviewerEvaluations({ judges: JUDGES, rubrics: GEMINI_DIRECT_RUBRICS, ledger, evaluationDepth: 'standard' })
    const judges = evaluations.map((evaluation) => ({
      judge: evaluation.judge.name,
      average: evaluation.overall_score,
      backs_pitch: evaluation.pass_fail,
      categories: Object.fromEntries(evaluation.rubric_evaluations.map((row) => [row.rubric_id, row.overall_score])),
    }))
    results.push({ deck, mean_level: mean(levels), level_counts: [0, 1, 2, 3, 4].map((level) => levels.filter((value) => value === level).length), judges })
  }

  fs.writeFileSync(path.join(args.out, 'scores.json'), JSON.stringify(results, null, 2))
  const categories = GEMINI_DIRECT_RUBRICS.map((rubric) => rubric.id)
  for (const result of results) {
    const averages = result.judges.map((row) => row.average)
    console.log(`\n${result.deck}  evidence level mean ${result.mean_level.toFixed(2)}  levels 0-4 ${result.level_counts.join('/')}`)
    console.log(`  judge averages ${Math.min(...averages).toFixed(1)}–${Math.max(...averages).toFixed(1)}, ${result.judges.filter((row) => row.backs_pitch).length}/10 back the pitch`)
    console.log(`  ${'judge'.padEnd(8)}avg   ${categories.map((id) => id.slice(0, 10).padEnd(11)).join('')}`)
    for (const row of result.judges) {
      console.log(`  ${row.judge.padEnd(8)}${fixed(row.average)}   ${categories.map((id) => fixed(row.categories[id]).padEnd(11)).join('')}`)
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})

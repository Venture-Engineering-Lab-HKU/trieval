// Write your own judge: scaffold, check, run and calibrate an owner-written judge.
//
//   scaffold   No provider calls. Writes a blank spec with one criterion stub per
//              training factor, optionally pre-weighted from a trained judge
//              (--weights team=3,traction=1.5). You write every description and
//              anchor yourself.
//   validate   No provider calls. Checks a spec and prints errors and warnings.
//   run        Provider-backed (OpenAI, pinned direct-PDF model). One call per
//              deck x criterion x repeat; prints the count and refuses without
//              --yes. Needs OPENAI_API_KEY and explicit owner approval.
//   calibrate  No provider calls. Compares a run with your own ratings.
//
//   node --experimental-strip-types --experimental-loader ./scripts/ts-path-loader.mjs \
//     scripts/custom-judge.mjs validate --spec <spec.json>
//   ... run --spec <spec.json> --pdf-dir <dir> --out <run.json> [--repeats 2] [--yes]
//   ... calibrate --spec <spec.json> --run <run.json> --golden <golden.json> [--json <report.json>]
//   ... scaffold --out <spec.json> [--weights team=3,traction=1.5]
import fs from 'node:fs'
import path from 'node:path'
import { validateJudgeSpec, assertValidJudgeSpec, CUSTOM_JUDGE_SPEC_VERSION } from '../src/lib/evaluation-agent/custom-judges/judge-spec.ts'
import { runCustomJudge, estimateCalls, DEFAULT_REPEATS } from '../src/lib/evaluation-agent/custom-judges/judge-runner.ts'
import { calibrateCustomJudge, formatCalibrationReport } from '../src/lib/evaluation-agent/custom-judges/judge-calibration.ts'

// The ten factors the train-your-judge prototype learns weights for.
const TRAINING_FACTORS = [
  ['team', 'Team'], ['traction', 'Traction'], ['model', 'Business model'], ['market', 'Market size'],
  ['problem', 'Problem and customer'], ['moat', 'Moat'], ['gtm', 'Go-to-market'], ['plan', 'Ask and plan'],
  ['story', 'Story'], ['design', 'Design'],
]

function parseArgs(argv) {
  const args = { command: argv[0], repeats: DEFAULT_REPEATS, yes: false }
  for (let index = 1; index < argv.length; index += 1) {
    const flag = argv[index]
    if (flag === '--spec') args.spec = path.resolve(argv[++index])
    else if (flag === '--pdf-dir') args.pdfDir = path.resolve(argv[++index])
    else if (flag === '--out') args.out = path.resolve(argv[++index])
    else if (flag === '--run') args.run = path.resolve(argv[++index])
    else if (flag === '--golden') args.golden = path.resolve(argv[++index])
    else if (flag === '--json') args.json = path.resolve(argv[++index])
    else if (flag === '--repeats') args.repeats = Number(argv[++index])
    else if (flag === '--weights') args.weights = argv[++index]
    else if (flag === '--decks') args.decks = argv[++index].split(',')
    else if (flag === '--yes') args.yes = true
    else throw new Error(`Unknown argument ${flag}`)
  }
  return args
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`)
}
function need(args, ...keys) {
  for (const key of keys) if (!args[key]) throw new Error(`--${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)} is required`)
}

function printIssues(issues) {
  if (issues.length === 0) { console.log('Spec is valid with no warnings.'); return }
  for (const issue of issues) console.log(`${issue.severity === 'error' ? 'ERROR  ' : 'warning'} ${issue.path || '(root)'}: ${issue.message}`)
}

function scaffold(args) {
  need(args, 'out')
  const weights = Object.fromEntries((args.weights || '').split(',').filter(Boolean).map((pair) => {
    const [key, value] = pair.split('=')
    return [key.trim(), Number(value)]
  }))
  const blankLevels = [
    [1, 1, 2], [2, 3, 4.5], [3, 5, 6.5], [4, 7, 8.5], [5, 9, 10],
  ].map(([level, min_score, max_score]) => ({ level, label: '', description: '', min_score, max_score }))
  const spec = {
    version: CUSTOM_JUDGE_SPEC_VERSION,
    id: 'my_judge',
    name: '',
    author: '',
    stance: '',
    backing_bar: 6.5,
    deal_breaker_score: 3,
    deal_breaker_cap: 5,
    criteria: TRAINING_FACTORS.map(([id, name]) => ({
      id, name, question: '', weight: weights[id] ?? 1, deal_breaker: false,
      levels: blankLevels.map((level) => ({ ...level })), anchors: [],
    })),
  }
  if (fs.existsSync(args.out)) throw new Error(`${args.out} exists; pick another path`)
  writeJson(args.out, spec)
  console.log(`Wrote ${args.out}. Fill in every blank yourself, drop criteria you do not use, then run validate.`)
}

async function run(args) {
  need(args, 'spec', 'pdfDir', 'out')
  const spec = assertValidJudgeSpec(readJson(args.spec))
  const files = fs.readdirSync(args.pdfDir).filter((file) => file.toLowerCase().endsWith('.pdf')).sort()
    .filter((file) => !args.decks || args.decks.includes(path.basename(file, '.pdf')))
  if (files.length === 0) throw new Error(`No PDFs in ${args.pdfDir}`)
  const calls = estimateCalls(spec, files.length, args.repeats)
  console.log(`${files.length} decks x ${spec.criteria.length} criteria x ${args.repeats} repeats = ${calls} provider calls.`)
  if (!args.yes) {
    console.log('Not running. This is a paid run: get the owner\'s go-ahead, then add --yes.')
    return
  }
  if (!process.env.OPENAI_API_KEY && process.env.OPEN_API_KEY) process.env.OPENAI_API_KEY = process.env.OPEN_API_KEY
  const { runOpenAIDirectPdfJson, OPENAI_DIRECT_PDF_MODEL } = await import('../src/lib/evaluation-agent/openai-direct-pdf-lab.ts')
  const started = Date.now()
  const result = await runCustomJudge({
    spec,
    model: OPENAI_DIRECT_PDF_MODEL,
    repeats: args.repeats,
    decks: files.map((file) => ({ deck: path.basename(file, '.pdf'), bytes: new Uint8Array(fs.readFileSync(path.join(args.pdfDir, file))) })),
    callModel: ({ fileBytes, fileName, prompt, schema, label }) =>
      runOpenAIDirectPdfJson({ fileBytes, fileName, prompt, schema, label, maxOutputTokens: 3000 }),
  })
  writeJson(args.out, result)
  const failed = result.runs.reduce((sum, entry) => sum + entry.errors.length, 0)
  console.log(`Done in ${Math.round((Date.now() - started) / 1000)}s. ${failed} failed calls. Wrote ${args.out}`)
  for (const entry of result.runs) {
    console.log(`${entry.deck.padEnd(20)} r${entry.repeat}  overall ${entry.overall ?? '—'}  back ${entry.would_back ?? '—'}${entry.capped_by.length ? `  capped by ${entry.capped_by.join(',')}` : ''}`)
  }
}

function calibrate(args) {
  need(args, 'spec', 'run', 'golden')
  const spec = assertValidJudgeSpec(readJson(args.spec))
  const report = calibrateCustomJudge({ spec, run: readJson(args.run), golden: readJson(args.golden) })
  console.log(formatCalibrationReport(report))
  if (args.json) writeJson(args.json, report)
}

async function main() {
  const args = parseArgs(process.argv.slice(2))
  if (args.command === 'scaffold') return scaffold(args)
  if (args.command === 'validate') {
    need(args, 'spec')
    const issues = validateJudgeSpec(readJson(args.spec))
    printIssues(issues)
    if (issues.some((issue) => issue.severity === 'error')) process.exitCode = 1
    return
  }
  if (args.command === 'run') return run(args)
  if (args.command === 'calibrate') return calibrate(args)
  throw new Error('command must be scaffold, validate, run or calibrate')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})

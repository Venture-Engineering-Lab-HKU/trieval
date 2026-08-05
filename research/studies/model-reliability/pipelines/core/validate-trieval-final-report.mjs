#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'

const ROOT = process.cwd()
const REPORT_PATH = path.resolve(
  'reports/trieval-experiment/final-report/trieval-findings.md',
)
const QA_PATH = path.resolve(
  'reports/trieval-experiment/final-report/validation.json',
)

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function readJsonl(relativePath) {
  const content = await fs.readFile(path.resolve(ROOT, relativePath), 'utf8')
  return content.split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function latest(rows) {
  const result = new Map()
  for (const row of rows) result.set(row.condition_id, row)
  return [...result.values()]
}

async function validateRun(name, relativePath, planned, allowedFailures = 0) {
  const rows = await readJsonl(relativePath)
  const conditions = latest(rows)
  const successful = conditions.filter((row) => row.ok)
  const failures = conditions.length - successful.length
  assert(conditions.length === planned, `${name}: expected ${planned} conditions, found ${conditions.length}`)
  assert(failures === allowedFailures, `${name}: expected ${allowedFailures} failures, found ${failures}`)
  return {
    name,
    planned_conditions: planned,
    successful_conditions: successful.length,
    failed_conditions: failures,
    total_attempts: rows.length,
  }
}

async function main() {
  const checks = []
  const baselines = [
    ['Gemini baseline', 'reports/trieval-experiment/full-baseline/gemini/shared-7deck-baseline/results.jsonl'],
    ['GPT baseline', 'reports/trieval-experiment/full-baseline/openai/shared-7deck-baseline/results.jsonl'],
    ['Claude baseline', 'reports/trieval-experiment/full-baseline/anthropic/shared-7deck-baseline/results.jsonl'],
    ['DeepSeek baseline', 'reports/trieval-experiment/full-baseline/deepseek/shared-7deck-baseline/results.jsonl'],
    ['Inkling baseline', 'reports/trieval-experiment/full-baseline/tinker/shared-7deck-baseline/results.jsonl'],
  ]
  for (const [name, file] of baselines) checks.push(await validateRun(name, file, 63))

  checks.push(await validateRun(
    'Gemini prompt complexity',
    'reports/trieval-experiment/full-prompt/gemini-7deck-5prompt/results.jsonl',
    105,
  ))
  checks.push(await validateRun(
    'Gemini persona screen',
    'reports/trieval-experiment/full-persona/gemini-7deck-persona-screen/results.jsonl',
    91,
  ))
  checks.push(await validateRun(
    'Gemini memory',
    'reports/trieval-experiment/memory/gemini-5deck-sequences/results.jsonl',
    60,
    1,
  ))
  checks.push(await validateRun(
    'GPT PDF representation',
    'reports/trieval-experiment/pdf-representation/openai/two-deck-screen/results.jsonl',
    24,
  ))
  checks.push(await validateRun(
    'Claude PDF representation',
    'reports/trieval-experiment/pdf-representation/anthropic/two-deck-screen/results.jsonl',
    24,
  ))
  checks.push(await validateRun(
    'Inkling page-image representation',
    'reports/trieval-experiment/pdf-representation/tinker/two-deck-screen/results.jsonl',
    24,
  ))
  checks.push(await validateRun(
    'GPT traction counterfactual',
    'reports/trieval-experiment/counterfactual/gpt-snappink-traction/results.jsonl',
    9,
  ))
  checks.push(await validateRun(
    'GPT rubric independence',
    'reports/trieval-experiment/rubric-independence/gpt-two-deck/results.jsonl',
    30,
  ))

  const crossModelRuns = [
    ['GPT prompt confirmation', 'openai-prompt/plain-vs-engineered'],
    ['GPT persona confirmation', 'openai-persona/risk-pair'],
    ['Claude prompt confirmation', 'anthropic-prompt/plain-vs-engineered'],
    ['Claude persona confirmation', 'anthropic-persona/risk-pair'],
    ['DeepSeek prompt confirmation', 'deepseek-prompt/plain-vs-engineered'],
    ['DeepSeek persona confirmation', 'deepseek-persona/risk-pair'],
    ['Inkling prompt confirmation', 'tinker-prompt/plain-vs-engineered'],
    ['Inkling persona confirmation', 'tinker-persona/risk-pair'],
  ]
  for (const [name, run] of crossModelRuns) checks.push(await validateRun(
    name,
    `reports/trieval-experiment/cross-model/${run}/results.jsonl`,
    12,
  ))

  const report = await fs.readFile(REPORT_PATH, 'utf8')
  for (const heading of [
    '# What Drives TriEval Pitch-Deck Scores',
    '## Executive Summary',
    '## The Controlled Experiment',
    '## How TriEval Generates an Evaluation',
    '## Which Parameters Influence Which Criteria',
    '## Model Choice Changes the Scale—but “Highest” Is Not “Best”',
    '## Judge Type Changes the Standard Applied to the Deck',
    '## Prompt Engineering Improves Reproducibility, Not the Average Score',
    '## Risk Tolerance Is the Dominant Persona Attribute',
    '## Models Read the Evidence First and Use Layout as Context',
    '## Memory Is Inconclusive Overall but Can Move Individual Decks',
    '## Counterfactual Testing Shows Why a Score Moved',
    '## Recommended TriEval Operating Protocol',
    '## Evidence Boundaries',
    '## Final Conclusion',
  ]) assert(report.includes(heading), `Report is missing section: ${heading}`)

  assert(!/^##\s+Sources?\b/im.test(report), 'Report must not contain a visible sources section')
  assert(!/^##\s+(Generated|Date|Timestamp)\b/im.test(report), 'Report must not contain date/time chrome')
  assert(!/^##\s+Further Questions\b/im.test(report), 'Report must end decisively, without a questions section')
  assert(!report.includes('Pitch-deck evaluation behaviour'), 'Report must not contain the discarded footer phrase')
  assert(!/^\|.+\|$/m.test(report), 'Report must use visual evidence instead of broad Markdown tables')
  for (const value of ['14.4 points', '6.4 points', '15.1 points', '17.0–22.5 points']) {
    assert(report.includes(value), `Report is missing verified headline value: ${value}`)
  }
  const chartFiles = [
    'interpretation-pipeline.svg',
    'factor-rubric-heatmap.svg',
    'sensitivity-ranking.svg',
    'evidence-traces.svg',
    'model-calibration.svg',
    'model-quality-map.svg',
    'judge-calibration.svg',
    'prompt-stability.svg',
    'persona-effects.svg',
    'risk-confirmation.svg',
    'pdf-representation.svg',
    'memory-effects.svg',
    'counterfactual-effects.svg',
  ]
  for (const chartFile of chartFiles) {
    const chartPath = path.resolve(
      'reports/trieval-experiment/final-report/charts',
      chartFile,
    )
    const chart = await fs.readFile(chartPath, 'utf8')
    assert(chart.includes('<svg'), `Chart is not a valid SVG: ${chartFile}`)
    assert(chart.length > 2_000, `Chart is unexpectedly small: ${chartFile}`)
    assert(
      report.includes(`charts/${chartFile}`),
      `Report does not embed chart: ${chartFile}`,
    )
  }
  assert(
    report.trim().endsWith('Under those controls, score differences become interpretable rather than arbitrary.'),
    'Report must end with the final conclusion rather than a caveat or open question',
  )

  const validation = {
    overall_assessment: 'share_with_caveats',
    blockers: [],
    checks,
    report_checks: {
      required_sections_present: true,
      visible_sources_section_absent: true,
      generated_date_time_absent: true,
      unresolved_questions_section_absent: true,
      headline_values_present: true,
      visual_evidence_present: true,
      chart_count: chartFiles.length,
      broad_markdown_tables_absent: true,
    },
    required_caveats: [
      'No human benchmark was included.',
      'One Gemini memory condition is incomplete.',
      'Inkling used ordered page images because it does not accept native PDF input.',
    ],
  }
  await fs.writeFile(QA_PATH, `${JSON.stringify(validation, null, 2)}\n`, 'utf8')
  process.stdout.write(`${QA_PATH}\n`)
}

await main()

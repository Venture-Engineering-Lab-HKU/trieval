#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'

const ROOT = process.cwd()
const OUTPUT_PATH = path.resolve(
  'reports/trieval-experiment/final-analysis/explanatory-effects.json',
)

const RUBRICS = [
  'investor_readiness',
  'evidence_traction',
  'narrative_emotion',
  'risk_execution',
  'visual_deck_quality',
]

const BASELINE_FILES = [
  'reports/trieval-experiment/full-baseline/gemini/shared-7deck-baseline/results.jsonl',
  'reports/trieval-experiment/full-baseline/openai/shared-7deck-baseline/results.jsonl',
  'reports/trieval-experiment/full-baseline/anthropic/shared-7deck-baseline/results.jsonl',
  'reports/trieval-experiment/full-baseline/deepseek/shared-7deck-baseline/results.jsonl',
  'reports/trieval-experiment/full-baseline/tinker/shared-7deck-baseline/results.jsonl',
]

const PDF_FILES = [
  'reports/trieval-experiment/pdf-representation/openai/two-deck-screen/results.jsonl',
  'reports/trieval-experiment/pdf-representation/anthropic/two-deck-screen/results.jsonl',
  'reports/trieval-experiment/pdf-representation/tinker/two-deck-screen/results.jsonl',
]

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

function rounded(value, digits = 2) {
  return Number(value.toFixed(digits))
}

async function readJsonl(relativePath) {
  const content = await fs.readFile(path.resolve(ROOT, relativePath), 'utf8')
  return content.split('\n').filter(Boolean).map((line) => JSON.parse(line))
}

function latestSuccessful(rows) {
  const latest = new Map()
  for (const row of rows) latest.set(row.condition_id, row)
  return [...latest.values()].filter((row) => row.ok)
}

function groupBy(rows, keyFor) {
  const groups = new Map()
  for (const row of rows) {
    const key = keyFor(row)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  return [...groups.values()]
}

function rubricScore(row, rubricId) {
  return Number(row.result.rubrics[rubricId].score)
}

function pairwiseRubricDifferences(rows, groupKey, factorKey, requiredLevels = null) {
  const differences = Object.fromEntries(RUBRICS.map((rubric) => [rubric, []]))
  for (const group of groupBy(rows, groupKey)) {
    const byLevel = new Map()
    for (const row of group) byLevel.set(factorKey(row), row)
    if (requiredLevels && !requiredLevels.every((level) => byLevel.has(level))) continue
    const levels = requiredLevels || [...byLevel.keys()]
    for (let left = 0; left < levels.length; left += 1) {
      for (let right = left + 1; right < levels.length; right += 1) {
        for (const rubric of RUBRICS) {
          differences[rubric].push(Math.abs(
            rubricScore(byLevel.get(levels[left]), rubric) -
            rubricScore(byLevel.get(levels[right]), rubric),
          ))
        }
      }
    }
  }
  return Object.fromEntries(
    RUBRICS.map((rubric) => [rubric, rounded(mean(differences[rubric]))]),
  )
}

function row(label, contrast, byRubric) {
  return {
    label,
    contrast,
    by_rubric: byRubric,
    mean_absolute_rubric_change: rounded(mean(Object.values(byRubric))),
  }
}

async function main() {
  const baselineRows = latestSuccessful((await Promise.all(
    BASELINE_FILES.map((file) => readJsonl(file)),
  )).flat())
  const promptRows = latestSuccessful(await readJsonl(
    'reports/trieval-experiment/full-prompt/gemini-7deck-5prompt/results.jsonl',
  ))
  const personaRows = latestSuccessful(await readJsonl(
    'reports/trieval-experiment/full-persona/gemini-7deck-persona-screen/results.jsonl',
  ))
  const memoryRows = latestSuccessful(await readJsonl(
    'reports/trieval-experiment/memory/gemini-5deck-sequences/results.jsonl',
  )).filter((entry) => entry.config.sequence_position > 1)
  const pdfRows = latestSuccessful((await Promise.all(
    PDF_FILES.map((file) => readJsonl(file)),
  )).flat()).filter((entry) => ['original', 'visuals_layout'].includes(entry.config.representation))
  const finalAnalysis = JSON.parse(await fs.readFile(
    path.resolve('reports/trieval-experiment/final-analysis/analysis.json'),
    'utf8',
  ))

  const model = pairwiseRubricDifferences(
    baselineRows,
    (entry) => `${entry.config.deck_id}|${entry.config.judge_type}|${entry.config.repeat}`,
    (entry) => entry.config.config_id,
    [
      'gemini-3.5-flash',
      'gpt-5.6-terra-medium',
      'claude-sonnet-5',
      'deepseek-v4-pro',
      'inkling-64k-medium',
    ],
  )
  const judge = pairwiseRubricDifferences(
    baselineRows,
    (entry) => `${entry.config.config_id}|${entry.config.deck_id}|${entry.config.repeat}`,
    (entry) => entry.config.judge_type,
    ['expert', 'peer', 'crowd'],
  )
  const prompt = pairwiseRubricDifferences(
    promptRows,
    (entry) => `${entry.config.deck_id}|${entry.config.repeat}`,
    (entry) => entry.config.prompt_variant,
    ['p1_plain', 'p2_anchored', 'p3_structured', 'p4_evidence_first', 'p5_engineered'],
  )
  const risk = pairwiseRubricDifferences(
    personaRows.filter((entry) => ['risk_averse', 'risk_tolerant'].includes(entry.config.persona_variant)),
    (entry) => entry.config.deck_id,
    (entry) => entry.config.persona_variant,
    ['risk_averse', 'risk_tolerant'],
  )
  const memory = pairwiseRubricDifferences(
    memoryRows,
    (entry) => `${entry.config.sequence_order}|${entry.config.repeat}|${entry.config.deck_id}`,
    (entry) => entry.config.memory_mode,
    ['no_memory', 'memory'],
  )
  const readableText = pairwiseRubricDifferences(
    pdfRows,
    (entry) => `${entry.config.config_id}|${entry.config.deck_id}|${entry.config.repeat}`,
    (entry) => entry.config.representation,
    ['original', 'visuals_layout'],
  )
  const rubricMode = Object.fromEntries(
    RUBRICS.map((rubric) => [
      rubric,
      rounded(finalAnalysis.rubric_independence.by_rubric[rubric].mean_absolute_delta),
    ]),
  )

  const factors = [
    row('Readable text removed', 'Original input vs visuals without readable text', readableText),
    row('Risk tolerance', 'Risk-averse vs risk-tolerant persona', risk),
    row('Model selection', 'All tested model pairs under matched conditions', model),
    row('Prompt formulation', 'All five prompt pairs under matched conditions', prompt),
    row('Rubric scoring mode', 'Joint vs separate rubric scoring', rubricMode),
    row('Judge type', 'Expert, peer, and crowd pairs under matched conditions', judge),
    row('Memory state', 'Memory vs no memory after the first deck', memory),
  ].sort(
    (left, right) =>
      right.mean_absolute_rubric_change - left.mean_absolute_rubric_change,
  )

  const output = {
    schema_version: 1,
    metric:
      'Mean absolute rubric-point change under each tested matched contrast',
    interpretation:
      'Observed sensitivity, not causal variance share; the experiment was not a fully crossed factorial design.',
    rubrics: RUBRICS,
    factors,
    qualitative_traces: [
      {
        change: 'Remove verified traction metrics',
        observed_evidence:
          'The remaining deck still states the funding ask and an older download claim, but removes the 100,000-download, 1,200-transactions-per-month, and active-user evidence.',
        score_response:
          'Evidence & traction -15.3; investor readiness -8.7; risk & execution -5.7; narrative -0.3.',
        interpretation:
          'The largest fall occurred in the criterion directly tied to the removed evidence, with logical spillover into readiness and execution risk.',
      },
      {
        change: 'Remove readable text from the deck',
        observed_evidence:
          'The evaluator reported blank or illegible pages and could no longer recover the problem, product, market, team, or current ask reliably.',
        score_response:
          'Overall score fell 22.5 points for GPT and 17.0 points for Claude.',
        interpretation:
          'The models use readable claims and numbers as primary evidence; visual sequencing alone does not reconstruct missing business content.',
      },
      {
        change: 'Change only risk tolerance',
        observed_evidence:
          'Both personas saw the same downloads, transactions, funding history, launch plan, and competitive risks.',
        score_response:
          'The risk-tolerant persona scored the seven decks 15.1 points higher on average.',
        interpretation:
          'The persona changed the threshold applied to uncertainty and upside, not the underlying deck facts.',
      },
    ],
  }

  await fs.mkdir(path.dirname(OUTPUT_PATH), { recursive: true })
  await fs.writeFile(OUTPUT_PATH, `${JSON.stringify(output, null, 2)}\n`, 'utf8')
  process.stdout.write(`${OUTPUT_PATH}\n`)
}

await main()

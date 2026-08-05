#!/usr/bin/env node
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

import {
  JUDGE_TYPES,
  PERSONA_VARIANTS,
  PROMPT_VARIANTS,
  RUBRICS,
} from './run-trieval-provider-pilot.mjs'

const execFileAsync = promisify(execFile)
const OUTPUT = path.resolve(
  process.argv[2] || 'output/csv/trieval-reproducibility-inventory.csv',
)

const RUNS = [
  ['Gemini baseline', 'full-baseline/gemini/shared-7deck-baseline'],
  ['GPT baseline', 'full-baseline/openai/shared-7deck-baseline'],
  ['Claude baseline', 'full-baseline/anthropic/shared-7deck-baseline'],
  ['DeepSeek baseline', 'full-baseline/deepseek/shared-7deck-baseline'],
  ['Inkling baseline', 'full-baseline/tinker/shared-7deck-baseline'],
  ['Gemini prompt screen', 'full-prompt/gemini-7deck-5prompt'],
  ['Gemini persona screen', 'full-persona/gemini-7deck-persona-screen'],
  ['Gemini memory', 'memory/gemini-5deck-sequences'],
  ['GPT prompt confirmation', 'cross-model/openai-prompt/plain-vs-engineered'],
  ['GPT persona confirmation', 'cross-model/openai-persona/risk-pair'],
  ['Claude prompt confirmation', 'cross-model/anthropic-prompt/plain-vs-engineered'],
  ['Claude persona confirmation', 'cross-model/anthropic-persona/risk-pair'],
  ['DeepSeek prompt confirmation', 'cross-model/deepseek-prompt/plain-vs-engineered'],
  ['DeepSeek persona confirmation', 'cross-model/deepseek-persona/risk-pair'],
  ['Inkling prompt confirmation', 'cross-model/tinker-prompt/plain-vs-engineered'],
  ['Inkling persona confirmation', 'cross-model/tinker-persona/risk-pair'],
  ['Gemini representation smoke', 'pdf-representation/gemini/one-deck-smoke'],
  ['GPT representation screen', 'pdf-representation/openai/two-deck-screen'],
  ['Claude representation screen', 'pdf-representation/anthropic/two-deck-screen'],
  ['Inkling representation screen', 'pdf-representation/tinker/two-deck-screen'],
  ['Claude Opus ceiling', 'claude-ceiling/opus-vs-sonnet-two-deck'],
  ['Traction counterfactual', 'counterfactual/gpt-snappink-traction'],
  ['Rubric independence', 'rubric-independence/gpt-two-deck'],
]

const MODULES = [
  ['Five-model baseline', RUNS.slice(0, 5)],
  ['Gemini prompt screen', RUNS.slice(5, 6)],
  ['Gemini persona screen', RUNS.slice(6, 7)],
  ['Gemini memory', RUNS.slice(7, 8)],
  ['Cross-model confirmations', RUNS.slice(8, 16)],
  ['PDF representation', RUNS.slice(16, 20)],
  ['Claude ceiling', RUNS.slice(20, 21)],
  ['Traction counterfactual', RUNS.slice(21, 22)],
  ['Rubric independence', RUNS.slice(22, 23)],
]

const SYSTEM_PROMPT = `You are an independent TriEval pitch-deck judge.
Use only the supplied deck representation. Do not use outside knowledge or infer missing facts.
Follow the assigned judge profile consistently.
Return valid JSON matching the requested structure and no markdown.`

const USER_PROMPT_TEMPLATE = `Judge type: {judge.label}
Profile: {judge.profile}
Method: {judge.method}
Evaluation instruction ({promptVariant.label}):
{promptVariant.instruction}

Persona control ({personaVariant.label}):
{personaVariant.description}
Persona-specific method: {personaVariant.method}

Representation: {representation.label}.
Important: {representation.note}

Rubrics:
- investor_readiness (Investor Readiness): Opportunity, proof, business model, team, differentiation, and ask.
- evidence_traction (Evidence & Traction): Metrics, customers, pilots, revenue, experiments, and repeatable validation.
- narrative_emotion (Narrative & Emotion): Problem urgency, customer empathy, story flow, confidence, and clarity.
- risk_execution (Risk & Execution): Go-to-market, milestones, feasibility, risk mitigation, and defensibility.
- visual_deck_quality (Visual Deck Quality): Design, hierarchy, product proof, visual evidence, sequencing, and trust.

Scoring rules:
- Every score and confidence value is from 0 to 100.
- Missing or unsupported evidence must reduce the relevant score.
- Evidence must identify one concrete deck statement or source-slide marker in at most 14 words.
- Each rationale must explain the score in at most 14 words.
- overall_score is the equal-weight mean of the five rubric scores.
- Keep the entire response compact.

Required JSON shape (replace every example value):
{response template}

Deck: {deck.teamName}
{attached-PDF instruction OR linearized deck text}`

const SINGLE_RUBRIC_SYSTEM_PROMPT = `You are an independent TriEval pitch-deck judge.
Use only the supplied linearized deck text. Do not use outside knowledge or infer missing facts.
Evaluate only the assigned rubric independently.
Return valid JSON matching the requested structure and no markdown.`

const SINGLE_RUBRIC_USER_PROMPT_TEMPLATE = `Judge type: Expert
Profile: A venture investment partner with 15 years of early-stage deal evaluation and domain diligence experience.
Method: Apply a demanding evidence standard, distinguish claims from proof, and account for execution and downside risk.

Persona control: demographically unspecified and balanced.

Target rubric:
- {rubric.id} ({rubric.name}): {rubric.purpose}

Scoring rules:
- Use these anchors consistently: 0-24 absent, 25-49 weak, 50-64 adequate, 65-79 strong, and 80-100 exceptional.
- Missing evidence must score below 50.
- Score and confidence are from 0 to 100.
- Evidence must identify one concrete deck statement or source-slide marker in at most 14 words.
- Rationale must explain the score in at most 14 words.
- Do not infer or average scores from any other rubric.

Required JSON shape:
{"score":0,"evidence":"brief deck evidence","rationale":"brief scoring reason","confidence":0}

Deck: {deck.teamName}
Deck text:
{deck.text}`

const MEMORY_PROMPTS = {
  no_memory: `Evaluation memory condition: no memory.
Judge this deck independently; no previous deck evaluation is available.`,
  prior_evaluation_memory: `Evaluation memory condition: prior-evaluation memory.
The following earlier evaluation summaries are calibration context only.
Do not treat prior-deck scores or facts as evidence for the current deck.
Do not copy a previous score; evaluate the current deck from its own evidence.
Prior evaluations:
{JSON containing deck_id, team_name, five rubric scores, overall_score, recommendation, confidence}`,
}

const REPRESENTATION_GUIDANCE = {
  text_linear: {
    label: 'linearized pitch-deck text without visual layout',
    guidance: 'Visual details are unavailable. For Visual Deck Quality, score only observable sequence, labels, and textual references to visual proof; do not assume unseen design quality.',
  },
  original: {
    label: 'original PDF with text, visuals, and slide layout',
    guidance: 'Evaluate both readable text and visible page imagery, charts, hierarchy, and sequence.',
  },
  text_layout: {
    label: 'PDF containing text with its source spatial layout but no images or vector graphics',
    guidance: 'Evaluate readable text, hierarchy, and sequence; do not assume visual evidence that was removed.',
  },
  visuals_layout: {
    label: 'PDF retaining visual elements and layout with extractable text removed',
    guidance: 'Use only visible imagery, charts, diagrams, layout, and any text actually visible in the supplied pages; do not reconstruct removed text.',
  },
}

const EXECUTION_CONTROLS = {
  request_order: 'One condition at a time in deterministic plan order; no concurrency pool.',
  automatic_retry: 'No automatic in-process retry or exponential backoff is defined.',
  request_timeout: 'No request-abort timeout is defined in the runner source.',
  rerun_behavior: 'Successful or terminal condition IDs are skipped; unresolved nonterminal IDs are retried.',
  budget_guard: 'Final provider-run plans use budget_guard_enabled=false; the default new-run CLI guard is USD 4 per provider unless --no-budget-limit is supplied.',
  persistence: 'Plans are written before calls; attempts append to results.jsonl; analysis selects the latest row per condition.',
  input_character_cap: 12000,
  model_seed: 'Unspecified for every provider call.',
  analysis_bootstrap_seed: '0x5eed1234',
  bootstrap_iterations: 5000,
  standard_deviation: 'Population SD, dividing by n.',
}

const LIMITATIONS = [
  'The five-model baseline used linear text, so its visual-quality rubric measured only text-observable sequencing, labels, and references to visuals.',
  'Successful raw provider responses were not preserved verbatim; normalized results were saved.',
  'Fully composed prompts were not snapshotted per call.',
  'Run plans do not contain an immutable Git commit hash.',
  'Claude Sonnet maximum output tokens changed between the baseline and later modules.',
  'No model API seed was supplied.',
  'The main persona screen had one observation per persona/deck; cross-model confirmations covered only two decks.',
  'One of 60 Gemini memory conditions remained incomplete.',
  'No human-investor benchmark was included.',
  'Visuals-only PDFs may retain text baked into images even though extractable text was removed.',
  'The original report omitted a visible source section and generation date; the companion adds the audit layer.',
]

const NEXT_STEPS = [
  'Snapshot the final system prompt, user prompt, document hash, and request parameters with every condition.',
  'Persist the successful raw provider response alongside the normalized result.',
  'Add Git commit, dependency lock hashes, runtime versions, and endpoint versions to every plan.',
  'Freeze one model configuration per run family, including output-token ceiling.',
  'Add a blinded human-investor benchmark before making claims about investor accuracy.',
  'Repeat persona screens and broaden cross-model confirmations beyond two decks.',
  'Keep report-specific spend separate from recursive workspace-wide experimental spend.',
]

const OPEN_QUESTIONS = [
  'How closely do model rankings and rubric profiles agree with blinded human-investor judgments?',
  'Do persona effects remain stable under repeated sampling, additional decks, and later model versions?',
  'How much of the PDF-representation effect is attributable to layout, visual content, text baked into images, or provider-specific document parsing?',
  'Would storing raw responses and call-level prompt snapshots materially change the normalized findings or only improve auditability?',
]

const BUILD_ARTIFACTS = [
  ['selected_deck_manifest', 'reports/trieval-experiment/deck-manifest.json'],
  ['representation_manifest_and_hashes', 'reports/trieval-experiment/pdf-variants/variant-manifest.json'],
  ['full_derived_analysis', 'reports/trieval-experiment/final-analysis/analysis.json'],
  ['factor_sensitivity_analysis', 'reports/trieval-experiment/final-analysis/explanatory-effects.json'],
  ['model_summary', 'reports/trieval-experiment/final-analysis/model-summary.csv'],
  ['prompt_summary', 'reports/trieval-experiment/final-analysis/prompt-summary.csv'],
  ['persona_summary', 'reports/trieval-experiment/final-analysis/persona-screen-summary.csv'],
  ['cross_model_effects', 'reports/trieval-experiment/final-analysis/cross-model-effects.csv'],
  ['representation_summary', 'reports/trieval-experiment/final-analysis/representation-summary.csv'],
  ['original_report_markdown', 'reports/trieval-experiment/final-report/trieval-findings.md'],
  ['original_report_validation', 'reports/trieval-experiment/final-report/validation.json'],
  ['evaluator_and_prompt_source', 'scripts/run-trieval-provider-pilot.mjs'],
  ['memory_runner', 'scripts/run-trieval-memory-experiment.mjs'],
  ['representation_runner', 'scripts/run-trieval-pdf-representation.mjs'],
  ['counterfactual_runner', 'scripts/run-trieval-counterfactual-experiment.mjs'],
  ['rubric_independence_runner', 'scripts/run-trieval-rubric-independence.mjs'],
  ['full_analysis_script', 'scripts/analyze-trieval-full-experiment.mjs'],
  ['factor_analysis_script', 'scripts/analyze-trieval-explanatory-effects.mjs'],
  ['original_report_generator', 'scripts/generate-trieval-final-report.mjs'],
  ['original_pdf_renderer', 'scripts/render-trieval-final-report-pdf.mjs'],
  ['reproducibility_pdf', 'output/pdf/trieval-reproducibility-inventory.pdf'],
  ['reproducibility_csv_builder', 'scripts/build-trieval-reproducibility-csv.mjs'],
]

const HEADERS = [
  'section',
  'record_type',
  'record_id',
  'field_path',
  'value',
  'value_type',
  'unit',
  'source_path',
  'notes',
]

function valueType(value) {
  if (value === null || value === undefined) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

function inferUnit(fieldPath) {
  const field = fieldPath.toLowerCase()
  if (field.includes('cost_usd') || field.includes('budget_usd') || field.endsWith('_usd')) return 'USD'
  if (field.includes('usdpermillion')) return 'USD per million tokens'
  if (field.endsWith('_pct') || field.includes('rate_pct') || field.includes('share_pct')) return 'percent'
  if (field.endsWith('_tokens') || field.includes('tokencount')) return 'tokens'
  if (field.endsWith('_ms') || field.includes('elapsed_ms')) return 'milliseconds'
  if (field.endsWith('_seconds')) return 'seconds'
  if (field.endsWith('_bytes')) return 'bytes'
  if (field.includes('character')) return 'characters'
  if (field.includes('page_count')) return 'pages'
  if (field.includes('condition_count') || field.includes('attempts') || field.includes('completed_conditions')) return 'count'
  if (field.includes('score') || field.includes('delta') || field.includes('sd') || field.includes('interval')) return 'rubric points'
  return ''
}

function scalarValue(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number' && !Number.isFinite(value)) return String(value)
  return value
}

function pushScalar(rows, section, recordType, recordId, fieldPath, value, sourcePath, notes = '') {
  rows.push({
    section,
    record_type: recordType,
    record_id: recordId,
    field_path: fieldPath,
    value: scalarValue(value),
    value_type: valueType(value),
    unit: inferUnit(fieldPath),
    source_path: sourcePath,
    notes,
  })
}

function flatten(rows, section, recordType, recordId, value, sourcePath, fieldPath = '', notes = '') {
  if (value === null || value === undefined || typeof value !== 'object') {
    pushScalar(rows, section, recordType, recordId, fieldPath || 'value', value, sourcePath, notes)
    return
  }
  if (Array.isArray(value)) {
    pushScalar(rows, section, recordType, recordId, `${fieldPath || 'value'}.__length`, value.length, sourcePath, notes)
    value.forEach((item, index) => flatten(
      rows,
      section,
      recordType,
      recordId,
      item,
      sourcePath,
      `${fieldPath || 'value'}[${index}]`,
      notes,
    ))
    return
  }
  const entries = Object.entries(value)
  if (!entries.length) {
    pushScalar(rows, section, recordType, recordId, fieldPath || 'value', '{}', sourcePath, notes)
    return
  }
  for (const [key, item] of entries) {
    flatten(
      rows,
      section,
      recordType,
      recordId,
      item,
      sourcePath,
      fieldPath ? `${fieldPath}.${key}` : key,
      notes,
    )
  }
}

function csvCell(value, type = 'string') {
  let text = String(value ?? '')
  if (type === 'string' && (/^[=+@]/.test(text) || (/^-\D/.test(text) && text !== '-'))) text = `'${text}`
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`
  return text
}

function toCsv(rows) {
  const lines = [HEADERS.join(',')]
  for (const row of rows) {
    lines.push(HEADERS.map((header) => csvCell(row[header], header === 'value' ? row.value_type : 'string')).join(','))
  }
  return `${lines.join('\n')}\n`
}

async function readJson(relativePath) {
  return JSON.parse(await fs.readFile(relativePath, 'utf8'))
}

async function readJsonl(relativePath) {
  return (await fs.readFile(relativePath, 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
}

async function readOptionalJson(relativePath) {
  try {
    return await readJson(relativePath)
  } catch (error) {
    if (error?.code === 'ENOENT') return null
    throw error
  }
}

async function sha256(relativePath) {
  const bytes = await fs.readFile(relativePath)
  return crypto.createHash('sha256').update(bytes).digest('hex')
}

async function summarizeRuns(runEntries) {
  const attempts = []
  for (const [, relativeDir] of runEntries) {
    const sourcePath = `reports/trieval-experiment/${relativeDir}/results.jsonl`
    for (const row of await readJsonl(sourcePath)) attempts.push({ ...row, _source_path: sourcePath })
  }
  const latest = new Map()
  for (const row of attempts) latest.set(`${row._source_path}::${row.condition_id}`, row)
  const conditions = [...latest.values()]
  return {
    planned_conditions: conditions.length,
    successful_conditions: conditions.filter((row) => row.ok).length,
    failed_conditions: conditions.filter((row) => !row.ok).length,
    total_attempts: attempts.length,
    cost_usd: Math.round(attempts.reduce((sum, row) => sum + Number(row.cost_usd || 0), 0) * 1_000_000) / 1_000_000,
    input_tokens: attempts.reduce((sum, row) => sum + Number(row.usage?.input_tokens || 0), 0),
    output_tokens: attempts.reduce((sum, row) => sum + Number(row.usage?.output_tokens || 0), 0),
    visible_output_tokens: attempts.reduce((sum, row) => sum + Number(row.usage?.visible_output_tokens || 0), 0),
    reasoning_tokens: attempts.reduce((sum, row) => sum + Number(row.usage?.reasoning_tokens || 0), 0),
  }
}

async function main() {
  const rows = []
  const manifestPath = 'reports/trieval-experiment/deck-manifest.json'
  const variantsPath = 'reports/trieval-experiment/pdf-variants/variant-manifest.json'
  const analysisPath = 'reports/trieval-experiment/final-analysis/analysis.json'
  const explanatoryPath = 'reports/trieval-experiment/final-analysis/explanatory-effects.json'
  const validationPath = 'reports/trieval-experiment/final-report/validation.json'

  const [manifest, variants, analysis, explanatory, validation] = await Promise.all([
    readJson(manifestPath),
    readJson(variantsPath),
    readJson(analysisPath),
    readJson(explanatoryPath),
    readJson(validationPath),
  ])
  const reportSummary = await summarizeRuns(RUNS)
  const currentCommit = (await execFileAsync('git', ['rev-parse', 'HEAD'])).stdout.trim()
  const originalPdfHash = await sha256('output/pdf/trieval-findings.pdf')
  const companionPdfHash = await sha256('output/pdf/trieval-reproducibility-inventory.pdf')

  flatten(rows, 'report_metadata', 'report', 'trieval_reproducibility_inventory', {
    title: 'TriEval Findings: Complete Reproducibility Inventory',
    original_report_pdf: 'output/pdf/trieval-findings.pdf',
    reproducibility_pdf: 'output/pdf/trieval-reproducibility-inventory.pdf',
    original_report_pdf_sha256: originalPdfHash,
    reproducibility_pdf_sha256: companionPdfHash,
    workspace_commit_at_csv_generation: currentCommit,
    schema: 'Long-form entity-attribute-value inventory. Filter by section, record_type, and record_id.',
    evidence_boundary: 'Successful raw provider response text and fully composed call-level prompts were not preserved by the original runs.',
  }, 'output/pdf/trieval-reproducibility-inventory.pdf')
  flatten(rows, 'report_summary', 'summary', 'all_report_specific_runs', reportSummary, 'computed from report-specific results.jsonl files')

  for (const [moduleName, moduleRuns] of MODULES) {
    flatten(rows, 'module_summary', 'module', moduleName, await summarizeRuns(moduleRuns), 'computed from report-specific results.jsonl files')
  }

  const manifestMeta = { ...manifest }
  delete manifestMeta.decks
  flatten(rows, 'data_inputs', 'deck_manifest', 'manifest', manifestMeta, manifestPath)
  for (const deck of manifest.decks) {
    flatten(rows, 'data_inputs', 'deck', deck.id, deck, manifestPath)
  }

  const variantsMeta = { ...variants }
  delete variantsMeta.deck_variants
  flatten(rows, 'document_representations', 'variant_manifest', 'manifest', variantsMeta, variantsPath)
  for (const variant of variants.deck_variants) {
    flatten(rows, 'document_representations', 'representation', `${variant.deck_id}::${variant.id}`, variant, variantsPath)
  }

  for (const [id, judge] of Object.entries(JUDGE_TYPES)) {
    flatten(rows, 'judge_types', 'judge_type', id, judge, 'scripts/run-trieval-provider-pilot.mjs')
  }
  for (const [id, persona] of Object.entries(PERSONA_VARIANTS)) {
    flatten(rows, 'personas', 'persona', id, persona, 'scripts/run-trieval-provider-pilot.mjs')
  }
  for (const rubric of RUBRICS) {
    flatten(rows, 'rubrics', 'rubric', rubric.id, rubric, 'scripts/run-trieval-provider-pilot.mjs')
  }
  for (const [id, prompt] of Object.entries(PROMPT_VARIANTS)) {
    flatten(rows, 'prompt_variants', 'prompt_variant', id, prompt, 'scripts/run-trieval-provider-pilot.mjs')
  }
  flatten(rows, 'prompts', 'prompt', 'main_system_prompt', { text: SYSTEM_PROMPT }, 'scripts/run-trieval-provider-pilot.mjs')
  flatten(rows, 'prompts', 'prompt', 'main_user_prompt_template', { text: USER_PROMPT_TEMPLATE }, 'scripts/run-trieval-provider-pilot.mjs')
  flatten(rows, 'prompts', 'prompt', 'main_response_schema', {
    schema: {
      rubrics: Object.fromEntries(RUBRICS.map((rubric) => [rubric.id, {
        score: 0,
        evidence: 'brief deck evidence',
        rationale: 'brief scoring reason',
      }])),
      overall_score: 0,
      recommendation: 'yes|borderline|no',
      confidence: 0,
    },
  }, 'scripts/run-trieval-provider-pilot.mjs')
  flatten(rows, 'prompts', 'prompt', 'single_rubric_system_prompt', { text: SINGLE_RUBRIC_SYSTEM_PROMPT }, 'scripts/run-trieval-rubric-independence.mjs')
  flatten(rows, 'prompts', 'prompt', 'single_rubric_user_prompt_template', { text: SINGLE_RUBRIC_USER_PROMPT_TEMPLATE }, 'scripts/run-trieval-rubric-independence.mjs')
  for (const [id, text] of Object.entries(MEMORY_PROMPTS)) {
    flatten(rows, 'prompts', 'memory_prompt', id, { text }, 'scripts/run-trieval-memory-experiment.mjs')
  }
  for (const [id, guidance] of Object.entries(REPRESENTATION_GUIDANCE)) {
    flatten(rows, 'prompts', 'representation_guidance', id, guidance, 'scripts/run-trieval-provider-pilot.mjs')
  }
  flatten(rows, 'runtime_parameters', 'execution_controls', 'all_runners', EXECUTION_CONTROLS, 'runner source files')

  for (const [runLabel, relativeDir] of RUNS) {
    const basePath = `reports/trieval-experiment/${relativeDir}`
    const planPath = `${basePath}/plan.json`
    const resultsPath = `${basePath}/results.jsonl`
    const summaryPath = `${basePath}/summary.json`
    const plan = await readJson(planPath)
    const planMeta = { ...plan }
    const planConditions = Array.isArray(planMeta.conditions) ? planMeta.conditions : []
    delete planMeta.conditions
    flatten(rows, 'run_plans', 'run_plan', runLabel, planMeta, planPath)
    planConditions.forEach((condition, index) => flatten(
      rows,
      'planned_conditions',
      'planned_condition',
      `${runLabel}::${condition.id || `condition_${index + 1}`}`,
      condition,
      planPath,
    ))

    const resultRows = await readJsonl(resultsPath)
    const conditionAttempts = new Map()
    resultRows.forEach((result, index) => {
      const conditionId = result.condition_id || `condition_${index + 1}`
      const attempt = (conditionAttempts.get(conditionId) || 0) + 1
      conditionAttempts.set(conditionId, attempt)
      flatten(
        rows,
        'raw_attempts',
        'attempt',
        `${runLabel}::${conditionId}::attempt_${attempt}`,
        result,
        resultsPath,
        result.ok ? 'Normalized successful result; verbatim provider response was not preserved.' : 'Failed attempt or unresolved condition.',
      )
    })
    const summary = await readOptionalJson(summaryPath)
    if (summary) flatten(rows, 'run_summaries', 'run_summary', runLabel, summary, summaryPath)
    flatten(rows, 'artifact_index', 'run_directory', runLabel, { directory: `${basePath}/` }, basePath)
  }

  for (const [key, value] of Object.entries(analysis)) {
    flatten(rows, 'derived_analysis', 'analysis_section', key, value, analysisPath)
  }
  for (const [key, value] of Object.entries(explanatory)) {
    flatten(rows, 'sensitivity_analysis', 'explanatory_section', key, value, explanatoryPath)
  }
  flatten(rows, 'validation', 'validation_report', 'final_report_validation', validation, validationPath)

  LIMITATIONS.forEach((text, index) => flatten(rows, 'limitations', 'limitation', `limitation_${index + 1}`, { text }, 'output/pdf/trieval-reproducibility-inventory.pdf'))
  NEXT_STEPS.forEach((text, index) => flatten(rows, 'next_steps', 'next_step', `next_step_${index + 1}`, { text }, 'output/pdf/trieval-reproducibility-inventory.pdf'))
  OPEN_QUESTIONS.forEach((text, index) => flatten(rows, 'open_questions', 'open_question', `open_question_${index + 1}`, { text }, 'output/pdf/trieval-reproducibility-inventory.pdf'))
  for (const [id, artifactPath] of BUILD_ARTIFACTS) {
    flatten(rows, 'artifact_index', 'build_artifact', id, { path: artifactPath }, artifactPath)
  }

  await fs.mkdir(path.dirname(OUTPUT), { recursive: true })
  await fs.writeFile(OUTPUT, toCsv(rows), 'utf8')
  process.stdout.write(`${JSON.stringify({ output: OUTPUT, rows: rows.length, reportSummary }, null, 2)}\n`)
}

await main()

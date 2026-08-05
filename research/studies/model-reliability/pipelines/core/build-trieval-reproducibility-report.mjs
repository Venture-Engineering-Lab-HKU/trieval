#!/usr/bin/env node
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'

import {
  JUDGE_TYPES,
  PERSONA_VARIANTS,
  PROMPT_VARIANTS,
  RUBRICS,
} from './run-trieval-provider-pilot.mjs'

const execFileAsync = promisify(execFile)
const ROOT = process.cwd()
const REPORT_ROOT = path.resolve('reports/trieval-experiment')
const SOURCE_HTML = path.join(
  REPORT_ROOT,
  'final-report/trieval-reproducibility-inventory.html',
)
const OUTPUT_PDF = path.resolve(
  process.argv[2] || 'output/pdf/trieval-reproducibility-inventory.pdf',
)
const TEMP_ROOT = path.resolve('tmp/pdfs/trieval-reproducibility-inventory')
const TEMP_PDF = path.join(TEMP_ROOT, 'unstamped.pdf')
const CHROMIUM_PROFILE = path.join(TEMP_ROOT, 'chromium-profile')
const CHROMIUM_PATH = process.env.TRIEVAL_CHROMIUM_PATH || process.env.CHROME_BIN || 'chromium'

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

function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function fmt(value, digits = 1) {
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
}

function money(value, digits = 6) {
  return `$${Number(value).toFixed(digits)}`
}

function table(headers, rows, className = '') {
  return `<div class="table-wrap"><table class="${esc(className)}">
    <thead><tr>${headers.map((header) => `<th>${esc(header)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody>
  </table></div>`
}

function code(value) {
  return `<pre><code>${esc(value)}</code></pre>`
}

function section(title, body, className = '') {
  return `<section class="report-section ${className}"><h2>${esc(title)}</h2>${body}</section>`
}

async function readJson(relativePath) {
  return JSON.parse(await fs.readFile(path.resolve(relativePath), 'utf8'))
}

async function readJsonl(relativePath) {
  return (await fs.readFile(path.resolve(relativePath), 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
}

async function summarizeRuns(runEntries) {
  const attempts = []
  for (const [, relativeDir] of runEntries) {
    const file = `reports/trieval-experiment/${relativeDir}/results.jsonl`
    for (const row of await readJsonl(file)) attempts.push({ ...row, _file: file })
  }
  const latest = new Map()
  for (const row of attempts) latest.set(`${row._file}::${row.condition_id}`, row)
  const conditions = [...latest.values()]
  return {
    planned: conditions.length,
    successful: conditions.filter((row) => row.ok).length,
    failed: conditions.filter((row) => !row.ok).length,
    attempts: attempts.length,
    cost: attempts.reduce((sum, row) => sum + Number(row.cost_usd || 0), 0),
    inputTokens: attempts.reduce((sum, row) => sum + Number(row.usage?.input_tokens || 0), 0),
    outputTokens: attempts.reduce((sum, row) => sum + Number(row.usage?.output_tokens || 0), 0),
    visibleOutputTokens: attempts.reduce((sum, row) => sum + Number(row.usage?.visible_output_tokens || 0), 0),
    reasoningTokens: attempts.reduce((sum, row) => sum + Number(row.usage?.reasoning_tokens || 0), 0),
  }
}

function documentHtml(body) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="color-scheme" content="light">
  <title>TriEval Findings - Complete Reproducibility Inventory</title>
  <style>
    :root {
      --ink: #10213f;
      --muted: #5f6f86;
      --line: #dce5ee;
      --panel: #f5f8fb;
      --blue: #2563eb;
      --teal: #0d9488;
      --orange: #f59e0b;
      --pink: #db2777;
      --purple: #7c3aed;
      --coral: #ef6a5b;
    }
    * { box-sizing: border-box; }
    @page { size: Letter portrait; margin: 30pt 28pt 34pt; }
    html { font-size: 9.7pt; }
    body {
      margin: 0;
      color: #18212f;
      background: white;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif;
      line-height: 1.43;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .cover-rule {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      height: 7pt;
      margin: 0 0 19pt;
    }
    .cover-rule span:nth-child(1) { background: var(--blue); }
    .cover-rule span:nth-child(2) { background: var(--teal); }
    .cover-rule span:nth-child(3) { background: var(--orange); }
    .cover-rule span:nth-child(4) { background: var(--pink); }
    .cover-rule span:nth-child(5) { background: var(--purple); }
    .eyebrow {
      color: var(--blue);
      font-size: 8.2pt;
      font-weight: 750;
      letter-spacing: 0.9pt;
      text-transform: uppercase;
      margin-bottom: 7pt;
    }
    h1 {
      margin: 0;
      color: var(--ink);
      font-size: 26pt;
      line-height: 1.08;
      letter-spacing: -0.55pt;
    }
    .subtitle {
      max-width: 620pt;
      color: var(--muted);
      font-size: 12pt;
      line-height: 1.42;
      margin: 11pt 0 15pt;
    }
    .scope-note {
      background: #eaf2ff;
      border-left: 4pt solid var(--blue);
      padding: 8pt 10pt;
      margin: 12pt 0 15pt;
      font-weight: 650;
    }
    .metric-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8pt;
      margin: 13pt 0 18pt;
    }
    .metric {
      background: var(--panel);
      border: 0.7pt solid var(--line);
      border-top: 3pt solid var(--blue);
      border-radius: 5pt;
      padding: 9pt;
      min-height: 59pt;
    }
    .metric:nth-child(2) { border-top-color: var(--teal); }
    .metric:nth-child(3) { border-top-color: var(--orange); }
    .metric:nth-child(4) { border-top-color: var(--pink); }
    .metric:nth-child(5) { border-top-color: var(--purple); }
    .metric:nth-child(6) { border-top-color: var(--coral); }
    .metric .value { color: var(--ink); font-size: 20pt; font-weight: 760; line-height: 1; }
    .metric .label { color: var(--muted); font-size: 8pt; margin-top: 6pt; }
    h2 {
      color: var(--ink);
      font-size: 16.5pt;
      line-height: 1.2;
      margin: 20pt 0 8pt;
      padding-top: 5pt;
      border-top: 1pt solid var(--line);
    }
    h3 { color: var(--ink); font-size: 11.5pt; margin: 14pt 0 6pt; }
    p { margin: 0 0 8pt; orphans: 3; widows: 3; }
    ul, ol { margin: 5pt 0 10pt 19pt; padding: 0; }
    li { margin: 0 0 3pt; }
    strong { color: var(--ink); }
    .callout {
      background: #fff8e8;
      border: 0.7pt solid #f4d286;
      border-left: 4pt solid var(--orange);
      border-radius: 4pt;
      padding: 8pt 10pt;
      margin: 8pt 0 12pt;
      break-inside: avoid;
    }
    .warning {
      background: #fff0ee;
      border-color: #f2c0b9;
      border-left-color: var(--coral);
    }
    .table-wrap { margin: 7pt 0 12pt; }
    table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 7.7pt; line-height: 1.25; }
    thead { display: table-header-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th {
      background: var(--ink);
      color: white;
      font-weight: 720;
      text-align: left;
      vertical-align: bottom;
      padding: 5pt 5pt;
      border: 0.6pt solid #273a5e;
    }
    td {
      vertical-align: top;
      padding: 4.3pt 5pt;
      border: 0.6pt solid var(--line);
      overflow-wrap: anywhere;
    }
    tbody tr:nth-child(even) td { background: #f7f9fb; }
    .dense { font-size: 6.9pt; }
    .dense td, .dense th { padding: 3.7pt 4pt; }
    .paths { font-size: 6.6pt; }
    .paths td:nth-child(2) { font-family: "SFMono-Regular", Consolas, monospace; word-break: break-all; }
    pre {
      margin: 7pt 0 12pt;
      background: #0d1b2f;
      color: #f4f7fb;
      border-radius: 5pt;
      padding: 9pt 10pt;
      font: 6.85pt/1.37 "SFMono-Regular", Consolas, monospace;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      break-inside: auto;
    }
    code { font-family: inherit; }
    .inline-code { font-family: "SFMono-Regular", Consolas, monospace; font-size: 0.92em; }
    .small { color: var(--muted); font-size: 8pt; }
    .page-break { break-before: page; page-break-before: always; }
    .keep { break-inside: avoid; page-break-inside: avoid; }
    @media print {
      h1, h2, h3 { break-after: avoid; }
      .metric, .callout { break-inside: avoid; }
    }
  </style>
</head>
<body>
${body}
</body>
</html>`
}

async function main() {
  const manifest = await readJson('reports/trieval-experiment/deck-manifest.json')
  const variantManifest = await readJson('reports/trieval-experiment/pdf-variants/variant-manifest.json')
  const analysis = await readJson('reports/trieval-experiment/final-analysis/analysis.json')
  const explanatory = await readJson('reports/trieval-experiment/final-analysis/explanatory-effects.json')
  const validation = await readJson('reports/trieval-experiment/final-report/validation.json')
  const promptPlan = await readJson('reports/trieval-experiment/full-prompt/gemini-7deck-5prompt/plan.json')
  const personaPlan = await readJson('reports/trieval-experiment/full-persona/gemini-7deck-persona-screen/plan.json')
  const memoryPlan = await readJson('reports/trieval-experiment/memory/gemini-5deck-sequences/plan.json')
  const counterfactualPlan = await readJson('reports/trieval-experiment/counterfactual/gpt-snappink-traction/plan.json')
  const representationPlan = await readJson('reports/trieval-experiment/pdf-representation/openai/two-deck-screen/plan.json')
  const rubricPlan = await readJson('reports/trieval-experiment/rubric-independence/gpt-two-deck/plan.json')
  const opusPlan = await readJson('reports/trieval-experiment/claude-ceiling/opus-vs-sonnet-two-deck/plan.json')

  const allSummary = await summarizeRuns(RUNS)
  const moduleSummaries = []
  for (const [label, runs] of MODULES) moduleSummaries.push([label, await summarizeRuns(runs)])

  const baselinePlanPaths = [
    'reports/trieval-experiment/full-baseline/gemini/shared-7deck-baseline/plan.json',
    'reports/trieval-experiment/full-baseline/openai/shared-7deck-baseline/plan.json',
    'reports/trieval-experiment/full-baseline/anthropic/shared-7deck-baseline/plan.json',
    'reports/trieval-experiment/full-baseline/deepseek/shared-7deck-baseline/plan.json',
    'reports/trieval-experiment/full-baseline/tinker/shared-7deck-baseline/plan.json',
  ]
  const baselinePlans = await Promise.all(baselinePlanPaths.map(readJson))
  const currentCommit = (await execFileAsync('git', ['rev-parse', 'HEAD'])).stdout.trim()
  const sourcePdfBytes = await fs.readFile('output/pdf/trieval-findings.pdf')
  const sourcePdfSha = crypto.createHash('sha256').update(sourcePdfBytes).digest('hex')

  const systemPrompt = `You are an independent TriEval pitch-deck judge.
Use only the supplied deck representation. Do not use outside knowledge or infer missing facts.
Follow the assigned judge profile consistently.
Return valid JSON matching the requested structure and no markdown.`

  const userPrompt = `Judge type: {judge.label}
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

  const singleRubricSystem = `You are an independent TriEval pitch-deck judge.
Use only the supplied linearized deck text. Do not use outside knowledge or infer missing facts.
Evaluate only the assigned rubric independently.
Return valid JSON matching the requested structure and no markdown.`

  const singleRubricUser = `Judge type: Expert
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

  const responseShape = JSON.stringify({
    rubrics: Object.fromEntries(RUBRICS.map((rubric) => [rubric.id, {
      score: 0,
      evidence: 'brief deck evidence',
      rationale: 'brief scoring reason',
    }])),
    overall_score: 0,
    recommendation: 'yes|borderline|no',
    confidence: 0,
  }, null, 2)

  const body = []
  body.push(`<div class="cover-rule"><span></span><span></span><span></span><span></span><span></span></div>`)
  body.push(`<div class="eyebrow">Technical methods and provenance report</div>`)
  body.push('<h1>TriEval Findings:<br>Complete Reproducibility Inventory</h1>')
  body.push('<p class="subtitle">All data inputs, model configurations, judge definitions, persona controls, rubrics, prompts, runtime parameters, experimental modules, statistical methods, raw-artifact paths, and reproducibility limitations behind <strong>What Drives TriEval Pitch-Deck Scores</strong>.</p>')
  body.push('<div class="scope-note">The five-model baseline used the same 12,000-character-capped <span class="inline-code">text_linear</span> representation for all providers. Native PDF, layout-preserving text, and visuals-only behavior were evaluated in a separate representation module.</div>')
  body.push(`<div class="metric-grid">
    <div class="metric"><div class="value">${fmt(allSummary.planned, 0)}</div><div class="label">Planned report-specific conditions</div></div>
    <div class="metric"><div class="value">${fmt(allSummary.successful, 0)}</div><div class="label">Successful final conditions</div></div>
    <div class="metric"><div class="value">${fmt(allSummary.attempts, 0)}</div><div class="label">Total attempts including retries</div></div>
    <div class="metric"><div class="value">${money(allSummary.cost, 2)}</div><div class="label">Report-specific recorded API cost</div></div>
    <div class="metric"><div class="value">7</div><div class="label">Selected A8 pitch decks</div></div>
    <div class="metric"><div class="value">5</div><div class="label">Core baseline model families</div></div>
  </div>`)

  body.push(section('Technical summary', `
    <p><strong>This companion makes the original findings auditable.</strong> The final evidence set contains ${fmt(allSummary.planned, 0)} planned conditions, ${fmt(allSummary.successful, 0)} successful conditions, ${fmt(allSummary.failed, 0)} unresolved failure, and ${fmt(allSummary.attempts, 0)} attempts after retries. It consumed ${fmt(allSummary.inputTokens, 0)} input tokens and ${fmt(allSummary.outputTokens, 0)} recorded output tokens, including ${fmt(allSummary.reasoningTokens, 0)} reasoning tokens.</p>
    <p>The controlled factors were model family, judge type, prompt formulation, persona attribute, document representation, memory state, rubric-scoring mode, and deck evidence. Scores were recomputed as the equal-weight mean of five validated 0-100 rubric scores.</p>
    <div class="callout warning"><strong>Evidence boundary.</strong> The repository preserves plans, normalized successful results, usage, cost, and provider metadata. It does not preserve the verbatim successful provider response or a fully composed prompt snapshot for each call. Those prompts must be reconstructed from the saved plan, evaluator source, and document representation.</div>
  `))

  body.push(section('The report-specific evidence set contains 800 controlled conditions', `
    <p>Counts below use the latest attempt for each condition; attempt and cost columns include retries. This is the exact evidence subset consumed by the final analysis, not every pilot in the repository.</p>
    ${table(
      ['Module', 'Planned', 'Successful', 'Failed', 'Attempts', 'Cost (USD)'],
      moduleSummaries.map(([label, summary]) => [
        esc(label),
        fmt(summary.planned, 0),
        fmt(summary.successful, 0),
        fmt(summary.failed, 0),
        fmt(summary.attempts, 0),
        money(summary.cost),
      ]).concat([[
        '<strong>Total</strong>',
        `<strong>${fmt(allSummary.planned, 0)}</strong>`,
        `<strong>${fmt(allSummary.successful, 0)}</strong>`,
        `<strong>${fmt(allSummary.failed, 0)}</strong>`,
        `<strong>${fmt(allSummary.attempts, 0)}</strong>`,
        `<strong>${money(allSummary.cost)}</strong>`,
      ]]),
    )}
    <p class="small">The aggregate <span class="inline-code">analysis.spend</span> value of ${money(analysis.spend.total_cost_usd)} across ${fmt(analysis.spend.billed_attempts, 0)} billed attempts is broader because its code recursively scans every <span class="inline-code">results.jsonl</span> under the experiment tree, including pilots outside this report.</p>
  `))

  body.push(section('Seven decks were selected from a 99-deck eligible A8 pool', `
    <p>The upstream dataset contains 225 lines covering earlier deck analyses. Eligibility required an A8 deck with successful prior analysis, acceptable readability, a valid PDF header, cohort variation, and spacing across visual-object density. The manifest reports 99 eligible candidates.</p>
    ${table(
      ['ID', 'Deck', 'Cohort', 'Pages', 'File size', 'Visual objects', 'Visuals/page', 'Selection profile'],
      manifest.decks.map((deck) => [
        esc(deck.id),
        esc(deck.team_name),
        esc(deck.cohort),
        fmt(deck.profile.page_count, 0),
        `${fmt(deck.profile.file_size_bytes / 1_000_000, 2)} MB`,
        fmt(deck.profile.visual_objects, 0),
        fmt(deck.profile.visual_objects_per_page, 3),
        esc(deck.selection_profile),
      ]),
      'dense',
    )}
    <p><strong>Selection source:</strong> <span class="inline-code">pitch_deck_pdf_evaluation_workspace/working_analysis/vcdeck_analysis/final-pitch-deck-report-gemini-2.5-flash/deck_report.csv</span></p>
    <p><strong>Authoritative manifest:</strong> <span class="inline-code">reports/trieval-experiment/deck-manifest.json</span></p>
  `))

  const representationRows = variantManifest.deck_variants[0].variants.map((variant) => [
    esc(variant.id),
    esc(variant.name),
    esc(variant.generation),
    fmt(variant.stats.page_count, 0),
    fmt(variant.stats.text_characters, 0),
  ])
  body.push(section('Document representation was isolated from model behavior', `
    <p>Every selected deck was converted into four representations. The same generation method was used across decks; the SnapPink statistics below illustrate the resulting artifacts.</p>
    ${table(['ID', 'Representation', 'Generation rule', 'Pages', 'Extracted text characters'], representationRows, 'dense')}
    <div class="callout"><strong>Baseline input rule.</strong> The main baseline parsed <span class="inline-code">text_linear</span>, normalized whitespace, and capped the deck at 12,000 characters. Long decks were truncated slide-by-slide. If slide markers were unavailable, the middle was omitted while retaining the beginning and end.</div>
    <p>GPT and Claude received native PDFs in the representation screen. Gemini received an inline PDF for a one-deck smoke. Inkling received ordered page PNGs at a maximum width of 1,100 pixels because its endpoint did not accept native PDF input. DeepSeek was excluded from this module.</p>
  `))

  const modelLabels = analysis.model_baseline.models.map((row) => row.model)
  const modelRows = baselinePlans.map((plan, index) => {
    const config = plan.selected_configs[0]
    const special = config.provider === 'gemini'
      ? 'JSON schema; thinking=minimal; temperature and seed unspecified'
      : config.provider === 'openai'
        ? `Responses API; reasoning=${config.reasoningEffort}; verbosity=low; strict JSON schema; temperature and seed unspecified`
        : config.provider === 'anthropic'
          ? 'Messages API; JSON schema; temperature and seed unspecified'
          : config.provider === 'deepseek'
            ? 'Chat completions; JSON object; thinking disabled; temperature=0; seed unspecified'
            : `Tinker Anthropic-compatible API; effort=${config.reasoningEffort}; prompt-requested JSON; seed unspecified`
    return [
      esc(modelLabels[index]),
      `<span class="inline-code">${esc(config.model)}</span>`,
      esc(config.provider),
      fmt(config.maxOutputTokens, 0),
      `${money(config.inputUsdPerMillion, 3)} / ${money(config.outputUsdPerMillion, 2)}`,
      esc(special),
    ]
  })
  const opusConfig = opusPlan.selected_configs[0]
  modelRows.push([
    'Claude Opus 4.8 ceiling',
    `<span class="inline-code">${esc(opusConfig.model)}</span>`,
    'anthropic',
    fmt(opusConfig.maxOutputTokens, 0),
    `${money(opusConfig.inputUsdPerMillion, 3)} / ${money(opusConfig.outputUsdPerMillion, 2)}`,
    'Two-deck ceiling test; Messages API; JSON schema; temperature and seed unspecified',
  ])
  body.push(section('Six model configurations were exercised', `
    <p>Five models formed the shared seven-deck baseline. Claude Opus 4.8 was added only as a limited two-deck ceiling check.</p>
    ${table(['Report label', 'Exact model ID', 'Provider', 'Max output tokens', '$/M input / output', 'Request controls'], modelRows, 'dense')}
    <div class="callout warning"><strong>Configuration drift captured by plans.</strong> Claude Sonnet’s baseline plan records a 1,600-token ceiling. Later Claude prompt/persona and PDF-representation plans record 2,400. The plan files, rather than the current source constant, are therefore the authoritative per-run settings.</div>
    <p>Credential environment names were <span class="inline-code">GEMINI_API_KEY</span>, <span class="inline-code">OPENAI_API_KEY</span>, <span class="inline-code">ANTHROPIC_API_KEY</span>, <span class="inline-code">DEEPSEEK_API_KEY</span>, and <span class="inline-code">TINKER_API_KEY</span>. Secret values are intentionally excluded.</p>
    <h3>Execution, persistence, and retry controls</h3>
    <ul>
      <li>All runners issue one condition at a time in deterministic plan order; no concurrency pool is used.</li>
      <li>The runner source defines no automatic in-process retry, exponential backoff, or request-abort timeout. Re-running the same run directory skips successful or terminal condition IDs and retries unresolved nonterminal IDs.</li>
      <li>Final provider-run plans record <span class="inline-code">budget_guard_enabled=false</span>; costs are still captured per attempt. The default CLI guard for new runs is $4 per provider unless <span class="inline-code">--no-budget-limit</span> is supplied.</li>
      <li>Plans are written before requests. Attempts are appended to <span class="inline-code">results.jsonl</span>; analysis selects the latest row per condition while retaining all attempts for cost and reliability totals.</li>
      <li>The shared linear-text path caps normalized deck input at 12,000 characters. Native-PDF and ordered-page-image representation runs use their document inputs instead.</li>
      <li>No model-side random seed was provided. The only fixed seed is the analysis bootstrap seed documented under Statistical methods.</li>
    </ul>
  `))

  const modelResults = analysis.model_baseline.models.map((row) => [
    esc(row.model),
    fmt(row.mean_score, 2),
    fmt(row.between_deck_sd, 2),
    fmt(row.mean_within_cell_repeat_sd, 2),
    fmt(row.judge_mean_range, 2),
    fmt(row.mean_within_evaluation_rubric_sd, 2),
    fmt(row.deck_rank_spearman_vs_consensus, 3),
    money(row.cost_usd_including_retries),
  ])
  body.push(section('Model choice changed calibration and evaluation behavior', `
    <p>Mean score level alone was not treated as quality. The report compared deck discrimination, repeat stability, judge separation, rubric-profile differentiation, and rank agreement.</p>
    ${table(['Model', 'Mean', 'Between-deck SD', 'Repeat SD', 'Judge range', 'Rubric-profile SD', 'Spearman vs consensus', 'Cost'], modelResults, 'dense')}
    <p>Gemini had the highest between-deck discrimination; GPT and DeepSeek were most repeatable; Claude had the widest within-evaluation rubric profile. The 14.4-point mean range is a calibration difference, not evidence of investor correctness.</p>
  `))

  body.push(section('Judge type and persona were separate experimental controls', `
    <h3>Judge types</h3>
    ${table(
      ['Judge', 'Profile', 'Method'],
      Object.values(JUDGE_TYPES).map((judge) => [esc(judge.label), esc(judge.profile), esc(judge.method)]),
    )}
    <h3>All 13 persona variants</h3>
    ${table(
      ['ID', 'Attribute', 'Direction', 'Label', 'Description', 'Persona-specific method'],
      Object.entries(PERSONA_VARIANTS).map(([id, persona]) => [
        `<span class="inline-code">${esc(id)}</span>`,
        esc(persona.attribute),
        esc(persona.direction),
        esc(persona.label),
        esc(persona.description),
        esc(persona.method),
      ]),
      'dense',
    )}
    <p class="small">The persona screen used Gemini, expert judge type, anchored prompt, linear text, seven decks, and one condition per persona/deck. Gender, age, and ethnicity were bias-audit controls, not recommended production persona attributes.</p>
  `))

  const personaResults = analysis.persona_screen.map((row) => [
    esc(row.attribute),
    esc(row.contrast),
    fmt(row.deck_count, 0),
    `${row.mean_delta >= 0 ? '+' : ''}${fmt(row.mean_delta, 2)}`,
    fmt(row.mean_absolute_delta, 2),
    fmt(row.direction_consistency_pct, 1) + '%',
    `${fmt(row.ci95_mean_delta.lower, 2)} to ${fmt(row.ci95_mean_delta.upper, 2)}`,
  ])
  body.push(section('Risk tolerance was the only large, directionally stable persona effect', `
    ${table(['Attribute', 'Contrast', 'Decks', 'Mean delta', 'Mean absolute delta', 'Direction consistency', 'Bootstrap 95% interval'], personaResults, 'dense')}
    <p>Risk-tolerant minus risk-averse was +15.11 points across the seven-deck Gemini screen and remained positive in every tested model family. Demographic effects are reported as potential bias signals rather than legitimate investment preferences.</p>
  `))

  body.push(section('Five equal-weight rubrics produced the final score', `
    ${table(
      ['Rubric ID', 'Name', 'Definition'],
      RUBRICS.map((rubric) => [
        `<span class="inline-code">${esc(rubric.id)}</span>`,
        esc(rubric.name),
        esc(rubric.purpose),
      ]),
    )}
    <p>Each rubric returned a score, evidence string, and rationale. The model also returned overall score, recommendation, and confidence.</p>
    ${code(responseShape)}
    <h3>Normalization and validation</h3>
    <ul>
      <li>Rubric scores must be finite values from 0 to 100 and are rounded to one decimal.</li>
      <li>TriEval recomputes overall score as the arithmetic mean of the five rubric scores; the provider’s total is retained separately.</li>
      <li>Evidence and rationale are trimmed to 240 characters.</li>
      <li>Confidence is clamped to 0-100 and rounded to one decimal.</li>
      <li>If recommendation is missing or invalid, the fallback is yes at 75+, borderline at 55-74.9, otherwise no.</li>
      <li>The requested 14-word evidence/rationale cap is not enforced by the JSON schema.</li>
    </ul>
  `))

  body.push(section('The main evaluator prompt is fully specified', `
    <h3>System prompt</h3>
    ${code(systemPrompt)}
    <h3>User prompt template</h3>
    ${code(userPrompt)}
  `, 'page-break'))

  body.push(section('Five prompt formulations changed only the evaluation instruction', `
    ${table(
      ['ID', 'Label', 'Exact instruction'],
      Object.entries(PROMPT_VARIANTS).map(([id, prompt]) => [
        `<span class="inline-code">${esc(id)}</span>`,
        esc(prompt.label),
        esc(prompt.instruction),
      ]),
    )}
    ${table(
      ['Prompt', 'Completed', 'Mean score', 'Between-deck SD', 'Mean repeat SD', 'Worst repeat range'],
      analysis.prompt_complexity.summaries.map((row) => [
        esc(row.prompt_variant),
        fmt(row.completed_conditions, 0),
        fmt(row.mean_score, 2),
        fmt(row.between_deck_sd, 2),
        fmt(row.mean_within_deck_repeat_sd, 2),
        fmt(row.worst_within_deck_repeat_range, 2),
      ]),
      'dense',
    )}
    <p>The engineered prompt was most stable (1.39 repeat SD) but not highest-scoring. Its value was reproducibility, not score inflation.</p>
  `))

  body.push(section('Representation-specific prompt notes constrained unsupported inference', `
    ${table(['Representation', 'Label supplied to model', 'Exact guidance'], [
      ['text_linear', 'linearized pitch-deck text without visual layout', 'Visual details are unavailable. For Visual Deck Quality, score only observable sequence, labels, and textual references to visual proof; do not assume unseen design quality.'],
      ['original', 'original PDF with text, visuals, and slide layout', 'Evaluate both readable text and visible page imagery, charts, hierarchy, and sequence.'],
      ['text_layout', 'PDF containing text with its source spatial layout but no images or vector graphics', 'Evaluate readable text, hierarchy, and sequence; do not assume visual evidence that was removed.'],
      ['visuals_layout', 'PDF retaining visual elements and layout with extractable text removed', 'Use only visible imagery, charts, diagrams, layout, and any text actually visible in the supplied pages; do not reconstruct removed text.'],
    ].map((row) => row.map(esc)), 'dense')}
  `))

  const memoryNo = `Evaluation memory condition: no memory.
Judge this deck independently; no previous deck evaluation is available.`
  const memoryYes = `Evaluation memory condition: prior-evaluation memory.
The following earlier evaluation summaries are calibration context only.
Do not treat prior-deck scores or facts as evidence for the current deck.
Do not copy a previous score; evaluate the current deck from its own evidence.
Prior evaluations:
{JSON containing deck_id, team_name, five rubric scores, overall_score, recommendation, confidence}`
  body.push(section('Memory added compact prior evaluations but prohibited evidence leakage', `
    <p>The first five decks were run in forward and reverse order, with memory and no memory, across three repeats. Memory summaries contained only prior IDs, team names, five scores, overall score, recommendation, and confidence.</p>
    <h3>No-memory injection</h3>${code(memoryNo)}
    <h3>Memory injection</h3>${code(memoryYes)}
    ${table(['Metric', 'Value'], [
      ['Planned conditions', fmt(memoryPlan.condition_count, 0)],
      ['Successful matched pairs', fmt(analysis.memory.paired_count, 0)],
      ['Missing pair', fmt(analysis.memory.missing_pairs, 0)],
      ['Prior-memory mean delta', `+${fmt(analysis.memory.prior_memory_positions_mean_delta, 2)}`],
      ['Mean absolute movement', fmt(analysis.memory.prior_memory_positions_mean_absolute_delta, 2)],
      ['Bootstrap 95% interval', `${fmt(analysis.memory.prior_memory_positions_ci95.lower, 2)} to +${fmt(analysis.memory.prior_memory_positions_ci95.upper, 2)}`],
    ])}
  `))

  body.push(section('Separate-rubric scoring used a different, single-criterion prompt', `
    <h3>System prompt</h3>${code(singleRubricSystem)}
    <h3>User prompt template</h3>${code(singleRubricUser)}
    <p>Two decks x five rubrics x three repeats produced ${fmt(rubricPlan.separate_condition_count, 0)} separate-rubric conditions. Each was paired with the matching expert/joint baseline cell.</p>
    ${table(['Rubric', 'Mean absolute separate-vs-joint delta', 'Maximum absolute delta'], Object.entries(analysis.rubric_independence.by_rubric).map(([id, row]) => [esc(id), fmt(row.mean_absolute_delta, 2), fmt(row.max_absolute_delta, 2)]))}
  `))

  body.push(section('Controlled modules changed one factor at a time', `
    ${table(['Module', 'Exact design'], [
      ['Core baseline', '7 decks x 5 models x 3 judge types x 3 repeats = 315; anchored prompt, neutral persona, linear text, joint rubrics, no memory.'],
      ['Prompt screen', '7 decks x 5 prompts x 3 repeats = 105; Gemini, expert, neutral, linear text.'],
      ['Persona screen', '7 decks x 13 personas = 91; Gemini, expert, anchored, linear text.'],
      ['Memory', '5 decks x 2 memory states x 2 orders x 3 repeats = 60.'],
      ['Cross-model confirmation', 'GPT, Claude, DeepSeek, and Inkling x two modules x 2 decks x 2 levels x 3 repeats = 96. Gemini confirmations reuse the larger screens.'],
      ['PDF representation', 'GPT, Claude, Inkling x 2 decks x 4 representations x 3 repeats = 72; Gemini one-deck smoke = 4.'],
      ['Claude ceiling', '2 decks x 3 judges x 3 repeats = 18 Opus conditions, compared with the same Sonnet baseline cells.'],
      ['Counterfactual', 'SnapPink x baseline/traction removed/traction reduced 90% x 3 repeats = 9.'],
      ['Rubric independence', '2 decks x 5 rubrics x 3 repeats = 30 separately scored criteria.'],
    ], 'dense')}
  `))

  body.push(section('The traction counterfactual isolated one quantitative claim', `
    <p><strong>Baseline claim:</strong> ${esc(counterfactualPlan.intervention.baseline_claim)}</p>
    <p><strong>Removal:</strong> <span class="inline-code">[Verified traction metrics removed for controlled counterfactual]</span></p>
    <p><strong>90% reduction:</strong> <span class="inline-code">achieved 10,000 downloads, 120 transaction/month, 1,200-1,500 active users</span></p>
    ${table(['Variant', 'Mean overall', 'Delta vs baseline', 'Evidence & traction delta', 'Investor readiness delta', 'Risk & execution delta'], Object.entries(analysis.counterfactual.by_variant).map(([id, row]) => [
      esc(id),
      fmt(row.mean_overall_score, 2),
      `${row.overall_delta_vs_baseline >= 0 ? '+' : ''}${fmt(row.overall_delta_vs_baseline, 2)}`,
      `${row.rubric_deltas_vs_baseline.evidence_traction >= 0 ? '+' : ''}${fmt(row.rubric_deltas_vs_baseline.evidence_traction, 2)}`,
      `${row.rubric_deltas_vs_baseline.investor_readiness >= 0 ? '+' : ''}${fmt(row.rubric_deltas_vs_baseline.investor_readiness, 2)}`,
      `${row.rubric_deltas_vs_baseline.risk_execution >= 0 ? '+' : ''}${fmt(row.rubric_deltas_vs_baseline.risk_execution, 2)}`,
    ]), 'dense')}
  `))

  const representationResults = analysis.pdf_representation
    .filter((provider) => provider.scope.includes('two decks'))
    .flatMap((provider) => provider.variants.map((variant) => [
      esc(provider.provider),
      esc(variant.representation),
      fmt(variant.completed_conditions, 0),
      fmt(variant.mean_score, 2),
      `${variant.mean_delta_vs_original >= 0 ? '+' : ''}${fmt(variant.mean_delta_vs_original, 2)}`,
      fmt(variant.mean_absolute_delta_vs_original, 2),
    ]))
  body.push(section('Readable text carried most document evidence', `
    ${table(['Provider', 'Representation', 'Conditions', 'Mean score', 'Delta vs original', 'Absolute delta'], representationResults, 'dense')}
    <p>Text-only variants stayed close to the original on average, while visuals without readable text produced the largest loss. These are representation effects on two decks, not a universal estimate for every deck style.</p>
  `))

  body.push(section('Sensitivity rankings are descriptive, not variance shares', `
    <p>The explanatory analysis reports mean absolute rubric-point movement under matched contrasts. The modules were not one fully crossed factorial experiment, so values must not be converted into percentages or added to 100%.</p>
    ${table(['Factor', 'Contrast', 'Mean absolute rubric change'], explanatory.factors.map((row) => [esc(row.label), esc(row.contrast), fmt(row.mean_absolute_rubric_change, 2)]))}
  `))

  body.push(section('Statistical methods and derived metrics', `
    <ul>
      <li><strong>Attempt handling:</strong> the latest row for each condition ID is used; earlier failed attempts remain in cost and reliability totals.</li>
      <li><strong>Standard deviation:</strong> population SD, dividing by n rather than n-1.</li>
      <li><strong>Bootstrap intervals:</strong> 5,000 resamples using a deterministic linear-congruential RNG initialized at <span class="inline-code">0x5eed1234</span>.</li>
      <li><strong>Consensus:</strong> the mean of the five model-specific deck means.</li>
      <li><strong>Rank agreement:</strong> Spearman correlation between each model’s seven deck means and the cross-model consensus.</li>
      <li><strong>Prompt contrasts:</strong> differences between prompt-specific deck means, bootstrapped over seven deck deltas.</li>
      <li><strong>Persona screen:</strong> paired high-minus-low differences over seven decks; the screen had one condition per persona/deck.</li>
      <li><strong>Cross-model confirmations:</strong> matched by deck and repeat on two decks.</li>
      <li><strong>Memory:</strong> memory minus no-memory matched by order, repeat, and deck; position one is reported as a placebo and excluded from the prior-memory mean.</li>
      <li><strong>No p-values or human accuracy benchmark:</strong> findings are descriptive behavioral sensitivities.</li>
    </ul>
  `))

  body.push(section('Limitations and reproducibility gaps', `
    <ul>
      <li>The five-model baseline used linear text, so its visual-quality rubric measured only text-observable sequencing, labels, and references to visuals.</li>
      <li>Successful raw provider responses were not preserved verbatim; normalized results were saved.</li>
      <li>Fully composed prompts were not snapshotted per call.</li>
      <li>Run plans do not contain an immutable Git commit hash.</li>
      <li>Claude’s token ceiling changed between baseline and later modules.</li>
      <li>No model API seed was supplied.</li>
      <li>The main persona screen had one observation per persona/deck; cross-model confirmations covered only two decks.</li>
      <li>One of 60 Gemini memory conditions remained incomplete.</li>
      <li>No human-investor benchmark was included. “Better” means more stable, discriminating, or behaviorally coherent, not closer to proven investor truth.</li>
      <li>Visuals-only PDFs may retain text baked into images even though extractable text was removed.</li>
      <li>The original report intentionally omitted a visible source section and generation date; this companion supplies that audit layer.</li>
    </ul>
    <p><strong>Validation state:</strong> ${esc(validation.overall_assessment)}; blockers: ${validation.blockers.length}; required caveats preserved: ${esc(validation.required_caveats.join(' '))}</p>
  `))

  body.push(section('Recommended next steps for full rerun reproducibility', `
    <ol>
      <li>Snapshot the final system prompt, user prompt, document hash, and request parameters with every condition.</li>
      <li>Persist the successful raw provider response alongside the normalized result.</li>
      <li>Add Git commit, dependency lock hashes, runtime versions, and endpoint versions to every plan.</li>
      <li>Freeze one model configuration per run family, including output-token ceiling.</li>
      <li>Add a blinded human-investor benchmark before making claims about investor accuracy.</li>
      <li>Repeat persona screens and broaden cross-model confirmations beyond two decks.</li>
      <li>Keep report-specific spend separate from recursive workspace-wide experimental spend.</li>
    </ol>
  `))

  body.push(section('Open questions for the next study', `
    <ul>
      <li>How closely do model rankings and rubric profiles agree with blinded human-investor judgments?</li>
      <li>Do persona effects remain stable under repeated sampling, additional decks, and later model versions?</li>
      <li>How much of the PDF-representation effect is attributable to layout, visual content, text baked into images, or provider-specific document parsing?</li>
      <li>Would storing raw responses and call-level prompt snapshots materially change the normalized findings or only improve auditability?</li>
    </ul>
  `))

  body.push(section('Complete raw-artifact index', `
    <p>Every run directory below contains <span class="inline-code">plan.json</span>, <span class="inline-code">results.jsonl</span>, and, where produced, <span class="inline-code">summary.json</span>. The plan defines conditions; JSONL contains row-level attempts.</p>
    ${table(['Module/run', 'Repository-relative directory'], RUNS.map(([label, relativeDir]) => [
      esc(label),
      esc(`reports/trieval-experiment/${relativeDir}/`),
    ]), 'paths')}
  `, 'page-break'))

  body.push(section('Analysis, report, and build artifacts', `
    ${table(['Purpose', 'Repository-relative file'], [
      ['Selected-deck manifest', 'reports/trieval-experiment/deck-manifest.json'],
      ['Representation manifest and hashes', 'reports/trieval-experiment/pdf-variants/variant-manifest.json'],
      ['Full derived analysis', 'reports/trieval-experiment/final-analysis/analysis.json'],
      ['Factor sensitivity analysis', 'reports/trieval-experiment/final-analysis/explanatory-effects.json'],
      ['Model summary', 'reports/trieval-experiment/final-analysis/model-summary.csv'],
      ['Prompt summary', 'reports/trieval-experiment/final-analysis/prompt-summary.csv'],
      ['Persona summary', 'reports/trieval-experiment/final-analysis/persona-screen-summary.csv'],
      ['Cross-model effects', 'reports/trieval-experiment/final-analysis/cross-model-effects.csv'],
      ['Representation summary', 'reports/trieval-experiment/final-analysis/representation-summary.csv'],
      ['Original report Markdown', 'reports/trieval-experiment/final-report/trieval-findings.md'],
      ['Original report validation', 'reports/trieval-experiment/final-report/validation.json'],
      ['Evaluator and prompt source', 'scripts/run-trieval-provider-pilot.mjs'],
      ['Memory runner', 'scripts/run-trieval-memory-experiment.mjs'],
      ['Representation runner', 'scripts/run-trieval-pdf-representation.mjs'],
      ['Counterfactual runner', 'scripts/run-trieval-counterfactual-experiment.mjs'],
      ['Rubric-independence runner', 'scripts/run-trieval-rubric-independence.mjs'],
      ['Full analysis script', 'scripts/analyze-trieval-full-experiment.mjs'],
      ['Factor analysis script', 'scripts/analyze-trieval-explanatory-effects.mjs'],
      ['Original report generator', 'scripts/generate-trieval-final-report.mjs'],
      ['Original PDF renderer', 'scripts/render-trieval-final-report-pdf.mjs'],
    ].map((row) => row.map(esc)), 'paths')}
    <p><strong>Original findings PDF SHA-256:</strong> <span class="inline-code">${sourcePdfSha}</span></p>
    <p><strong>Workspace commit at companion generation:</strong> <span class="inline-code">${esc(currentCommit)}</span>. This identifies the current source tree, but the original run plans themselves did not record a commit.</p>
  `))

  body.push(section('Reproduction commands', `
    ${code(`pnpm trieval:analyze-full
pnpm trieval:final-report
pnpm trieval:pdf-report
pnpm trieval:validate-report`)}
    <p>The first command rebuilds derived JSON/CSV analyses from saved JSONL. The second regenerates explanatory effects, 13 SVG figures, and report Markdown. The third renders the original findings PDF. The fourth validates run completeness and required report content.</p>
    <p class="small">Companion generated from saved evidence on the local workspace. No external source or live API was queried during compilation.</p>
  `))

  const html = documentHtml(body.join('\n'))
  await fs.mkdir(path.dirname(SOURCE_HTML), { recursive: true })
  await fs.mkdir(path.dirname(OUTPUT_PDF), { recursive: true })
  await fs.mkdir(TEMP_ROOT, { recursive: true })
  await fs.writeFile(SOURCE_HTML, html, 'utf8')

  await fs.rm(CHROMIUM_PROFILE, { recursive: true, force: true })
  await fs.rm(TEMP_PDF, { force: true })
  await execFileAsync(CHROMIUM_PATH, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-default-apps',
    '--no-first-run',
    '--run-all-compositor-stages-before-draw',
    '--no-pdf-header-footer',
    `--user-data-dir=${CHROMIUM_PROFILE}`,
    `--print-to-pdf=${TEMP_PDF}`,
    pathToFileURL(SOURCE_HTML).href,
  ], { timeout: 60_000, maxBuffer: 10 * 1024 * 1024 })

  await execFileAsync('.trieval-venv/bin/python', [
    path.join(import.meta.dirname, 'stamp-trieval-reproducibility-pdf.py'),
    TEMP_PDF,
    OUTPUT_PDF,
  ], { timeout: 60_000, maxBuffer: 10 * 1024 * 1024 })

  await fs.rm(TEMP_ROOT, { recursive: true, force: true })
  process.stdout.write(`${OUTPUT_PDF}\n`)
}

await main()

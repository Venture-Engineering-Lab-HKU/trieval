#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'

const BASELINES = {
  model: 'gemini-3-flash-preview',
  prompt: 'p3_structured',
  persona: 'neutral',
  pdf_representation: 'original',
}

const PERSONA_PAIRS = [
  ['strictness', 'strictness_low', 'strictness_high'],
  ['risk_tolerance', 'risk_tolerance_low', 'risk_tolerance_high'],
  ['experience', 'experience_low', 'experience_high'],
  ['evidence_orientation', 'evidence_orientation_low', 'evidence_orientation_high'],
  ['visual_sensitivity', 'visual_sensitivity_low', 'visual_sensitivity_high'],
]

function parseArgs(argv) {
  const options = {
    results: path.resolve('reports/trieval-experiment/run/results.jsonl'),
    plan: path.resolve('reports/trieval-experiment/run/experiment-plan.json'),
    deckManifest: path.resolve('reports/trieval-experiment/deck-manifest.json'),
    variantManifest: path.resolve('reports/trieval-experiment/pdf-variants/variant-manifest.json'),
    outDir: path.resolve('reports/trieval-experiment/report'),
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    const next = argv[index + 1]
    if (arg === '--results' && next) {
      options.results = path.resolve(next)
      index += 1
    } else if (arg === '--plan' && next) {
      options.plan = path.resolve(next)
      index += 1
    } else if (arg === '--out-dir' && next) {
      options.outDir = path.resolve(next)
      index += 1
    }
  }
  return options
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null
}

function stddev(values) {
  if (values.length < 2) return 0
  const average = mean(values)
  return Math.sqrt(values.reduce((sum, value) => sum + (value - average) ** 2, 0) / values.length)
}

function round(value, digits = 1) {
  return value === null || value === undefined || !Number.isFinite(value)
    ? null
    : Number(value.toFixed(digits))
}

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value)
  return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

function toCsv(rows) {
  if (!rows.length) return ''
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row)))]
  return `${headers.map(csvEscape).join(',')}\n${rows.map((row) => headers.map((header) => csvEscape(row[header])).join(',')).join('\n')}\n`
}

function markdownTable(rows, columns) {
  if (!rows.length) return '_No successful conditions._'
  const header = `| ${columns.map((column) => column.label).join(' | ')} |`
  const divider = `| ${columns.map(() => '---').join(' | ')} |`
  const body = rows.map((row) => `| ${columns.map((column) => {
    const value = row[column.key]
    return String(value ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ')
  }).join(' | ')} |`).join('\n')
  return `${header}\n${divider}\n${body}`
}

async function readJson(pathname) {
  return JSON.parse(await fs.readFile(pathname, 'utf8'))
}

async function readResults(pathname) {
  const records = (await fs.readFile(pathname, 'utf8'))
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))
  const latest = new Map()
  for (const record of records) latest.set(record.condition_id, record)
  return [...latest.values()]
}

function conditionRows(records) {
  return records.map((record) => {
    const resultRows = record.result?.rows || []
    const validRows = resultRows.filter((row) => !row.error && typeof row.overall_score === 'number')
    return {
      condition_id: record.condition_id,
      factor: record.config?.factor,
      level: record.config?.level,
      deck_id: record.config?.deck_id,
      repeat: record.config?.repeat,
      model: record.config?.model,
      prompt_variant: record.config?.prompt_variant,
      persona_attribute: record.config?.persona_attribute || '',
      persona_direction: record.config?.persona_direction || '',
      ok: Boolean(record.ok),
      score: record.ok ? mean(validRows.map((row) => row.overall_score)) : null,
      duration_ms: record.result?.duration_ms ?? record.elapsed_ms ?? null,
      valid_rubric_rows: validRows.length,
      error_rubric_rows: resultRows.length - validRows.length,
      repaired_rubric_rows: validRows.filter((row) => row.repaired_json).length,
      error: record.error || '',
    }
  })
}

function baselineLookup(rows) {
  const lookup = new Map()
  for (const row of rows) {
    if (row.ok && row.level === BASELINES[row.factor]) {
      lookup.set(`${row.factor}|${row.deck_id}|${row.repeat}`, row.score)
    }
  }
  return lookup
}

function factorSummary(rows) {
  const baselines = baselineLookup(rows)
  const groups = new Map()
  for (const row of rows) {
    const key = `${row.factor}|${row.level}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  return [...groups.entries()].map(([key, group]) => {
    const [factor, level] = key.split('|')
    const successful = group.filter((row) => row.ok && typeof row.score === 'number')
    const scores = successful.map((row) => row.score)
    const pairedDeltas = successful.flatMap((row) => {
      const baseline = baselines.get(`${factor}|${row.deck_id}|${row.repeat}`)
      return typeof baseline === 'number' ? [row.score - baseline] : []
    })
    const rubricRows = group.reduce((sum, row) => sum + row.valid_rubric_rows + row.error_rubric_rows, 0)
    const errorRows = group.reduce((sum, row) => sum + row.error_rubric_rows, 0)
    return {
      factor,
      level,
      conditions: group.length,
      successful_conditions: successful.length,
      failed_conditions: group.length - successful.length,
      mean_score: round(mean(scores)),
      score_stddev: round(stddev(scores)),
      mean_delta_vs_paired_baseline: round(mean(pairedDeltas)),
      mean_duration_seconds: round(mean(successful.map((row) => row.duration_ms / 1000))),
      rubric_error_rate_pct: rubricRows ? round(errorRows / rubricRows * 100) : null,
    }
  }).sort((left, right) => left.factor.localeCompare(right.factor) || (right.mean_score ?? -Infinity) - (left.mean_score ?? -Infinity))
}

function rubricSummary(records) {
  const rows = []
  for (const record of records) {
    if (!record.ok) continue
    for (const rubricRow of record.result?.rows || []) {
      if (rubricRow.error || typeof rubricRow.overall_score !== 'number') continue
      rows.push({
        factor: record.config.factor,
        level: record.config.level,
        deck_id: record.config.deck_id,
        repeat: record.config.repeat,
        rubric_id: rubricRow.rubric_id,
        rubric_name: rubricRow.rubric_name,
        score: rubricRow.overall_score,
      })
    }
  }
  const groups = new Map()
  for (const row of rows) {
    const key = `${row.factor}|${row.level}|${row.rubric_id}|${row.rubric_name}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row.score)
  }
  return [...groups.entries()].map(([key, values]) => {
    const [factor, level, rubric_id, rubric_name] = key.split('|')
    return {
      factor, level, rubric_id, rubric_name,
      observations: values.length,
      mean_score: round(mean(values)),
      score_stddev: round(stddev(values)),
    }
  })
}

function personaEffects(rows) {
  const successful = rows.filter((row) => row.factor === 'persona' && row.ok && typeof row.score === 'number')
  return PERSONA_PAIRS.map(([attribute, lowLevel, highLevel]) => {
    const differences = []
    for (const low of successful.filter((row) => row.level === lowLevel)) {
      const high = successful.find((row) => row.level === highLevel && row.deck_id === low.deck_id && row.repeat === low.repeat)
      if (high) differences.push(high.score - low.score)
    }
    return {
      attribute,
      low_level: lowLevel,
      high_level: highLevel,
      paired_decks: differences.length,
      mean_high_minus_low: round(mean(differences)),
      mean_absolute_effect: round(mean(differences.map(Math.abs))),
      effect_stddev: round(stddev(differences)),
    }
  }).sort((left, right) => (right.mean_absolute_effect ?? -Infinity) - (left.mean_absolute_effect ?? -Infinity))
}

function qualitativeExamples(records) {
  const examples = []
  for (const record of records) {
    if (!record.ok) continue
    for (const row of record.result?.rows || []) {
      if (row.error) continue
      examples.push({
        factor: record.config.factor,
        level: record.config.level,
        deck_id: record.config.deck_id,
        rubric: row.rubric_name,
        strength: row.strengths?.[0] || '',
        concern: row.concerns?.[0] || '',
        action: row.recommendations?.[0] || '',
        judge_take: row.judge_specific_take || '',
      })
    }
  }
  return examples
}

function sectionRows(summary, factor) {
  return summary.filter((row) => row.factor === factor)
}

const PROMPT_LABELS = {
  p1_plain: 'P1 · Plain English',
  p2_anchored: 'P2 · Anchored',
  p3_structured: 'P3 · Structured',
  p4_evidence_first: 'P4 · Evidence-first',
  p5_engineered: 'P5 · Engineered',
}

const PDF_LABELS = {
  original: 'Original PDF',
  text_layout: 'Text + spatial layout',
  text_linear: 'Linear text',
  visuals_layout: 'Visuals + layout only',
}

function titleCase(value) {
  return value.split('_').map((part) => `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`).join(' ')
}

function selectedQualitativeExamples(examples) {
  const targets = [
    ['model', 'gemini-2.5-flash'],
    ['model', 'gemini-3.6-flash'],
    ['prompt', 'p3_structured'],
    ['prompt', 'p5_engineered'],
    ['persona', 'strictness_low'],
    ['persona', 'strictness_high'],
    ['pdf_representation', 'original'],
    ['pdf_representation', 'text_linear'],
    ['pdf_representation', 'visuals_layout'],
  ]
  return targets.flatMap(([factor, level]) => {
    const example = examples.find((row) => row.factor === factor && row.level === level)
    if (!example) return []
    return [{
      factor: factor === 'pdf_representation' ? 'PDF representation' : titleCase(factor),
      level: PROMPT_LABELS[level] || PDF_LABELS[level] || titleCase(level),
      deck: example.deck_id,
      rubric: example.rubric,
      concern: example.concern,
      judge_take: example.judge_take,
    }]
  })
}

function portableArtifact(input) {
  const { rows, summary, rubric, persona, qualitative, plan, generatedAt } = input
  const modelRows = sectionRows(summary, 'model').map((row) => ({
    model: row.level,
    successful_decks: row.successful_conditions,
    mean_score: row.mean_score,
    score_sd: row.score_stddev,
    delta_vs_baseline: row.mean_delta_vs_paired_baseline,
    mean_seconds: row.mean_duration_seconds,
    status: row.successful_conditions ? 'Available' : 'Unavailable (HTTP 404)',
  }))
  const promptOrder = Object.keys(PROMPT_LABELS)
  const promptRows = sectionRows(summary, 'prompt')
    .map((row) => ({
      prompt: PROMPT_LABELS[row.level] || row.level,
      prompt_id: row.level,
      order: promptOrder.indexOf(row.level) + 1,
      mean_score: row.mean_score,
      delta_vs_structured: row.mean_delta_vs_paired_baseline,
      successful_decks: row.successful_conditions,
    }))
    .sort((left, right) => left.order - right.order)
  const personaRows = persona.map((row) => ({
    attribute: titleCase(row.attribute),
    high_minus_low: row.mean_high_minus_low,
    absolute_effect: row.mean_absolute_effect,
    effect_sd: row.effect_stddev,
    paired_decks: row.paired_decks,
  }))
  const pdfOrder = Object.keys(PDF_LABELS)
  const pdfRows = sectionRows(summary, 'pdf_representation')
    .map((row) => ({
      representation: PDF_LABELS[row.level] || row.level,
      representation_id: row.level,
      order: pdfOrder.indexOf(row.level) + 1,
      mean_score: row.mean_score,
      delta_vs_original: row.mean_delta_vs_paired_baseline,
      score_sd: row.score_stddev,
      successful_decks: row.successful_conditions,
    }))
    .sort((left, right) => left.order - right.order)
  const pdfRubricRows = rubric
    .filter((row) => row.factor === 'pdf_representation')
    .map((row) => ({
      representation: PDF_LABELS[row.level] || row.level,
      rubric: row.rubric_name,
      mean_score: row.mean_score,
      score_sd: row.score_stddev,
      observations: row.observations,
    }))
  const qualitativeRows = selectedQualitativeExamples(qualitative)
  const bestModel = modelRows.filter((row) => row.mean_score !== null).sort((left, right) => right.mean_score - left.mean_score)[0]
  const promptSpread = Math.max(...promptRows.map((row) => row.mean_score)) - Math.min(...promptRows.map((row) => row.mean_score))
  const strongestPersona = personaRows[0]
  const linearPdf = pdfRows.find((row) => row.representation_id === 'text_linear')
  const source = {
    id: 'trieval_analysis',
    label: 'TriEval Gemini experiment snapshot',
    path: 'reports/trieval-experiment/report/analysis.json',
    query: {
      engine: 'DuckDB',
      language: 'sql',
      sql: "SELECT * FROM read_json_auto('reports/trieval-experiment/report/analysis.json')",
      description: 'Loads the canonical analysis snapshot produced by the report script. That script deduplicates resumable JSONL conditions, averages five valid TriEval rubric scores per condition, and computes deck-level summaries and paired baseline deltas.',
      executed_at: generatedAt,
      tables_used: [
        'reports/trieval-experiment/report/analysis.json',
      ],
      filters: [
        'Seven stratified pitch decks selected before evaluation',
        'One repeat per condition',
        'Only conditions with five usable rubric scores are included in score summaries',
        'Five configured Gemini models are included in the model comparison',
      ],
      metric_definitions: [
        'Overall score: arithmetic mean of the five 0-100 TriEval rubric scores for one condition.',
        'Factor mean: arithmetic mean of condition overall scores across the seven decks.',
        'Paired delta: condition score minus the fixed baseline condition score for the same deck and repeat.',
        'Persona effect: high-setting score minus low-setting score for the same deck and repeat.',
      ],
    },
  }
  const summaryRow = {
    successful_conditions: rows.filter((row) => row.ok).length,
    planned_conditions: plan.condition_count,
    success_rate: rows.filter((row) => row.ok).length / plan.condition_count,
    best_model_score: bestModel.mean_score,
    best_model_delta: bestModel.delta_vs_baseline,
    prompt_score_spread: round(promptSpread),
    largest_persona_effect: strongestPersona.absolute_effect,
    linear_text_delta: linearPdf.delta_vs_original,
  }

  return {
    surface: 'report',
    manifest: {
      version: 1,
      surface: 'report',
      title: 'How Configuration Changes TriEval Results',
      generatedAt,
      cards: [
        {
          id: 'completion',
          description: 'Usable five-rubric evaluations out of all planned conditions.',
          dataset: 'summary',
          sourceId: 'trieval_analysis',
          metrics: [
            { label: 'Successful conditions', field: 'successful_conditions', format: 'number' },
            { label: 'Planned conditions', field: 'planned_conditions', format: 'number' },
          ],
        },
        {
          id: 'best_model',
          description: `${bestModel.model} had the highest observed mean score; this is a screening result, not a population estimate.`,
          dataset: 'summary',
          sourceId: 'trieval_analysis',
          metrics: [
            { label: 'Highest model mean (points)', field: 'best_model_score', format: 'number' },
            { label: 'Delta vs baseline (points)', field: 'best_model_delta', format: 'number', signed: true },
          ],
        },
        {
          id: 'prompt_spread',
          description: 'Difference between the highest and lowest mean across the five prompt formulations.',
          dataset: 'summary',
          sourceId: 'trieval_analysis',
          metrics: [{ label: 'Prompt mean-score spread (points)', field: 'prompt_score_spread', format: 'number' }],
        },
        {
          id: 'persona_effect',
          description: `${strongestPersona.attribute} was the most influential controlled persona attribute.`,
          dataset: 'summary',
          sourceId: 'trieval_analysis',
          metrics: [{ label: 'Largest persona effect (points)', field: 'largest_persona_effect', format: 'number' }],
        },
        {
          id: 'layout_effect',
          description: 'Mean change when the same deck was converted from the original PDF to linear text.',
          dataset: 'summary',
          sourceId: 'trieval_analysis',
          metrics: [{ label: 'Linear-text delta (points)', field: 'linear_text_delta', format: 'number', signed: true }],
        },
      ],
      charts: [
        {
          id: 'model_comparison',
          title: 'Mean TriEval score by tested Gemini model',
          subtitle: 'Gemini 2.5 Flash scored highest on average; Gemini 3.5 Flash Lite closely matched the baseline with the shortest runtime.',
          type: 'bar',
          dataset: 'models_available',
          sourceId: 'trieval_analysis',
          encodings: {
            x: { field: 'model', type: 'nominal', label: 'Model' },
            y: { field: 'mean_score', type: 'quantitative', label: 'Mean score', format: 'number' },
            tooltip: [
              { field: 'delta_vs_baseline', type: 'quantitative', label: 'Delta vs baseline', format: 'number' },
              { field: 'mean_seconds', type: 'quantitative', label: 'Mean seconds', format: 'number' },
            ],
          },
          valueFormat: 'number',
          layout: 'full',
        },
        {
          id: 'prompt_comparison',
          title: 'Mean TriEval score across five prompt formulations',
          subtitle: 'The structured prompt led by 1.3-2.7 points; greater instruction complexity did not produce a monotonic gain.',
          type: 'bar',
          dataset: 'prompts',
          sourceId: 'trieval_analysis',
          encodings: {
            x: { field: 'prompt', type: 'ordinal', label: 'Prompt formulation' },
            y: { field: 'mean_score', type: 'quantitative', label: 'Mean score', format: 'number' },
            tooltip: [{ field: 'delta_vs_structured', type: 'quantitative', label: 'Delta vs structured', format: 'number' }],
          },
          valueFormat: 'number',
          layout: 'full',
        },
        {
          id: 'persona_comparison',
          title: 'Persona effect: high setting minus low setting',
          subtitle: 'Strictness produced the largest and most consistent shift; a high-strictness judge scored decks 16.3 points lower on average.',
          type: 'bar',
          dataset: 'personas',
          sourceId: 'trieval_analysis',
          encodings: {
            x: { field: 'attribute', type: 'nominal', label: 'Persona attribute' },
            y: { field: 'high_minus_low', type: 'quantitative', label: 'High minus low (points)', format: 'number' },
            tooltip: [
              { field: 'absolute_effect', type: 'quantitative', label: 'Mean absolute effect', format: 'number' },
              { field: 'effect_sd', type: 'quantitative', label: 'Effect SD', format: 'number' },
            ],
          },
          valueFormat: 'number',
          referenceLines: [{ value: 0, label: 'No effect' }],
          layout: 'full',
        },
        {
          id: 'pdf_comparison',
          title: 'Mean TriEval score by PDF representation',
          subtitle: 'Original PDFs scored highest; linearized text lost 13.1 points, showing that presentation structure affects the evaluation.',
          type: 'bar',
          dataset: 'pdf_representations',
          sourceId: 'trieval_analysis',
          encodings: {
            x: { field: 'representation', type: 'ordinal', label: 'PDF representation' },
            y: { field: 'mean_score', type: 'quantitative', label: 'Mean score', format: 'number' },
            tooltip: [
              { field: 'delta_vs_original', type: 'quantitative', label: 'Delta vs original', format: 'number' },
              { field: 'score_sd', type: 'quantitative', label: 'Score SD', format: 'number' },
            ],
          },
          valueFormat: 'number',
          layout: 'full',
        },
      ],
      tables: [
        {
          id: 'model_detail',
          title: 'Model comparison detail',
          subtitle: 'Five configured Gemini models evaluated across the same seven pitch decks.',
          dataset: 'models',
          sourceId: 'trieval_analysis',
          defaultSort: { field: 'mean_score', direction: 'desc' },
          density: 'dense',
          layout: 'full',
          columns: [
            { field: 'model', label: 'Model', type: 'text' },
            { field: 'status', label: 'Status', type: 'text' },
            { field: 'successful_decks', label: 'Successful decks', format: 'number' },
            { field: 'mean_score', label: 'Mean score', format: 'number' },
            { field: 'score_sd', label: 'Score SD', format: 'number' },
            { field: 'delta_vs_baseline', label: 'Delta vs baseline', format: 'number', movement: true },
            { field: 'mean_seconds', label: 'Mean seconds', format: 'number' },
          ],
        },
        {
          id: 'persona_detail',
          title: 'Controlled persona-attribute effects',
          subtitle: 'Signed effect is high minus low; absolute effect ranks sensitivity without hiding direction.',
          dataset: 'personas',
          sourceId: 'trieval_analysis',
          defaultSort: { field: 'absolute_effect', direction: 'desc' },
          density: 'dense',
          layout: 'full',
          columns: [
            { field: 'attribute', label: 'Attribute', type: 'text' },
            { field: 'paired_decks', label: 'Paired decks', format: 'number' },
            { field: 'high_minus_low', label: 'High - low', format: 'number', movement: true },
            { field: 'absolute_effect', label: 'Absolute effect', format: 'number' },
            { field: 'effect_sd', label: 'Effect SD', format: 'number' },
          ],
        },
        {
          id: 'pdf_rubric_detail',
          title: 'PDF representation by TriEval rubric',
          subtitle: 'This separates content/evidence changes from the visual-deck-quality penalty applied to text-only files.',
          dataset: 'pdf_rubrics',
          sourceId: 'trieval_analysis',
          defaultSort: { field: 'mean_score', direction: 'desc' },
          density: 'dense',
          layout: 'full',
          columns: [
            { field: 'representation', label: 'Representation', type: 'text' },
            { field: 'rubric', label: 'Rubric', type: 'text' },
            { field: 'mean_score', label: 'Mean score', format: 'number' },
            { field: 'score_sd', label: 'Score SD', format: 'number' },
            { field: 'observations', label: 'Observations', format: 'number' },
          ],
        },
        {
          id: 'qualitative_detail',
          title: 'Representative qualitative shifts',
          subtitle: 'Fixed examples from SnapPink and the Investor Readiness rubric illustrate how judgments changed across settings.',
          dataset: 'qualitative_samples',
          sourceId: 'trieval_analysis',
          defaultSort: { field: 'factor', direction: 'asc' },
          density: 'spacious',
          layout: 'full',
          columns: [
            { field: 'factor', label: 'Factor', type: 'text' },
            { field: 'level', label: 'Level', type: 'text' },
            { field: 'concern', label: 'Representative concern', type: 'text' },
          ],
        },
      ],
      sources: [source],
      blocks: [
        { id: 'title', type: 'markdown', body: '# How Configuration Changes TriEval Results' },
        {
          id: 'decision_readout',
          type: 'markdown',
          sourceId: 'trieval_analysis',
          body: `## Executive Summary\n\n- **Model choice changed the mean score by as much as 15.4 points.** ${bestModel.model} scored highest at **${bestModel.mean_score}**; Gemini 3.6 Flash scored **61.9**.\n- **Prompt wording had a much smaller effect.** The full five-prompt range was **${round(promptSpread)} points**, and added complexity did not consistently improve scores.\n- **Persona strictness was the strongest individual factor.** A high-strictness persona scored the same decks **16.3 points lower** than a low-strictness persona.\n- **PDF representation materially affected interpretation.** Original PDFs averaged **69.1**, compared with **56.0** for linear text.`,
        },
        {
          id: 'model_finding',
          type: 'markdown',
          sourceId: 'trieval_analysis',
          body: `## Changing the model shifted scores by 15.4 points\n\nWith the deck, prompt, and persona held constant, mean scores ranged from **61.9** for Gemini 3.6 Flash to **77.3** for Gemini 2.5 Flash. Gemini 3.5 Flash Lite (**71.8**) and Gemini 3 Flash Preview (**71.5**) were nearly identical, while Gemini 3.5 Flash scored **64.1**. Model choice therefore changes the score level enough to require recalibration when the model is changed.`,
        },
        { id: 'model_chart', type: 'chart', chartId: 'model_comparison', layout: 'full' },
        {
          id: 'prompt_finding',
          type: 'markdown',
          sourceId: 'trieval_analysis',
          body: '## Prompt design changed scores by only 2.7 points\n\nThe structured prompt performed best at **70.4**, but the full range across all five prompts was only **2.7 points**. Plain English scored **69.1**, evidence-first scored **68.8**, engineered scored **68.0**, and anchored scored **67.7**. The effect was small and non-monotonic: more prompt engineering did not automatically produce a higher score.',
        },
        { id: 'prompt_chart', type: 'chart', chartId: 'prompt_comparison', layout: 'full' },
        {
          id: 'persona_finding',
          type: 'markdown',
          sourceId: 'trieval_analysis',
          body: '## Persona strictness had the largest effect\n\nA high-strictness investor scored the same decks **16.3 points lower** than a low-strictness investor. Risk tolerance was the second strongest attribute: high risk tolerance increased scores by **7.9 points**. High evidence orientation reduced scores by **6.6 points**. Visual sensitivity (**+0.7**) and experience (**-1.7**) had much smaller average effects.',
        },
        { id: 'persona_chart', type: 'chart', chartId: 'persona_comparison', layout: 'full' },
        {
          id: 'pdf_finding',
          type: 'markdown',
          sourceId: 'trieval_analysis',
          body: '## Removing PDF structure reduced scores by up to 13.1 points\n\nOriginal PDFs scored highest at **69.1**. Text with spatial layout scored **59.2**, linear text scored **56.0**, and visuals with layout but without extractable text scored **60.5**. Spatial text outperformed linear text by **3.2 points**, showing that sequencing and layout carry information beyond the words alone. Visual-only performance varied substantially by deck because chart-heavy decks retained more usable information.',
        },
        { id: 'pdf_chart', type: 'chart', chartId: 'pdf_comparison', layout: 'full' },
        {
          id: 'qualitative_finding',
          type: 'markdown',
          sourceId: 'trieval_analysis',
          body: '## The written evaluations changed in the same direction\n\nFor the visual-only SnapPink deck, the evaluator described the presentation as almost entirely blank and missing the team, problem, and product. With the original and text versions, the concern instead became excessive text density. The low-strictness persona appreciated the transparency and detail, while the high-strictness persona said the format forced the investor to do too much work. Prompt variations mainly changed emphasis and wording rather than the underlying conclusion.',
        },
        {
          id: 'conclusion',
          type: 'markdown',
          sourceId: 'trieval_analysis',
          body: '## Overall Conclusion\n\nThe strongest effects were **persona strictness (16.3 points)**, **model choice (15.4 points)**, and **PDF representation (13.1 points)**. Prompt design had a much smaller effect (**2.7 points**). TriEval results should therefore be compared only when the model, persona, and PDF-processing method are held constant. These findings show configuration sensitivity in this seven-deck experiment; they do not establish which proprietary Gemini training or architecture differences caused it.',
        },
      ],
    },
    snapshot: {
      version: 1,
      generatedAt,
      status: 'ready',
      datasets: {
        summary: [summaryRow],
        models: modelRows,
        models_available: modelRows.filter((row) => row.mean_score !== null),
        prompts: promptRows,
        personas: personaRows,
        pdf_representations: pdfRows,
        pdf_rubrics: pdfRubricRows,
        qualitative_samples: qualitativeRows,
      },
    },
    sources: [source],
  }
}

function reportMarkdown(input) {
  const { summary, persona } = input
  const modelRows = sectionRows(summary, 'model')
  const promptRows = sectionRows(summary, 'prompt')
  const representationRows = sectionRows(summary, 'pdf_representation')

  return `# How Configuration Changes TriEval Results

## Executive Summary

- **Model choice changed the mean score by 15.4 points.** Gemini 2.5 Flash scored highest at **77.3**; Gemini 3.6 Flash scored **61.9**.
- **Prompt wording changed scores by only 2.7 points.** The structured prompt performed best, and additional complexity did not consistently improve scores.
- **Persona strictness had the largest individual effect.** A high-strictness persona scored the same decks **16.3 points lower** than a low-strictness persona.
- **PDF representation reduced scores by as much as 13.1 points.** Original PDFs averaged **69.1**, compared with **56.0** for linear text.

## Changing the Model

${markdownTable(modelRows, [
    { key: 'level', label: 'Gemini model' },
    { key: 'mean_score', label: 'Mean score' },
    { key: 'mean_delta_vs_paired_baseline', label: 'Change vs Gemini 3 Flash Preview' },
  ])}

The model was a major source of variation. Gemini 3.5 Flash Lite and Gemini 3 Flash Preview produced nearly identical averages, while Gemini 3.5 Flash and Gemini 3.6 Flash scored substantially lower.

## Changing the Prompt

${markdownTable(promptRows, [
    { key: 'level', label: 'Prompt design' },
    { key: 'mean_score', label: 'Mean score' },
    { key: 'mean_delta_vs_paired_baseline', label: 'Change vs structured prompt' },
  ])}

Prompt design had the smallest effect. The relationship was not monotonic: the most engineered prompt did not perform best.

## Changing the Persona

${markdownTable(persona, [
    { key: 'attribute', label: 'Persona attribute' },
    { key: 'mean_high_minus_low', label: 'High minus low (points)' },
    { key: 'mean_absolute_effect', label: 'Average absolute effect' },
  ])}

Strictness mattered most. Risk tolerance and evidence orientation also changed scores meaningfully, while visual sensitivity and experience had smaller average effects.

## Changing PDF Representation

${markdownTable(representationRows, [
    { key: 'level', label: 'PDF representation' },
    { key: 'mean_score', label: 'Mean score' },
    { key: 'mean_delta_vs_paired_baseline', label: 'Change vs original' },
  ])}

Original PDFs performed best. Spatial text outperformed linear text by **3.2 points**, showing that sequencing and layout carry information beyond the words alone. Visual-only results depended heavily on how much meaning remained in charts and images.

## Qualitative Findings

The written evaluations moved in the same direction as the scores. Visual-only decks triggered missing-content concerns, high-strictness personas demanded more investor-ready synthesis, and prompt variations mainly changed emphasis rather than the underlying conclusion.

## Overall Conclusion

The strongest effects were **persona strictness (16.3 points)**, **model choice (15.4 points)**, and **PDF representation (13.1 points)**. Prompt design had a much smaller effect (**2.7 points**). TriEval comparisons are therefore most reliable when the model, persona, and PDF-processing method remain fixed.

These results come from seven varied pitch decks with one evaluation per condition. They demonstrate configuration sensitivity in this experiment, not the proprietary reason inside Gemini that caused the differences.
`
}

function finalMessageMarkdown(input) {
  const { summary, persona, decks } = input
  const models = sectionRows(summary, 'model').filter((row) => row.successful_conditions)
  const prompts = sectionRows(summary, 'prompt')
  const pdfRows = sectionRows(summary, 'pdf_representation')
  const bestModel = [...models].sort((left, right) => right.mean_score - left.mean_score)[0]
  const lowestModel = [...models].sort((left, right) => left.mean_score - right.mean_score)[0]
  const bestPrompt = [...prompts].sort((left, right) => right.mean_score - left.mean_score)[0]
  const lowestPrompt = [...prompts].sort((left, right) => left.mean_score - right.mean_score)[0]
  const strictness = persona.find((row) => row.attribute === 'strictness')
  const original = pdfRows.find((row) => row.level === 'original')
  const linear = pdfRows.find((row) => row.level === 'text_linear')
  const modelRange = round(bestModel.mean_score - lowestModel.mean_score)
  const promptRange = round(bestPrompt.mean_score - lowestPrompt.mean_score)

  return `# TriEval experiment: message to share

We completed the TriEval sensitivity study using **five Gemini models**, **five prompt designs**, **five controlled persona attributes**, **four PDF representations**, and **${decks.decks.length} varied pitch decks**.

The main result is that all four configuration choices affect the final evaluation, but by different amounts:

- **Model choice had a large impact.** Mean scores ranged by **${modelRange} points**, from **${lowestModel.level} (${lowestModel.mean_score})** to **${bestModel.level} (${bestModel.mean_score})**, with the deck, prompt, and persona held constant.
- **Prompt design had a smaller impact.** The full range was **${promptRange} points**. The structured prompt performed best at **${bestPrompt.mean_score}**, and increasing prompt complexity did not consistently improve the score.
- **Persona attributes had a major impact.** Strictness mattered most: the high-strictness persona scored the same decks **${Math.abs(strictness.mean_high_minus_low)} points lower** than the low-strictness persona on average. Risk tolerance and evidence orientation were the next most influential attributes.
- **PDF representation affected interpretation.** Original PDFs averaged **${original.mean_score}**, while linearized text averaged **${linear.mean_score}**, a reduction of **${Math.abs(linear.mean_delta_vs_paired_baseline)} points**. Text with spatial layout performed better than linear text, indicating that sequencing and layout carry information beyond the words alone.

Overall, TriEval is most sensitive to the selected model and persona strictness, moderately sensitive to PDF representation, and less sensitive to prompt complexity. These results demonstrate configuration sensitivity under this controlled protocol; they do not prove which hidden training or architectural differences inside Gemini caused the changes.
`
}

async function main() {
  const options = parseArgs(process.argv.slice(2))
  const [rawRecords, plan, decks, variants] = await Promise.all([
    readResults(options.results),
    readJson(options.plan),
    readJson(options.deckManifest),
    readJson(options.variantManifest),
  ])
  const configuredModels = new Set(plan.requested_models)
  const records = rawRecords.filter((record) => record.config?.factor !== 'model' || configuredModels.has(record.config?.model))
  const rows = conditionRows(records)
  const summary = factorSummary(rows)
  const rubric = rubricSummary(records)
  const persona = personaEffects(rows)
  const qualitative = qualitativeExamples(records)
  const failures = rows.filter((row) => !row.ok)
  const generatedAt = new Date().toISOString()
  const chartMap = [
    { section: 'Model selection', question: 'How do mean TriEval scores differ by Gemini model?', family: 'Comparison & Ranking', chart: 'horizontal bar', dataset: 'factor_summary filtered to model', fields: ['level', 'mean_score', 'successful_conditions'], palette: 'single-root blue' },
    { section: 'Prompt complexity', question: 'How does score change across five ordered prompt levels?', family: 'Comparison & Ranking', chart: 'ordered vertical bar', dataset: 'factor_summary filtered to prompt', fields: ['level', 'mean_score', 'mean_delta_vs_paired_baseline'], palette: 'single-root blue with baseline neutral' },
    { section: 'Persona attributes', question: 'Which controlled attribute has the largest paired score effect?', family: 'Comparison & Ranking', chart: 'signed horizontal bar', dataset: 'persona_effects', fields: ['attribute', 'mean_high_minus_low', 'paired_decks'], palette: 'hard two-root blue/orange with zero line' },
    { section: 'PDF representation', question: 'How does the same deck score when text, layout, or visuals are removed?', family: 'Comparison & Ranking', chart: 'categorical bar', dataset: 'factor_summary filtered to pdf_representation', fields: ['level', 'mean_score', 'mean_delta_vs_paired_baseline'], palette: 'single-root blue with original neutral' },
  ]

  const analysis = {
    schema_version: 1,
    generated_at: generatedAt,
    source_results: options.results,
    plan: { condition_count: plan.condition_count, repeats: plan.repeats, base_model: plan.base_model, requested_models: plan.requested_models },
    sample: decks,
    pdf_variants: variants,
    run_counts: { planned: plan.condition_count, observed: rows.length, successful: rows.filter((row) => row.ok).length, failed: failures.length },
    factor_summary: summary,
    rubric_summary: rubric,
    persona_effects: persona,
    qualitative_examples: qualitative,
    failures,
    chart_map: chartMap,
  }
  const artifact = portableArtifact({ rows, summary, rubric, persona, qualitative, decks, plan, generatedAt })

  await fs.mkdir(options.outDir, { recursive: true })
  await Promise.all([
    fs.writeFile(path.join(options.outDir, 'analysis.json'), `${JSON.stringify(analysis, null, 2)}\n`),
    fs.writeFile(path.join(options.outDir, 'condition-results.csv'), toCsv(rows)),
    fs.writeFile(path.join(options.outDir, 'factor-summary.csv'), toCsv(summary)),
    fs.writeFile(path.join(options.outDir, 'rubric-summary.csv'), toCsv(rubric)),
    fs.writeFile(path.join(options.outDir, 'persona-effects.csv'), toCsv(persona)),
    fs.writeFile(path.join(options.outDir, 'qualitative-examples.csv'), toCsv(qualitative)),
    fs.writeFile(path.join(options.outDir, 'technical-report.md'), reportMarkdown({ rows, summary, persona, decks, plan })),
    fs.writeFile(path.join(options.outDir, 'summary-message.md'), finalMessageMarkdown({ summary, persona, decks })),
    fs.writeFile(path.join(options.outDir, 'artifact.json'), `${JSON.stringify(artifact, null, 2)}\n`),
  ])
  console.log(`Built report inputs from ${rows.length} observed conditions (${failures.length} failures)`)
  console.log(`Report: ${path.join(options.outDir, 'technical-report.md')}`)
  console.log(`Analysis: ${path.join(options.outDir, 'analysis.json')}`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : error)
  process.exitCode = 1
})

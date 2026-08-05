#!/usr/bin/env node

import fs from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'

const ROOT = path.resolve(import.meta.dirname, '..')
const CATALOG_PATH = path.join(ROOT, 'research/catalog/experiments.json')
const REGISTER_PATH = path.join(ROOT, 'research/EXPERIMENT_REGISTER.md')
const CSV_PATH = path.join(ROOT, 'research/catalog/experiments.csv')
const SUMMARY_PATH = path.join(ROOT, 'research/catalog/experiment-summary.json')
const ARTIFACT_PATH = path.join(ROOT, 'research/reports/experiment-history/artifact.json')
const CHECK = process.argv.includes('--check')

const REQUIRED_FIELDS = [
  'id',
  'date',
  'era',
  'study',
  'activity_type',
  'name',
  'question',
  'design',
  'models',
  'sample',
  'planned',
  'completed',
  'status',
  'key_result',
  'limitations',
  'pipeline',
  'evidence',
]

const ALLOWED_STATUSES = new Set([
  'planned',
  'complete',
  'complete_with_caveats',
  'partial',
  'blocked',
  'invalidated',
])

const ERA_ORDER = [
  'Dataset construction and foundational studies',
  'A5/A8 coding and calibration',
  'Model reliability and sensitivity',
  'Cohort scale evaluation and provenance',
  'Desktop blind-review study',
]

const SOURCE = {
  id: 'experiment-register',
  label: 'Canonical Trieval experiment register',
  path: 'research/catalog/experiments.json',
  query: {
    engine: 'duckdb',
    language: 'sql',
    sql: "SELECT * FROM read_json_auto('research/catalog/experiments.json') ORDER BY date, id",
    description: 'Load the validated experiment records in chronological order; the catalog builder derives the displayed counts and era groupings from these rows.',
    tables_used: ['research/catalog/experiments.json'],
    filters: [
      'Includes empirical runs, pilots, smoke/compatibility tests, deterministic proxies, audits, and derived analyses found in the surviving Trieval workspaces.',
      'Excludes product QA, ordinary application tests, and literature-only documents from the experiment count.',
    ],
    metric_definitions: [
      'Activity count: one separately planned, executed, or audit-relevant run or analysis unit represented by a stable catalog ID.',
      'Completed count: records with status complete or complete_with_caveats.',
      'Unresolved count: records with status planned, partial, or blocked.',
      'Invalidated count: structurally completed outputs that a later quality audit determined must not be used as valid findings.',
    ],
  },
}

function countBy(records, field) {
  return Object.fromEntries(
    [...new Set(records.map((record) => record[field]))]
      .sort()
      .map((value) => [value, records.filter((record) => record[field] === value).length]),
  )
}

async function countFiles(directory) {
  let count = 0
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name)
    if (entry.isDirectory()) count += await countFiles(target)
    else if (entry.isFile()) count += 1
  }
  return count
}

function validate(records) {
  if (!Array.isArray(records) || records.length === 0) {
    throw new Error('Experiment catalog must be a non-empty array.')
  }

  const ids = new Set()
  const errors = []
  for (const [index, record] of records.entries()) {
    for (const field of REQUIRED_FIELDS) {
      if (record[field] === undefined || record[field] === null || record[field] === '') {
        errors.push(`Record ${index + 1} is missing ${field}.`)
      }
    }
    if (ids.has(record.id)) errors.push(`Duplicate experiment ID: ${record.id}.`)
    ids.add(record.id)
    if (!/^2026-\d{2}-\d{2}$/.test(record.date)) errors.push(`${record.id}: invalid date ${record.date}.`)
    if (!ALLOWED_STATUSES.has(record.status)) errors.push(`${record.id}: invalid status ${record.status}.`)
    if (!Number.isInteger(record.planned) || record.planned < 0) errors.push(`${record.id}: planned must be a non-negative integer.`)
    if (!Number.isInteger(record.completed) || record.completed < 0) errors.push(`${record.id}: completed must be a non-negative integer.`)
    for (const field of ['pipeline', 'evidence']) {
      const absolutePath = path.join(ROOT, record[field])
      if (!absolutePath.startsWith(`${ROOT}${path.sep}`)) errors.push(`${record.id}: ${field} escapes the repository.`)
    }
  }
  if (errors.length) throw new Error(errors.join('\n'))
}

async function validateReferences(records) {
  const missing = []
  for (const record of records) {
    for (const field of ['pipeline', 'evidence']) {
      try {
        await fs.access(path.join(ROOT, record[field]))
      } catch {
        missing.push(`${record.id}: missing ${field} ${record[field]}`)
      }
    }
  }
  if (missing.length) throw new Error(missing.join('\n'))
}

function escapeCsv(value) {
  const string = String(value ?? '')
  return /[",\n]/.test(string) ? `"${string.replaceAll('"', '""')}"` : string
}

function buildCsv(records) {
  const fields = REQUIRED_FIELDS
  return `${fields.join(',')}\n${records
    .map((record) => fields.map((field) => escapeCsv(record[field])).join(','))
    .join('\n')}\n`
}

function relativeLink(target, fromFile) {
  return path.relative(path.dirname(fromFile), path.join(ROOT, target)).split(path.sep).join('/')
}

function buildRegister(records, summary) {
  const lines = [
    '# Trieval experiment register',
    '',
    `This is the canonical chronological inventory of the **${records.length} recovered research activities** found across the former VC Deck, pitch-deck workspace, and Trieval desktop workspaces. It intentionally includes failed and partial work; status is part of the evidence.`,
    '',
    `Generated from [research/catalog/experiments.json](${relativeLink('research/catalog/experiments.json', REGISTER_PATH)}). Rebuild with \`pnpm research:build-catalog\` and validate with \`pnpm research:validate\`.`,
    '',
    '## How to read the statuses',
    '',
    '- `complete`: the activity and its audit are complete.',
    '- `complete_with_caveats`: the run completed, but the listed design limitations materially constrain interpretation.',
    '- `planned`: the protocol survives, but no empirical run is recorded.',
    '- `partial`: some planned conditions completed; do not treat it as the intended balanced design.',
    '- `blocked`: the planned empirical run did not produce a usable result.',
    '- `invalidated`: outputs exist, but a later quality audit found that they must not be used as valid findings.',
    '',
    'Counts: ' + Object.entries(summary.by_status).map(([status, count]) => `\`${status}\` ${count}`).join(' · '),
    '',
    'The activity type also matters. Deterministic proxies, smoke tests, compatibility checks, audits, and derived analyses are not presented as equivalent to live scoring experiments.',
    '',
  ]

  for (const era of ERA_ORDER) {
    const eraRecords = records.filter((record) => record.era === era)
    lines.push(`## ${era}`, '', `${eraRecords.length} recovered activities.`, '')
    for (const record of eraRecords) {
      lines.push(
        `### ${record.id} — ${record.name}`,
        '',
        `- Date: ${record.date}`,
        `- Study: \`${record.study}\``,
        `- Type: \`${record.activity_type}\``,
        `- Status: \`${record.status}\``,
        `- Question: ${record.question}`,
        `- Design: ${record.design}`,
        `- Provider/model: ${record.models}`,
        `- Sample: ${record.sample}`,
        `- Planned/completed: ${record.planned}/${record.completed}`,
        `- Result: ${record.key_result}`,
        `- Limitation: ${record.limitations}`,
        `- Pipeline: [${record.pipeline}](${relativeLink(record.pipeline, REGISTER_PATH)})`,
        `- Evidence: [${record.evidence}](${relativeLink(record.evidence, REGISTER_PATH)})`,
        '',
      )
    }
  }

  lines.push(
    '## Evidence boundary',
    '',
    'The repository contains complete surviving report trees, structured source workbooks, processed tables and caches, curated evidence, literature PDFs, and reproducibility code. Participant pitch-deck PDFs, rendered-page duplicates, build caches, deployment copies, and provider credentials remain outside version control. Historical evidence files may retain old machine paths as immutable provenance; executable defaults now use repository-relative `data/raw`, `data/interim`, and environment-variable inputs.',
    '',
    'The literature library is indexed separately and is not counted as locally executed experiments.',
    '',
  )
  return `${lines.join('\n').replace(/\n+$/, '')}\n`
}

function tableRows(records) {
  return records.map((record) => ({
    id: record.id,
    date: record.date,
    name: record.name,
    type: record.activity_type,
    status: record.status,
    sample: record.sample,
    planned: record.planned,
    completed: record.completed,
    result: record.key_result,
    limitation: record.limitations,
  }))
}

function buildArtifact(records, summary) {
  const generatedAt = summary.generated_at
  const datasets = {
    headline: [{
      total_activities: records.length,
      completed_activities: summary.completed_activities,
      unresolved_activities: summary.unresolved_activities,
      invalidated_activities: summary.by_status.invalidated || 0,
      evidence_files: summary.evidence_files,
      artifact_files: summary.artifact_files,
    }],
    era_summary: ERA_ORDER.map((era, index) => {
      const eraRecords = records.filter((record) => record.era === era)
      return {
        order: index + 1,
        era,
        activities: eraRecords.length,
        completed: eraRecords.filter((record) => ['complete', 'complete_with_caveats'].includes(record.status)).length,
        unresolved: eraRecords.filter((record) => ['planned', 'partial', 'blocked'].includes(record.status)).length,
        invalidated: eraRecords.filter((record) => record.status === 'invalidated').length,
      }
    }),
    foundation_rows: tableRows(records.filter((record) => record.era === ERA_ORDER[0])),
    a5a8_rows: tableRows(records.filter((record) => record.era === ERA_ORDER[1])),
    model_rows: tableRows(records.filter((record) => record.era === ERA_ORDER[2])),
    cohort_rows: tableRows(records.filter((record) => record.era === ERA_ORDER[3])),
    blind_rows: tableRows(records.filter((record) => record.era === ERA_ORDER[4])),
  }

  const cards = [
    ['total-activities', 'Recovered research activities', 'total_activities', 'Separately planned, executed, or audit-relevant activities in the canonical register.'],
    ['completed-activities', 'Completed activities', 'completed_activities', 'Activities marked complete or complete_with_caveats; caveats still govern interpretation.'],
    ['unresolved-activities', 'Planned, partial, or blocked', 'unresolved_activities', 'Protocols not yet run and activities whose intended design did not complete.'],
    ['invalidated-activities', 'Invalidated outputs', 'invalidated_activities', 'Structurally completed activity whose findings failed a later quality audit.'],
    ['evidence-files', 'Curated evidence files', 'evidence_files', 'Reviewed plans, summaries, aggregate tables, and audit outputs retained under study evidence directories.'],
    ['artifact-files', 'Tracked research artifacts', 'artifact_files', 'Research code, evidence, full reports, literature, structured source data, processed data, exports, and archived documentation.'],
  ].map(([id, label, field, description]) => ({
    id,
    dataset: 'headline',
    description,
    sourceId: 'experiment-register',
    metrics: [{ label, field, format: 'number' }],
  }))

  const commonColumns = [
    { field: 'id', label: 'ID', type: 'text' },
    { field: 'date', label: 'Date', type: 'date' },
    { field: 'name', label: 'Activity', type: 'text' },
    { field: 'type', label: 'Type', type: 'text' },
    { field: 'status', label: 'Status', type: 'text' },
    { field: 'sample', label: 'Sample/design size', type: 'text' },
    { field: 'planned', label: 'Planned', type: 'number' },
    { field: 'completed', label: 'Completed', type: 'number' },
    { field: 'result', label: 'Key result', type: 'text' },
    { field: 'limitation', label: 'Material limitation', type: 'text' },
  ]

  const tables = [
    ['foundation-table', 'Dataset construction and foundational studies', 'foundation_rows'],
    ['a5a8-table', 'A5/A8 coding and calibration', 'a5a8_rows'],
    ['model-table', 'Model reliability and sensitivity', 'model_rows'],
    ['cohort-table', 'Cohort scale evaluation and provenance', 'cohort_rows'],
    ['blind-table', 'Desktop blind-review study', 'blind_rows'],
  ].map(([id, title, dataset]) => ({
    id,
    title,
    dataset,
    sourceId: 'experiment-register',
    layout: 'full',
    density: 'dense',
    defaultSort: { field: 'date', direction: 'asc' },
    columns: commonColumns,
  }))

  const charts = [{
    id: 'activities-by-era',
    title: 'Recovered research activities by era',
    subtitle: 'The July model-reliability suite contains the largest share of separately tracked runs and analyses.',
    type: 'bar',
    dataset: 'era_summary',
    sourceId: 'experiment-register',
    encodings: {
      x: { field: 'era', type: 'ordinal', label: 'Research era' },
      y: { field: 'activities', type: 'quantitative', label: 'Activities', format: 'number' },
      tooltip: [
        { field: 'activities', type: 'quantitative', label: 'Activities', format: 'number' },
        { field: 'completed', type: 'quantitative', label: 'Completed', format: 'number' },
        { field: 'unresolved', type: 'quantitative', label: 'Planned/partial/blocked', format: 'number' },
        { field: 'invalidated', type: 'quantitative', label: 'Invalidated', format: 'number' },
      ],
    },
    valueFormat: 'number',
    layout: 'full',
  }]

  const blocks = [
    { id: 'title', type: 'markdown', layout: 'full', body: '# Trieval experiment history and evidence audit' },
    {
      id: 'technical-summary',
      type: 'markdown',
      layout: 'full',
      sourceId: 'experiment-register',
      body: `## The experiments survived, but their evidentiary strength is uneven\n\nThe recovery identified **${records.length} research activities** across five eras, **${summary.evidence_files} curated evidence files**, and **${summary.artifact_files} tracked research artifacts**. The recovered foundation now includes the early PDF audits, source acquisition, paired-deck codebooks, the 500-record manual multi-model pilot, and official blind-dataset construction. The strongest controlled body is the July reliability suite. The most serious exception is the 39-team cohort archive: it completed structurally but is **invalidated as an independent three-judge result** because the audit found copied rationales and implausibly low judge independence.`,
    },
    { id: 'metrics', type: 'metric-strip', layout: 'full', cardIds: cards.map((card) => card.id) },
    {
      id: 'key-findings',
      type: 'markdown',
      layout: 'full',
      sourceId: 'experiment-register',
      body: '## Three findings govern what we can do next\n\n1. **Model and design choices materially move scores.** In the matched July synthesis, the largest reported sensitivities included readable-text removal (19.44 points), risk persona (15.40), model (8.69), prompt (7.66), memory (5.87), rubric mode (5.83), and judge identity (5.10).\n2. **Classification and trait scoring are different capabilities.** In the 162-pair desktop study, the AI classified the improved deck correctly 77.8% of the time, but exact 1–7 trait-score agreement with the single human was only 25.6–28.7%, with correlations of 0.198–0.376 and strong AI score compression.\n3. **Completeness is not validity.** The 39-team cohort produced every expected structural record, yet its independent audit found identical judge rationales and slide references across all 1,014 judge triplets. Those scores must not be used as final independent-panel findings.',
    },
    { id: 'era-summary-heading', type: 'markdown', layout: 'full', body: '## The work progressed through five distinct research eras\n\nThe eras below separate source construction and early scientific coding from calibration prototypes, the finalized sensitivity suite, cohort-scale execution, and desktop blind review.' },
    { id: 'era-chart-block', type: 'chart', layout: 'full', chartId: 'activities-by-era' },
    {
      id: 'era-summary-table',
      type: 'table',
      layout: 'full',
      tableId: 'era-summary-table-definition',
    },
    { id: 'foundation-heading', type: 'markdown', layout: 'full', body: '## The foundational work is part of the scientific record\n\nThis era contains the 744-file extraction audits, roster and Drive acquisition audits, Gemini direct-PDF and codebook runs, the completed 159-team merge, the 500-record five-model pilot, workbook reconciliation, and both blind-dataset builds. Dataset construction failures and repair paths remain visible because they directly constrain every later result.' },
    { id: 'foundation-table-block', type: 'table', layout: 'full', tableId: 'foundation-table' },
    { id: 'a5-heading', type: 'markdown', layout: 'full', body: '## Early coding established feasibility, not production validity\n\nManual coding, deterministic proxies, and small live tests explored version sensitivity, judge differentiation, score health, provider behavior, and direct-PDF evaluation. Proxy and derived runs are labeled so they cannot be mistaken for live-model validation.' },
    { id: 'a5-table-block', type: 'table', layout: 'full', tableId: 'a5a8-table' },
    { id: 'model-heading', type: 'markdown', layout: 'full', body: '## The July suite is the core reliability evidence\n\nThis era contains the shared five-model baselines and controlled checks for prompt, persona, memory, PDF representation, counterfactual evidence, rubric independence, and model tier.' },
    { id: 'model-table-block', type: 'table', layout: 'full', tableId: 'model-table' },
    { id: 'cohort-heading', type: 'markdown', layout: 'full', body: '## The cohort batch is preserved as an invalidated run, not erased\n\nThe batch remains important evidence about a pipeline failure. Its aggregate scores are retained for forensic traceability but are explicitly barred from use as valid independent three-judge results.' },
    { id: 'cohort-table-block', type: 'table', layout: 'full', tableId: 'cohort-table' },
    { id: 'blind-heading', type: 'markdown', layout: 'full', body: '## The desktop study validated execution and classification, while exposing score mismatch\n\nThe runner completed 1,458 tasks without retry, but the study design has one human, one model/prompt/persona configuration, and one repeat. A crossed replication is required before generalizing.' },
    { id: 'blind-table-block', type: 'table', layout: 'full', tableId: 'blind-table' },
    {
      id: 'scope-method',
      type: 'markdown',
      layout: 'full',
      sourceId: 'experiment-register',
      body: '## Scope and reconstruction method\n\nAn **activity** is a separately planned, executed, dataset-defining, or audit-relevant unit with surviving code or evidence. The inventory includes dataset construction, source audits, live experiments, benchmarks, pilots, smoke/compatibility tests, deterministic proxies, preparation, and derived analyses. Product QA and literature-only documents are excluded from the experiment count. Records were reconstructed from run plans, summaries, validated metrics, audit files, full reports, pipeline source, and surviving directory structure; each record must resolve to both a repository pipeline path and an evidence path.',
    },
    {
      id: 'limitations',
      type: 'markdown',
      layout: 'full',
      sourceId: 'experiment-register',
      body: '## What this recovery cannot establish\n\nThe register is exhaustive for the surviving local evidence scanned during migration, not proof that no deleted or external run ever existed. Participant PDFs, some duplicated raw provider-call archives, rendered pages, and credentials are intentionally not committed; their structured manifests, processed outputs, and reports are retained where available. Several studies used seven or fewer decks, one repeat, or one human reference. Model names recorded from user configuration are not equivalent to provider-attested execution. Derived effect sizes come from designs of different scope and should not be read as one causal ranking.',
    },
    {
      id: 'next-steps',
      type: 'markdown',
      layout: 'full',
      sourceId: 'experiment-register',
      body: '## Recommended research sequence\n\n1. Resolve the five strict-mapping/manual-review source cases and formally redact a de-identified PDF replication set.\n2. Re-run a small isolated cohort gate and require non-duplicated rationales, provider/model attestation, adequate judge variance, and retry provenance before scaling.\n3. Run the desktop replication as a crossed design: at least two models × two prompts × intended personas × three to five repeats, plus a second human reviewer.\n4. Adjudicate the 159-row workbook disagreements against original deck pairs and establish inter-rater reliability before using absolute scores for consequential ranking.\n5. Keep the experiment register and checksum inventory mandatory in CI so partial or invalidated runs cannot silently become “final” results.',
    },
    { id: 'questions', type: 'markdown', layout: 'full', body: '## Further questions\n\n- Which raw archives can be de-identified and restored for exact reruns?\n- What constitutes the intended production persona set?\n- Which outcome matters most: improved-deck classification, ordinal trait agreement, ranking stability, or decision utility?\n- What human panel and adjudication protocol should define the calibration target?' },
  ]

  const eraSummaryTable = {
    id: 'era-summary-table-definition',
    title: 'Recovered activities and status by era',
    dataset: 'era_summary',
    sourceId: 'experiment-register',
    layout: 'full',
    density: 'dense',
    defaultSort: { field: 'order', direction: 'asc' },
    columns: [
      { field: 'order', label: 'Order', type: 'number' },
      { field: 'era', label: 'Research era', type: 'text' },
      { field: 'activities', label: 'Activities', type: 'number' },
      { field: 'completed', label: 'Completed', type: 'number' },
      { field: 'unresolved', label: 'Planned/partial/blocked', type: 'number' },
      { field: 'invalidated', label: 'Invalidated', type: 'number' },
    ],
  }

  return {
    surface: 'report',
    manifest: {
      version: 1,
      surface: 'report',
      title: 'Trieval experiment history and evidence audit',
      description: 'Canonical history of recovered Trieval research activities, results, limitations, and evidence status.',
      generatedAt,
      cards,
      charts,
      tables: [eraSummaryTable, ...tables],
      sources: [SOURCE],
      blocks,
    },
    snapshot: {
      version: 1,
      generatedAt,
      status: 'ready',
      datasets,
    },
    sources: [SOURCE],
  }
}

async function compareOrWrite(filePath, content) {
  if (CHECK) {
    const existing = await fs.readFile(filePath, 'utf8').catch(() => '')
    if (existing !== content) throw new Error(`Generated research artifact is stale: ${path.relative(ROOT, filePath)}`)
    return
  }
  await fs.mkdir(path.dirname(filePath), { recursive: true })
  await fs.writeFile(filePath, content, 'utf8')
}

const records = JSON.parse(await fs.readFile(CATALOG_PATH, 'utf8'))
validate(records)
records.sort((left, right) => {
  const eraDelta = ERA_ORDER.indexOf(left.era) - ERA_ORDER.indexOf(right.era)
  return eraDelta || left.date.localeCompare(right.date) || left.id.localeCompare(right.id)
})
await validateReferences(records)

const evidenceFiles = (
  await Promise.all([
    'research/studies/a5-a8/evidence',
    'research/studies/model-reliability/evidence',
    'research/studies/blind-review/evidence',
  ].map((directory) => countFiles(path.join(ROOT, directory))))
).reduce((total, count) => total + count, 0)
const artifactFiles = (
  await Promise.all([
    'research/studies/a5-a8/pipelines',
    'research/studies/a5-a8/evidence',
    'research/studies/a5-a8/reports',
    'research/studies/model-reliability/pipelines',
    'research/studies/model-reliability/evidence',
    'research/studies/model-reliability/reports',
    'research/studies/blind-review/pipelines',
    'research/studies/blind-review/evidence',
    'research/studies/blind-review/reports',
    'research/protocols',
    'research/literature/papers',
    'data/raw',
    'data/processed',
    'data/exports',
    'docs/archive',
  ].map((directory) => countFiles(path.join(ROOT, directory))))
).reduce((total, count) => total + count, 0)
const summary = {
  generated_at: '2026-08-05T00:00:00.000Z',
  total_activities: records.length,
  completed_activities: records.filter((record) => ['complete', 'complete_with_caveats'].includes(record.status)).length,
  unresolved_activities: records.filter((record) => ['planned', 'partial', 'blocked'].includes(record.status)).length,
  evidence_files: evidenceFiles,
  artifact_files: artifactFiles,
  by_era: Object.fromEntries(ERA_ORDER.map((era) => [era, records.filter((record) => record.era === era).length])),
  by_status: countBy(records, 'status'),
  by_activity_type: countBy(records, 'activity_type'),
  by_study: countBy(records, 'study'),
}

await compareOrWrite(REGISTER_PATH, buildRegister(records, summary))
await compareOrWrite(CSV_PATH, buildCsv(records))
await compareOrWrite(SUMMARY_PATH, `${JSON.stringify(summary, null, 2)}\n`)
await compareOrWrite(ARTIFACT_PATH, `${JSON.stringify(buildArtifact(records, summary), null, 2)}\n`)

process.stdout.write(
  `${CHECK ? 'Validated' : 'Built'} ${records.length} research activities, ${evidenceFiles} curated evidence files, ${artifactFiles} tracked artifacts, and the portable report artifact.\n`,
)

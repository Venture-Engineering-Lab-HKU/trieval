#!/usr/bin/env node

import fsp from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../../../../..')
const OCR = path.join(ROOT, 'data/processed/a5-a8/slide-text-ocr-2026-08/qa_summary.json')
const TEAM_DIR = path.join(ROOT, 'data/processed/a5-a8/team-page-coding-2026-08')
const OUTPUT = path.join(ROOT, 'data/exports/a5-a8/team-page-coding-2026-08')

const source = (id, label, sourcePath, description, definitions) => ({
  id, label, path: sourcePath,
  query: { engine: 'duckdb', language: 'sql', sql: `SELECT * FROM read_json_auto('${sourcePath}')`, description, tables_used: [sourcePath], filters: [], metric_definitions: definitions },
})

async function main() {
  const [ocr, invalidated, validation, vision] = await Promise.all([
    fsp.readFile(OCR, 'utf8').then(JSON.parse),
    fsp.readFile(path.join(TEAM_DIR, 'summary.json'), 'utf8').then(JSON.parse),
    fsp.readFile(path.join(TEAM_DIR, 'validation.json'), 'utf8').then(JSON.parse),
    fsp.readFile(path.join(TEAM_DIR, 'vision_candidate_summary.json'), 'utf8').then(JSON.parse),
  ])
  const generatedAt = new Date().toISOString()
  const sources = [
    source('ocr', 'Thai+English OCR QA', 'data/processed/a5-a8/slide-text-ocr-2026-08/qa_summary.json', 'Corpus and page-level extraction completeness.', ['PDF/page counts describe document processing, not semantic team accuracy.']),
    source('invalidation', 'Invalidated composition summary', 'data/processed/a5-a8/team-page-coding-2026-08/summary.json', 'Withdrawal decision and the reviewer-reported semantic spot check.', ['Invalidated values are audit history only and must not be cited as results.']),
    source('validation', 'Semantic validation decision', 'data/processed/a5-a8/team-page-coding-2026-08/validation.json', 'Structural checks, failed semantic checks, root cause, and required remediation.', ['A passed structural check does not imply semantic accuracy.']),
    source('vision', 'Invalidated visual candidate summary', 'data/processed/a5-a8/team-page-coding-2026-08/vision_candidate_summary.json', 'Coverage and parser-disposition statistics for the rejected local rendered-page candidate.', ['High/medium confidence were workflow labels, not validated accuracy.', 'Every candidate composition field is withdrawn.', 'A disposition chart is intentionally omitted because visualizing invalid labels as analytical evidence would be misleading.']),
    {
      id: 'codex',
      label: 'Codex Team Composition Audit implementation',
      path: 'apps/desktop/src-tauri/src/codex.rs',
      query: {
        engine: 'duckdb',
        language: 'sql',
        sql: "SELECT * FROM (VALUES ('Required independent passes', 2), ('Maximum conditional adjudication', 1), ('Prior machine guesses supplied', 0)) AS controls(control, turns)",
        description: 'Materialize the three locked per-deck workflow counts implemented in the Codex adapter.',
        tables_used: [],
        filters: ['Team Composition Audit tasks only.'],
        metric_definitions: [
          'Required independent passes: two fresh Codex threads per deck.',
          'Conditional adjudication: one additional fresh thread when core structured fields differ.',
          'Prior machine guesses supplied: zero; rejected OCR and visual-parser outputs are excluded from prompts.',
        ],
      },
    },
  ]
  const headline = [{
    source_pdfs: ocr.source_pdfs_processed,
    target_decks: invalidated.source_frame.target_decks,
    rendered_pages: vision.pages_rendered_and_inspected,
    high_confidence_candidates: vision.high_confidence_founding_counts,
    abstained_candidates: vision.abstained_founding_counts,
    emitted_zero_counts: vision.zero_counts_emitted,
  }]
  const checks = validation.checks.map((check) => ({ check: check.name, status: check.status, severity: check.severity || '', details: check.details }))
  const disposition = [
    { disposition: 'High-confidence candidate', decks: vision.high_confidence_founding_counts },
    { disposition: 'Medium-confidence candidate', decks: vision.medium_confidence_founding_counts },
    { disposition: 'Abstained', decks: vision.abstained_founding_counts },
  ]
  const codexControls = [
    { control: 'Required independent passes', turns: 2 },
    { control: 'Maximum conditional adjudication', turns: 1 },
    { control: 'Prior machine guesses supplied', turns: 0 },
  ]
  const outputs = [
    { deliverable: 'Codex Team Composition Audit', path: 'apps/desktop/src-tauri/src/codex.rs', state: 'implemented; provider run pending', purpose: 'Two independent full-page LLM passes, disagreement adjudication, strict evidence validation, and pass-level provenance.' },
    { deliverable: 'Manual visual review', path: 'data/interim/a5-a8/team-page-coding-2026-08/manual-review.html', state: 'audit artifact only', purpose: 'Retained rendered evidence and blank human fields; no longer the active extraction path.' },
    { deliverable: 'Invalidation notice', path: 'data/processed/a5-a8/team-page-coding-2026-08/INVALIDATED.md', state: 'authoritative', purpose: 'Prevents use of either withdrawn non-LLM output.' },
    { deliverable: 'Visual deck candidates', path: 'data/interim/a5-a8/team-page-coding-2026-08/team_page_codes_vision_candidate.csv', state: 'invalidated; private', purpose: 'Retained for audit provenance only; not data.' },
    { deliverable: 'Visual person candidates', path: 'data/interim/a5-a8/team-page-coding-2026-08/team_people_vision_candidate.csv', state: 'invalidated; private', purpose: 'Retained for audit provenance only; not data.' },
    { deliverable: 'Comparison command', path: 'research/studies/a5-a8/pipelines/team-page-coding/compare-human-machine.mjs', state: 'retired for candidate', purpose: 'Historical gate utility for the invalidated local visual candidate.' },
    { deliverable: 'Bilingual page OCR', path: 'data/interim/a5-a8/slide-text-ocr-2026-08/slide_text_long.csv', state: 'valid; private', purpose: 'Separate native and Thai+English OCR text for 6,834 pages.' },
  ]
  const cards = [
    ['source-pdfs', 'Source PDFs', 'source_pdfs', 'Corpus files processed locally.', 'ocr'],
    ['target-decks', 'Target decks', 'target_decks', 'A5/A8 composition frame.', 'invalidation'],
    ['rendered-pages', 'Rendered pages inspected', 'rendered_pages', 'Local visual candidate pages.', 'vision'],
    ['high-candidates', 'Invalidated high labels', 'high_confidence_candidates', 'Parser dispositions only; withdrawn.', 'vision'],
    ['abstentions', 'Invalidated abstentions', 'abstained_candidates', 'Parser dispositions only; withdrawn.', 'vision'],
    ['zeros', 'Zero counts emitted', 'emitted_zero_counts', 'Zero is never used for missing evidence.', 'vision'],
  ].map(([id, label, field, description, sourceId]) => ({ id, dataset: 'headline', description, sourceId, metrics: [{ label, field, format: 'number' }] }))
  const blocks = [
    { id: 'title', type: 'markdown', layout: 'full', body: '# A5/A8 team composition: two invalidations and the Codex replacement' },
    { id: 'decision', type: 'markdown', layout: 'full', sourceId: 'validation', body: `## Do not use either non-LLM composition output\n\nThe text-only result failed semantic review and is **invalidated**. The reviewer found the founding-team count wrong in all three decks checked (0/3 exact), including false zeros and a deck where advisors were detected while founders were missed. The subsequent rendered-page Apple Vision/layout candidate was also rejected by the reviewer as still unreliable without LLM interpretation. All team-page, founder, advisor, C-suite, female-presentation, and aggregate composition values from both runs are withdrawn.` },
    { id: 'headline', type: 'metric-strip', layout: 'full', cardIds: cards.map((card) => card.id) },
    { id: 'retained', type: 'markdown', layout: 'full', sourceId: 'ocr', body: `## What remains valid\n\nThe source and OCR layer remains intact: **${ocr.source_pdfs_processed}/340 PDFs** and **${ocr.pages_processed.toLocaleString()}/6,834 pages** reconciled with zero OCR failures. This proves coverage and text recovery only; it does not establish team composition.` },
    { id: 'vision-invalidated', type: 'markdown', layout: 'full', sourceId: 'vision', body: `## The rendered-page candidate is also invalidated\n\nThe local replacement inspected **${vision.pages_rendered_and_inspected.toLocaleString()} pages** and avoided numeric zero for missing evidence, but those controls did not establish semantic accuracy. Its ${vision.high_confidence_founding_counts} high, ${vision.medium_confidence_founding_counts} medium, and ${vision.abstained_founding_counts} abstained labels are parser dispositions only and must not be interpreted as composition data.` },
    { id: 'codex-replacement', type: 'markdown', layout: 'full', sourceId: 'codex', body: `## The active replacement uses independent Codex evidence passes\n\nTrieval Desktop’s locked Team Composition Audit runs **two required fresh LLM reviews** of every rendered page, allows **one conditional fresh-thread adjudication** on structured disagreement, and supplies **zero prior non-LLM guesses**. The result must reconcile named people and printed titles to page evidence, preserve uncertain absence as null, and keep advisors outside startup team and C-suite counts. This is an implemented control design; a provider-backed private-corpus run is still pending.` },
    { id: 'codex-controls-chart', type: 'chart', layout: 'full', chartId: 'codex-control-counts' },
    { id: 'root-cause', type: 'markdown', layout: 'full', sourceId: 'validation', body: `## Root cause and corrective controls\n\n- Flattened OCR destroyed card-level relationships among photos, names, titles, and section headings.\n- Nearby role tokens were misread as people, and advisor-page context did not control classification.\n- Missing evidence was converted to zero instead of an abstention.\n- Structural QA passed even though no semantic accuracy check had passed.\n- The local visual/layout replacement remained a non-LLM heuristic and did not earn reviewer trust.\n\nThe Codex workflow receives complete ordered pages, independently replicates the extraction, adjudicates structured disagreement, rejects unreconciled counts, and exposes every named person, printed title, page, and classification reason.` },
    { id: 'checks-heading', type: 'markdown', layout: 'full', body: '## Validation record\n\nStructural completeness is retained, while the failed semantic checks remain explicit.' },
    { id: 'checks', type: 'table', layout: 'full', tableId: 'checks' },
    { id: 'outputs-heading', type: 'markdown', layout: 'full', body: '## Active deliverables\n\nUse the Team Composition Audit option in Trieval Desktop for the provider-backed rerun. The desktop result page and exports show all evidence and isolate only uncertain or adjudicated cases. The historical manual-review HTML and non-LLM candidates remain audit artifacts.' },
    { id: 'outputs', type: 'table', layout: 'full', tableId: 'outputs' },
  ]
  const tables = [
    { id: 'checks', title: 'Structural and semantic checks', dataset: 'checks', sourceId: 'validation', layout: 'full', density: 'dense', defaultSort: { field: 'check', direction: 'asc' }, columns: [{ field: 'check', label: 'Check', type: 'text' }, { field: 'status', label: 'Status', type: 'text' }, { field: 'severity', label: 'Severity', type: 'text' }, { field: 'details', label: 'Details', type: 'text' }] },
    { id: 'outputs', title: 'Current deliverables', dataset: 'outputs', sourceId: 'validation', layout: 'full', density: 'dense', defaultSort: { field: 'deliverable', direction: 'asc' }, columns: [{ field: 'deliverable', label: 'Deliverable', type: 'text' }, { field: 'path', label: 'Path', type: 'text' }, { field: 'state', label: 'State', type: 'text' }, { field: 'purpose', label: 'Purpose', type: 'text' }] },
  ]
  const charts = [{
    id: 'codex-control-counts', title: 'Codex audit control counts',
    subtitle: 'Per deck: 2 required fresh threads, up to 1 adjudication thread, and 0 prior machine guesses', showDescription: true, intent: 'comparison',
    question: 'How many Codex turns or prior machine guesses are allowed by the locked per-deck workflow?',
    rationale: 'A single-series bar chart makes the independent replication and no-prior-guess boundary immediately auditable.',
    comparisonContext: { denominator: 'One audited pitch deck', grain: 'Protocol control', unit: 'Count' },
    type: 'bar', dataset: 'codex_controls', sourceId: 'codex',
    encodings: { x: { field: 'control', type: 'ordinal', label: 'Protocol control' }, y: { field: 'turns', type: 'quantitative', format: 'number', label: 'Count' }, tooltip: [{ field: 'control', type: 'ordinal', label: 'Protocol control' }, { field: 'turns', type: 'quantitative', label: 'Count' }] },
    xAxisTitle: 'Protocol control', yAxisTitle: 'Count', valueFormat: 'number', layout: 'full', maxRows: 3,
    palette: { kind: 'single', name: 'blue' }, settings: { showValues: true, sort: 'none' }, surface: { surface: 'card', viewMode: 'both' },
  }]
  const artifact = {
    surface: 'report',
    manifest: { version: 1, surface: 'report', title: 'A5/A8 team composition: two invalidations and the Codex replacement', description: 'Authoritative withdrawal of both non-LLM composition outputs and implementation status of the evidence-first Codex replacement.', generatedAt, sources, blocks, cards, charts, tables },
    snapshot: { version: 1, generatedAt, status: 'ready', datasets: { headline, disposition, codex_controls: codexControls, checks, outputs }, accessIssues: [] },
    sources,
  }
  await fsp.mkdir(OUTPUT, { recursive: true })
  await fsp.writeFile(path.join(OUTPUT, 'artifact.json'), `${JSON.stringify(artifact, null, 2)}\n`, 'utf8')
  process.stdout.write(`${path.join(OUTPUT, 'artifact.json')}\n`)
}

await main()

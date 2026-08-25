#!/usr/bin/env node

import fsp from 'node:fs/promises'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '../../../../..')
const OCR_SUMMARY = path.join(ROOT, 'data/processed/a5-a8/slide-text-ocr-2026-08/qa_summary.json')
const TEAM_DIR = path.join(ROOT, 'data/processed/a5-a8/team-page-coding-2026-08')
const REVIEW_DIR = path.join(ROOT, 'data/interim/a5-a8/team-page-coding-2026-08')

function check(condition, name, details, checks, severity = '') {
  checks.push({ name, status: condition ? 'passed' : 'failed', severity, details })
}

async function main() {
  const [ocr, coverage, oldSummary, visionSummary, visionResults, html] = await Promise.all([
    fsp.readFile(OCR_SUMMARY, 'utf8').then(JSON.parse),
    fsp.readFile(path.join(TEAM_DIR, 'source_coverage.json'), 'utf8').then(JSON.parse),
    fsp.readFile(path.join(TEAM_DIR, 'summary.json'), 'utf8').then(JSON.parse),
    fsp.readFile(path.join(TEAM_DIR, 'vision_candidate_summary.json'), 'utf8').then(JSON.parse),
    fsp.readFile(path.join(REVIEW_DIR, 'vision_results.json'), 'utf8').then(JSON.parse),
    fsp.readFile(path.join(REVIEW_DIR, 'manual-review.html'), 'utf8'),
  ])
  const checks = []
  check(ocr.source_pdfs_processed === 340 && ocr.source_pdfs_failed === 0, 'OCR source completeness', `${ocr.source_pdfs_processed}/340 PDFs; ${ocr.source_pdfs_failed} failed`, checks)
  check(ocr.pages_processed === 6834, 'OCR page reconciliation', `${ocr.pages_processed}/6834 pages`, checks)
  check(coverage.rows.length === 313 && coverage.counts.a5_decks === 156 && coverage.counts.a8_decks === 157 && coverage.counts.errors === 0, 'Target source frame', `${coverage.rows.length} decks; A5 ${coverage.counts.a5_decks}; A8 ${coverage.counts.a8_decks}; errors ${coverage.counts.errors}`, checks)
  check(new Set(coverage.rows.map((row) => row.source_pdf_sha256)).size === 313, 'Target checksums unique', '313/313 unique SHA-256 values', checks)
  check(oldSummary.validity_status === 'invalidated', 'Old semantic output quarantined', `validity_status=${oldSummary.validity_status}`, checks, 'critical')
  check(oldSummary.semantic_spot_check?.founding_count_exact === 0, 'Failed reviewer spot check recorded', '0/3 founding-team counts exact in the reviewer-reported spot check', checks, 'critical')
  check(visionResults.length === 313 && visionSummary.decks === 313, 'Visual candidate coverage', `${visionResults.length}/313 decks; ${visionSummary.pages_rendered_and_inspected} rendered pages`, checks)
  check(visionSummary.zero_counts_emitted === 0 && visionResults.every((result) => result.normalized.n_founding_team !== 0), 'Zero-as-absence safety', '0 zero founding counts; uncertainty is null', checks, 'critical')
  check(visionResults.every((result) => result.normalized.female_founders == null && result.normalized.female_titles == null), 'Female inference disabled', '0 machine-coded female fields; manual visual review required', checks)
  check(html.includes('Old output withdrawn.') && html.includes('Human fields remain blank') && !html.includes('Approve machine'), 'Review confirmation-bias controls', 'Old output withdrawn; blank human fields; no machine-approval action', checks, 'critical')
  const assets = await fsp.readdir(path.join(REVIEW_DIR, 'review-assets/pdfs')).catch(() => [])
  const pageAssets = await fsp.readdir(path.join(REVIEW_DIR, 'review-assets/pages')).catch(() => [])
  check(assets.filter((name) => name.endsWith('.pdf')).length === 313 && pageAssets.filter((name) => name.endsWith('.png')).length === visionSummary.pages_rendered_and_inspected, 'Manual review package', `313 PDFs; ${pageAssets.filter((name) => name.endsWith('.png')).length} rendered evidence pages`, checks)
  const failed = checks.filter((item) => item.status === 'failed')
  const validation = {
    generated_at: new Date().toISOString(),
    status: failed.length ? 'failed_controls' : 'passed_controls_semantic_gate_pending',
    decision: 'do_not_use_old_output; do_not_publish_or_aggregate_visual_candidate_until_10_a8_gate',
    checks,
    semantic_accuracy: {
      old_text_output: 'failed_and_invalidated',
      visual_candidate: 'pending_10_a8_manual_review',
      founding_count_exact_gate: 0.85,
      current_measured_agreement: null,
    },
    root_cause: [
      'Flattened OCR reading order discarded slide layout and person-card grouping.',
      'Nearby role tokens were mistaken for people and advisor-page context did not control classification.',
      'Missing evidence was emitted as zero instead of an abstention.',
      'Structural QA was incorrectly treated as semantic validation.',
      'The first review UI copied unvalidated guesses into human fields.',
    ],
    downstream_risk: 'Using the withdrawn counts can materially misstate team size, founders, advisors, C-suite composition, and female representation.',
  }
  await fsp.writeFile(path.join(TEAM_DIR, 'validation.json'), `${JSON.stringify(validation, null, 2)}\n`, 'utf8')
  process.stdout.write(`${JSON.stringify(validation, null, 2)}\n`)
  if (failed.length) process.exitCode = 1
}

await main()

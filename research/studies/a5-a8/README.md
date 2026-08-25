# A5/A8 paired-deck research

This study contains the earliest Trieval research: corpus extraction and source
audits, paired-deck codebooks, manual and multi-model comparisons, deterministic
scoring proxies, live judge/prompt calibration tests, direct-PDF pipeline tests,
the later 39-team cohort evaluation and audits, and the August local team-page
preprocessing and Thai/English OCR re-extraction.

## What was recovered

- The May 21 audit of 744 PDFs: text extraction, 99,364 embedded-image scan, and
  the initial 159-team comparison dataset.
- Drive inventories, downloads, validation, pair-readiness audits, strict source
  mapping, and the official 162-team ZIP audit/blind dataset build.
- Gemini direct-PDF samples and full 112-pair reports, three five-pair codebook
  pilots, the 125-row codebook, a repaired 42-row supplement, and the final
  complete 159-row merge.
- A structured five-pair case series, a 500-record five-model/five-judge/two-repeat
  manual pilot, and the two-workbook 159-team reconciliation audit.
- A one-pair, 35-variable manual A5/A8 coding report from May 31.
- Seven-pair, four-rubric deterministic version-sensitivity and six-judge proxy
  studies from June 28.
- Live Groq judge-differentiation and four score-health prompt algorithms.
- A nine-algorithm post-processing bakeoff.
- Groq, OpenAI, and DeepSeek calibrated-pipeline attempts and comparison.
- A five-PDF direct-multimodal versus two-stage pipeline bakeoff.
- Gemini direct-PDF Stage 1 tranches covering 35 PDFs.
- The Davoy two-PDF/three-judge cohort pilot.
- The 39-team/78-PDF batch, its independent quality audit, the unfinished
  isolated rerun, and the later provenance reconciliation.
- The complete 340-PDF / 6,834-page local Thai+English OCR reprocessing, two
  invalidated non-LLM composition passes, and the evidence-first Codex Team
  Composition Audit implemented in Trieval Desktop.

Every activity is listed separately in
[`../../EXPERIMENT_REGISTER.md`](../../EXPERIMENT_REGISTER.md).

## August team-data reprocessing

The August intake is summarized in
[`evidence/august-2026-team-data-intake/README.md`](evidence/august-2026-team-data-intake/README.md).
It separates the completed slide-text/OCR data-quality run from both invalidated
non-LLM composition outputs and the implemented, provider-run-pending Codex
replacement. The
execution result is in
[`evidence/august-2026-team-data-intake/execution-summary.md`](evidence/august-2026-team-data-intake/execution-summary.md).

## Layout

```text
pipelines/
  legacy-calibration/  June scoring, calibration, provider, and PDF experiments
  cohort-evaluation/   cohort planning, execution, isolated rerun, and audits
  dataset-and-review/  source-dataset construction and blind-review preparation
  slide-text-ocr/      local bilingual page extraction and QA
  team-page-coding/    two invalidated non-LLM passes retained for provenance
evidence/
  legacy-calibration/  reviewed summaries and aggregate outputs
  cohort-evaluation/   plans, audits, validation summaries, and pilot evidence
reports/
  legacy-pitch-workspace/ complete surviving June report tree
  manual-llm-pilot/       500-record pilot inputs, outputs, summaries, and memo
  web-cohort/              cohort run plans, results, and audits
  team-page-coding-2026-08/ technical report builder
```

The structured source and processed analysis trees are retained under
`data/raw/a5-a8` and `data/processed/a5-a8`; see `docs/research/README.md`.

## Running code

The cohort runner defaults to `data/raw/a5-a8/{A5,A8}` and writes new work under
`data/interim/a5-a8`. For a separately stored legacy workspace:

```bash
TRIEVAL_A5_A8_WORKSPACE=/absolute/path/to/workspace pnpm research:a5-a8:plan
```

The default command is a dry run. Paid evaluations still require the explicit
runner confirmation token and provider credentials described by `--help`.

Legacy calibration scripts also accept `TRIEVAL_A5_A8_WORKSPACE`. The provider
comparison report accepts `TRIEVAL_LEGACY_REPORTS`. Railway PDF upload requires
`TRIEVAL_RAILWAY_IDENTITY_FILE`; no private key path is stored in source.

## Validity warning: the full cohort batch

The 39-team archive is structurally complete—39 teams, 78 PDFs, 234 assignments,
1,170 rubric cells, and 3,042 subcriteria—but it is **invalidated as an
independent three-judge result**. The audit found identical reasons and slide
references across all 1,014 judge-triplet subcriterion groups, 86.1% template
reasons, a median panel range of 1.6, and a +14.22 same-judge discrepancy against
the valid pilot. Preserve it as forensic evidence; do not publish its aggregate
scores as final independent grading.

The isolated rerun did not complete any calls. Before a new cohort-scale run,
require a small quality gate with provider/model attestation, distinct judge
rationales, adequate panel variance, per-call provenance, and reproducibility
against the pilot.

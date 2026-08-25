# Trieval research and data map

## Canonical record

The scientific history is not represented by folder names alone. It has three
linked layers:

1. `research/catalog/experiments.json` — canonical structured register of 104
   activities, including three retained planned protocols with zero completed
   observations or calls.
2. `research/EXPERIMENT_REGISTER.md` — generated detailed chronological record,
   including design, sample, completion, results, limitations, code, and evidence.
3. `data/manifests/artifact-inventory.json` — SHA-256 inventory of every tracked
   research code file, evidence item, report, paper, structured dataset, export,
   and archived note in scope.

The portable human-facing audit is
`research/reports/experiment-history/report.html`.

## Research eras

| Era | Activities | Content |
|---|---:|---|
| Dataset construction and foundational studies | 32 | 744-file extraction audits, Drive acquisition, pair readiness, Gemini codebooks, final 159-row merge, five-pair structured comparison, 500-record manual multi-model pilot, workbook reconciliation, blind dataset builds, the unexecuted crossed re-scoring protocol, and the planned Thai/English OCR re-extraction |
| A5/A8 coding and calibration | 19 | Manual coding, deterministic proxies, judge/prompt algorithms, provider benchmarks, multimodal/direct-PDF tests, and the planned team-page human-machine reliability study |
| Model reliability and sensitivity | 41 | Provider, prompt, persona, representation, memory, counterfactual, rubric-mode, and model-tier studies |
| Cohort scale evaluation and provenance | 5 | Pilot, full cohort run, quality audit, isolated rerun, and provenance reconciliation |
| Desktop blind-review study | 7 | Two- and ten-pair pilots, concurrency stress, compatibility, full 162-pair run, AI-human analysis, and sequence analysis |

Status is part of the record. Partial, blocked, and invalidated work remains
listed; the planned protocol is explicitly separated from empirical work, and
structural completion is never presented as scientific validity.

## Full report locations

- `research/studies/a5-a8/reports/legacy-pitch-workspace` — complete surviving
  June calibration/provider report tree, including HTML, Markdown, CSV, JSON,
  DOCX, SQLite, and report assets.
- `research/studies/a5-a8/reports/manual-llm-pilot` — raw model Markdown, prompt
  packages, the normalized 500-record CSV, validation/model/judge/deck summaries,
  charts, and final PDF memo.
- `research/studies/a5-a8/reports/web-cohort` — cohort plans, prompt/profile,
  pilot/full results, cost/retry/judge-overlap audits, and isolated-run outputs.
- `research/studies/model-reliability/reports/trieval-experiment` — full July
  experiment workspace reports and tables, including model runs and PDF report
  variants.
- `research/studies/model-reliability/reports/evaluation-lab` — evaluation-lab
  outputs.
- `research/studies/blind-review/reports` — desktop pilot, full-study, export,
  submission, SQLite/report, and analysis deliverables.
- `research/literature/papers` — all five recovered scientific papers used as the
  background library.
- `research/protocols` — scientific protocols that survived even when the planned
  run did not occur.

## Data locations

### Structured source material

`data/raw/a5-a8/source-workspace` contains the source workbooks, instructions,
rosters, pair plans, OCR text, manual-review notes, the five-pair structured
results package, comparison reports, and blind-review interface files. Raw here
means closest retained structured source; participant PDFs are intentionally
excluded.

### Processed research data

`data/processed/a5-a8/working-analysis` contains the recovered extraction
summaries, inventories, manifests, pair audits, codebook datasets, per-deck and
per-pair model caches, manual repairs, official ZIP audit, and blind-build keys.

`data/processed/model-reliability/trieval-results` contains normalized model
reliability outputs recovered from the web workspace.

### Exports

`data/exports/a5-a8` contains cohort workbooks/tables and the packaged evaluation
results ZIP. `data/exports/model-reliability` contains the recovered CSV export
set.

## Reproducibility code

- `research/studies/a5-a8/pipelines/dataset-and-review` — acquisition, extraction,
  matching, codebook, repair, workbook, manual-pilot, and blind-dataset tools.
- `research/studies/a5-a8/pipelines/legacy-calibration` — early score and provider
  experiments.
- `research/studies/a5-a8/pipelines/cohort-evaluation` — cohort execution and
  audits.
- `research/studies/model-reliability/pipelines` — July experiment runners,
  controlled studies, analysis, charts, and final reports.
- `research/studies/blind-review/pipelines` — pilot/full study analysis, sequence
  checks, SQLite extraction, and report builders.

## Deliberate exclusions

The migration does not duplicate tens of gigabytes of participant PDFs, rendered
page images, deployment copies, `node_modules`, Rust targets, application build
outputs, or provider credentials. The raw source workspaces remain untouched.
Participant PDFs may also carry confidentiality or redistribution constraints.

This is not an excuse for missing science: their structured inventories,
checksums, selection/pair manifests, processed outputs, analysis caches, reports,
and reproducibility code are retained wherever they survived. The exclusions are
enumerated in the checksum inventory rather than hidden.

## Commands

```bash
pnpm research:build-inventory
pnpm research:validate-inventory
pnpm research:build-catalog
pnpm research:validate
```

Run the inventory builder before the catalog builder when files have been added
or removed. Both validation commands fail when generated records are stale.

## Scientific interpretation rules

1. Dataset acquisition and repair decisions are scientific activities when they
   determine the analyzed sample.
2. Smoke tests, deterministic proxies, live experiments, audits, and derived
   analyses must retain their distinct labels.
3. A model identifier copied from run configuration is not provider attestation.
4. A complete output table does not establish judge independence, accuracy, or
   calibration.
5. Classification, exact-score agreement, correlation, ranking stability, and
   decision utility are different outcomes.
6. Consequential claims require a declared human target, repeat design, and
   appropriate inter-rater analysis.

# Trieval research

This directory is the monorepo home for Trieval's experiments, protocols,
reproducibility code, curated evidence, and research reports. It is deliberately
separate from `apps/`: the applications may implement validated product behavior,
but they must not treat an experiment output as production configuration.

## Start here

- [`EXPERIMENT_REGISTER.md`](EXPERIMENT_REGISTER.md) is the detailed, chronological
  human-readable inventory.
- [`catalog/experiments.json`](catalog/experiments.json) is the canonical structured
  source for all 104 activities, including three clearly labeled planned
  protocols with no completed run.
- [`reports/experiment-history/report.html`](reports/experiment-history/report.html)
  is the self-contained audit report.
- [`catalog/experiments.csv`](catalog/experiments.csv) is the spreadsheet-friendly
  export.
- [`../data/manifests/artifact-inventory.json`](../data/manifests/artifact-inventory.json)
  checksums the full tracked research corpus.

Regenerate the register, CSV, summary, and report artifact with:

```bash
pnpm research:build-catalog
pnpm research:validate
pnpm research:build-inventory
pnpm research:validate-inventory
```

The HTML package is produced from the canonical artifact rather than authored
independently.

## Publish to the admin experiment library

The repository remains the scientific source of truth. Migration
`infra/supabase/migrations/48_create_research_catalog.sql` creates the read-only
research projection and private `research-artifacts` bucket used by the web app.

Preview the publication mapping without database access:

```bash
pnpm research:publish:dry-run
```

After applying migration 48 and configuring `NEXT_PUBLIC_SUPABASE_URL` plus
`SUPABASE_SERVICE_ROLE_KEY` in `apps/web/.env.local`, publish metadata only or
the complete approved artifact set:

```bash
pnpm research:publish --metadata-only
pnpm research:publish
```

Raw lifecycle files are indexed for provenance but are not uploaded by default.
An operator must set `TRIEVAL_RESEARCH_UPLOAD_RAW=1` deliberately to include
them. Every publication records the Git commit, catalog/inventory checksums, and
reconciled experiment, run, artifact, and link counts.

## Study map

| Study | What it contains | Current evidence status |
|---|---|---|
| [`studies/a5-a8`](studies/a5-a8/README.md) | May/June extraction and acquisition audits, paired-deck codebooks, manual multi-model pilot, calibration, cohort evaluation, provenance audits, and the planned August team-page/OCR follow-ups | Mixed: complete datasets and valid pilots/calibration; full cohort batch invalidated; August follow-ups not yet run |
| [`studies/model-reliability`](studies/model-reliability/README.md) | July provider, prompt, persona, memory, representation, counterfactual, rubric, and model-tier tests | Core completed research suite; limited to seven primary decks and no human truth set |
| [`studies/blind-review`](studies/blind-review/README.md) | August desktop pilots, stress tests, 162-pair study, AI-human and sequence analyses | Execution/classification evidence complete; scoring-reliability replication required |
| [`literature`](literature/README.md) | Five recovered literature PDFs, checksummed index, and internal synthesis | Research foundation only; not counted as local experiments |

## Directory contract

Each study uses:

- `pipelines/` for portable source code;
- `evidence/` for reviewed, safe-to-commit plans, summaries, aggregate tables,
  audit files, and report assets;
- `reports/` for the complete surviving report/output tree recovered from the
  original workspace;
- its `README.md` for inputs, commands, validity status, and known gaps.

Participant PDFs, extracted-page duplicates, credentials, and deployment/build
copies remain excluded. Structured source workbooks, analysis-ready datasets,
model caches, and final exports are retained under the data lifecycle:

```text
data/raw/<study>/       immutable local inputs
data/interim/<study>/   resumable runs and unreviewed outputs
data/processed/<study>/ reviewed analysis-ready datasets
data/exports/<study>/   publication candidates
```

See [`../docs/research/README.md`](../docs/research/README.md) for the complete
report/data map and deliberate exclusions.

Use `TRIEVAL_A5_A8_WORKSPACE` when the legacy A5/A8 workspace is stored outside
the default `data/raw/a5-a8` location. Provider credentials remain environment
variables; machine-specific private paths are not executable defaults.

## Evidence rules

1. Every catalog record must point to an existing pipeline and evidence path.
2. Failed, blocked, partial, and invalidated activities remain visible.
3. A deterministic proxy, smoke test, compatibility check, audit, or derived
   analysis is never relabeled as a live experiment.
4. Historical evidence may retain old paths as immutable provenance, but new
   executable code must use repository-relative paths or documented environment
   variables.
5. No consequential score should be called reliable without a declared human
   calibration target and an appropriate repeat/inter-rater design.

# Trieval data workspace

This directory is the retained data layer for Trieval research. It now contains
the recovered structured source workbooks, OCR text, pair plans, review notes,
processed extraction/model outputs, analysis caches, and final exports that are
required to understand and reproduce the surviving work.

## Lifecycle

- `raw` — closest retained structured source material exactly as received;
  participant pitch-deck PDFs are excluded.
- `interim` — extracted, normalized, rendered, or partially processed data.
- `processed` — reproducible analysis-ready datasets.
- `exports` — generated workbooks, reports, bundles, and delivery packages.
- `manifests` — tracked provenance, checksums, expected files, and lineage.
- `samples` — small non-sensitive fixtures suitable for tests.

## Current retained collections

- `raw/a5-a8/source-workspace` — source spreadsheets, instructions, rosters,
  notes, OCR text, comparison reports, five-pair structured results, and blind
  review interface files.
- `processed/a5-a8/working-analysis` — extraction results, Drive/ZIP inventories,
  validation and pairing audits, codebook outputs, model caches, repair records,
  final 159-team merge, and blind-review build metadata.
- `processed/model-reliability/trieval-results` — recovered normalized July
  reliability results.
- `exports/a5-a8` and `exports/model-reliability` — workbooks, CSV tables, and
  delivery packages.
- `manifests/artifact-inventory.{json,csv}` — generated path, size, collection,
  classification, and SHA-256 for every tracked research artifact in scope.

Build and validate the inventory with:

```bash
pnpm research:build-inventory
pnpm research:validate-inventory
```

## Required manifest fields

Each imported collection should record:

- stable collection identifier;
- original location and acquisition date;
- owner or custodian;
- privacy classification;
- relative path;
- byte size;
- SHA-256 checksum;
- media type;
- lifecycle stage;
- parent/source checksum when derived;
- generating command and software version when derived.

Do not rename or delete current cohort material until a manifest proves which
copy is authoritative and which files are exact duplicates.

## Excluded raw material

Participant PDFs, duplicated upload batches, rendered page images, build outputs,
and provider credentials are not committed. The source workspaces remain
untouched, and structured inventories/manifests retain the evidence needed to
identify the analyzed files. Any future PDF import requires privacy,
redistribution, and de-identification review.

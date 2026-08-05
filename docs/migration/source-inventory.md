# Trieval migration source coverage

## Coverage result

The migration was re-audited against every sibling workspace and loose research
folder on 2026-08-05. The monorepo now retains 102 research activities, including
one explicitly unexecuted protocol, and 3,259 checksummed research artifacts.
The original workspaces remain untouched.

Machine-readable file-level coverage is in
`data/manifests/artifact-inventory.json`; source-workspace disposition is in
`data/manifests/source-workspace-coverage.json`.

## Imported with Git history

- The complete tracked `vcdeck` repository was cloned at commit `4ca3703`.
- Web product files and product reports were moved to `apps/web` with history.
- The OCR service was moved to `services/ocr`.
- Supabase migrations and manual SQL were moved to `infra/supabase`.

## Desktop snapshot and scientific outputs

The previously unversioned `trieval-desktop` source was copied to
`apps/desktop`. Its pilot, full-study, submission, SQLite, HTML, PDF, CSV, JSON,
and analysis outputs were copied to `research/studies/blind-review/reports`.
Directory comparison found no differences except discarded `.DS_Store` files.

Excluded desktop material is generated or sensitive: `node_modules`, `dist`,
`src-tauri/target`, generated schemas, temporary render directories, and
`src-tauri/private/TriEval.shared.env`. The example template was retained; no
credential values were copied.

## Pitch-deck research workspace

The 22 GB pitch-deck workspace was split by scientific role:

- all 10 external analysis scripts plus 32 dataset/review scripts are under the
  A5/A8 pipelines;
- the complete `reports` tree is byte-identical under
  `research/studies/a5-a8/reports/legacy-pitch-workspace`;
- the manual five-model pilot, web cohort reports, pilot memos, and final Cohort 4
  provenance PDF are retained in report directories;
- source workbooks, instructions, OCR text, notes, pair plans, the five-pair
  structured package, comparison appendices, and blind interface files are under
  `data/raw/a5-a8/source-workspace`;
- 2,422 processed files retain extraction rows, inventories, audits, codebook
  tables, model caches, repairs, and official dataset metadata;
- A5/A8 final exports and the delivery ZIP are under `data/exports/a5-a8`.

The four legacy Python analysis scripts were intentionally made portable by
replacing hard-coded machine paths; the six JavaScript analysis scripts remain
byte-identical to their originals.

## Web research and literature

The complete web cohort, evaluation-lab, and `trieval-experiment` report trees
were copied into their study report directories. Published findings,
reproducibility, and sensitivity PDFs are retained. The normalized result
workbook and CSV export are under `data/processed/model-reliability` and
`data/exports/model-reliability`.

All five literature PDFs were copied byte-for-byte to
`research/literature/papers` and remain checksum-indexed.

## Loose research material

- Eight legacy VC Deck notes were copied to `docs/archive/legacy-vcdeck`.
- The crossed AI-versus-human re-scoring protocol was copied to
  `research/protocols` and marked `planned`, not presented as a completed run.
- The loose Cohort 4 provenance PDF was copied into its complete report package.
- The eight `Cohorts` ZIP archives remain outside Git as raw participant source;
  their extracted official dataset is represented by the 340-PDF manifest,
  pair audit, duplicate review, and final 162-pair build metadata.
- `tmp/pdfs` contains report-render QA copies; the final report is retained and
  the repeated page images are excluded.
- `env` is unrelated ENVS1401 coursework and is out of scope.
- empty `src`, `supabase`, and `temp-next` folders contain no recoverable work.

## Deliberate binary exclusions

The migration does not duplicate participant deck PDFs, the eight 2.9 GB source
ZIPs, 18 GB of download duplicates, rendered page images, deployment copies,
application dependencies, build products, caches, or credentials. These are not
missing scientific reports: the associated inventories, hashes, pairing
decisions, processed outputs, results, and final reports are retained. Any future
raw-PDF import requires privacy and redistribution approval.

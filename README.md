# Trieval

Trieval is a workspace for repeatable AI and human evaluation. This monorepo
contains the hosted web product, the local-first desktop experiment runner, the
OCR service, shared evaluation contracts, and reproducible research studies.

## Repository map

- `apps/web` — Next.js and Supabase product for teams, cohorts, submissions,
  reviewers, and evaluation workflows.
- `apps/desktop` — Tauri, React, Rust, and SQLite application for local
  evaluation experiments.
- `services/ocr` — Modal-hosted DeepSeek OCR service used by the web product.
- `infra/supabase` — ordered Supabase migrations and explicitly manual SQL.
- `packages` — versioned cross-product contracts and brand primitives.
- `research/studies` — study-specific pipelines, curated evidence, and complete
  recovered report trees.
- `research/EXPERIMENT_REGISTER.md` — canonical detailed history of all
  recovered experiments, pilots, audits, failures, and derived analyses.
- `data` — structured source material, processed datasets, exports, checksums,
  and boundaries for excluded participant files.
- `docs` — web, desktop, research, repository architecture, and decisions.

The web and desktop applications are independently deployable. A monorepo does
not make either application a runtime dependency of the other.

## Prerequisites

- Node.js compatible with the application packages
- pnpm 10.13.1
- Rust and Cargo for the desktop native application
- `uv` for the OCR Python environment

## Common commands

```bash
make help
make dev-web
make check
make desktop-installer
make deploy-web

pnpm install -r
pnpm check
pnpm run test:desktop:rust
pnpm run validate:structure
pnpm run research:validate-inventory
pnpm run research:validate
```

Start with `docs/README.md` for product and research documentation.
Application-specific setup remains in `apps/web/README.md`,
`apps/desktop/README.md`, and `services/ocr/README.md`.

Research starts at `research/README.md`. The generated portable history report
is `research/reports/experiment-history/report.html`.

## Research and data

The monorepo currently tracks 102 recovered scientific activities and 3,259
checksummed research artifacts. It includes complete surviving report trees,
structured source workbooks, processed model outputs and caches, exports, and the
five-paper literature library. Participant PDFs, rendered-page duplicates,
credentials, deployments, dependency trees, and build caches remain excluded.
See `docs/research/README.md` and `data/README.md` for the exact boundary.

## Migration status

This repository is the canonical Trieval monorepo. It was assembled
non-destructively from the existing `vcdeck` workspaces, which remain available
as migration provenance.

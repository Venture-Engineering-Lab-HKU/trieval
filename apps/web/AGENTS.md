# Repository Rules For Agents

This file is mandatory context for future agent work in this repo. Keep the structure clean before adding features.

## Required Current Architecture

Read `../../design.md` first for visual intent and owner approval boundaries.
The owner rejected the restructuring's visual changes, including replacement of
the global top navbar with a sidebar. Current shared primitives and historical
slice notes are implementation evidence, not approved design. Preserve the
documented design; any visible change or restoration requires explicit approval.

Before implementation, read `docs/architecture/README.md`,
`docs/architecture/feature-development-contracts.md`,
`docs/architecture/styling-system.md` and the latest
`docs/architecture/production-boundary-closeout.md`. Follow their existing
ownership, styling, authentication, read-state, transaction, upload, export and
score-provenance contracts. Read the relevant feature responsibility map from
the index rather than reopening historical phase/slice checklists.

The current folder/file/route inventory is at
`../../docs/architecture/repository-inventory/README.md`. Agent/checkpointer and
LangGraph changes plus migration 49 remain paused. Migration 52 is corrected
but unapplied; local test success is not live authorization or release sign-off.

## Root Directory

The repo root is only for project entrypoints and config:

- Allowed: `README.md`, `SETUP.md`, `AGENTS.md`, package/config files, lockfiles, framework config.
- Do not add CSV, JSON reports, screenshots, throwaway markdown plans, SQL scratch files, or generated outputs to root.
- Raw/import data belongs in `data/imports/<domain>/`.
- Reports and experiment outputs belong in `reports/<topic>/`.
- Product notes and plans belong in `docs/`, usually `docs/plans/` or `docs/archive/`.
- Manual SQL belongs in `../../infra/supabase/manual/`; real schema changes belong in `../../infra/supabase/migrations/`.
- Images used only for documentation belong in `docs/assets/`.

Never create files named like `route 2.ts`, `branches 2.ts`, `Untitled.png`, `final-final`, `copy`, or other backup variants. Resolve the ownership instead.

## App Routes

- Next.js app routes live under `src/app`.
- User-facing routes belong under `src/app/user`.
- Admin routes belong under `src/app/admin`.
- API routes belong under `src/app/api`, grouped by audience and domain.
- Dev-only APIs must stay under `src/app/api/dev` and must be disabled in production.
- Do not add root-level test pages like `/ocr-test`, `/pdf-method-test`, or `/deck-analysis-test`.

## Components

Shared components are grouped by feature:

- `src/components/layout`
- `src/components/admin`
- `src/components/analytics`
- `src/components/assistant`
- `src/components/evaluation`
- `src/components/settings`
- `src/components/submissions`
- `src/components/teams`
- `src/components/ui`

Do not put new product components directly in `src/components`. Only feature folders and `ui` primitives belong there.

## Library Code

Domain code belongs in owned folders:

- `src/lib/evaluation` for evaluation orchestration, scoring, prompts, judges.
- `src/lib/evaluation-agent` for the production evaluation agent pipeline.
- `src/lib/assistant` for the existing Scout runtime, surface agents, tools and approvals.
- `src/lib/profiles` for profile and settings domain logic.
- `src/lib/workspace` for cohorts, submissions, comparison groups, and branch domain logic.
- `src/lib/llm` for provider wrappers and provider registry.
- `src/lib/media` for PDF/video/audio/visual processing.
- `src/lib/ocr` for OCR integration.
- `src/lib/versions` for version formatting utilities.
- `src/lib/exports` for shared safe CSV serialization and bounded export reads. The PDF report export belongs to `src/lib/evaluation/reports`.
- `src/lib/research` for published research catalog/detail contracts and reads.
- `src/lib/observability` for existing tracing configuration and redaction.

Do not add broad, generic files to `src/lib` unless they are true cross-cutting infrastructure.

## Assistant Feature Rules

- The current assistant code lives in:
  - `src/components/assistant`
  - `src/lib/assistant` (runtime, tools, approvals, observability and surfaces)
  - `src/app/api/user/evaluation-profile-assistant`
  - `src/app/api/user/dashboard-assistant`
- The old `src/lib/evaluation-profile-assistant` folder does not exist. Preserve
  the API path compatibility; do not recreate that old implementation folder.
- Do not recreate `product-assistant` as a parallel feature without an approved architecture.
- Attachments must be message-scoped. Do not treat every later message as if it re-attached the same file.
- The assistant must answer normal conversational/product questions before forcing profile creation.
- Do not use brittle fixed-intent maps as the main architecture. Reuse the
  existing `src/lib/assistant` runtime/surface/tool owners; a broader rewrite
  requires separate approval. The current owner pause includes LangGraph,
  checkpoint/worker/report-publication changes and migration 49 rollout.
- Human approval is required before saving generated profiles, rubrics, judge groups, or prompt changes.

## Shared Implementation Contracts

- Use `components/layout` for the single shell/main landmark, named page widths,
  headers/sections and truthful page/interior states; `components/ui` owns shared
  controls, native dialog lifecycle and optional deferred charts.
- `src/app/globals.css` owns web tokens/geometry. Use semantic utility pairs and
  `cn()`; do not add per-feature palettes, button variants or duplicated shells.
- Keep route/gate, controller, transport/read, pure model and presentation
  responsibilities separate where applicable; do not create unnecessary layers.
- Reuse `lib/api-client.ts` for actor-scoped same-origin auth transport/cache.
  Server role checks and DB/RLS scope are required independently of UI gates.
- Manual profile writes use migration 50; workspace writes use the acknowledged
  migration-51 RPC commands. Never compensate an unknown commit by deleting files
  or revert to independent writes when the RPC is unavailable.
- CSV exports share `lib/exports`; score axes/averages follow stored provenance
  from `lib/evaluation/reports/score-scale.ts`, not guessed multiplication.
- Supabase owns `storage.objects`: manage policies through supported SQL admin
  permissions, verify its existing RLS, never alter table ownership/managed DDL.
  Deck buckets are private after migration 55: read material only through
  `lib/workspace/material-storage-server.ts` (server) or `useMaterialUrl`/
  `MaterialLink` (browser), never a raw `decks.file_url`.

## Validation

Before handing off a structural change:

- Run `pnpm exec tsc --noEmit`.
- Run `git diff --check`.
- Scan for numbered copy files: `rg --files | rg ' [0-9]+\\.(ts|tsx|js|jsx)$'`.
- Scan for empty `src` folders: `find src -type d -empty`.
- Do not run a dev server unless the user explicitly asks.

If lint fails before checking code because the Next ESLint parser cannot resolve from pnpm, report that as tooling failure separately from code validation.

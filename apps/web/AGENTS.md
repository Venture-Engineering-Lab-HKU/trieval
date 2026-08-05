# Repository Rules For Agents

This file is mandatory context for future agent work in this repo. Keep the structure clean before adding features.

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
- `src/lib/evaluation-profile-assistant` for the current profile assistant feature.
- `src/lib/profiles` for profile and settings domain logic.
- `src/lib/workspace` for cohorts, submissions, comparison groups, and branch domain logic.
- `src/lib/llm` for provider wrappers and provider registry.
- `src/lib/media` for PDF/video/audio/visual processing.
- `src/lib/ocr` for OCR integration.
- `src/lib/versions` for version formatting utilities.

Do not add broad, generic files to `src/lib` unless they are true cross-cutting infrastructure.

## Assistant Feature Rules

- The current profile assistant code lives only in:
  - `src/components/assistant`
  - `src/lib/evaluation-profile-assistant`
  - `src/app/api/user/evaluation-profile-assistant`
- Do not recreate `product-assistant` as a parallel feature without an approved architecture.
- Attachments must be message-scoped. Do not treat every later message as if it re-attached the same file.
- The assistant must answer normal conversational/product questions before forcing profile creation.
- Do not use brittle fixed-intent maps as the main architecture. If a broader assistant is approved, create a proper module under `src/lib/assistant` with explicit `state`, `context`, `llm`, `router`, `tasks`, `capabilities`, `graph`, and `evals` folders.
- Human approval is required before saving generated profiles, rubrics, judge groups, or prompt changes.

## Validation

Before handing off a structural change:

- Run `pnpm exec tsc --noEmit`.
- Run `git diff --check`.
- Scan for numbered copy files: `rg --files | rg ' [0-9]+\\.(ts|tsx|js|jsx)$'`.
- Scan for empty `src` folders: `find src -type d -empty`.
- Do not run a dev server unless the user explicitly asks.

If lint fails before checking code because the Next ESLint parser cannot resolve from pnpm, report that as tooling failure separately from code validation.

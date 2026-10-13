# Trieval Repository Rules

These rules apply across the monorepo. A nested `AGENTS.md` may add stricter
application-specific rules.

## Current architecture and future work

- Read `design.md` before web UI work, including refactors. It records the
  pre-restructuring design and owner-required preservation/approval rules.
  The collapsible sidebar is owner-approved (13 October 2026, recorded in
  `design.md`); other geometry/style changes from the restructuring are not.
  Do not change visible design or restore older UI without explicit owner approval;
  phase/cleanup/component-consolidation approval is not redesign permission.
- Start with `docs/architecture/monorepo.md` for repository boundaries.
- Before changing the web app, read `apps/web/docs/architecture/README.md`,
  `feature-development-contracts.md`, `styling-system.md` and
  `production-boundary-closeout.md` in that architecture directory.
- `docs/architecture/repository-inventory/README.md` links the complete folder
  tree, line/size rankings, route list and reproducible counting definitions.
  Regenerate it after file/folder/documentation changes with
  `tooling/build-codebase-inventory.mjs`; do not edit generated rankings by hand.
- Keep implementation, migration application, full build, deployment and live
  acceptance separate. Migration 52 is corrected but unapplied; 50/51 are
  owner-confirmed applied, not independently verified. Preserve the pause on
  LangGraph/agent/checkpointer changes and migration 49.
- Web hosting stays within Vercel Hobby and Supabase Free; no new paid service,
  browser/dev-server session or provider-backed check without explicit approval.

## Ownership boundaries

- Deployable products live in `apps/`.
- Independently deployed backend utilities live in `services/`.
- Cross-product, versioned contracts live in `packages/`.
- Supabase schema and operator-run SQL live in `infra/supabase/`.
- Study code and curated study artifacts live in `research/studies/`.
- Raw and generated study data lives under the ignored lifecycle folders in
  `data/`.
- Repository-wide architecture and decisions live in `docs/`.

Applications may depend on packages. Packages must not depend on application
code. Research code may consume published contracts but must not import private
application internals.

## Data and credentials

- Never commit student submissions, private source documents, provider tokens,
  OAuth material, shared application secrets, or production environment files.
- Keep raw inputs immutable.
- Record provenance and SHA-256 checksums before relocating research data.
- Do not delete a possible duplicate until its hash and retained source of truth
  have been verified.

## Structural changes

- Prefer `git mv` for tracked material so history remains reviewable.
- Do not combine a large relocation with behavioral refactoring.
- Update active documentation and validation commands whenever a path moves.
- Keep generated outputs, dependency trees, caches, and virtual environments
  out of Git.

## Validation

Run the checks proportional to the changed area:

- Root structure: `pnpm run validate:structure`
- Web: `pnpm run check:web` and `pnpm run lint:web`
- Desktop frontend: `pnpm run check:desktop`
- Desktop native: `pnpm run test:desktop:rust`
- OCR: use `uv` from `services/ocr`; do not install Python packages globally.

Do not run provider-backed integration tests or a development server unless the
user explicitly requests them.

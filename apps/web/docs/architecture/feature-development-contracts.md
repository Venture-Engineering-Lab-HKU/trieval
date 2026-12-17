# Feature development contracts

This is the current non-agent implementation contract, checked against source on
2026-10-11. Read [styling](styling-system.md) and the
[latest closeout](production-boundary-closeout.md) with it. Existing source is
preserved; this documentation does not authorize another refactor or rollout.

Visual intent and approval are governed by [design.md](../../../../design.md).
The owner rejected the restructuring's visual changes; existing shared UI
patterns are not automatically approved design. Preserve the documented earlier
language and obtain approval before any visible change or restoration. Technical
phase, refactor or feature approval does not authorize surrounding-screen redesign.

## Repository ownership

| Location | Responsibility | Boundary |
|---|---|---|
| `apps/web` | Next.js 15 / React 19 / TypeScript hosted workspace | Vercel + Supabase; server/provider credentials never enter browser code |
| `apps/desktop` | Tauri / React / Rust / SQLite local experiment product | Independent auth, persistence and release lifecycle; read its own AGENTS.md |
| `services/ocr` | Existing Python/Modal OCR integration | Separate optional runtime; do not activate a new hosted/paid service |
| `infra/supabase/migrations` | Ordered schema/RLS/RPC migrations | Real DB changes, not route-local SQL or automatic historical snapshot replay |
| `infra/supabase/manual` | Explicit operator scripts and schema references | Not a certified fresh-database bootstrap |
| `packages` | Reserved portable evaluation contracts and brand tokens | Current READMEs describe future consolidation, not an implemented shared runtime/token library |
| `research/studies` | Reproducible pipelines, curated evidence, complete reports | No production import of research outputs/private application internals |
| `data` | Versioned manifests/structured inputs/processed data/exports and ignored lifecycle areas | Raw evidence is immutable; do not alter published scientific meaning |
| `docs`, `tooling` | Repository architecture/decisions and repeatable checks | App-specific guidance remains beside the app |

The inventory lists every in-scope folder and file, including versioned data and
research binaries. Dependencies, generated caches and private inputs are excluded
explicitly. Do not confuse a large dataset with a large application module.

## Web dependency and responsibility direction

```text
app/page.tsx: route parameters + actor gate + composition
    -> feature controller/hook: activation, local state, commands, recovery
        -> client/read adapters: transport, parsing, coverage, acknowledgements
            -> authenticated API/RPC: server checks + authorized persistence
        -> pure contracts/draft/model/projection helpers
    -> components/<feature>: render state, controls, panels, tables
        -> components/layout + components/ui: shared geometry and primitives
```

Use these existing patterns when they fit; do not manufacture every listed file
for a small feature. Some legacy creation/agent/workflow containers are still
large; this is the desired responsibility boundary, not a claim that every route
is already tiny. Do not move logic merely to satisfy a line-count threshold.

| Owner | Put here | Do not put here |
|---|---|---|
| `src/app/user`, `src/app/admin` | App Router entries and route-context gates | A second navigation shell or duplicated feature UI |
| `src/app/api/<audience>/<domain>` | Request validation, server authorization and command composition | Provider secrets in browser modules; public arbitrary SQL endpoints |
| `src/components/<feature>` | Screens, panels, dialogs, accessible data tables | Independent palettes, SDK reads in reusable presentational owners |
| `src/components/layout` | App shell, navigation, frame/header/state/section primitives | Feature-specific database rules |
| `src/components/ui` | Shared controls and native dialog lifecycle | Business persistence or approval decisions |
| `src/lib/workspace/<domain>` | Dashboard, submissions, teams, comparisons, analytics, membership | Evaluation score provenance or an unrelated generic dumping ground |
| `src/lib/profiles` | Profile/rubric/instruction drafts, validation, editor clients/manual save | A parallel profile model that loses history/ownership |
| `src/lib/evaluation/reports` | Report DTOs, reads, evidence/projection and stored score provenance | Submission branch/version ownership |
| `src/lib/evaluation/admin-results` | Admin result selection/read/export/controller | A second shared CSV encoder |
| `src/lib/exports` | CSV cell/header safety and bounded export paging | Feature authorization or invented normalization |
| `src/lib/research` | Catalog/detail contracts and authenticated published-artifact reads | Promotion of partial/caveated studies to validated production evidence |
| `src/lib/assistant` | Existing runtime, surface agents, tools, approvals and observability | New agent work while the owner has paused it |
| `src/lib/evaluation-agent` | Existing evaluation pipeline and the explicitly approved [judge-owned default Pitch Deck contract](judge-owned-pitch-agent.md) | A silent LangGraph/durability/scoring rewrite outside that approved contract |
| `src/lib/llm`, `media`, `ocr`, `observability` | Existing provider/material/trace adapters | Newly activated paid services or leaked input/credential logging |

`src/lib/evaluation-profile-assistant` no longer exists. The profile assistant API
name remains for compatibility; it calls the current `src/lib/assistant` owners.
Do not recreate the removed module or a parallel `product-assistant` feature.

## Current product flows

| Flow | How the existing owners cooperate |
|---|---|
| Sign-in and navigation | Supabase Auth supplies the session; AuthProvider resolves the matching profile; role/context gates and the navigation model choose visible routes; each API/database operation independently checks authority |
| Submission and versions | Personal/team/cohort intake obtains fresh Storage objects; the acknowledged workspace RPC creates material and version/branch relationships; domain reads project the permitted submission/version detail |
| Evaluation configuration | Profile controllers hold the local rubric, instructions and judge selection draft; preflight validates it; an explicit manual Save uses migration 50 rather than persisting each form section independently |
| AI evaluation and reports | Authorized evaluation endpoints dispatch the existing job runner; material/provider/reviewer/aggregation/persistence modules produce job/report records; report readers expose completed published-job outputs and compatible score provenance |
| Human review | Assignment-scoped endpoints and views retain drafts and submitted human rubric results; reviewers do not gain cohort/job management merely by receiving an assignment |
| Comparison, exports and analytics | Cohort-scoped comparison/result readers obtain canonical parent-linked records; pure projections feed screens/tables; bounded CSV owners serialize complete authorized sources; optional plots consume the same values |
| Scout assistance | Profile-editor/dashboard surfaces pass message-scoped context to the shared assistant runtime/tools; approval decisions govern proposed local draft patches; the editor's explicit Save remains the manual persistence command |
| Research catalog | Authorized catalog/detail readers expose deliberately published activities, artifacts and provenance; signing/preview actions do not promote partial, caveated or invalidated work to valid scientific findings |

The existing evaluation dispatcher uses Next's request-lifetime `after` support,
not a crash-durable worker/checkpointer. PDF/video/audio/OCR integrations and
legacy/direct reviewer formats coexist; actual usable providers depend on server
configuration. Do not enable a provider, change model/prompts, run inference or
rewrite the runner merely to document this flow. Agent durability, publication
and LangGraph work remain separately paused.

## Read and client-state contracts

- Pure `contracts`, `draft`, `model` and projection modules do not fetch. Client
  adapters own endpoint/SDK shape validation; controllers own read activation,
  selected entity, drafts and command lifecycle. Views consume those states.
- Authorization hydration, first load, successful empty, filtered no matches,
  unavailable, forbidden and command failure are distinct. A failed source must
  not become successful zero/empty/default output.
- Actor/selection/request generations invalidate obsolete completion, including
  A-to-B-to-A selection and same-entity retry. Suppressing stale UI does not
  cancel server-side inference or guarantee concurrent React scheduling.
- Keep drafts on failed saves and disclose recovery. Use an immediate command
  latch where duplicate clicks can precede React state updates. A visible disabled
  button is not server idempotency or a transaction.
- `lib/api-client.ts` owns same-origin bearer transport and actor-revision GET
  caching. Current allowlisted reads have a 10-second TTL and 80-entry cap.
  Auth changes invalidate old actors; mutations invalidate before and after;
  explicit recovery uses `cache: 'no-store'`. Do not replace this with an
  unscoped module-level cache or send the bearer token to third-party URLs.

## Authentication and authorization

`components/layout/auth-provider.tsx` owns browser hydration/profile state.
`hooks/use-require-role.ts` owns page gates. `lib/auth.ts` owns role normalization;
`lib/server-auth.ts` owns JWT/profile verification and server role checks.
Navigation visibility is not an authorization grant. Fail closed on inactive,
mismatched or unavailable profiles; a failed cohort lookup cannot broaden scope.

Derive tenant ownership through canonical teams/cohorts/decks/assignments and
existing membership helpers. Do not trust a caller-supplied user/team ID or infer
management from a convenient page role. Browser, route and database policies
must agree. Service-role clients are server-only and are not a substitute for
ordinary caller-scoped writes. Never request a refused privileged credential.

## Save and upload contracts

| Owner | Implemented transaction/acknowledgement boundary |
|---|---|
| `lib/profiles/manual-profile-write.ts` + migration 50 | One invoker-rights RPC for manual profile save/archive/delete; validates ownership/references and serializes cooperating manual defaults |
| `lib/workspace/write-command.ts` + migration 51 | Caller-scoped atomic workspace RPCs; checked result keys and `write_committed` knowledge; permission/conflict/missing-RPC failures are explicit |
| `lib/workspace/uploads.ts` | Fresh nonce-bearing paths, `upsert: false`, acknowledgement-aware persistence and compensation |
| Migration 52 | Public-table tenant boundaries, immutable identity checks and owner/scoped Storage policies; corrected managed-table RLS verification |

Keep schema migrations ahead of callers in release order. Migrations 50/51 are
owner-confirmed applied, not independently verified here. Migration 52 is not
applied. Missing RPCs must return a configuration/recovery failure, not fall back
to independent partial writes. Do not rewrite already-applied migration history
for a new feature; migration 52 was corrected because its attempted transaction
failed and remained unapplied.

Storage and PostgreSQL are not one transaction. An interrupted response may
follow a DB commit. Clean up only this attempt's confirmed fresh uploads when
persistence did not start or the transaction explicitly rejected the write.
Retain files on unknown outcomes and require reload before retry. Never delete
an older object that happens to share a filename, or compensate a possible commit.
These boundaries do not guarantee exactly-once commands or background cleanup.

## Database and Storage security

- Preserve working core-table RLS/ownership policies before layering new ones.
  Restrictive policies contain inherited permissive/PUBLIC access. Identity
  guards prevent independently allowed old/new parents from permitting reparenting.
- Security-definer permission helpers use a fixed empty `search_path`, explicit
  qualified relations and the authenticated actor. Scope helpers return booleans,
  not arbitrary private rows. Audit function execution grants as well as table RLS.
- Supabase owns `storage.objects`. The managed SQL policy grant permits policy
  DDL, not table ALTER. Migration 52 checks existing RLS; it does not change table
  owner, assume another role or enable RLS on the managed table itself.
- `pitch-decks` intake permits active-owner uploads and unlinked fresh-object
  cleanup; overwrite and linked-object removal are denied for ordinary callers.
  Reviewer/admin reads follow associated deck scope. Other buckets are not
  silently opened by this migration.
- Migration 55 makes `pitch-decks` and `pitch-deck` private and drops the
  pre-52 "Anyone can ..." policies. `decks.file_url` keeps the canonical
  `/object/public/` address as the object's identifier; every reader signs a
  short-lived link instead of fetching it. Server code (scoring, Jev material
  reader, OCR, video, growth context) uses `materialReadUrl`/`fetchMaterial`
  with the service role; browser views use `useMaterialUrl`/`MaterialLink`,
  signed under the caller's own Storage RLS. Link lifetimes live in
  `materialAccessConfig` (`lib/workspace/material-storage.ts`).
- A cohort's `decks_delete_after` schedules deletion of its deck/video files
  and deck text copies (scores and reports stay). The daily Vercel cron
  `/api/admin/deck-retention` (Bearer `CRON_SECRET`) or a super admin POST runs
  it; files still used by a deck outside a due cohort are kept.
- Numbered migrations alone are not certified for a fresh database: migration
  25 is empty and some existing evaluation tables come from manual schema
  history. Never replay `manual/database_schema.sql` blindly against production.

## Exports, analytics and scientific meaning

- All five active CSV serialization owners share `lib/exports/csv.ts`. Protect
  formula/control-prefixed text and dynamic headers; quoting alone is insufficient.
  Preserve numeric cells. Namespace dynamic rejection fields so fixed fields
  cannot be overwritten.
- `lib/exports/read-pages.ts` requires exact counts, stable caller-defined ID
  ordering, 500-row pages, unique IDs, unchanged counts and at most 10,000 rows per
  source. Missing/inconsistent/truncated/oversized reads fail without a partial
  file. Independent pages are not a transactionally isolated snapshot.
- Bulk exports disclose reviewer completeness and require explicit cohort scope
  for non-system managers. Keep FK/cohort filters at the data owner; avoid giant
  discovered-ID query URLs. Retain each export's existing legacy/agent semantics.
- Completed-job report filtering and canonical deck/job joins determine analytics
  coverage. Headline totals remain all-time; sampled API sources disclose returned
  versus available counts. Selected-team reviewer details must stay scoped.
- `lib/evaluation/reports/score-scale.ts` derives scale from persisted provenance,
  not observed values. Direct PDF reviewer provenance means 0–100; incompatible
  explicit metadata stays unknown. Mixed/unknown/out-of-range scales withhold
  incomparable averages and trends, while preserving raw values/counts/decisions.
  Legacy 0–10 scores must not be multiplied into an invented 0–100 total.
- Plot axes and criterion/evaluator averages follow compatible declared scales.
  These repairs do not alter stored scores/prompts or turn user-scoped report
  writes into canonical server-only research evidence.

## Session implementation and remaining status

| Area | Current state |
|---|---|
| Responsibility/duplication and UI patterns | Implemented in source; shared shell, controls, feature owners and truthful states; historical details are linked from the architecture index |
| Non-agent functional reliability | Session/cache isolation, fail-closed reads/role checks, validation, stale/duplicate command protection and atomic manual/workspace commands implemented |
| Build/performance source changes | Deferred chart chunks, accessible persistent tables, independent analytics reads and offline release preflight implemented |
| CSV/pagination/provenance/RLS hardening | Implemented and offline-tested; migration 52 still awaits application |
| Source test evidence | Latest full `test:phase5`: 2,431 passed, zero failed/skipped; 34 boundary SQL cases include managed-table ALTER rejection and rollback |
| Hosted release | Full build, deployment and live JWT/RLS/Storage/workflow acceptance remain unverified; required public build inputs are absent from this cloud runtime |
| AI changes | The approved default Pitch Deck evaluator is implemented separately; LangGraph rewrite, crash-durable checkpoints/workers and migration 49 approval-ledger rollout remain paused |

Earlier agent reliability/approval code exists in source; the current pause is
not a claim it never existed. The default evaluator exception is limited to the
documented judge-owned contract. Do not apply migration 49 or call an
in-memory/`after`-based dispatcher durable without a separately approved phase.

Vercel Hobby and Supabase Free are the approved hosting boundary. AI inference is
the only currently authorized paid operating cost. No new queue/cache/worker
service, plan upgrade, browser/dev-server session or provider-backed test is
authorized by this document. Free allowances are finite; disclose exhaustion.

## Checklist for the next feature

1. Read root/app AGENTS.md, this guide, styling and latest closeout. Inspect the
   relevant responsibility map and current source; preserve the dirty worktree.
2. Identify actor/tenant scope, route context, data source, state owner, view owner,
   command acknowledgement and migration prerequisite before choosing files.
3. Reuse existing UI/layout and domain adapters. Keep pure transforms testable;
   avoid a second feature implementation or duplicated data/CSV/score logic.
4. Cover permitted and forbidden roles, unavailable/empty sources, actor/selection
   changes, duplicate commands, known rollback and ambiguous commit outcomes.
   Use SQL tests for transactional/RLS changes, not only source-string assertions.
5. Run proportionate checks from `apps/web`: `npm run test:phase5`,
   `node node_modules/typescript/bin/tsc --noEmit --incremental false`,
   `npm run lint`, `npm run verify:phase3-source`; from root run
   `node tooling/validate-structure.mjs` and `git diff --check`.
6. `PROFILE_SQL_TEST_MODULE` may select the already-pinned PGlite install if it
   is isolated. Do not add it to runtime dependencies. `npm run verify:release`
   additionally requires real public Supabase build inputs; do not bypass it
   with fake values. Offline tests do not establish hosted/browser behavior.
7. Update the architecture owner/status and regenerate the repository inventory.
   Record implemented versus applied/deployed/verified/deferred separately.

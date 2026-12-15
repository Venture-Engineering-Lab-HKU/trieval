# Comparison workflow responsibilities

This is the fifth implemented Phase 3 slice, following the
[report-read adapters](report-read-responsibilities.md). It separates comparison
group creation, PDF intake, run commands, result inspection and CSV serialization.
It is a responsibility refactor, not a redesign or a production-readiness signoff.

The subsequent [review/comparison-pattern slice](review-workflow-patterns.md)
adopts the detail reading frame, chart-data disclosures and native result/PDF
dialogs with explicit unavailable-result retry. It leaves this slice's
controller, transports, analytics/history and mutation/export contracts intact;
verification totals below are the original fifth-slice handoff.

No browser, dev server, live database, storage or provider was used. Existing cloud
dependencies were reused; no environment configuration was changed.

## Simple category ranking — 2026-10-22

The owner requested ranking using existing saved results, with scraping deferred.
The review-group detail now has a **Category ranking** table. Choose a saved
category/judge/settings set and inspect the qualifying submissions' results.
This compares submissions in this group; it is not CB Rank, a global startup
ranking, an investment prediction or a new panel aggregate.

- `lib/workspace/comparison/ranking-read.ts` groups the latest published report
  per deck by the exact saved model, rubric, instructions, profile, depth, notes
  and judge configuration. Administrative judge workload/status/display fields
  do not split scoring settings. JSON object key order is immaterial.
- Only completed, explicitly typed PDFs with v5 judge-owned category scores
  qualify. That persisted contract defines **1.0–10.0 with one decimal**;
  legacy direct-provider 100-point metadata does not redefine its categories.
  Unknown contracts/settings, errors, missing/out-of-range scores, duplicate
  cells and mismatched report/job references are excluded. A newer incompatible
  or incomplete report blocks fallback to an older score. Reports of the
  [Jev question panel](jev-question-panel.md) (default scoring since 2026-12-15)
  also qualify; their categories are the method's fixed rubric parts (Novelty,
  Market, Solution, Team) rather than the saved rubric's, and their contract
  version keeps them in rankings separate from earlier reports.
- Each set needs at least two submissions. Scores sort descending, ties share
  competition ranks (1, 1, 3), and the table discloses its eligible/group counts.
  No cross-judge/category average, pass vote or compatibility overall score is
  used. No persisted scores, prompts, evaluator runtime or schema are changed.
- `ranking-contracts.ts` contains the small client DTO; saved prompts and
  snapshots stay on the server. `summary-client.ts` opts into the ranking source
  only for the existing super-admin detail endpoint. Other summary/export reads
  retain their existing read cost and output. Category rows are independently
  paged through the authorized group parent with exact counts, stable IDs and
  the existing 10,000-row limit. Unavailable/truncated sources fail the read;
  they never produce partial ranks. Independent reads are not a DB snapshot.
- `components/admin/comparison/category-ranking.tsx` owns the selector, accessible
  table, coverage/empty state and existing result-drawer action. Surrounding
  geometry and charts remain. The earlier vote-based ranks are now labeled
  **Summary rank** / **Summary leaderboard** to distinguish their policy. They
  and the summary CSV are separate legacy projections, not exports of this table.

Offline regressions: `pnpm --dir apps/web run test:rankings`. They cover ordering,
ties, score boundaries, settings isolation, latest-report precedence, source
coverage failures, transport scope, privacy and selection recovery. No new AI
calls, scraping, server session, provider check, migration or deployment.

## Ownership

Paths below are relative to `apps/web/src`.

| Owner | Responsibility |
| --- | --- |
| `app/admin/comparison-groups/page.tsx` and `[id]/page.tsx` | Thin route adapters: super-admin gate and detail route ID resolution. |
| `lib/workspace/comparison/contracts.ts` | Client read DTOs, raw reviewer/assignment inputs, queue-facing deck results, run/export discriminants. |
| `lib/workspace/comparison/config.ts` | Pure mode normalization, allowed-provider check, statuses and dynamic panel names. The previous `comparison-groups.ts` exports remain compatible. |
| `lib/workspace/comparison/queue.ts` | PDF-only normalization, explicitly different create/add name fallbacks, existing-queue fingerprint filtering and readiness counts. |
| `lib/workspace/comparison/client.ts` | Injectable authenticated HTTP and browser SDK transport. One team-lookup/storage/deck-creation sequence serves both pages. No notifications or React dependency. |
| `lib/workspace/comparison/browser-client.ts` | Binds that client to the existing authenticated request helper and browser Supabase instance. |
| `lib/workspace/comparison/use-comparison-groups.ts` | List hydration/filter, create draft, queue state, sequential partial-success intake, reset and navigation commands. |
| `lib/workspace/comparison/use-comparison-group.ts` | Detail hydration/polling, one-time panel initialization, run/retry/rerun, extra intake, result cache and modal state. |
| `lib/workspace/comparison/read.ts` | Pure PDF analytics, comparison-specific reviewer mappings and formatting; no scoring, SDK or request execution. |
| `lib/workspace/comparison/list-view.ts` | Existing list-specific labels and judge subtitle punctuation. Not forced into the detail view's different fallbacks. |
| `lib/workspace/comparison/export.ts` | Pure summary/detailed CSV mapping, dynamic columns, coercion and escaping. |
| `lib/workspace/comparison/download.ts` | Object URL, anchor filename/click and revocation; browser target can be injected offline. |
| `components/admin/comparison` | Screen composition, charts, submission cards, panel summary, create/add/judge/export dialogs, result drawer, reviewer report and PDF preview. No direct HTTP or SDK access. |
| `app/api/comparison-groups/[id]/export/route.ts` | Existing role check, summary/legacy reads, response status and headers. Delegates serialization only. |

The shared feedback punctuation helper now belongs to
`lib/evaluation/reports/feedback.ts`; the admin-read export remains compatible.
The summary database wrapper and server summary DTOs remain in
`lib/workspace/comparison-groups.ts`. Its query, rank and aggregate policies were
not rewritten. Group creation and run/job API handlers were not changed.

The detail route is now 11 lines instead of 2,375; the list route is 9 instead
of 937. This is useful only because their responsibilities now have explicit
owners and independent fixtures, not because line counts establish correctness.

## Preserved contracts

### Access and transport

- Both pages still require `super_admin` and perform no initial reads until
  authorized. Their loading/unavailable gates are unchanged.
- Detail, create, run and export APIs retain super-admin checks. The unchanged
  list API separately allows admin roles with its existing cohort ownership gate.
  No role list, resource access, authentication header or RLS policy was broadened.
- Judges retain the same projection and workload-then-ID ordering. Index reads
  still start judges and groups together; successful judge hydration precedes
  checking the group response. Detail group/judge loads remain independent.
- Group reads retain generic non-OK errors. Run/create commands preserve server
  error text and their existing malformed-JSON fallback behavior.
- The cohort selector still filters the list URL. Creation still sends name,
  track, provider, mode and fixed-panel IDs, not `cohort_id`.

### Intake and partial persistence

- Only PDFs enter either comparison queue. Both force `before` / `Initial pitch`,
  even for filenames ending in `after`.
- Creation uses inferred name then filename-without-PDF-extension. Adding to a
  group uses inferred name then trimmed default name, including a default entered
  after a file was queued.
- Duplicate filtering checks fingerprints against the existing queue only.
  Repeated files within one incoming selection remain possible, as before.
- Ready counts exclude failed items but still include successful/processing items.
  Creation uploads only named pending/failed rows. Adding skips successful rows,
  marks unnamed rows failed and attempts other named rows. These are not the same
  eligibility policy; the controllers deliberately keep them separate.
- Both batches run sequentially with original queue indexes and a per-batch team
  cache. A file failure does not abort later files. Status/error/deck-ID updates
  retain their ordering.
- Team lookup uses the exact trimmed name. An existing ID wins; `PGRST116` or
  no result permits insertion. Other lookup errors prevent further writes.
- Persistence order is team lookup/create → `pitch-decks` upload → public URL →
  deck insertion → unawaited text-extraction POST. All original deck fields and
  the group/team/timestamp/index/extension storage path are retained.
- On partial creation success, the draft resets and navigation follows refresh.
  With zero successful PDFs, the created group is retained, draft/failed queue
  remain, and the workflow still refreshes and navigates to that group. Adding
  PDFs refreshes only when at least one new deck succeeds.
- No rollback or source cleanup was added. Failed metadata writes can leave a
  team or uploaded object behind. Extraction HTTP failure does not turn an
  already-created deck into a failed intake item.

### Run, panel, polling and result inspection

- Wire modes remain `pending`, `failed`, `all`, corresponding to ready, retry
  failed and re-evaluate all controls. No evaluation-depth/provider field was
  added to the run request.
- Overrides are omitted unless IDs were passed; an explicitly empty array still
  serializes as `judge_ids: []`. Server validation and forced-all override policy
  stay in the unchanged run handler.
- Fixed-panel selection initializes once per group ID. Polling/refresh does not
  overwrite an edited selection. Empty selection is not treated as a changed
  panel. All/flexible behavior and create-time track filtering remain distinct.
- Running group status or a starting command locks the existing run controls.
  Authorized running groups poll every 3 seconds; effect cleanup clears the
  interval on dependency change, authorization loss or unmount.
- Successful run responses clear the result cache before refresh. Failed runs
  retain cached results and clear the starting state. The judge dialog still
  closes after its apply command resolves, including caught command errors.
- Drawer queries still start legacy evaluations, agent reports and assignments
  together, retaining projections, joins and agent report ordering. Legacy error
  precedes agent error. Assignment query errors remain ignored.
- Drawer results concatenate reviewers from **all** agent reports, then legacy
  evaluations. They do not deduplicate or adopt the summary adapter's latest-only
  rule. Joined first-row and snapshot identity fallbacks, feedback punctuation,
  raw recommendation vote and criterion values remain unchanged.
- A cached deck avoids another drawer read. Failed reads do not cache an empty
  successful result. Reviewer selection stays on a still-present ID and otherwise
  falls back to the first reviewer, or none for an empty panel.
- Analytics filter to PDFs, retain server ranks, chart caps, rounding and five
  histogram buckets. Assigned decks count as both ready and in review. Drawer
  averages include every displayed reviewer; ten-point axes/donut clamping remain.

### Export and presentation

- Summary CSV reads the existing group summary, including its ordering/ranks and
  all material types. Detailed CSV reads **legacy `evaluations` only**, not agent
  reports. It must not be described as a complete modern reviewer export.
- Missing/default `type` selects summary; any other non-summary value still
  selects detailed. Empty detailed groups return an empty body; populated groups
  with no legacy rows still return detailed headers.
- Header order, quote escaping, null/zero handling, numeric score coercion,
  vote fallback, dynamic column ordering, reason membership and raw JSON remain
  byte-compatible. Existing trimmed-key and column-collision behavior is retained.
- API download headers use the group ID. Browser downloads use group name (or
  `review-group`), then export type. Object URL creation/click/revocation order
  and success-only export-modal closing are unchanged.
- JSX, styles, labels, links, PDF iframe fragments, reviewer selection and empty/
  loading frames were retained. No navigation, design-token or accessibility
  redesign was bundled into this extraction.

## Verification at this slice's original handoff

For the latest workspace-wide counts and deliberate shared UI changes, see the
subsequent [foundation verification](layout-foundation.md#offline-verification-at-this-slices-handoff).

Run from `apps/web` using installed dependencies:

```sh
node --test scripts/comparison-workflow.test.mjs
node --test scripts/comparison-workflow.test.mjs scripts/report-read-adapters.test.mjs scripts/team-settings.test.mjs scripts/profile-editor.test.mjs scripts/team-submission-detail.test.mjs
node --experimental-strip-types --test scripts/profile-assistant-guardrails.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

- Comparison: 55 tests passed. All five refactor suites: 209 passed. Assistant
  guardrails: 11 passed separately, for 220 offline tests in total.
- TypeScript passed. Full lint: zero errors and the same 11 pre-existing warnings;
  the comparison drawer's existing effect warning moved with its implementation.
- Root structure, whitespace, numbered-copy and empty-source-directory checks
  passed. All 44 pages and 79 handler files remain.
- Import scan at that handoff included all 358 TS/TSX modules, including new files: no
  unresolved literal local imports or runtime import cycles.
- One-off comparison against baseline `ad796c5` matched 17 complete read/analytics
  transformations, 57 exact static render states, eight complete export responses
  and query traces, and 16 PDF persistence outcomes/request/storage/query traces
  across both former upload implementations. No markup/ID normalization was used.
  This is additional parity evidence, not a permanent Git-history-dependent test.

Controller/selection fixtures use an explicit hook/effect/interval double, not
React's concurrent scheduler. Static rendering uses actual React and components
with controlled controller state. SDK/storage/HTTP tests use scripted doubles
that fail on unexpected operations. None proves live RLS, storage availability,
provider results, browser layout/focus, actual polling races or deployment.

## Remaining production risks and next responsibility work

- Intake is still browser-SDK persistence and nontransactional. Name lookup is
  not explicitly cohort/user scoped; authorization depends on existing RLS, which
  was not exercised. Selecting a list cohort does not scope group creation.
- Same-selection duplicates, failed-only queue readiness, mutable success rows,
  stale in-flight reads and overlapping commands retain their existing behavior.
- Summary, drawer and detailed export can disagree: latest-agent aggregates vs
  historical combined reviewers vs legacy-only CSV. Duplicate reviewer IDs can
  also make historical drawer selection ambiguous. Correcting these policies
  needs an explicitly chosen report/history contract.
- Dynamic reason headers can collide with base CSV fields, and spreadsheet-formula
  values are not neutralized. CSV semantics/security changes need separate scope.
- The run handler is unchanged: the UI lock is not a durable server run lock,
  reset/retry persistence is not transactional, and background job completion is
  not a deployment reliability guarantee. The group provider value is validated
  and returned but is not passed in the job-start payload in this handler; effective
  model selection requires a separate job-configuration trace, not a UI claim.
- The [admin-results and summary slice](admin-results-responsibilities.md) now
  separates summary queries/folds and admin result lifecycle/transport. Existing
  ignored-read-error/partial-summary risk remains; it was not changed by extraction.
- The subsequent [shared foundation](layout-foundation.md) implements navigation,
  framing, tokens and migrated dialog lifecycle. [Route interiors](layout-route-coverage.md),
  remaining interaction patterns and live runtime verification are unfinished.
  Phase 3 and competition readiness are not complete. Role/scoring/job/schema/
  storage changes require separate scope.

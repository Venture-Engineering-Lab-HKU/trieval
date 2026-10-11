# Review and comparison reading patterns

This tenth Phase 3 slice implements four bounded route interiors. It is not
whole-site completion or competition/production certification. No browser, dev
server, live API/database/storage/provider, build or deployment was used.

## Scope and ownership

Paths below are relative to `apps/web/src`.

| Route / owner | Responsibility |
|---|---|
| `app/user/reviews/page.tsx` | Auth/redirect, assignment queue read/retry, counts and review links; common submissions frame/heading and explicit read failure |
| `app/user/reviews/[id]/page.tsx` | Assignment hydration, saved-review/draft precedence, scoring draft, final validation, persistence and return path; shared reading heading/states |
| `components/evaluation/manual-review-form.tsx` | Labeled sliders/feedback, native pass/fail radio group and caller-owned draft/final/back actions; no persistence or validation policy |
| `components/evaluation/review-workspace.tsx` | Compatible review queue/metric/field/note/action exports; semantic surfaces and shrinkable queue geometry |
| `app/user/human-review/page.tsx` | Deck/evaluator/request/assignment state, selection/search, request-or-assign and approval commands; common editor frame, read states and native assignment dialog |
| `lib/workspace/reviews/read.ts` | Authenticated collection reads, required array envelope, explicit failure; legacy bare array allowed only when the caller opts in for `/api/decks` |
| `components/admin/comparison/comparison-group-screen.tsx` | Existing controller composition, common wide reading frame/heading, read-only retries and unchanged run/intake/export wiring |
| `components/admin/comparison/{workspace-ui,group-analytics,panel-summary,submission-card}.tsx` | Semantic status/metric/chart/panel/row surfaces, container-sized geometry and existing panel-mode differences |
| `components/admin/comparison/chart-data-table.tsx` | Native disclosure and accessible text table of exactly the plotted/capped/rounded rows, not a second summary calculation |
| `components/admin/comparison/{deck-results-drawer,reviewer-report,pdf-preview-modal}.tsx` | Native result/source dialogs, named reviewer selection, report text/scales/history and distinct loading/unavailable/validated-empty states |

Human management and manual scoring remain different workflows. The route-local
mutation owners are not merged with comparison controllers or report DTOs.
Comparison transport, analytics/ranking/history folds, controller, export and job
policies retain their existing owners in `lib/workspace/comparison` and server
routes. Shared geometry does not create shared authorization or scoring rules.

## Preserved contracts

- All 44 page entries, 79 API handlers and existing URLs remain. Queue/detail
  still use `useAuth` and redirect missing users to `/auth/login`. Comparison still
  requires `super_admin`. Human management does not gain an invented client role
  gate: its APIs retain resource/cohort ownership and membership checks. The
  “Program Lead” heading is not an authorization grant.
- Manual reads preserve ordered metrics, submitted-score-over-draft precedence,
  zero scores, explicit lower bounds, the 0/1 default based on the existing
  maximum, default maximum 7, step 0.1 and pass/fail meaning. Peer review remains
  visible only after an existing own evaluation, not merely a saved draft.
- Drafts still permit incomplete feedback. Final submission still requires all
  three trimmed feedback fields through the existing route validation. The
  payload, server error handling, success messages and return path are unchanged;
  draft success does not navigate. No native `required` attribute is added that
  would prevent incomplete drafts or replace the existing final-validation toast.
- Human deck filtering still prefers human/hybrid submissions when present and
  otherwise includes all returned decks. Successful full reload still selects
  the first visible deck. Search does not clear a selected hidden deck.
- Assignment POST retains deck/evaluator IDs and trimmed panel-or-null. A
  successful response can mean immediate assignment **or** a pending approval
  request. Approve/reject PATCH bodies, per-request busy guards and original
  refresh ordering remain. No automatic mutation retry, new idempotency policy,
  role filtering or permission expansion is introduced. Pending approvals retain
  their selected-submission rendering gate and global request scope.
- Comparison retains `pending`/`failed`/`all`, existing run guards, fixed/all/
  flexible panel branches, override omission versus explicit empty IDs, polling,
  cache invalidation, PDF intake, partial-write behavior and distinct exports.
- Reviewer history retains **all** agent reports followed by legacy rows, without
  deduplication or latest-only filtering. Selection retains a valid reviewer or
  falls back to the first. Votes, averages, criteria ordering/top-six display,
  feedback truncation and existing fixed-10 chart/donut interpretation remain.
  In particular, the legacy donut still clamps displayed values to 0–10; this
  slice does not normalize or certify historical/mixed-scale interpretation.
- Manual source images/iframes still use original URLs. Comparison PDF previews
  retain the `view=FitH` fragment and original open/download URLs/filenames; they
  do not inherit the submission reader's blob-fetch/CORS policy.

## Intentional interaction/reliability changes

- Queue/detail failed HTTP, network/JSON and malformed required envelopes are
  unavailable/error states with a read-only retry, not fabricated empty queues
  or asserted 404s. Queue/detail effect cleanup ignores obsolete responses.
- Human reads settle independently so a failed evaluator/request read does not
  erase available submission context. Assignment state is keyed to the selected
  deck and read generations discard stale responses. A command completing after
  selection changes skips the old deck's assignment refresh. Pending-request
  errors retain a visible unavailable state rather than erasing requests.
- New manual assignment hydration resets local feedback/decision before applying
  its own saved evaluation/draft, avoiding carryover from a previous assignment.
- Common headings/frames, semantic tokens, wrapping names and container queries
  account for the navigation rail and narrow panes. Manual source has one open
  link at all widths and an inline preview only when it fits beside the form.
  Save/back/final actions are one normal wrapping form action group; the former
  sticky local footer is removed. Global review-detail footer policy is unchanged.
- Score/feedback controls have explicit labels/help; decision uses native radios.
  Assignment selects are native controls inside the native dialog, avoiding a
  body-ported popup outside its modal subtree. Dismissal remains possible during
  assignment, as before; closing does not cancel the command.
- Comparison result/PDF overlays adopt the shared native Dialog lifecycle and
  common close control. Undefined unloaded/failed reviewer details are distinct
  from a successfully loaded empty history. Retry delegates the existing result
  read for the same deck. Preview can still stack over the results dialog.
- All five group charts and both reviewer charts expose native text/data
  disclosures. They use the same plotted arrays, rounding and existing top-12
  caps; the captions disclose those caps rather than claiming a complete export.

## Offline verification

- New `test:review-workflows`: **61 passing tests**, real React SSR for form and
  dialog semantics, deterministic hook fixtures executing the actual route
  commands, independent/malformed reads, delayed-response/selection changes,
  draft/final precedence, return paths, approvals, chart data and installed
  Tailwind compilation. Hook fixtures are not React concurrency/Suspense tests.
- Combined ten pattern/domain suites: **510 passing**; assistant guardrails:
  **11 passing**; total **521**, no skipped tests.
- TypeScript, root structure validation and whitespace checks pass. Full ESLint
  has **0 errors / 10 pre-existing warnings**; stabilizing the drawer's empty
  evaluation fallback removes its former effect-dependency warning.
- All-source audit includes tracked and untracked files: **403 TS/TSX modules**,
  44 pages, 79 handlers; no unresolved literal local imports, runtime import
  cycles, numbered copies, empty source directories or trailing whitespace.
- Pre-edit snapshot comparison confirms the four mutation handler blocks and
  complete manual stats fold are unchanged, along with 11 review API/comparison
  controller/client/read/export files. No dependencies, lockfiles or cloud setup
  configuration changed. Runtime/onboarding guidance reused the offline setup.

## Remaining work and limits

- Wizard/creation/setup forms (including comparison-group creation), profile
  assistant overlays, administrative directories and other legacy controls remain
  in the [all-route coverage map](layout-route-coverage.md). This is not a site-wide
  design-completion claim.
- Required collection envelopes are checked; individual row schemas are not fully
  runtime-validated. Auth/actor changes and root comparison reads retain their
  existing lifecycle limits. Read-generation guards do not cancel server writes
  or provide transactional assignment/evaluation consistency.
- Ignored comparison assignment-query errors, historical duplicate reviewer IDs,
  partial uploads/metadata writes, non-atomic draft/final saves, durable jobs,
  exceptional download cleanup and live resource/RLS policy need separate work.
- Browser layout, keyboard/screen-reader acceptance, focus/inert behavior under
  stacked dialogs, native-select behavior, embedded media, real service failures
  and competition build/deployment remain unverified. No browser was accessed.

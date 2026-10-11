# Team workspace page patterns and read ownership

This is the eighth bounded structure/design implementation slice, following the
[shared layout foundation](layout-foundation.md). It migrates the common page
patterns of **seven page entries**, not all team administration or the entire
website. Existing URLs, server access checks, mutation payloads, score rules,
schema, jobs and provider/storage behavior remain unchanged.

## Exact page coverage

| Page | Adopted patterns | Retained feature responsibility |
|---|---|---|
| `/user/teams` | Shared frame/header, semantic team cards, explicit read failure/empty states, native creation dialog | Accessible-team discovery, auth redirect and personal creation command |
| `/user/teams/[id]` | Cohort header/navigation, section/panel hierarchy, shared submission rows and read states | Existing submission-count predicates and access copy |
| `/user/teams/[id]/submissions` | Same cohort frame, status/result metadata, unknown counts, loading/error/empty handling | Existing summary predicates, creation link and manager-only export visibility |
| `/user/teams/[id]/analysis` | Same cohort frame, semantic chart/tooltip colors, explicit failure/retry, native disclosure/table of score-trend data | Existing score scales, decisions, metrics, report links and chart dataset |
| `/user/teams/[id]/members` | Same cohort frame, visible field labels/help, native role select, searchable roster, separate member/invitation read states | Existing email splitting/deduplication, role options, invitation processing and member filtering |
| `/user/teams/[id]/settings` | Shared cohort/section/panel patterns and heading hierarchy | Previously extracted `TeamSettingsPanel`, workflow tab, saves and inherited field styling |
| `/admin/teams/new` | Reading-width frame/header, labeled fields, optional program-type group, native lead select, inline errors | Existing super-admin gate, session transport, optional lead assignment and creation command |

The keyed provider also encloses `/user/teams/[id]/submissions/[deckId]`. Its
shared report/detail **interior is not migrated by this slice**; its existing
gate and report commands remain. Admin team list/detail interiors are not part
of this seven-page migration.

## Responsibility owners

Paths are relative to `apps/web/src`.

| Owner | Responsibility | Does not own |
|---|---|---|
| `lib/workspace/team-workspace/contracts.ts` | Team context, analytics, submission, member, invitation and AI-evaluator types | Views or database access |
| `lib/workspace/team-workspace/presentation.ts` | Ten unchanged display helpers for scores, percentages, dates, roles, material/version status and names | Recalculation, normalization or authorization |
| `lib/workspace/team-workspace/client.ts` | Injected six-endpoint read adapter; HTTP/JSON/envelope failures are explicit errors | SDK initialization, mutations or replacement scores/counts |
| `lib/workspace/team-workspace/browser-client.ts` | Bind those reads to existing `authFetch` | A new session/credential system |
| `lib/workspace/team-workspace/use-team-workspace.ts` | Provider-instance resource cache, lazy reads, independent errors, explicit retry, pending-read deduplication and generation guards | UI, server grants or transaction/idempotency guarantees |
| `components/teams/workspace/team-workspace-ui.tsx` | Common cohort frame/navigation, panels, metrics, status pills and compatibility state views | HTTP, persistence or a parallel role policy |
| `components/teams/workspace/team-row-card.tsx`, `team-submission-row.tsx` | Single-link cards and common submission metadata | Data loading, count/score derivation or nested action buttons |
| `components/teams/workspace/create-team-dialog.tsx` | Controlled native dialog, initial-focus ref, labeled fields, busy dismissal policy and inline feedback | Personal creation transport or cancellation requests |
| `components/teams/workspace/export-csv-button.tsx` | Existing CSV command and busy view, moved unchanged into the team feature | CSV assembly, export security or server access checks |
| `components/layout/content-state.tsx`, `section-heading.tsx` | Interior state semantics and h2/h3 hierarchy without another page shell/main/h1 | Interpreting a failed read as an empty collection |
| `components/ui/field.tsx`, `native-select.tsx` | Unique label/control/help/error associations; native select with shared control tokens | Validation policy, portals or persistence |
| `app/user/teams/[id]/_components/*` | Thin context adapter and compatible older UI/type/helper exports | Duplicated read commands, presentation helpers or component implementations |

The shared `Textarea` now uses the control/focus/error tokens. The shared
`PageLoadingSkeleton` outer frame/header now uses named widths and header
geometry while retaining its older width prop. These changes affect existing
consumers outside the seven pages; inner legacy skeleton helpers are retained.

## Presentation and access invariants

The cohort name owns the page h1. Page sections use h2, titled panels use h3,
and submission/member row headings within titled panels use h4. Cards use semantic surface/text/
status/radius tokens. Team and submission cards have a single semantic link,
with no nested button. Long names/descriptions wrap rather than being silently
clipped in the migrated cards.

The five team destinations stay Overview, Submissions, Analysis, People and
Setup. Only `cohort.can_manage` exposes the last three. Role labels, including
`super_admin` and `team_admin`, do not independently grant those destinations.
The analysis/people/setup pages retain their same capability guard. Admin
creation still requires `useRequireRole(['super_admin'])`; no new role grant or
server authorization system is introduced.

Missing member/review counts render `—`, not an invented zero. Known zero stays
zero. Score display, per-submission scale fallback, analytics scale, decisions,
summary filters and version naming are preserved. The chart keeps the same
dataset and has a native disclosure containing its dated mean-score/report
values, with table headers/caption; the duplicate visual plot is aria-hidden
with its Recharts keyboard-accessibility layer disabled to avoid adding a hidden
keyboard target. Pointer chart interaction is retained by this configuration.
This is source/static semantic coverage, not screen-reader/browser acceptance.

Personal team creation uses the shared native dialog with unique title/help
IDs and an initial-focus ref. Busy work disables its fieldset, submit, close and
cancel controls; Escape/backdrop cannot dismiss it while busy. No server-side
cancellation is implied. Critical creation errors appear inline because native
top-layer dialogs can cover DOM toasts. Native selects do not use body portals.
Field render props make label/help/error associations explicit; callers still
own validation and must pass errors where appropriate.

## Existing read contracts

| Method | GET URL | Successful envelope |
|---|---|---|
| Cohort | `/api/cohorts/{id}` | `cohort` |
| Analytics | `/api/admin/analytics?cohort_id={id}` | Existing analytics object |
| Submissions | `/api/decks?cohort_id={id}` | Bare array or `data` array |
| Members | `/api/cohorts/{id}/members` | `members` array |
| Invitations | `/api/cohorts/{id}/invitations` | `invitations` array |
| AI evaluators | `/api/cohorts/{id}/ai-evaluators` | `data` array |

HTTP failures, invalid JSON and missing required envelopes now reject rather
than becoming successful empty data. Validation is deliberately envelope-level
(cohort ID; analytics score-trend array/report count; collection arrays), **not
complete per-row schema validation or proof of trustworthy historical data**.
Successful payload values are preserved, not repaired or normalized.

Read-state rules:

- Only the cohort/access read runs automatically in the provider. Submission
  pages trigger their existing lazy read; management pages trigger analytics or
  people reads only with their existing capability evidence. AI reads stay lazy.
- Initial resources are unknown, not successful empty arrays/zero summaries.
  Valid empty/zero results become ready states. Failed reads have separate retry
  feedback and do not produce a new empty-success state or summary.
- Non-forced pending calls deduplicate, and settled reads are cached. A failure
  is settled too, preventing an automatic effect/retry loop; the page retry
  explicitly forces a new read.
- Forced overlapping reads accept only the newest generation. Unmount cleanup
  invalidates in-flight completions. This guards state replacement; it does not
  abort the network request or certify React concurrent scheduling.
- Refresh failure retains previous analytics/collection values, with stale
  feedback where displayed and headline summaries hidden. Access/cohort refresh
  failure clears prior cohort capability instead of retaining stale authority.
- Member and invitation reads run in parallel with independent errors/readiness.
  A failed half no longer discards the other successful result. Unknown/failed
  invitation counts do not become zero.
- Settings can update the existing cohort through the compatible functional
  setter. Clearing a settled cohort does not cause an endless loading state.

`TeamWorkspaceLayout` keys the provider by team ID: switching teams remounts
the cache. The hook assumes that keyed mount boundary; hot-swapping its client/
team ID without remounting is not a supported cache-reset API. This is **not**
actor-isolation hardening for the directory or AuthProvider: their asynchronous
read/profile lifecycles remain separate risks.

## Mutation and export compatibility

| Command | Preserved contract |
|---|---|
| Personal creation | POST `/api/cohorts`; trimmed `name`, trimmed-or-null `description`, `program_type: 'other'`; close/clear/toast and reload after success |
| Admin creation | Same POST and session Bearer transport; trimmed name/description, optional-or-null program type and lead ID; success goes to `/admin/teams/{id}?tab=setup` |
| Invitation | Same cohort invitations POST; whitespace/comma/semicolon splitting, lowercasing and deduplication; only `entrepreneur`/`evaluator` options; existing failed/role-mismatch accounting and forced roster refresh |
| CSV | Same evaluations export GET, response blob, `team-evaluations-YYYY-MM-DD.csv` filename and normal append/click/remove/object-URL cleanup |

Admin program types remain optional and toggle off on a second selection.
Program-lead lookup failure is now explicit with a retry; creation can still
proceed with “Assign later.” Caught create/invitation failures keep the entered
values and add inline feedback; admin network errors now release busy state and
report failure instead of becoming an unhandled rejection. No endpoint, request
shape, transaction or retry/idempotency contract changes.

## Offline verification

Run from `apps/web` with the existing dependencies:

```sh
node --test scripts/team-workspace-patterns.test.mjs
node --test scripts/team-workspace-patterns.test.mjs scripts/layout-foundation.test.mjs scripts/admin-results.test.mjs scripts/comparison-workflow.test.mjs scripts/report-read-adapters.test.mjs scripts/team-settings.test.mjs scripts/profile-editor.test.mjs scripts/team-submission-detail.test.mjs
node --experimental-strip-types --test scripts/profile-assistant-guardrails.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

`test:team-workspace` exposes 74 new checks: six-role capability visibility,
real React static headings/labels/unique IDs, native-dialog busy policy, seven
page-pattern coverage (including route command checks), all six GET contracts,
read failures/cache/deduplication/forced races/unmount guards/partial results,
unknown vs zero data, filter behavior, actual mutation handlers and CSV bytes/
normal cleanup. The deterministic hook fixture now retains static React APIs
such as `forwardRef` for real-control imports; it still replaces the scheduler.
The foundation suite additionally compiles the new control/error/focus utilities.

The subsequent [report/detail reading-pattern slice](report-detail-patterns.md)
records the newer route adoption and combined test totals. The following counts
are this team-workspace slice's original handoff, not current totals.

Handoff: **395** tests across eight suites plus **11** assistant checks = **406
offline tests**, no failures/skips. Types, actual Tailwind/animation CSS
compilation, root structure and tracked/new-file whitespace checks pass. Web lint
has zero errors and the same 11 pre-existing warnings. The assistant suite keeps
its pre-existing Node module-type warning. The source inventory includes all
**397 TS/TSX modules**, with no unresolved literal local imports, runtime import
cycles, numbered source copies or empty source directories; 44 pages and 79 API
handler files remain. A one-off comparison against the pre-slice source confirms
all ten display helper declarations and the CSV command are unchanged.

No browser, dev server, live provider/database/storage, build or deployment was
used. Existing onboarding/runtime guidance was used to reuse installed offline
tools; credentials, dependencies, lockfiles and cloud setup configuration were
not changed. SSR and hook doubles do not prove browser focus/inert behavior,
responsive visual layout, React StrictMode/concurrent lifecycle or live RLS.

## Remaining production work

- Settings form sections retain their previous feature controls/field semantics;
  shared outer patterns are not an all-controls migration. Four report/detail
  reading interiors are now adopted in the linked later slice; their forms and
  reliability limits remain. Admin team management, review, wizard and other
  legacy interiors/overlays remain on the [route coverage map](layout-route-coverage.md).
- Directory read/actor races and AuthProvider's profile lifecycle are not fixed
  by the team-ID cache key. The key is not a new cross-actor security guarantee.
- Successful malformed mutation responses, partial/non-transactional invitation
  results, in-flight mutation navigation/unmount, repeated requests and unknown
  committed outcomes retain existing limitations. No automatic mutation retry
  or new idempotency promise is introduced. Exceptional CSV DOM cleanup remains
  the existing behavior; normal cleanup is the tested contract.
- Envelope checks do not validate every nested row or historical analytics field.
  Real data provenance, RLS/access, provider routing, scoring quality, durable
  jobs, storage, export security and build/hosting still need separate acceptance.
- Keyboard/screen-reader/focus, native dialog/portal compatibility, responsive
  widths and visual consistency need a real-browser acceptance pass when allowed.

Phase 3 remains in progress. This slice is completed scoped implementation with
offline evidence, not a whole-site redesign or competition/production certificate.

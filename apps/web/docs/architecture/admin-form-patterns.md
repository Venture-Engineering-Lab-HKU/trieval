# Administration form patterns and read recovery

This fourteenth Phase 3 slice adopts reviewer assignment, the platform user
directory and the admin team's metadata Settings section. It follows the
[settings-form slice](settings-form-patterns.md). Judge-persona authoring,
human-review queue management, team membership/list interiors, research/lab
interiors and assistant playground remain separate work. No browser, dev server,
build, deployment or live API/database/storage/provider was used.

## Scope and responsibility

Paths below are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `app/admin/decks/[id]/assign/page.tsx` | Super-admin gate, four SDK reads, panel eligibility/counts, selection guards, original assignment/workload/status writes and navigation |
| `components/admin/assignment/assignment-screen.tsx` | Common page/section hierarchy, version/status/counts, reviewer cards, selected panel and action callbacks; no SDK |
| `lib/evaluation/admin-assignment-contracts.ts` | Existing deck/team and assignment-summary DTOs moved from the route; no eligibility or persistence policy |
| `components/submissions/submission-judge-card.tsx` | Existing shared named/pressed reviewer control; optional focus tags, badge and labeled facts now serve admin workload/trait display without a second card style |
| `app/admin/users/page.tsx` | Super-admin gate, authenticated directory read, search/filter/counts and original role mutation/local update |
| `components/admin/users/user-directory-screen.tsx` | Labeled search/role controls, named pressed filters, semantic directory table and explicit read states; no transport |
| `lib/profiles/admin-directory-contracts.ts` | Existing user display DTO moved from the route, not an authorization grant |
| `app/admin/teams/[id]/page.tsx` | Super-admin gate, URL section selection, independent team/lead reads, metadata drafts and original PUT/refresh; people/workflow owners remain separate |
| `components/teams/admin/team-metadata-form.tsx` | Associated metadata fields, native selections, archived/busy rules, current-lead fallback and lead read recovery; no persistence |
| `components/admin/admin-operations.tsx`, `components/teams/team-management.tsx` | Compatible feature shell/hero exports; common section headings, token surfaces and one shared stats implementation |
| `components/layout/user-page-header.tsx` | Shared semantic label/value stats; added warning tone with a solid warning/foreground pair in both header contexts |

The three route files changed from 521/306/467 lines to 280/104/388 lines,
respectively. This is a responsibility split, not a claim that line count measures
quality: admin team detail still composes overview, people, workflow and activity.
No route entry, API handler, dependency, schema, job or provider owner was removed.

## Preserved commands and permissions

| Context | Retained contract |
|---|---|
| Assignment access | `useRequireRole(['super_admin'])`; exact-count validation, zero-seat results navigation, no permission inferred from presentation |
| Assignment reads | Same deck/team, assignment-summary, workload-ordered judge and cross-version conflict queries |
| Assignment policy | Target three evaluations; failed assignments excluded, missing assignment type treated as AI; human reviews occupy seats; occupied AI panel names and existing/conflicting AI judges excluded |
| Selection | Display sorted by numeric judge ID; auto-selection uses lowest workload; insufficient-reviewer and exact-count guards; deselection remains possible at capacity |
| Assignment writes | Insert selected IDs in selection order with existing panel/fallback names and `pending` status; sequential workload updates from loaded counts; final deck `assigned` update; same results destination |
| User roles | Same super-admin gate and three writable options: `super_admin`, `admin`, `user`; legacy team-admin/evaluator/entrepreneur records display their current value without adding writable roles |
| Role command | Existing bearer-token PATCH `{ role }`, local row update only after successful response, original per-row `updatingId`, same error parsing and finally unlock |
| Metadata | Existing bearer-token PUT with trimmed name, trimmed description or null, program type or null and lead ID or null; required-name guard; same team reread after success |
| Team sections | Existing `overview`, `people`, `setup`, `settings`, `activity` URL selections; people still delegates to `CohortMemberTable`, setup still passes `activeTab="workflow"` and `hideTabs` |
| Archived metadata | Fields disabled and save action absent; this is the existing metadata restriction, not a new claim that every other team section is read-only |

All seven selected command/helper bodies were compared byte-for-byte using
TypeScript ASTs against a pre-edit snapshot: assignment auto-select, toggle and
assign; role change; team token helper, metadata save and workflow-update callback.
Seven whole files were also compared unchanged: the users list/role and cohort
detail APIs, judge and human-assignment routes, team list and membership table.
Server role normalization, self-demotion protection and ownership checks remain
with those API owners. UI controls grant no server access.

## Deliberate presentation and read changes

- Assignment's custom full-height introduction and giant fixed-height cards are
  replaced by the common wide frame, one page heading, sections, shared stats and
  pane-sized reviewer grids (`@3xl`/`@6xl`). Version/status labels, workload, focus,
  strictness/risk/queue values, panel order and selected counts remain visible.
  Workload badges and trait facts are explicitly associated as descriptions of
  the named selection control, with instance-local IDs.
  Shared cards use the common formatted judge name/subtitle (including role label)
  rather than the old assignment-only formatter; this is a display-only change.
- Users have associated search/help and row-specific role labels, column/row
  headers, a caption and a named keyboard-focusable horizontal table region.
  Filters are common pressed controls. A legacy current-role option prevents the
  native select from visually substituting its first writable role.
- Metadata uses Field/Input/Textarea/NativeSelect, pane-sized columns and a
  common action row. Lead choice is disabled while its directory is loading or
  unavailable. An existing lead absent from that directory remains a visible
  option; saving other metadata preserves its ID. Lead retry keeps all drafts.
- Shared admin/team adapters now use SectionHeading and UserPageHeaderStats
  rather than parallel heading/stat markup. Other consumers inherit these token,
  label/value and wrapping improvements; their entire interiors are not thereby
  marked migrated. Adapter props and default widths remain compatible.
- Required assignment/team read failures block editable content and show a
  read-only retry. Confirmed absent deck (`PGRST116`/null successful single read)
  and team (HTTP 404) remain distinct from other failures. A missing deck/team
  relationship blocks assignment rather than crashing its view.
- Reviewer-conflict SDK errors were previously ignored. They now block assignment
  until the required lookup succeeds. Counts and reviewer options commit together
  after all four reads; no partially loaded panel is exposed as ready.
- Directory session, HTTP, transport, JSON, array-envelope and display-row errors
  are unavailable, not successful empty. Counts show Loading/Unavailable rather
  than zero. Search and role filters survive read retry. All six existing display
  roles remain supported; unknown role data cannot render a writable directory.
- Team/lead reads have independent recovery and response-shape checks. Generation
  guards ignore obsolete read success/failure after a newer read, route/auth
  change or cleanup. They do not cancel SDK/HTTP requests or serialize writes.

## Offline verification

The new `scripts/admin-form-patterns.test.mjs` runs real React static rendering,
callback/guard tests, explicit SDK/HTTP command fixtures and Tailwind compilation.
It covers mode/count/busy/empty states, pressed selection, all six displayed
roles, only three writable roles, associated fields/table semantics, archived
metadata, exact payload/order/navigation, failure/empty distinctions, independent
draft-preserving retry, obsolete responses, role gates and cleanup. Command
fixtures explicitly replace the hook scheduler; they do not certify concurrent
React behavior, native keyboard/focus layout or database authorization.

Required commands use installed dependencies, without package bootstrap or
credentials. The named package script is `test:admin-forms`.

```sh
node --test scripts/admin-form-patterns.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

The broader checks retain the existing domain/pattern suites and assistant
guardrails, root structure validation, `git diff --check`, and a current-source
scan including untracked files for unresolved literal local imports, runtime
cycles, numbered copies, empty source folders and trailing whitespace.

Final handoff: **107 new administration checks passed**; all 14 domain/pattern
suites passed **897/897**, with **11/11** assistant guardrails separately passing
for **908 total** (zero failures, skips or cancellations). TypeScript, root
structure and whitespace checks passed. ESLint has zero errors and nine existing
warnings outside this slice; the previous assignment effect-dependency warning
is resolved. The current-source audit covers **418 TS/TSX modules, 44 page entries
and 79 API handler files**, including untracked files, with none of the listed
structural issues. The assistant runner retains its existing Node module-type
warning. These results verify the offline workflow, not live-service readiness.

## Production boundaries and next work

- Assignment remains a client-side, non-atomic write sequence. Workload-update
  errors are logged and deck-update errors are not inspected; success/navigation
  can follow partial persistence. Snapshot workload increments can race. Existing
  tests deliberately expose this policy; they do not endorse it as production
  safe. Transaction/idempotency and eligibility revalidation belong to a later
  command/server reliability change, not a view extraction.
- Role and metadata writes retain their original rejection/error-feedback gaps,
  busy model and read/write races. Overlapping role requests share one updating
  ID; directory refresh can race a role update. There is no automatic mutation
  retry, rollback, actor-bound command cancellation or new global busy lock.
- The user API retains its one-page, 1,000-auth-user email lookup and nullable-email
  fallback. Pagination, profile/account role normalization and server/RLS
  authorization require separate acceptance; none was modified or live-tested.
- Admin team people/list, judge-persona editing and human-review queue interiors
  remain feature-owned. The Activity section remains its original placeholder,
  not a newly implemented event log. Dormant team rubric/instruction interiors,
  assistant playground and research/lab controls are also outside this slice.
- Existing loader animation CSS and other inherited components are not fully
  rethemed here. SSR/Tailwind checks do not establish measured overflow, screen
  reader behavior or browser light/dark acceptance. No competition/production
  sign-off is claimed under the user's no-browser/live-service constraint.

Next bounded pattern work: judge-persona authoring and the human-review assignment
queue, including their distinct read/editor/modal ownership and preserved writes.

That subsequent bounded work is recorded in
[judge authoring and human-review assignment patterns](reviewer-admin-patterns.md).
The counts and remaining-work statements above describe this fourteenth slice,
not the later handoff.

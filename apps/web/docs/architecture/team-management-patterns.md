# Admin team-directory and membership patterns

This sixteenth Phase 3 slice follows
[reviewer administration](reviewer-admin-patterns.md). It migrates the admin
team directory and its embedded people manager, not the separate personal
email-invitation workflow. Onboarding/setup and cloud-runtime skills guided reuse
of the installed offline toolchain; no environment configuration changed. No
browser, dev server, build, deployment or live API/database/provider was used.

## Responsibility map

Paths below are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `app/admin/teams/page.tsx` | Super-admin gate, status-keyed authenticated list read, original search/statistics, native archive confirmation and DELETE/refresh command |
| `components/teams/admin/team-directory-screen.tsx` | Common page/section/stat patterns, associated search, named pressed status choices, semantic team table and explicit read states; no session or transport |
| `components/teams/cohort-member-table.tsx` | Compatibility entrypoint and embedded command owner: roster/candidate reads, role/search/panel state, eligibility exclusion and original add/remove commands |
| `components/teams/admin/team-member-management-screen.tsx` | Inline add panel, named pressed role categories, associated searches, pane-sized semantic lists, mismatches, per-row busy and read recovery; no persistence |
| `lib/workspace/team-management/contracts.ts` | Admin directory, membership/candidate and read/status/role contracts; nullable joins and retained legacy display records are not authorization grants |
| `lib/workspace/team-management/read.ts` | Same bearer-authenticated list/member/candidate URLs, explicit session/envelope/display/identity checks and cross-team roster rejection; no mutations or role decisions |
| `app/admin/teams/[id]/page.tsx` | Unchanged parent route/access/section composition; continues passing only `cohortId` to `CohortMemberTable` |
| `app/user/teams/[id]/members/page.tsx` | Unchanged personal invitation owner: email parsing, POST results, role choices, refresh and manager access |

The admin list and embedded membership controller changed from 305/288 lines to
99/160. Extracted view files are 83/91 lines. These counts describe ownership
separation, not a quality metric. All 44 page entries and 79 API handlers remain;
no dependency, schema, scoring, provider or job owner changed.

The subsequent [submission-directory slice](submission-directory-patterns.md)
migrates admin submission/shortlist interiors and their shared card/section
presentation, with separate grouping, scoring-source, permission and export limits.
The remaining-work list below records the boundary at this team's handoff.

## Retained commands and permission boundaries

- Team-directory access remains `useRequireRole(['super_admin'])`. List reads use
  the original `/api/cohorts?status=active|archived|all` URLs and session bearer
  header. Team search remains case-insensitive but untrimmed, across name,
  description and any available joined lead name. Counts remain scoped to the
  returned status-filtered rows.
- Archive still requires native confirmation, sends the same bearer-authenticated
  DELETE `/api/cohorts/{id}`, shows the same success/HTTP-failure feedback,
  refreshes the list after success and clears its per-row busy ID in finally.
  Only active rows expose archive; cancellation performs no session/network work.
  No custom confirmation lifecycle or automatic mutation retry was introduced.
- Membership still exposes only `entrepreneur` and `evaluator` categories.
  Existing member IDs across the entire roster exclude candidates, regardless of
  the currently selected role. Candidate account role must match that category.
  Member search remains untrimmed case-insensitive name-only; candidate search
  remains name/organization. Switching role closes the add panel and clears member
  search, but preserves candidate search.
- Add still POSTs `{ user_id, role }` to `/api/cohorts/{id}/members` with JSON
  content type and bearer token. Remove still DELETEs
  `/api/cohorts/{id}/members/{memberId}` with the bearer token and no invented
  confirmation. Successful commands reread only the roster; panel/search state
  stays intact. The original independent adding/removing IDs and finally unlock
  are retained.
- The embedded component adds no new client role grant. Parent-route access and
  server admin/ownership checks remain separate authorities. The unchanged
  membership API checks account-role equality, cohort existence and upserts the
  same cohort/user/role key; removal keeps both cohort and membership predicates.
  Showing a mismatched membership does not change its account or role.
- Personal email invitations are not merged with direct platform-member addition.
  Their email parsing, partial-result feedback, permissions and refresh sequence
  remain untouched.

TypeScript AST comparisons against pre-edit snapshots verified byte-identical
membership token/add/remove bodies and member/eligibility filter initializers.
Directory search/stat initializers are identical. Archive's body matches after
one explicitly permitted string replacement: its confirmation no longer promises
an enforced read-only mode. Five API files (cohort list/detail, member list/add,
member removal and admin users), the parent admin detail page and the personal
invitation page were compared unchanged as whole files.

## Deliberate display and read changes

- Directory session/HTTP/network/JSON/array/display-row failures now show
  unavailable with a read-only retry, not an empty result or stale-ready list.
  Counts show Loading/Unavailable. Search/status choices survive retry.
- List reads are keyed by status and generation. A filter change masks old
  table/count presentation immediately. Late success/failure cannot overwrite a
  new read; an archive finishing in an older status context cannot invalidate the
  current pending read.
- Membership roster reads are keyed by cohort and generation. Cached rows,
  category counts and eligibility checks are not exposed as current while
  loading/unavailable or after a team-ID change. Cross-team rows are rejected.
  Read failures are distinct from a successful empty roster.
- Entrepreneur/evaluator candidate directories now load and recover independently.
  A failed directory no longer becomes an empty candidate set or blocks the other
  role. Retry reads only the selected directory, preserving panel/search state.
  Candidates need a ready roster and ready selected-role directory before add
  actions appear; these UI barriers are not server authorization.
- Original candidate reads were combined with one token lookup; independent
  reads now each acquire the same configured session token. They retain the same
  URLs/headers and still start eagerly, but do not refetch platform directories
  just because the team ID changes.
- Generation checks ignore obsolete read completion after a newer read, directory
  authorization cleanup or unmount. Read callbacks do not start a new refresh
  after cleanup; old membership commands cannot refresh another selected team.
  Existing in-flight requests and mutation/toast/finally behavior are not
  cancelled. This is not actor-bound mutation cancellation or concurrency proof.
- Member search is always visible. Previously it disappeared when filtered rows
  dropped below six, making a zero-match query hard to clear. Empty candidates
  now say “No eligible users outside the current team roster,” without falsely
  asserting that every possible platform user has joined.
- The common team shell width, sections, label/value stats, semantic tokens and
  common controls replace local fixed-width/color variants. Team table has a
  caption, column/row headers and a named keyboard-focusable scroll region.
  Navigation uses one anchor via Button/asChild instead of nested interactive
  elements. Member/candidate lists use wrapping pane columns and readable
  organization, expertise and role-mismatch details rather than truncation.
- The list API currently omits joined `admin_profile` details. When an assigned
  lead ID exists but its name is absent, the display says “Lead details unavailable”
  instead of claiming “Unassigned.” No extra user-directory read or new permission
  was introduced. Known program labels remain; legacy string labels display raw
  rather than silently disappearing.
- Archive confirmation now accurately describes leaving the active directory and
  retaining memberships/submissions. The API only changes status; the unchanged
  member-write APIs do not enforce archive-based read-only access.

## Offline verification

`scripts/team-management-patterns.test.mjs` contains 151 tests: real React
static-render labels/table/list/link semantics, raw callbacks, status/role/read/
empty/busy states, strict read envelopes and identities, exact archive/add/remove
commands, preserved rejection policy, independent retry, unchanged searches,
obsolete reads/cleanup/old-command refresh and Tailwind compilation.

Command fixtures explicitly replace the hook scheduler; they are not browser or
concurrent React renderers. All HTTP/session/confirmation behavior is mocked.
Permissions are traced and source-preserved, not certified against live RLS.
The named package script is `test:team-management`:

```sh
node --test scripts/team-management-patterns.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

The full handoff includes all 16 domain/pattern suites, assistant guardrails,
root structure validation, `git diff --check` and a current-source audit including
untracked files for unresolved literal local imports, runtime cycles, numbered
copies, empty source folders and trailing whitespace.

Final handoff: the new suite passed **151/151**; all 16 domain/pattern suites
passed **1,196/1,196**, plus **11/11** assistant guardrails (**1,207 total**, no
failures, skips or cancellations). TypeScript, root structure and whitespace
checks passed. ESLint has zero errors and nine existing warnings outside this
slice. The current-source audit covers **432 TS/TSX modules, 44 page entries and
79 API handler files**, including untracked files, with none of the listed
structural issues. The assistant runner retains its existing Node module-type
warning. These results establish offline verification, not live-service readiness.

## Remaining production boundaries

- Archive read-only enforcement remains inconsistent across existing owners:
  metadata fields restrict archived edits, while member POST/DELETE do not inspect
  archive status. This slice corrects the promise, not that server policy. A
  coherent archive/write policy requires a separate domain/server change.
- Cohort-list member-count query errors are still logged server-side and returned
  as zero counts without a partial-read flag. The view cannot distinguish that
  response from confirmed zero. Lead-name enrichment is also absent from the list
  API. Both require explicit server read-contract work.
- Archive/add/remove retain their original thrown session/network/error-JSON gaps.
  Finally releases busy, but those rejection branches do not supply new error
  feedback. Tests expose that behavior rather than hide it. Missing-token mutation
  headers and concurrent commands sharing a single busy ID remain unchanged.
- Read recovery is not transaction/idempotency or conflict resolution. Candidate
  eligibility can race account/membership changes; the unchanged server remains
  authoritative. Old mutations can still finish/toast/unlock after cleanup.
- Admin-user and member-email enrichment keep the existing single-page
  1,000-auth-user lookup/fallback. No new active-user/account-role policy or
  pagination was introduced.
- The admin Activity section stays its existing placeholder. Personal invitation
  layouts, dormant team rubric/instruction surfaces, submission/shortlist
  directories, analytics/research/labs and assistant playground have separate
  remaining interior or reliability work. Next bounded pattern work is the
  submission/shortlist directory surfaces, tracing read/selection/export ownership.
- Static rendering/CSS checks do not establish measured overflow, native keyboard/
  focus behavior, dark/light visual acceptance or live authorization. The user's
  no-browser/live-service boundary is preserved; whole-application production or
  competition readiness is not claimed.

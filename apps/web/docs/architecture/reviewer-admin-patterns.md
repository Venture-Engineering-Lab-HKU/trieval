# Judge authoring and human-review assignment patterns

This fifteenth Phase 3 slice follows the
[administration-form slice](admin-form-patterns.md). It separates judge-library
and admin human-review presentation from their command owners and shares the
assignment form/status display with personal human-review management. This is a
bounded responsibility and interaction migration, not whole-application sign-off.
The onboarding/setup and cloud-runtime skills guided reuse of the installed
offline toolchain; no environment configuration was changed. No browser, dev
server, build, deployment or live database/API/storage/provider was used.

## Responsibility map

Paths are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `app/admin/judges/page.tsx` | Super-admin gate, SDK library reads, search/statistics, selection/editor drafts and existing full-record insert/update |
| `lib/evaluation/judge-editor-contracts.ts` | Editor state, update callback, save-mode and library-stat contracts |
| `lib/evaluation/judge-editor-draft.ts` | Existing draft hydration, authoring mode, next-ID, optional-number, trait clamp and industry parsing helpers; no SDK |
| `components/admin/judges/judge-library-screen.tsx` | Common page/section/stat patterns, pane-sized pressed persona choices, read states and retained detail/trait display |
| `components/admin/judges/judge-editor-dialog.tsx` | Native dialog, associated draft fields, named mode/status/persona/track groups and caller-owned save/reset/close controls |
| `app/admin/human-assignments/page.tsx` | Admin/super-admin gate, independently recoverable deck/evaluator reads, deck-keyed assignment reads, filters/drafts and POST owner |
| `lib/workspace/reviews/admin-contracts.ts`, `admin-display.ts` | Admin read DTOs and existing team/version/mode formatting; nullable/array team joins and nullable/string modes reflect accepted display data |
| `lib/workspace/reviews/admin-read.ts` | Existing authenticated read transport plus array/display/identity validation; cross-deck assignment rows are rejected rather than shown in the wrong scope |
| `components/admin/human-review/human-assignment-screen.tsx` | Queue/detail composition, independent read/count/retry states, associated search and named pressed deck choices; no transport |
| `components/evaluation/human-assignment-form.tsx` | Hook-free three-field assignment form, shared native dialog/controls, caller-supplied choice labels/readiness/busy callbacks; no assignment/approval policy |
| `components/evaluation/review-status-pill.tsx` | One semantic-token status/label implementation for admin and personal human-review surfaces |
| `app/user/human-review/page.tsx` | Existing personal reads, selections, assignment command and approval decisions; only shared form/status composition adopted |

Judge/admin-assignment routes changed from 886/557 to 303/208 lines. Fewer route
lines reflect separated ownership, not a quality score. All 44 page entries and
79 API handlers remain. No dependency, schema, scoring/provider or job owner
changed, and admin/personal controllers were not merged.

## Preserved contracts

- Judge access remains `useRequireRole(['super_admin'])`. The SDK reads the same
  `judges` table/columns/order; display still sorts numeric IDs. Search fields,
  active default-pool counts, legacy/track/workload statistics and selection/reset
  policies are retained.
- Judge validation still trims name/ID, uppercases ID, requires `J<number>`,
  checks create duplicates locally and requires evaluator instructions in prompt
  mode. Optional numbers remain null for blank/nonfinite values. Trait values are
  rounded/clamped to 1–5; the existing blank-to-1 behavior is retained. Industry
  parsing retains order and duplicates. Zero age/years still hydrate as blank;
  zero display order remains visible.
- Judge create/edit uses the same insert/update payload and ID predicate. Edit
  retains the full existing record/hidden trait fields before overriding authored
  fields. Form-mode prompt and blank notes remain undefined. Current workload,
  default-pool/archive/persona flags and track selection policies are unchanged.
  Successful save rereads the preferred ID and closes; failed write retains the
  editor, releases busy and never automatically retries.
- Admin human-review access remains `['super_admin', 'admin']`. Human/hybrid
  requests are shown when present; otherwise all decks remain the fallback.
  Search, selected deck retention and first-deck fallback are retained.
- Assignment POST is still `/api/admin/human-assignments`, with
  `{ deck_id, evaluator_user_id, panel_name: trimmedValue || null }`. Missing-ID
  validation, error parsing, successful draft clearing/close/current-deck refresh,
  failed-write draft retention and finally unlock remain.
- Both assignment contexts keep their existing close/cancel-while-busy policy.
  Personal choice labels retain nullish fallbacks; admin labels retain their
  logical-OR fallbacks. Personal POST/approval PATCH and pending-request refresh
  behavior are untouched.
- Server ownership, cohort membership, active-user, immediate/self-assignment,
  pending approval and duplicate checks remain in the unchanged API. The
  evaluator API still returns active profiles, not an invented evaluator-role
  filter. Presentation and read readiness do not grant server permission.

Source comparisons used the pre-edit snapshots and TypeScript AST bodies:
seven judge route commands/helpers, seven moved judge helpers, nine personal
read/command/display helpers and three moved admin display helpers are identical.
The admin assignment handler matches after one explicitly allowed response-message
replacement: it now reads `approval_required` and reports **“Approval request
sent”**, instead of falsely reporting **“Evaluator assigned”** for HTTP 202.
The human-assignment, evaluator and deck API files plus shared `readReviewRows`
transport are unchanged. This comparison excludes deliberate read-controller and
presentation changes.

## Deliberate interaction and read changes

- Judge selection previously changed the read callback dependency, triggering
  another library read that could replace an open draft. The read callback is
  stable; selection/create/edit no longer causes reads. Explicit read-only retry
  retains an open draft. Post-save refresh still rehydrates persisted data.
- Judge SDK/transport/array/identity/display-field failures are unavailable, not
  empty. Successful null/empty SDK data remains a valid empty library. Common
  counts show Loading/Unavailable. Create/edit are unavailable until ready; an
  open editor cannot save while the library is unavailable or its edited record
  is missing. A visible explanation accompanies that guard; drafts are retained.
- Admin deck/evaluator reads previously failed as one combined operation.
  Independent reads now expose their own loading/unavailable/valid-empty states.
  Retrying one source does not reload the other or reset search/panel/evaluator
  drafts. Required deck/evaluator readiness gates opening/submitting assignment.
  Assignment-list readiness does not gate POST; server duplicate validation
  remains authoritative.
- Assignment reads are keyed by selected deck and generation. Old rows/counts
  are masked immediately after selection change. Late success/failure cannot
  replace another deck's rows. An older command's refresh cannot invalidate a
  new deck's pending read. Read failures no longer clear rows into a misleading
  successful-empty claim.
- Generation checks ignore obsolete results after newer reads, auth changes or
  cleanup; they do not abort network requests or cancel/serialize mutations.
- Both screens use shared page headings, sections, semantic label/value stats,
  associated search controls and named pressed selections. Pane/container
  queries replace fixed wide/sticky card assumptions. Judge fields use common
  controls and named groups; native dialog lifecycle owns modal focus/scroll
  infrastructure. Trait bars retain the original arithmetic, with readable
  label/value descriptions and decorative bars hidden from assistive technology.

## Offline verification

`scripts/reviewer-admin-patterns.test.mjs` contains 148 tests for draft/numeric
policies, real React static-render semantics, raw callbacks, read/count/empty/busy
states, SDK/HTTP command fixtures, exact payloads, 201/202 feedback, read-only
recovery, obsolete reads/auth/cleanup and Tailwind compilation. The existing
personal review suite still covers both assignment branches and approval
decisions; it explicitly expands the new hook-free form in its command fixture.
Neither fixture is a browser or concurrent React renderer.

The named package script is `test:reviewer-admin`. Installed dependencies are
used directly, without bootstrap, provider credentials or network:

```sh
node --test scripts/reviewer-admin-patterns.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

The broad handoff runs all 15 domain/pattern suites, assistant guardrails, root
structure validation, `git diff --check` and a current-source scan including
untracked files for literal local import resolution, runtime cycles, numbered
copies, empty source folders and trailing whitespace.

Final handoff: the new suite passed **148/148**; all 15 domain/pattern suites
passed **1,045/1,045**, plus **11/11** assistant guardrails (**1,056 total**, no
failures, skips or cancellations). TypeScript, root structure and whitespace
checks passed. ESLint has zero errors and nine existing warnings outside this
slice. The current-source audit covers **428 TS/TSX modules, 44 page entries and
79 API handler files**, including untracked files, with none of the listed
structural issues. The assistant runner retains its existing Node module-type
warning. These are offline results, not live-service acceptance.

## Production boundaries and next work

- Judge persistence retains full-record snapshot writes, workload/hidden-field
  races, locally predicted IDs and duplicate checks. Read retry does not merge
  remote edits or establish conflict resolution. Database RLS and provider/scoring
  behavior were not exercised.
- Successful judge write still closes after its refresh even if that refresh
  fails. Both workflows retain close-while-busy and mutation-completion/draft
  races; there is no actor-bound cancellation, transaction, global busy lock,
  rollback or automatic mutation retry.
- Human assignment insert and deck-status update remain non-atomic. Existing
  duplicate lookup/status-update errors and assignment/approval visibility rules
  require separate server reliability acceptance. Correct 202 feedback does not
  add an admin approval inbox or decision capability.
- The evaluator endpoint retains its one-page, 1,000-auth-user email lookup and
  nullable fallback. Pagination and active-profile eligibility remain separate
  server-owned work.
- Team list/membership interiors, research/labs, assistant playground and dormant
  team rubric/instruction interiors remain outside this slice. Activity stays its
  existing placeholder. Next bounded pattern work is team list and membership
  management, tracing membership/ownership commands before implementation.
- Static rendering and CSS compilation do not prove keyboard/focus behavior,
  measured overflow, light/dark visual acceptance or live authorization. The
  user's no-browser/live-service boundary is preserved; no competition or
  production-readiness sign-off is implied.

The subsequent [admin team-management slice](team-management-patterns.md) records
completion of the bounded team-directory/membership pattern work named above.
The earlier counts and remaining-work statements are historical to this slice;
they do not supersede the later map or its server-policy limitations.

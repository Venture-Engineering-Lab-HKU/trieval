# Team-settings responsibility boundaries

This is the third implemented Phase 3 slice, after
[submission details](submission-detail-responsibilities.md) and the
[profile editor](profile-editor-responsibilities.md). It separates responsibilities
without redesigning workflow, changing authorization, or enabling dormant UI.
Phase 3 and competition readiness are not complete. No API handler, schema,
policy, provider, evaluator, dependency or lockfile changed in this slice.

## Entry points and ownership

Both existing consumers still show only `activeTab="workflow"` with `hideTabs`:

- `/user/teams/[id]/settings`: the team provider's loading/not-found checks and
  `cohort.can_manage` gate remain at the route.
- `/admin/teams/[id]`: the existing `super_admin` route gate and setup-tab
  composition remain in that route.

The panel's existing public `workflow | rubric | prompt` interface is retained.
Rubric and instruction sections are extracted and tested, not newly exposed by
either route. The old panel path remains a 13-line compatibility adapter; its
type exports remain available, while current consumers import DTOs from their
domain owner. Client gates are presentation boundaries, not server authorization.

Paths below are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `components/teams/team-settings-panel.tsx` | Compatible public panel entry point; composes controller and screen |
| `components/teams/settings/team-settings-screen.tsx` | Empty/loading framing, existing tab/badge presentation and section selection |
| `team-workflow-settings.tsx` in that component folder | Profile assignment, evaluation-mode policy, submission-window fields and explicit save controls |
| `team-rubric-settings.tsx` | Rubric overview, list/editor/source composition and save status |
| `team-rubric-criterion-list.tsx`, `team-rubric-criterion-editor.tsx` | Criterion selection, basic fields, ordering/removal controls and advanced-field composition |
| `team-criterion-subcriteria.tsx`, `team-criterion-evidence.tsx`, `team-criterion-calibration.tsx` | Subcriteria, evidence requirements, score anchors and calibration examples |
| `team-rubric-sources.tsx` | Create, activate, reset, copy and JSON-import controls |
| `team-instructions-settings.tsx` | Evaluator/guidance selector and instruction fields |
| `lib/workspace/team-settings/contracts.ts` | Browser DTOs and panel/workflow/write contracts; no UI or SDK dependency |
| `draft.ts` in that domain folder | Workflow hydration, team-specific defaults, loaded group flags and copy-source selection |
| `save-contracts.ts` | Exact save payloads and existing surface-specific validation order |
| `client.ts` | Injected authenticated request boundary for existing read/write endpoints |
| `commands.ts` | Existing ordered multi-request create/save/copy operations; no local UI state or transaction claim |
| `client/use-team-rubric-draft.ts` | Local metric/selection/order/subcriterion/anchor/example/import state and commands; no HTTP dependency |
| `client/use-team-settings.ts` | Controlled/uncontrolled tabs, loading, workflow/profile state, notifications and explicit persistence orchestration |
| `lib/profiles/rubric-draft.ts` | Shared pure ordering, numeric status, finite-score fallback, evidence-line and order-normalization helpers |

The profile editor's `orderedMetrics`, `weightTotal` and `lines` names are
compatibility re-exports of these common rubric helpers. Team-specific starter
text and profile fallback text remain distinct. Team prompt/rubric save checks
are not merged with the stricter profile-editor or server validators.

## Preserved configuration and authorization

The settings GET still starts four concurrent requests: team settings, rubric
groups, active cohorts, and the user's profile library. After all responses
arrive, hydration remains ordered: settings → groups → sources → profiles.
Non-OK optional responses use their existing empty/default fallbacks without
parsing their bodies. A rejected optional request still fails the load; malformed
successful optional JSON can fail after earlier draft fields have been loaded.
This was not converted into `allSettled` or a new retry policy.

Active rubric identity comes from `settings.active_rubric_group_id`, not a group's
stored `is_active` flag. It is retained only if present in the loaded groups.
Copy sources exclude the current team and empty identities. Missing/unavailable
profile options retain the existing system option, even if the selected ID is
unavailable; no access expansion was introduced to repair the existing
`super_admin`/user-profile-library role mismatch.

The unchanged settings API enforces `adminRoles()` plus cohort ownership for
non-super-admins. Profile assignment checks profile ownership for non-super-admins;
active rubric IDs must belong to this cohort. Non-super-admins cannot write the
provider field. The new browser write DTO does not introduce that field. Group
creation/update/activation endpoints retain their own existing authorization.

The unchanged `getEffectiveCohortSettings` merges cohort overrides with system
settings and application defaults, including its legacy-metric fallback. Its
`_source` is an aggregate override marker, not per-field provenance. That response
is not a fully resolved execution-profile snapshot; downstream profile/runtime
resolution remains outside this controller.

| Operation | Existing write contract |
|---|---|
| Save workflow | PUT `/api/cohorts/[id]`; policy/mode and date fields only; choice mode clears the locked mode, blank dates become null |
| Assign profile | PUT team settings; system selection becomes null; clears metric, evaluator/visual prompt, guidance and active-group overrides explicitly |
| Save instructions | PUT team settings; evaluator prompt and guidance only |
| Reset rubric | PUT team settings; metric and active-group overrides become null; profile, instructions and workflow are untouched |
| Create/save/copy rubric | Create or update group first, then PUT team metric/active-group overrides; save updates only a group owned by this team |
| Switch rubric | POST existing activation URL without an invented body; use returned metrics after success |

Local edits and JSON import never persist automatically. Criterion IDs survive
rename/reorder; deletion retains confirmation and the last-criterion block.
Weight status retains numeric coercion, while the save validator retains its
different original arithmetic and first-error order. Empty metrics consequently
report the weight error first. Team evaluator instructions still require only
`{{criteria_list}}`; the full profile placeholder contract is not imposed here.

## Existing risks retained, not silently repaired

- Create/save/copy involve separate writes. A final settings-write failure can
  leave the earlier group write persisted while the local group selection remains
  unchanged. No automatic rollback/delete or transaction was added.
- Successful reset retains the displayed metric draft until a later load; profile
  assignment clears local legacy fields without automatically reloading. The
  controller retains these behaviors rather than inventing refreshed values.
- Workflow hydration still slices stored timestamps to minute text, and saving
  still uses `Date(...).toISOString()`. Time-zone semantics were not redesigned.
- At this slice, cohort-change loads remained uncancelled. The subsequent
  [settings-form slice](settings-form-patterns.md) adds explicit read recovery and
  suppresses obsolete configuration responses, while original save races and
  captured-draft behavior remain. Fixtures are not React concurrency proof.

These deserve separately scoped behavioral work before a production-readiness
claim; this slice does not change evaluator outcomes or configuration precedence.

## Offline verification

From `apps/web`, using already-installed tools:

```sh
node --test scripts/team-settings.test.mjs scripts/profile-editor.test.mjs scripts/team-submission-detail.test.mjs
node --experimental-strip-types --test scripts/profile-assistant-guardrails.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

`test:teams` exposes the team suite. Requests are fixtures; source is transpiled
in memory. Controller tests use a documented deterministic hook/state double,
not React's scheduler. Separate presentation tests use actual React static
rendering, including the existing select and importer components.

Verified on 2026-10-09:

- Team settings: 41 passed; profile editor: 45 passed; submission details: 31
  passed; assistant guardrails: 11 passed. No failures or skipped tests.
- TypeScript passed. Full lint passed with no errors and the same 11 pre-existing
  warnings. The assistant suite retains its pre-existing Node module-type warning.
- Root structure and whitespace checks passed. No numbered source copies or empty
  source folders; all 44 pages and 79 API handler files remain.
- At this slice's original handoff, the import scan included all 323 TS/TSX modules, including untracked
  additions: no unresolved literal local imports or runtime import cycles.
- One-off baseline `ad796c5` comparison matched 24 helper comparisons and 52
  complete static-render states: empty/loading, policy/mode/profile selections,
  rubric selections/advanced fields, instructions, hidden tabs and busy states.
  Tree-dependent Radix IDs were consistently canonicalized per render; all other
  markup was compared exactly. This is not a permanent Git-dependent test.

No browser, dev server, database or provider was used. These checks do not certify
responsive appearance, focus/portals, client scheduling, real authorization/RLS,
production build/deployment or provider quality.

## Remaining work

The subsequent [report-read slice](report-read-responsibilities.md) now owns
current/legacy compatibility adapters. The
[comparison slice](comparison-workflow-responsibilities.md) now owns comparison
queue/run/report and CSV/view responsibilities. The
[admin-results and summary slice](admin-results-responsibilities.md) now owns admin
result lifecycle/transport and comparison summary queries/folds. The subsequent
[shared foundation](layout-foundation.md) implements navigation, framing, tokens
and migrated dialog lifecycle. Phase 3 remains in progress for
[route-interior migration](layout-route-coverage.md) and remaining interaction/
domain patterns; whole-site consistency and runtime verification are unfinished.
Durable jobs, retry history, immutable execution snapshots, diagnostic guards and
policy/schema/storage changes remain separate approval scope.

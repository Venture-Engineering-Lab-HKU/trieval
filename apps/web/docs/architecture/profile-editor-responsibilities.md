# Profile-editor responsibility boundaries

This is the second implemented responsibility/duplication slice, following the
[submission detail extraction](submission-detail-responsibilities.md). It is a
contract-preserving refactor, not completion of the whole website redesign or a
production-runtime certification. No API handler, database schema, policy,
provider, evaluator, dependency or lockfile changed in this slice.

Subsequent Scout production repair (1 November 2026) is recorded in
[production closeout](production-boundary-closeout.md). Its server persistence
owner is `lib/assistant/approvals/persistence-store.ts`: the deployment selects
either the original SQL ledger or private Supabase storage. Canonical validation
remains in `persistence.ts`; storage sessions, immutable proposals and exclusive
approval claims live in `storage-persistence.ts`. The editor still merges only
approved local patches and explicitly saves through the atomic profile-write API.

## Composition and ownership

The `/user/evaluation-profiles` route now supplies only its existing role gate:
`user`, `entrepreneur`, `team_admin`, `admin`. No additional audience was added.
The gate is a client presentation boundary; server authorization remains in the
unchanged API handler.

All paths below are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `app/user/evaluation-profiles/page.tsx` | Existing URL and exact client role gate |
| `components/settings/profiles/profile-editor-screen.tsx` | Loading/auth framing, library/editor/Scout/dialog composition and active tab rendering |
| `profile-editor-header.tsx`, `profile-editor-title-bar.tsx` in that component folder | Existing responsive workbench actions and current profile title/actions |
| `profile-library-panel.tsx` | Library search/list presentation and selection callbacks |
| `profile-rubric-section.tsx` | Metric fields, weight status, evidence signals and rejection reasons |
| `profile-instructions-section.tsx` | Evaluator prompt, runtime variable hints, visual prompt and guidance fields |
| `profile-judges-section.tsx` | Official read-only pool and editable judge-group fields |
| `profile-details-section.tsx` | Profile description and purpose fields |
| `profile-editor-dialogs.tsx`, `profile-editor-parts.tsx` | Existing create/judge/delete dialog content and local presentation parts |
| `lib/profiles/editor-contracts.ts` | Browser payload/draft DTOs, profile IDs and editor tab type; no SDK or React dependency |
| `lib/profiles/editor-draft.ts` | Configuration resolution, cloning, copy/blank drafts, judge conversion, ordering and line conversion |
| `lib/profiles/editor-save.ts` | Existing ordered client save checks and exact save-body normalization |
| `lib/profiles/editor-scout.ts` | Draft-to-Scout adapter, playground conversion policy, approved patch merge and tab selection; no persistence |
| `lib/profiles/client/editor-client.ts` | Injected authenticated request boundary for the existing GET/save/delete contracts |
| `lib/profiles/client/use-profile-editor.ts` | Draft/library/modal state, local editing commands, notifications and explicit save/delete/refresh orchestration |

The assistant's `ProfileJudge` name remains compatible through a type-only alias
to the domain-owned judge draft. The playground shares DTOs, metric/judge
conversion and patch merging; its diagnostics, conversation and lifecycle are
not folded into the workbench controller. The existing assistant panel, approval
logic, attachment handling and runtime remain in their current assistant owner.

The rubric section removes redundant leading zeros from weight input text as it
changes, so a new criterion's initial `0` cannot leave `040` visible when entering
`40`. Decimal input is preserved and the controller still receives numeric
weights for totals and saving. This correction is local to the template editor;
browser and deployed verification remain separate from offline checks.

## Preserved contracts

Configuration conversion still resolves explicit rubric/prompt versions first,
then system versions, then the first available version. Existing IDs are retained
even when their configuration lookup falls back. Custom profile-owned or
explicitly referenced judges precede official judges and retain display ordering.
Official judge IDs select the existing subset; a system profile without explicit
IDs uses the official pool, while a custom profile without judges remains empty.

Conversion has two explicit, tested policies:

| Concern | Workbench | Scout playground |
|---|---|---|
| System profile draft ID | Detached (`null`) | Retained |
| Missing rubric configuration | Existing starter metric | Empty metric list |

Copying detaches profile/rubric/prompt/custom-judge identities but retains source
judge provenance and clones editable metric collections. A blank draft still has
no invented metrics or judges and uses the existing evaluator prompt template.

The save checks keep their original first-error order: profile name, at least
one metric, total weight within the existing 0.01 tolerance, complete evaluator
prompt placeholders, at least three judges, then judge names. These checks are
not merged with Scout validation: Scout discussion/patch validation and server
validation enforce different rules. Additional server requirements, such as
non-empty advanced judge prompts, remain server-owned.

Save still orders and normalizes metric IDs/names/descriptions, fixes the existing
1–10 scale with 0.1 steps, converts judge numeric draft fields, and sends one POST
to `/api/user/evaluation-profiles`. Delete still sends `{ action: 'delete',
profile_id }` to that same endpoint. The existing auth/cache adapter is retained.
The server's rubric → prompt → profile → judge-group write sequence is unchanged;
this refactor does not make those writes transactional or eliminate partial-write
risks. It does not change default selection or claim immutable execution snapshots.

```text
Scout proposal → existing human approval → applied patch → local draft
                                                        ↓ explicit Save
                                                existing profile API
```

Patch merging accepts only editable fields, clones incoming metrics/judges, and
cannot replace identity/source/version fields. Applying a patch has no HTTP/SDK
dependency. System drafts keep their existing mutation block and read-only Scout
tool list. Copy/create/select, modal resets, conversation remount keys and tab
switching keep their existing behavior. Failed saves retain the draft; failed
deletes retain the selected profile and confirmation dialog.

## Offline verification

From `apps/web`, using already-installed tools:

```sh
node --test scripts/profile-editor.test.mjs scripts/team-submission-detail.test.mjs
node --experimental-strip-types --test scripts/profile-assistant-guardrails.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

`test:profiles` exposes the new suite as a package script. Tests transpile source
in memory through the existing test helper; requests use fixtures. Controller
command checks use a documented state/hook test double, not React's effect
scheduler. Separate presentation tests render actual components with React
static markup. No credentials, database, provider, dev server or browser is used.

Verified results for this slice:

- Profile-editor regression suite: 45 passed, no failures or skipped tests.
- Existing submission suite: 31 passed; existing assistant guardrails: 11 passed.
- TypeScript passed; full lint has no errors and the same 11 pre-existing warnings.
- Root structure and tracked/new-file whitespace checks passed; no numbered copy
  files or empty source folders.
- At this slice's original handoff, the source import scan included all 305 TS/TSX modules, with no unresolved
  literal local imports or runtime import cycles. All 44 pages and 79 API handler
  files remain.
- One-off comparison against baseline `ad796c5`: 36 conversion comparisons and
  32 complete static-render states matched, including all tabs, Scout open/closed,
  system/custom/blank drafts, dialogs, filtered library and saving state. The
  comparison is not a permanent Git-history-dependent test.

These checks do not certify browser focus, scrolling, responsive appearance,
React effect/concurrency scheduling, deployment behavior, real authorization/RLS,
provider quality or production build readiness. The current source-level error,
save-race behavior was preserved. The later [shared foundation](layout-foundation.md)
intentionally changes common dialog lifecycle and workbench viewport geometry;
the exact-render parity above describes this slice's original handoff.

## Remaining work

The subsequent [team-settings slice](team-settings-responsibilities.md) now owns
team settings sections and common rubric-draft helpers. The
[report-read slice](report-read-responsibilities.md) now owns current/legacy
compatibility adapters. The [comparison slice](comparison-workflow-responsibilities.md)
now owns comparison queue/run/report and CSV/view responsibilities. The
[admin-results and summary slice](admin-results-responsibilities.md) now owns admin
result lifecycle/transport and comparison summary queries/folds. The subsequent
[shared foundation](layout-foundation.md) implements navigation, framing, tokens
and migrated dialog lifecycle. Phase 3 remains in progress for
[route-interior migration](layout-route-coverage.md), remaining interaction/domain
patterns and production runtime verification.
Operational/policy changes require separate scope: durable jobs, preserved retry
attempts, full snapshots, diagnostic guards, access policy and schema/storage
migrations are not part of this implementation.

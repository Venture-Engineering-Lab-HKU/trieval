# Settings form patterns and read recovery

This thirteenth Phase 3 slice covers account settings, system evaluation defaults
and shared team workflow setup in both personal and admin contexts. It follows
the [version/re-evaluation slice](version-workflow-patterns.md). Other admin-team
metadata forms, dormant team rubric/instruction interiors and whole-site runtime
acceptance are not included. No browser, dev server, build, deployment or live
API/database/storage/provider was used.

The subsequent [administration-form slice](admin-form-patterns.md) adopts admin
team metadata, reviewer assignment and the platform user directory. The scope,
unchanged-file comparisons and totals below describe this settings slice's
original handoff, not the later administration changes.

## Scope and responsibility

Paths below are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `app/user/settings/page.tsx` | Existing role gate, profile/password SDK writes, profile hydration and membership reads |
| `components/settings/account-settings-screen.tsx` | Associated account/security fields, unchanged action guards, membership list and explicit read states; no SDK/HTTP |
| `lib/profiles/account-contracts.ts` | Existing membership display DTO, moved from the route; not a management contract |
| `app/admin/settings/evaluation/page.tsx` | Super-admin gate, system/group reads, local metric/judge operations and separate save/reset commands |
| `components/settings/system-evaluation-settings-screen.tsx` | Rubric, judge pool, prompt and guidance composition, labels and read/save callbacks |
| `lib/profiles/system-settings-contracts.ts` | Existing tab/judge-pool browser DTOs, moved from the route; no persistence policy |
| `components/settings/settings-shell.tsx` | Frame, pane-sized workspace, surfaces, headings, pressed section choices, form sections and actions |
| `components/ui/option-cards.tsx` | Generic named pressed choice group; wizard's `SubmissionOptionCards` remains a compatibility re-export |
| `components/layout/user-page-header.tsx` | Compatible header adapter; shared stats now use label/value pairs, tokens and wrapping values for light/dark tones |
| `components/settings/metric-card.tsx`, `weight-validator.tsx` | Associated metric/range/number fields, named move/delete actions and existing clamp/status arithmetic |
| `components/settings/prompt-editor.tsx` | Local edit/preview/help, native placeholder controls, instance-local selection/ref and guarded cursor restoration |
| `components/settings/rubric-group-selector.tsx` | Existing immediate activation/create/delete command owner; labeled native select/name and common action controls |
| `components/settings/rubric-json-importer.tsx` | Existing parser/normalizer and local import/format/select/clear/current actions; inline labeled editor, not a new modal |
| `components/teams/settings/team-workflow-settings.tsx` | Profile, mode policy and date fields with common sections/native controls; no transport |
| `components/teams/settings/team-settings-screen.tsx` | Existing section selection, loading/empty/error framing and explicit retry |
| `lib/workspace/team-settings/client/use-team-settings.ts` | Existing controller/save orchestration; configuration read error/retry and obsolete-response suppression |
| `lib/workspace/team-settings/client.ts` | Four-read transport and ordered hydration; envelope checks added, write functions unchanged |
| `lib/workspace/team-settings/{commands,save-contracts}.ts` | Unchanged profile clearing, workflow date/null and ordered rubric writes |
| `app/user/teams/[id]/settings/page.tsx`, `app/admin/teams/[id]/page.tsx` | Unchanged management/role gates and workflow-only setup composition |

## Preserved write and access contracts

| Context | Existing policy retained |
|---|---|
| Account profile | Direct `profiles` update: trimmed name/organization or null, `user_id` predicate, refresh after success, no-user guard |
| Password | Raw string, eight-character minimum before SDK `auth.updateUser`; clear only on success; original shared saving flag |
| System defaults | Separate rubric/prompt/guidance/judge-pool PUT bodies; explicit confirmed reset POST |
| Team profile | System ID becomes null; assignment clears metric, evaluator/visual prompt, guidance and active-group overrides |
| Team workflow | PUT policy/mode/date fields only; choice clears locked mode, blank dates become null, existing ISO conversion retained |
| Rubric groups | Distinct system/cohort create/activate paths; create seeds current metrics/rejection reasons without activation; choosing a group is immediate POST |
| Group deletion | Global DELETE URL even in team context; active/system-in-team blocks and confirmation retained |
| JSON import | Local draft only; original input shapes, normalization, range defaults, ID handling, ordering and validation retained |

Account roles remain `user`, `entrepreneur`, `team_admin`, `admin`. System
evaluation/admin team detail remain super-admin-only; personal team setup still
requires `cohort.can_manage`. Both team consumers retain `activeTab="workflow"`
and `hideTabs`. Dormant rubric/instruction tabs are not newly exposed. Browser
gates are not server grants; the three inspected settings/reset APIs are unchanged.

System rubric save retains weight-first validation, 15-metric limit and the
last-metric deletion guard. Team rubric save and JSON import retain their separate
100-criterion limits; import acceptance does not promise a system save will pass.
Weight status/save tolerance differences remain. System/team prompt save still
requires only `{{criteria_list}}`, not the stricter profile-editor contract.
Guidance is not trimmed. Judge saves retain flags/nullish order fallback; blank
order still converts to zero and invalid numeric text to null.

Only the original primary actions are disabled by saving. Fields, local edits,
group operations and separate team profile/workflow busy flags retain their
policies. Failed commands retain drafts/unlock; no common persistence engine,
automatic mutation retry, rollback or global busy lock is introduced.

## Deliberate presentation and read changes

- Account/system routes delegate composition to transport-free screens. Common
  sections use semantic tokens/radii, pane-width columns and associated visible
  labels. No new native required-field/submit-validation policy is introduced.
- Choice cards move to the generic UI owner, so team settings need not depend on
  submission presentation. The wizard alias, props, callbacks and choice markup
  remain compatible. Tests follow the internal component-name change without
  weakening command assertions. Shared stats use `dl`/`dt`/`dd` and wrapping
  values; metric order/delete actions now have accessible names.
- Prompt placeholders are native buttons instead of clickable divs. A local ref
  replaces fixed-ID/global-document lookup. Insertion keeps selection replacement
  and cursor restoration, is disabled in Preview, and does not focus a detached
  or replaced editor. Help/view choices expose disclosure/pressed state.
- JSON remains inline with a labeled, pane-sized editor. Current/select/format/
  clear and close/reopen retention remain; parser/import still changes only the
  unsaved draft. The empty-rubric starter sample now totals 100% instead of an
  invalid 20%; parser/save rules are unchanged. No overlay or automatic save.
- Failed membership reads are not reported as empty/zero. Account/security
  settings remain available; read-only retry preserves local identity/password
  drafts and obsolete responses are ignored. Original auth-profile changes still
  rehydrate display name/organization.
- Failed/malformed primary system reads show retry instead of editable blanks.
  Required metric/judge arrays are checked. Optional group HTTP/JSON failure is
  independent; retry reads only groups and retains unsaved metrics. Initial
  network rejection retains the existing concurrent-load failure path. Obsolete
  authorized reads are ignored.
- Team configuration keeps four concurrent reads and ordered settings → groups
  → sources → profiles hydration. Required settings and successful array shapes
  are checked before unsafe consumption. Non-OK optional responses retain their
  original empty/system fallbacks without parsing; missing optional arrays retain
  compatibility fallbacks. Rejected optional requests still fail the load.
  Failures hide editable setup and expose read-only retry; obsolete cohort
  responses cannot hydrate current state. No `allSettled` or save-policy rewrite.

## Offline verification

`node --test scripts/settings-form-patterns.test.mjs` has **114 passing tests**:
real React static rendering, deterministic command/effect fixtures and Tailwind
compilation. They cover system tabs/busy states, account/membership states, team
mode/field callbacks, metric clamp/status, prompt IDs/cursor/preview, JSON import
and draft retention, scoped group commands, SDK/system save/reset payloads,
read-only recovery and obsolete read completion.

The twelve prior domain/pattern suites retain **676 passes**, plus **11** assistant
guardrails: **801 total**. TypeScript no-emit, root structure, all-source literal
imports, runtime cycles, numbered copies, empty source folders and whitespace
checks pass. ESLint has zero errors and the same ten pre-existing warnings.
The audit includes untracked files: **413 TS/TSX modules, 44 pages, 79 API handlers**.

Pre-edit/current comparisons confirm byte-identical account SDK commands, system
save/reset/local metric/judge handlers, team save/tab/instruction definitions,
team client writes, group commands and JSON parser/action helpers. Team commands,
save contracts, personal/admin team entry points and inspected APIs are also
byte-identical. Read effects/validation, prompt ref lifecycle and composition are
the intentional changes. This is a slice-level comparison, not a claim that
earlier worktree edits never changed those owners.

Fixtures substitute auth, HTTP, SDK and textarea selection/focus. They do not
certify server access/RLS, browser keyboard/focus/contrast/wrapping, concurrent
React scheduling, transactions, providers or deployment.

## Remaining production boundaries

- Dormant team rubric/instruction interiors remain owned; their shared JSON
  control inherits these changes, not full acceptance. Admin team metadata,
  people/activity, other admin forms and the playground remain in
  [route coverage](layout-route-coverage.md).
- Envelope checks do not validate every nested rubric/judge/profile field.
  Optional team profile failures retain existing system fallback display; no fix
  to the super-admin/user-profile-library role mismatch or resolved execution
  snapshot is claimed. Saves and returned mutation data are not generation-safe
  merely because configuration reads are.
- Auth-profile refresh can replace local name/organization edits. Shared saving
  flags, editable-during-save behavior, captured drafts and date/time-zone
  semantics remain. No dirty-draft warning or command cancellation is added.
- Group operations, team create/save/copy and sequential system judge updates
  remain non-transactional; partial persistence, idempotency and rollback require
  separately scoped behavior/schema work.
- JSON normalization still projects limited fields; advanced calibration/anchor
  data is not newly preserved. The importer/system-save count mismatch retains
  its original validators; an accepted local draft can still fail a later save.
- Browser/live-service acceptance remains unverified under the user's constraint.
  This slice is not competition or production sign-off.

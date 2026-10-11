# Phase 3 closeout: responsibility, duplication and shared application patterns

The subsequent [Phase 4 reliability work](phase-4-reliability.md) corrects several
backend/auth/cache/approval issues identified here and records its deployment
prerequisites and remaining production requirements. Counts below are the
historical Phase 3 verification results, not current Phase 4 results.

Phase 3 is closed under the approved **source/offline implementation scope**.
All four agreed remaining groups were implemented in one continuous pass; there
are no further Phase 3 subdivisions on this checklist. This is not a statement
of production, competition, deployment or visual/accessibility acceptance.
Browser, development-server, live API/database and AI-provider checks were not
performed, as requested. No new backend/schema/permission/provider policy was
introduced in this closeout.

## Fixed completion checklist

| Approved remaining group | Completed work | Principal owners |
|---|---|---|
| Research catalog/detail | Separate gate/read/controller/view responsibilities; consumed-shape failures, explicit read recovery, obsolete-response masking, labelled filters, chart-data table, scoped counts, completion semantics and artifact/provenance views | `lib/research/catalog-contracts.ts`, `lib/research/client/*`, `components/research/*` |
| Assistant playground/overlays | Separate sandbox controller/view; genuine read-empty versus unavailable; approved patches stay local; reset/selection/read activation guards; common native Scout drawers in dashboard, workbench and playground | `lib/profiles/client/use-profile-playground.ts`, `components/assistant/scout-drawer.tsx`, assistant surface owners and profile workbench |
| Labs and dormant team interiors | Thin gated lab routes; separate diagnostic command/model/view owners; common field/action/status/pane patterns; labelled and selected-state semantics for team rubric/instruction/calibration forms | `lib/evaluation/labs/*`, `components/admin/labs/*`, `components/teams/settings/*` |
| Whole-application consistency and closeout | Current-source inventory, shared-control/theme/type/width cleanup, native Drive modal, consistent workbench activation/layout, combined regression command, reproducible source audit and separate blocker register | Shared layout/UI owners, feature consumers, `scripts/phase3-closeout.test.mjs`, `scripts/verify-phase3-source.mjs` |

The earlier twenty slice documents are historical responsibility maps, not
twenty newly reopened tasks. Their implementation-time counts and forward-looking
structural notes are superseded by this closeout where explicitly covered here.
Their unresolved data, security, write and runtime boundaries remain valid.
The [44-route coverage table](layout-route-coverage.md) remains the route index.

## Research responsibility and preserved contracts

- `experiments-dashboard.tsx` and `experiment-detail.tsx` retain their existing
  SuperAdmin/hydration gates and route inputs. They compose named read states and
  feature views rather than owning transport, artifact commands and presentation
  in the same component.
- `catalog-contracts.ts` is pure filter state. `read-research.ts` owns the existing
  authenticated endpoints, query construction and consumed-shape checks.
  `use-research-read.ts` owns actor/URL activation, initial loading, unavailable
  output, explicit cache-bypassing recovery and latest-request completion.
  `use-research-catalog.ts` retains the deferred search, filters and reset policy.
- The list still requests `limit=200`, trimmed `q`, `status`, `study` and
  `activity_type`; no new pagination, publication write or backend source was
  added. Summary/chart counts describe the published catalog, while directory
  counts disclose filtered totals, returned rows and the server limit.
- All six research statuses remain distinct. Completeness is not promoted to
  validity; partial, caveated and invalidated work retain caution/provenance.
  The chart has a native table of the original full-era counts, not a recalculation
  from the limited experiment rows. Colour values now reference shared tokens.
- Detail tabs retain overview, runs/parameters, artifacts and provenance. Missing
  structured runs and indexed-only files remain truthful states. JSON detail
  serialization retains the original 60,000-character disclosure boundary.
- `use-research-detail.ts` owns local tab/filter state, authenticated signing,
  optional `?download=1`, text/JSON preview and download commands. IDs remain URL
  encoded, signing remains `no-store`, HTML remains sandboxed, and signed files
  retain their downloaded filenames. Preview/sign/text completions are ignored
  after a newer preview, close, changed read/experiment, recovery or unmount.
- Research tables have captions/column scopes and named keyboard-focusable
  horizontal scroll regions through the optional shared `Table.scrollLabel`.
  Completion exposes the displayed percentage and original unit counts.

Validation covers fields consumed by these views, not complete schema validation,
artifact integrity verification, authorization proof or server completeness.
Obsolete requests are ignored; they are not aborted or cancelled on the server.

## Assistant responsibility and interaction contract

- `ScoutDrawer` owns named native drawer presentation through the existing
  shared `Dialog`. Dashboard/Profile Scout retain conversation/session/history,
  attachments, context, request endpoints and approval decision owners. These
  transport/command bodies were not rewritten to implement the new modality.
- The workbench remains mounted behind its native drawer. Opening Scout no
  longer removes the triggering header or reserves an empty fixed-width inline
  pane. The workbench header is the action owner; the title bar no longer repeats
  its save/copy/delete cluster. Library and current-profile selector visibility
  now follow the same pane-width breakpoint.
- `use-profile-playground.ts` loads the existing evaluation-profile source,
  preserves selected/system/first-profile fallback, and delegates conversion and
  approved-patch application to the existing pure profile adapters. The view
  owns presentation only. Required read failures no longer masquerade as an empty
  profile library; explicit retries bypass the default read cache.
- Playground patches never call the profile save API. Selection, reset and
  replacement reads invalidate previous sandbox callbacks, including A→B→A and
  same-profile retry. The workbench still has its own explicit save command and
  locked-system read-only Scout tool policy; these contexts were not merged.
- Accept/reject/revise disabled policies remain status-dependent. Composer,
  running status, dismiss actions, prompts and attachments use shared controls
  and semantic theme values without changing file/message/approval protocols.

Native focus containment/top-layer modality comes from the browser's dialog
implementation and the existing balanced-scroll/focus-cleanup helper. Offline
tests inspect semantics and lifecycle commands; they do not measure real keyboard
interaction. Closing a drawer does not cancel in-flight provider work or certify
backend session/permission isolation.

## Diagnostic labs and dormant team settings

- Gemini route authorization remains SuperAdmin/Admin; Quality remains
  SuperAdmin. Each route gates a command controller and feature-owned screen.
- Gemini model options, five rubrics, ten judges, default model, matrix selection,
  grouping, ordering, summarization and report-preview projection are unchanged.
  Initial/full selection is 5×10, the existing small check is 3×3. The POST remains
  `/api/dev/gemini-direct-pdf-lab`, with multipart `file`, `model`, `run_mode`,
  `rubric_ids` and `judge_ids`. There is no automatic diagnostic run or retry.
- Preview metrics remain **0–100**, with the existing 70-point vote/pass threshold,
  failed-row handling, equal metric weighting, feedback and report IDs. These
  scores were not silently normalized into the platform's other score axes.
- Quality manual testing still uses the actual offline architecture fixtures and
  projection. Its separate explicit live command retains the 80-character guard,
  `/api/dev/calibrated-evaluation`, `openai-gpt-oss-120b` and four judges. No such
  provider command was executed during verification.
- Dormant team rubric/instruction components now share controls, pane patterns,
  selected-state feedback, named calibration/subcriterion fields and delete
  actions. The workflow-only navigation remains unchanged: this cleanup does
  **not** enable dormant tabs or change team rubric/prompt save/copy/reset/import
  payloads, persistence or eligibility rules.
- Drive picking now uses the same native modal pattern. Browse and explicit
  resolve POST bodies, recursive-folder selection and confirmation ownership
  are retained. This does not add cancellation or new provider/import policy.

## Whole-application consistency scope and deliberate exceptions

The current-source audit includes **476 TS/TSX modules, 44 page entries and
79 API handlers**, including untracked implementation files. It finds no unresolved
literal local imports, runtime import cycles, numbered source copies, empty source
directories or trailing whitespace in the current change set.

All feature-authored native button tags now delegate to the shared `Button`.
The shared UI primitive itself and native file/range/radio/checkbox controls are
intentional exceptions, not duplicated button implementations. Feature TSX has
no fake `role="dialog"` overlays or six-digit `bg/text/border` utility palettes.
Existing branded/diagnostic charts, public illustrations, reading media and
navigation are not flattened into an identical page template:

- Public landing/auth remain dedicated compositions; landing primary CTAs use
  the common button. Text navigation links remain links. Decorative illustration
  radii/rail widths and public display typography are intentional brand layout.
- Workbench/playground use shell-height, independently scrolling editors; they
  retain specialized headers/forms and common native dialogs/controls.
- Analytical tables retain intrinsic column widths inside scoped scroll regions.
  File/iframe/video previews retain bounded reading heights and the video canvas
  retains its near-black media backdrop. Neither is a fixed application pane.
- Shared page containers establish pane query context. Remaining unsafe positive
  minimum tracks were removed from team/report layouts; admin/settings/lab/editor
  split patterns use zero-minimum fractional tracks at pane-width breakpoints.
- Cards migrated from native buttons keep block-style stacking where appropriate,
  while shared button focus/disabled behavior remains in one owner. Feature
  weights, wrapping, radii and state colours use common values; colour is not the
  sole evidence/selection label.

Current-turn preservation checks compared the starting workspace, not a clean
`main`: all **132 checked API/AI/auth/cache source files** are unchanged. AST
comparison also confirmed **40 lab/model/Scout commands/constants** unchanged
through extraction, and **310 existing interaction callbacks across 50 files**
preserved through the common-control sweep. The subsequent workbench title-bar
action de-duplication intentionally delegates those actions to its persistent
header. Existing user changes were retained; no commit, PR or external write was
made.

## Reproducible offline verification

Run from `apps/web` using the already-installed toolchain:

```sh
npm run test:phase3
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
npm run verify:phase3-source
```

From the repository root:

```sh
node tooling/validate-structure.mjs
git diff --check
```

The combined command covers **1,823 existing regressions, 66 closeout tests and
11 assistant guardrails: 1,900 passing tests**. Closeout cases use actual source
functions, genuine React static rendering, actual stylesheet compilation and
explicit command/hook doubles. Doubles test state/command contracts, not React
concurrent scheduling or browser behavior. TypeScript passes; lint has no errors
and the same nine pre-existing warnings in unrelated scripts/evaluation/provider
owners. Structure/import/cycle/whitespace gates pass. No dependency installation,
lockfile/environment configuration change or service startup was needed; cloud
onboarding/runtime guidance was used to reuse the offline environment.

## Separate production blocker register — not more Phase 3 slices

| Boundary | Evidence/remaining decision | Required acceptance outside this phase |
|---|---|---|
| Metric/schema contract | Platform report filtering assumes `evaluation_reports.cohort_id`, absent from the inspected repository report schema/migrations; headline, report/job and reviewer/judge scopes differ | Decide cohort source/join and scope/scale policy, then validate the deployed schema and corrected results |
| Completeness/data truth | Unpaginated SDK/API lists can hit row caps; some backend score/count errors return successful zero/empty fallbacks; separate reads are not a synchronized snapshot | Pagination/completeness/error contracts and representative dataset reconciliation |
| Authorization/auth/cache | Existing role/active-account/RLS paths differ; global async session/cache races and mutation invalidation remain; local UI masking is not an authorization grant | Review server permissions, tenant boundaries, session transitions and actor-safe caching |
| Durable writes/evaluations | Existing multi-step uploads, membership/settings writes and evaluation/comparison jobs can partially succeed; retry/idempotency/cancellation/queue durability are not unified | Failure-injection, recovery/idempotency and durable job-state acceptance |
| AI and approval quality | Provider availability, evidence grounding, real approval/session isolation and cost/timeout behavior were not exercised; development diagnostic endpoints retain their existing environment guards | Approved provider/permission scenarios, scientific score contract and environment exposure decision |
| Research artifacts | Publication freshness, sensitivity, signed-URL trust, download/integrity and text size limits remain server/reader concerns; UI preserves publication snapshots | Validate publication/import/storage policy and bounded safe artifact delivery |
| Browser/accessibility/deployment | Native dialog focus/Escape, real overflow/zoom, touch, dark/light theme, charts, assistive technology and release build/runtime were not inspected | An explicitly authorized acceptance pass and deployment/smoke evidence |

These boundaries are recorded rather than silently promoted to "ready". Phase 3
has a finite completed structural checklist; deciding and accepting production
reliability is subsequent work with its own scope, not another open-ended layout
continuation.

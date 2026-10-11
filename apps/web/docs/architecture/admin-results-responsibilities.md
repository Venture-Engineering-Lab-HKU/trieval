# Admin results and comparison-summary responsibilities

This is the sixth implemented Phase 3 slice, following the
[comparison workflow](comparison-workflow-responsibilities.md). It removes admin
result transport, report assembly, command lifecycle and export serialization
from page JSX, and separates comparison-summary queries from ranking/aggregation.
It preserves existing behavior; it is not a redesign or production-readiness
signoff. No API handler, access policy, job runner, schema, provider configuration,
dependency or lockfile changed in this slice.
The subsequent [report/detail reading-pattern slice](report-detail-patterns.md)
changes the header/frame/reading/recovery presentation. Its verification
supersedes the historical exact-markup claim below; domain contracts remain.

## Ownership

| Boundary | Owner | Responsibility |
|---|---|---|
| Admin route | `app/admin/decks/[id]/results/page.tsx` | Resolve route ID, retain super-admin gate and `auto_generate=1`, pass context to screen |
| Screen composition | `components/admin/results/admin-results-screen.tsx` | Access/loading/not-found frames, status/recovery panels, report workspace and modal composition |
| Feature views | `components/admin/results/{admin-results-header,raw-data-modal,add-version-modal,re-evaluation-modal}.tsx` | Existing controls and presentation; no database or HTTP transport |
| Controller | `lib/evaluation/admin-results/use-admin-results.ts` | Selection/drafts, incremental hydration, polling, auto-generation, command busy/notice/navigation state |
| Transport | `lib/evaluation/admin-results/client.ts` | Exact SDK projections/filters/read sequence, provider-setting read, separate generate/re-evaluate/resume commands, admin-version persistence |
| Browser binding | `lib/evaluation/admin-results/browser-client.ts` | Bind the existing browser SDK and authenticated request helper |
| Read models | `lib/evaluation/admin-results/{contracts,config,read}.ts` | Existing deck/assignment/profile contracts and display defaults; version report selection, detail assembly, assignment counts, title/raw payload |
| Admin CSV | `lib/evaluation/admin-results/{export,download}.ts` | Admin-specific columns/bytes/filename and browser download boundary |
| Comparison summary contracts | `lib/workspace/comparison/summary-contracts.ts` | Summary response and query-row types, distinct from browser detail DTOs |
| Comparison summary transport | `lib/workspace/comparison/summary-client.ts` | Existing SDK reads, delegated evaluation summary read, query-error policy |
| Comparison summary fold | `lib/workspace/comparison/summary-read.ts` | Judge display mapping, material summaries, video association, ordering/ranks/totals |
| Compatibility entry | `lib/workspace/comparison-groups.ts` | Existing config/type/helper/fetch exports forwarded to owned modules |

The admin route is now 13 lines, down from 1,303 immediately before this slice.
The old 390-line comparison module is now a compatibility entry. Reduction in
page size alone is not the acceptance criterion: the owned query, state, read,
export and view boundaries have independent regression coverage.

Admin transport does not import UI. Pure read/fold/export modules do not import
SDK, React, providers or HTTP transport. The admin controller still uses the
existing evaluation-domain report adapters; historical scoring/evidence parsing
was not copied into another page or generic component.

## Preserved admin contracts

### Loading and report history

- The selected deck read is first and its SDK error is fatal. Joined deck team/
  cohort arrays use their first element, including the old empty-array
  `undefined` behavior. The controller receives that deck before subsequent reads.
- Team versions remain filtered by legacy `team_id`, without adding a cohort
  filter. Independent versions use the selected deck's root ancestry expression.
  Existing branch-order/date sorting and the missing-selected-version append
  remain; that appended row is not re-sorted. Timestamp synthesis is unchanged.
- Version summaries prefer the first valid agent summary in descending database
  order. An invalid average can yield to an older valid agent summary. Any such
  summary suppresses legacy, irrespective of relative timestamps. Legacy is a
  per-deck fallback, not another contribution to the agent average.
- The agent fold still occurs before the legacy version query. Versions are
  emitted before selected-version detail reads, retaining partial hydration.
- Admin detail retains **all** historical agent reviewers followed by all legacy
  evaluations; it does not become a latest-panel-only view. Separately fetched
  rubric rows replace nested evidence as a whole when present, in storage order.
  Empty fetched rows allow nested/raw fallback. Legacy depth remains `fast`.
- Owner profiles retain their existing ordering and archived exclusion. Only
  missing referenced profile IDs are fetched separately. The system option is
  prepended; IDs/reviewers are not newly trimmed or deduplicated. Profile query
  errors log and continue. Other non-root SDK error values remain ignored.
- Pending AI counts default missing assignment type to AI. Failed assignment
  lists retain human entries; extracting them does not invent an AI-only filter.
- Refresh does not re-enable initial loading or reset selected report ID. Initial
  failure clears loading; later failures retain earlier state emissions. There
  is no new successful-empty or user-error policy.

### Commands and lifecycle

- Authorization still gates initial reads and polling. Evaluating decks poll at
  3,000ms, with the existing interval cleanup. Auto-generation remains once per
  mounted controller, not once per route ID, and does not await default-provider
  settings before starting. Known-provider checking and fallback remain.
- Generate posts only deck/provider fields, does not parse a non-OK body, logs
  failure without a toast, and reloads after success.
- Re-evaluate posts profile, depth, same-judge comparison and `visual_analysis:
  false`. It tolerates malformed JSON with the existing fallback; success closes
  the modal and toasts, failure retains it and toasts the error.
- Resume uses its distinct `resume_failed_only: true` payload and error-only JSON
  parsing. It does not acquire profile/depth fields or a success toast.
- Re-evaluate/resume retain their 2,000ms delayed refreshes. Those timeouts are not
  newly canceled on route change/unmount. Client locks are not durable job locks.
- Admin version creation validates the existing PDF/image contract, uploads to
  `pitch-decks/admin-versions/<deck>/<type>s/<timestamp>-<name>.<extension>`, then
  posts the existing version endpoint. Case, safe-file-part behavior, trimmed
  name, nullable notes and inherited requested mode (default AI) are unchanged.
  Upload precedes metadata; no rollback/delete or transaction was introduced.
- Version success resets the form, closes, toasts and navigates using the returned
  version ID. Failure retains the draft/panel. Malformed successful JSON still
  falls back to an empty object; response-ID validation was not silently added.

### Presentation and export

Existing JSX, order, labels, styles, links, access/loading frames, source/version
drawers, raw JSON shape and modal controls are retained. Actual React static
markup matched the pre-extraction page in 54 controlled states, without markup
or generated-ID normalization. This does not prove browser interaction or layout.

Admin CSV is intentionally not submission CSV or comparison CSV. Its 13 headers,
quote escaping, undefined-feedback stringification, zero-year omission, independent
vote/decision fields, visual-rubric score source, duplicate-key behavior and raw
rubric JSON remain. Downloads retain MIME, UTC date, unsanitized team/branch label
and object-URL create/click/revoke order.

## Preserved comparison-summary contracts

The root group read short-circuits on error/absence. Judge mapping still happens
before deck reads. Evaluation summary queries retain their delegated concurrency;
additional legacy and video reads remain sequential afterward. Non-root SDK error
values are still ignored, and rejected requests can still reject the operation.

The fold retains joined first-row/default/numeric-coercion behavior. Delegated
agent/legacy summaries replace fallback counts, votes and averages, even at zero.
Fallback votes use recommendation before boolean pass/fail; unlinked legacy rows
are ignored. Failure counts clamp at zero and scales are not normalized.

Ranks remain pass-count descending, average descending, failure-count ascending,
then team name. Zero averages are rankable, ties receive distinct sequential ranks,
and unranked materials follow newest-first. All material types contribute to
summary totals; this remains different from PDF-only browser analytics. The last
video-analysis row per deck wins. Group normalization retains extra fields.

## Offline verification

The results below describe this slice's original handoff. For current counts and
intentional shared-shell/token/dialog changes, see the subsequent
[foundation verification](layout-foundation.md#offline-verification-at-this-slices-handoff).

Run from `apps/web` with installed dependencies:

```sh
node --test scripts/admin-results.test.mjs
node --test scripts/admin-results.test.mjs scripts/comparison-workflow.test.mjs scripts/report-read-adapters.test.mjs scripts/team-settings.test.mjs scripts/profile-editor.test.mjs scripts/team-submission-detail.test.mjs
node --experimental-strip-types --test scripts/profile-assistant-guardrails.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

- New suite: 58 tests. Six refactor suites: 267 passed; assistant guardrails: 11
  passed separately, for 278 offline tests in total.
- TypeScript passed; full lint has zero errors and the same 11 existing warnings.
- Root structure and whitespace checks passed. Import scan covers all 374 current
  TS/TSX modules, including untracked source: no unresolved literal local imports,
  runtime import cycles, numbered copies or empty source directories. All 44 page
  entries and 79 handler files remain.
- Additional one-off parity against pre-extraction working-tree snapshots matched
  13 complete hydration/query/error traces, 54 exact static renders, eight complete
  summary/query traces, three CSV-download byte/event traces and seven version
  persistence outcome/request/storage traces. This is not a permanent test that
  depends on Git history or temporary snapshots.

State/effect/interval/timeout checks use an explicit deterministic hook double,
not React's concurrent scheduler. SDK/storage/HTTP checks use strict scripted
doubles. No browser, dev server, live database/storage, provider, production build
or deployment was used. Authorization/RLS, concurrent reads, browser focus/layout,
provider quality and deployed job completion remain unverified.

## Unresolved risks and next work

- Existing ignored-query-error/partial-hydration behavior can hide incomplete
  results. Overlapping polling/delayed reads have no new stale-response guard.
- Admin report history can repeat reviewer IDs. The existing adapter also labels
  legacy rows as AI; accurate human/legacy provenance needs a chosen contract.
- UI provider fields are still sent, but the traced generate/re-evaluate handlers
  do not consume them in their job-start payloads. Effective provider selection
  cannot be claimed from this selector. Those handlers are unchanged.
- “Resume failed only” calls the existing re-evaluate handler, which starts a new
  job. This is not a verified attempt-preserving failed-only retry. New-job/reuse,
  timeout and background-completion behavior require separate operational scope.
- Version upload/metadata writes remain nontransactional and can leave an uploaded
  source after failure. Successful malformed responses can yield an undefined
  navigation ID. Both risks are recorded, not silently corrected here.
- CSV values remain spreadsheet-formula-capable and filenames unsanitized.
  Export policy/security changes need a separate decision.
- Admin-controller and comparison-summary ownership extraction is now complete.
  The subsequent [shared foundation](layout-foundation.md) implements navigation,
  framing, tokens and migrated dialog lifecycle. Whole-site Phase 3 still requires
  [route-interior migration](layout-route-coverage.md) and remaining interaction/
  domain patterns. These slices are not whole-site consistency or competition
  acceptance. Access, scoring, persistence, job, schema and provider-routing
  changes remain separate approval scope.

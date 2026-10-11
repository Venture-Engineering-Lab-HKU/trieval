# Platform analytics: ownership and read-state pattern

This bounded Phase 3 slice restructures `/admin/analytics`, not the separate
team-analysis API or research catalog. It separates query policy, projections,
authenticated activation and presentation. Failed required reads no longer look
like successful zero/empty analytics; successful calculations and source scope
remain unchanged. Repository-schema and metric-scope discrepancies are disclosed,
not silently repaired by a layout refactor.

The route shrinks from 621 lines to 27. This is an ownership change, not evidence
that the feature or whole application is production-ready. No browser, server,
live database, real authorization or AI-provider checks were performed.

## Responsibility map

Paths below are relative to `apps/web/src`.

| Owner | Responsibility |
|---|---|
| `app/admin/analytics/page.tsx` | Existing SuperAdmin gate; auth hydration/actor binding; original 30-day/all-team defaults; filter state and composition |
| `lib/workspace/analytics/platform-analytics-contracts.ts` | Source rows, existing projected output, range/scope and discriminated loading/ready/unavailable contracts |
| `lib/workspace/analytics/platform-analytics-read.ts` | Original six direct-SDK queries, consumed-shape/error checks and independent active-team options GET |
| `lib/workspace/analytics/platform-analytics-model.ts` | Original aggregation, precision, grouping, ranking, fallback and label policies; semantic decision colours |
| `lib/workspace/analytics/client/use-platform-analytics-read.ts` | Actor/selection activation masking, per-resource request generations, settlement, cleanup and explicit read-only retries |
| `components/analytics/platform/platform-analytics-filters.tsx` | Associated team selector and shared range controls; preserved selection during option failures/disappearance; option-only retry |
| `components/analytics/platform/platform-analytics-screen.tsx` | Common frame/header/metrics, explicit scope disclosures and analytics read/retry state; no IO or permissions |
| `components/analytics/platform/platform-analytics-charts.tsx` | Existing five chart datasets, caps and axes; bounded pane-sized frames and chart-data counterparts |
| `components/analytics/platform/analytics-data-table.tsx` | Native disclosure/table, captions, column/row headers and named focusable overflow region; no independent calculation |
| `components/analytics/platform/platform-analytics-panels.tsx` | Recent report list, pipeline definition lists and judge performance table; retained display policies |
| `components/analytics/analytics-shell.tsx` | Existing public adapter props retained; shared frame/panel/metric/control semantics, theme tokens and pane defaults |
| `components/teams/cohort-selector.tsx` | Unchanged shared selector for other consumers; its limitations are not globally repaired here |
| `hooks/use-require-role.ts`, `lib/auth.ts`, `components/layout/auth-provider.tsx`, `lib/supabase.ts` | Unchanged client role/redirect, profile/session and SDK owners; local read masking replaces none of them |
| `app/api/admin/analytics/route.ts`, `app/user/teams/[id]/analysis/page.tsx`, `app/user/page.tsx` | Unchanged separate API, team-analysis and dashboard consumers; this route does not call that analytics API |

The research dashboard inherits updated shared analytics adapters, retaining its
explicit metric-column override. Its controller, catalog queries, filters and
feature-owned content are untouched. Team analysis is a separate implementation,
not another consumer of this platform reader/model. No migrations, API handlers,
role grants, evaluation/assistant code, dependencies or lockfiles changed in this
slice. The package adds only `test:platform-analytics`.

## Exact source and scope contracts

The three exact counts start together. Report, reviewer and job detail reads then
run in that order. The options request settles independently. The same query
selects, filters, ordering and range cutoff are retained; there is no replacement
API or added write.

| Required analytics source | Select / order | Time filter | Team filter |
|---|---|---|---|
| `decks` count | `*`, `{ count: 'exact', head: true }` | None: all time | Optional `cohort_id = selection` |
| `evaluation_jobs` count | Same exact/head select | None: all time | Optional `cohort_id = selection` |
| `evaluation_reports` count | Same exact/head select | None: all time | Optional `cohort_id = selection`; repository schema discrepancy below |
| `evaluation_reports` rows | `report_id, deck_id, team_id, average_score, pass_rate, decision, created_at, teams(team_name)`; newest `created_at` first | Optional `created_at >= cutoff` | Optional `cohort_id = selection`; same discrepancy |
| `reviewer_evaluations` rows | `reviewer_evaluation_id, judge_id, custom_judge_id, overall_score, criterion_scores, judge_snapshot, created_at` | Optional `created_at >= cutoff` | **None**, even when a team is selected |
| `evaluation_jobs` rows | `job_id, mode, status, created_at` | Optional `created_at >= cutoff` | Optional `cohort_id = selection` |

`7d`, `30d` and `90d` subtract that many `86,400,000`-millisecond days from
`Date.now()` and use an ISO cutoff. `all` adds no time predicate. A retry computes
a fresh cutoff, as the original fetch did; the six reads are not a transactional
snapshot. Their visible rows still depend on the authenticated SDK/RLS context.

Team options use the same `/api/cohorts?status=active` endpoint as the old selector,
now through `authFetch` with `cache: 'no-store'` on initial and explicit recovery
reads. This preserves the old selector's uncached read intent rather than adding
a shared response-cache dependency. HTTP/network/JSON/shape failures are not an
empty active-team list. IDs, names, returned ordering and extra metadata are
retained; selecting no team still maps the empty control value to `null`.

## Preserved calculations and presentation policy

- Average report score remains the arithmetic mean rounded to two decimals in
  the model and one decimal on metric/report/judge display. Missing scores/rates
  show an em dash; actual zero remains zero.
- Pass rate counts reports whose `pass_rate >= 0.5`; recommendation rate counts
  the exact `recommended` decision. Both percentages retain one-decimal rounding.
  These rates are not ratios of the all-time count queries.
- Trend grouping retains the first ten characters of the **source timestamp**,
  lexical day ordering, the last fourteen observed date keys, two-decimal means
  and the `MM-DD` display label. It is not timezone conversion or a filled daily
  series, and the display label does not carry a year.
- Criterion values retain the original finite `Number(value)` conversion/skip
  policy, underscore/title-case labels, arithmetic means and descending score
  sort. Null/boolean/empty-string coercion is intentionally not redefined here.
- Judge grouping retains custom-ID preference, then system ID, then `unknown`;
  first snapshot/name/type, nullish fallbacks, count sorting and the top-ten
  model/table cap. The chart retains the top eight. Names are not unique IDs.
- Criteria plots retain eight records; score/criterion axes retain `[0, 10]`.
  No profile-specific scale normalization is added.
- Decision grouping retains raw keys and the recommended/partial/other label
  branches. Unknown legacy labels still display as Not recommended. The category
  branch policy is unchanged; colours deliberately become shared CSS tokens.
- Job mode/status grouping retains encountered key order and first-character
  capitalization. No queue/status policy or source merging is added.
- Recent reports retain the first eight returned rows, first team join/nullish
  fallback, score/decision and locale date display. They remain non-link items;
  no new destination or entitlement is inferred.
- Jobs-by-mode remains absent for successful empty mode data. Successful empty
  reports/evaluations/jobs use their own empty presentation, not a retry error.

A fresh pre-edit snapshot comparison confirmed exact parsed bodies for
`formatScore`, `decisionLabel`, every aggregate/group/sort/round/slice and recent
report expression, the complete projected output object and the original
`useRequireRole(['super_admin'])` call. Whitespace/comments were excluded; decision
colour values were deliberately excluded because they changed to theme tokens.
Eight whole-file comparisons also confirmed the unchanged owners listed above:
shared team selector, role helper, auth model/provider, SDK, analytics API,
team-analysis route and personal dashboard route.

## Deliberate behaviour and design changes

- Every required SDK `error` now rejects the analytics read. Unknown counts are
  unavailable, not zero. Counts must be nonnegative safe integers; consumed row
  fields must have usable shapes/finite numeric report and reviewer values. A
  malformed consumed row rejects the source instead of disappearing from totals.
  Successful `data: null` retains the original empty-row policy. Nullable legacy
  joins/IDs/snapshots and extra metadata remain accepted; criterion coercion
  remains the model's original policy.
- Required analytics is one result: any required query/model failure produces
  unavailable analytics with a read-only retry. This avoids mixing count or chart
  data from incompatible attempts. Team options are a separate resource, so their
  failure neither clears the selected team nor blocks valid analytics.
- Activation keys include actor plus range/team for analytics and actor for team
  options. Old data is masked during render before replacement effects. Per-read
  generations reject obsolete success/error and overlapping retries. Cleanup,
  auth pause, sign-out and role loss suppress local completion. Returning A → B → A
  cannot revive a previous activation. Filter changes do not refetch team options.
- Recovery clears old output into loading; there is no automatic retry or write
  retry. Range/team choices are retained. If a selected option disappears, the
  control includes a named placeholder instead of silently selecting All Teams.
  Failed options can be retried or cleared; a loading options control is disabled.
- The hero no longer claims Live insights. Notes disclose all-time counts,
  time-only reviewer/judge scope, unnormalized score axes and report cohort scope.
  No broader scope is implied by the active-team dropdown.
- Common frame/header/section/card/control owners replace local layout styles.
  Theme tokens, wrapping text, zero-minimum grid tracks and pane queries replace
  fixed minimum widths/palettes. Metrics use definition lists; recent reports use
  a list; table captions/headers and named overflow regions expose structure.
  Range controls use a fieldset/legend and pressed buttons, not false tab semantics.
- Each nonempty visual chart has a native disclosure/table using its **actual
  plotted projection**, including the chart's eight-record caps. Judge type is
  textual, not colour-only. Decorative chart frames are hidden from assistive
  technology and Recharts' parallel accessibility layer is disabled in favour of
  the native counterpart. Tables do not imply completeness beyond returned rows.

## Offline verification

`scripts/platform-analytics-patterns.test.mjs` has **165 passing tests**. These
cover exact six-query contracts for all eight range/team combinations, every
required query failure, unknown counts, malformed rows/envelopes, accepted legacy
shapes, projection/precision/fallbacks, independent option recovery, scope/actor/
auth/sign-out/role/cleanup transitions, concurrent and obsolete retries, actual
route/hook/reader integration, unchanged real role-helper behaviour and actual
React static semantics/chart-table values. Tailwind compilation checks pane and
theme/focus utilities. Hook-command scheduling is an explicit deterministic
double, not React concurrent rendering; SDK/HTTP/session/router data are mocked.

```sh
# apps/web
node --test scripts/platform-analytics-patterns.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
# repository root
node tooling/validate-structure.mjs
git diff --check
```

All **20 domain/pattern suites passed 1,823/1,823**, plus **11/11 assistant
guardrails** (**1,834 total**, zero failures/skips/cancellations). TypeScript,
structure and whitespace checks passed. ESLint has zero errors and the same nine
existing warnings outside this slice. The assistant runner retains its existing
Node module-type warning. Current-source inspection includes untracked files:
**459 TS/TSX modules, 44 page entries and 79 API handlers**, no unresolved literal
local imports, runtime import cycles, numbered copies, empty source folders or
trailing whitespace. These are source/offline gates, not deployment certification.
Onboarding/runtime guidance confirmed reuse of the existing offline toolchain;
no install, environment configuration change or startup was needed.

## Remaining production boundaries and next work

1. **Report cohort contract remains unresolved.** The unchanged count/row queries
   assume `evaluation_reports.cohort_id`. The repository's
   `infra/supabase/manual/database_schema.sql` report table does not list that
   column; migration `30_add_cohort_id_to_core_tables.sql` adds it to decks, jobs,
   comparison groups and assignments, not reports. The later foundation migration
   adds it to decks, not reports. This is repository evidence, not proof of the
   live database schema. A filtered query failure is now unavailable. Choosing a
   report→job/deck join, backfilled column or different cohort definition changes
   the data contract and needs a separately approved metric/schema decision.
2. **Headline, report/job and reviewer/judge scopes differ.** All-time counts do
   not follow the time range, and reviewer/judge metrics do not follow the team
   filter. Labels now disclose this. Making all metrics follow both filters is
   a separate semantic change, not a completed task here. The unrelated analytics
   API has different filtering/legacy policies and an observed 5/10 scale choice;
   it is not a substitute without an explicit contract review.
3. **Returned data is not certified complete or synchronized.** Detail reads
   remain unpaginated and can hit SDK row caps. Exact counts and chart-row totals
   need not reconcile. Query responses can span different updates, retries move
   the cutoff, and no completeness/consistency marker is available.
4. **Legacy model risks remain.** Input finite-number checks do not normalize
   scales, constrain score/rate ranges, validate real dates or guarantee finite
   aggregate arithmetic. Original coercion, raw timestamp prefix, locale report
   dates, unknown-decision fallback and plain-object keyed accumulators remain.
   Unexpected inherited/prototype keys can still break grouping; model throws
   become unavailable but the data policy is not hardened by this extraction.
5. **Local masking is not authorization proof.** The existing role helper uses
   role membership, not active-role-only or `is_active` checks, and can authorize
   an existing SuperAdmin profile while `profileError` is present. Auth/profile,
   token and RLS consistency remain with their unchanged owners. Activation does
   not model every permission revision or same-actor token change. Requests are
   ignored, not aborted; deadlines/backend cancellation are not implemented.
6. **Shared adoption is partial.** The research dashboard gets common analytics
   adapter styling, but its filters, catalog/detail interiors and native chart
   counterparts remain separate work. Other CohortSelector consumers and prior
   slices' cache/write/API/assistant boundaries remain unresolved. No measured
   chart size, dark/light acceptance, overflow, keyboard/focus interaction or
   accessibility conformance is established by static rendering.

The next ownership work at this historical handoff was research catalog/detail.
The subsequent [Phase 3 closeout](phase-3-closeout.md) completes that structural
work, including scoped research read recovery, filters, provenance/artifact
ownership and native chart data, plus labs/assistant/dormant-team/whole-source
consistency. Item 6's unfinished structural adoption is superseded by that map;
its runtime acceptance and items 1–5 remain unresolved. Metric-contract correction
still requires a separate scope/scale/cohort decision; no backend migration or
new live testing was implied or performed.

# Report-read responsibility boundaries

This is the fourth implemented Phase 3 slice, following
[submission details](submission-detail-responsibilities.md), the
[profile editor](profile-editor-responsibilities.md), and
[team settings](team-settings-responsibilities.md). It separates report contracts,
evidence parsing, compatibility adapters and display derivation. It does not
complete the website-wide redesign or certify production runtime behavior.

The two submission GET handlers now delegate their identical report mapping.
Their authentication, access checks, database/client selection, queries, error
responses and JSON shapes are retained. Admin result reads and interaction state
remain in their page; only pure mapping was extracted. No schema, policy,
evaluator, job/persistence operation, provider, dependency or lockfile changed.

## Ownership

Paths below are relative to `apps/web/src/lib/evaluation/reports` unless noted.

| Owner | Responsibility |
|---|---|
| `contracts.ts` | Report/evidence wire DTOs and the rubric display read model; no component dependency |
| `submission-contracts.ts` | Existing submission-query agent, reviewer, rubric, legacy assignment and judge input shapes |
| `submission-read.ts` | Personal/team reviewer conversion, snapshot fields, legacy/human mapping, panel-average and fallback selection |
| `admin-contracts.ts` | Admin detail/version query input shapes, deliberately separate where nullability/fields differ |
| `admin-read.ts` | Admin reviewer/legacy display conversion and average-only version summaries; existing branch payload mapping |
| `evidence.ts` | Shared stored/raw evidence parsing with mandatory, explicit `submission`/`admin` compatibility policy |
| `relations.ts` | Existing first-row object/array relation behavior |
| `summary-read.ts` | Pure, input-order-preserving legacy summary fold and agent replacement policy |
| `results-view.ts` | Rubric/read-view ordering, text precedence, fallback notes, reviewer labels and score-display derivation |
| `pitch-improvement-guidance.ts` | Authored business/presentation checks for built-in criteria; suggested next steps, with no scoring or provider calls |
| `submission-view.ts` | Existing submission criterion labels/order/range and distinct compaction/formatting policy; shared report-mode label |
| `../admin-evaluation-results.ts` | Existing database summary wrapper, query contracts and compatible public type exports |

`EvaluationResultsReport`, `EvaluationResultsRubric` and `EvaluationReport` now
belong to the evaluation domain. Submission reports retain required timestamps,
metric/model snapshots, repair/error evidence fields and the existing wire
assignment ID. Version/branch DTOs stay in `lib/workspace/submissions`.
Old component/workspace type exports and public score/criterion/reviewer helper
exports remain compatible; current touched consumers use domain imports.

The adapter does not add fields to API responses or invent unavailable provenance.
Reviewer/report/assignment IDs and human assignment types are preserved where the
existing query supplies them. Not all historical responses expose job IDs,
source labels, score ranges or complete snapshots; this extraction does not
retroactively manufacture them.

## Compatibility policies

These read paths intentionally are not one universal result selector:

| Read surface | Existing result selection |
|---|---|
| Personal/team submission versions | First agent report in database order; use its reviewer panel when nonempty, otherwise legacy/human assignments. Its panel average remains `latest_report` even when the reviewer list falls back. |
| Admin result detail | Page retains combined agent reviews followed by legacy evaluations, not submission-style replacement. Adapter preserves separate judge/name/vote/feedback fallbacks. |
| Admin version rail | First valid agent average, then first legacy result only for versions without an agent summary. Average-only fields remain null rather than borrowing reviewer detail. |
| Admin/submission lists and comparison summary consumers | First agent row replaces legacy totals regardless of relative timestamps; otherwise fold legacy records in query order. |

Queries still sort by their original timestamps and pass their original relation
shapes. The adapters do not resort report histories, merge panels across jobs,
rescale historical scores or choose whichever source has a newer date.

Evidence compatibility is explicit:

| Concern | Submission | Admin |
|---|---|---|
| Stored rubric order | Alphabetical rubric name | Storage/query order |
| Empty raw `rows` | Empty array | Null |
| Raw-only evidence record | Existing selected fields, without nested raw record | Also retains the original raw record |
| Stored fields vs raw response | Same shared precedence: non-null scalars and nonempty collections/records first | Same |

Nonempty stored evidence wins as a whole; raw rubric rows are a fallback, not a
second panel to append. A stored zero/empty string remains explicit. Empty
strength/score/reasoning collections can fall back to raw fields. Slide parsing
retains its historical behavior, including a blank slide object preventing a
later fallback. Repair/error metadata and raw payloads keep their existing shape.
Parsing retains numeric values without introducing finite-score validation or
new score coercion; existing display helpers separately filter/format them.

Rubric presentation keeps the five built-in rubric IDs in their prior order,
then unknown rubric names alphabetically. Visual rubric narratives take
precedence over flat criterion scores. Feedback text precedes rubric notes;
existing deduplication, criterion-derived notes, rejection-reason and comment
fallbacks remain. Current and historical presentation paths remain available.

## Authorization and I/O boundaries

Personal detail still uses `requireAuth`, team ownership, and submitted-user
version filtering. Team detail still uses its original role list, service-client
fallback, and cohort access check for non-super-admins; the super-admin bypass is
unchanged. The extraction does not broaden or narrow these policies, including
the existing behavior when a deck has no cohort.

Personal detail retains concurrent agent/legacy reads; team detail retains
sequential reads and its early stop on legacy-query failure. Query failures
remain HTTP errors in those handlers, not successful legacy-only fallback data.
The raw `/api/user/versions/[versionId]/report` endpoint retains its authorization
and evidence detail, but now removes schema-only aggregate fields from the
owner-approved judge-owned Pitch Deck contract. Legacy report payloads are
unchanged. See [Judge-owned Pitch Deck agent](judge-owned-pitch-agent.md).

The report domain imports no UI, request adapter, SDK, database client or provider.
Authentication/database access remains with the current consumers. This is not a
replacement for API authorization or RLS, nor a completed extraction of the admin
page's fetching/controller responsibility.

## Existing risks retained for behavioral follow-up

- Current report score rings infer a 10/100 scale from the score value; submission
  criterion displays use metric ranges instead. Mixed scales are not made
  comparable by this extraction.
- Modern criterion zeroes are retained, but zero-valued legacy admin score columns
  are omitted by the old truthiness checks.
- Admin conversion still applies its old AI/panel labels and synthesizes a
  missing timestamp. It is not authoritative historical human/source provenance.
- Submission panels can display legacy/human reviewer details alongside a newer
  empty/partial agent panel average. These are different records, not a repaired
  complete evaluation.
- Legacy summary aggregation rounds after each row and retains the last row's
  scale. The database summary wrapper still ignores returned query errors, which
  can yield incomplete summaries. Neither behavior was silently changed.

Correcting these requires explicit compatibility/behavior decisions, not another
generic normalizer. Immutable execution snapshots and durable job/retry behavior
remain separate work.

## Offline verification

From `apps/web`, using already-installed tools:

```sh
node --test scripts/report-read-adapters.test.mjs scripts/team-settings.test.mjs scripts/profile-editor.test.mjs scripts/team-submission-detail.test.mjs
node --experimental-strip-types --test scripts/profile-assistant-guardrails.test.mjs
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
```

`test:reports` exposes the new suite. Its handcrafted fixtures exercise pure
read policies and actual GET handlers with scripted, read-only database/auth
boundaries. Those checks verify handler control flow and exact selected filters,
not live auth or RLS. Separate React static renders cover the current and
historical report components. No browser, dev server, database or provider ran.

Verified on 2026-10-09:

- Reports: 37 passed. Together with the previous three suites: 154 passed.
  Assistant guardrails: 11 passed separately. No failures or skipped tests.
- TypeScript and full lint passed: no errors and the same 11 pre-existing lint
  warnings. The assistant suite retains its existing Node module-type warning.
- Root structure and tracked/new-file whitespace checks passed; no numbered
  source copies or empty source folders. All 44 pages and 79 handler files remain.
- At this slice's handoff, the source import scan included all 333 TS/TSX modules, including new
  files: no unresolved literal local imports or runtime import cycles.
- One-off baseline `ad796c5` comparison matched 130 complete read transformations,
  4 summary folds, 100 exact static-render states, and 12 complete GET response
  payload/status/query traces. No generated-ID or markup normalization was needed.
  Baseline parity is an additional check, not a permanent Git-history-dependent
  test.

These results do not certify browser layout/focus, effect/concurrency scheduling,
actual authorization/RLS, provider quality, production builds or deployment.

## Remaining work

The subsequent [comparison slice](comparison-workflow-responsibilities.md) now
owns queue/run/report state, comparison result mapping, CSV serialization and
presentation. The [admin-results and summary slice](admin-results-responsibilities.md)
now owns admin result lifecycle/transport and comparison summary queries/folds.
Their existing ignored-read-error risks remain. The subsequent
[shared foundation](layout-foundation.md) implements navigation, framing, tokens
and migrated dialog lifecycle. Phase 3 still requires
[route-interior migration](layout-route-coverage.md) and remaining interaction/
domain patterns. Whole-site consistency is not complete. Access changes,
scoring corrections, job/persistence changes and
schema/storage migrations remain outside this refactor.

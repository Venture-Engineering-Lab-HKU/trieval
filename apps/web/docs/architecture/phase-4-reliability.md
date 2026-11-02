# Phase 4: functional reliability

For the subsequently approved Scout repair deployed on 1 November 2026, see
[production closeout](production-boundary-closeout.md). Production now selects
private Supabase storage for canonical sessions/proposals and exclusive approval
claims. The SQL-backend prerequisites below remain historical and paused; they
are not prerequisites for that explicitly configured storage backend. Ownership,
draft binding and single-use approvals remain enforced in both implementations.

The owner has moved to [Phase 5 build/performance readiness](phase-5-performance-readiness.md).
Manual migration 50 is now owner-confirmed applied (not verified here), agent work remains paused, and the live
acceptance requirements below are not promoted to complete by that transition.

The remaining active non-agent write workflows and sampled analytics are now
covered by [workspace reliability commands](workspace-write-reliability.md),
with a **new migration 51 required before deploying those callers**. Historical
test counts and implementation evidence below remain records of their own turns.

The six-item source/offline checklist below is implemented. This is **not a
production-readiness sign-off**: deployment prerequisites, transactional writes,
crash-durable evaluation execution and live acceptance remain open below.
No browser, development server, live database/API, storage or AI-provider checks
were performed. No migration was applied, deployment made, commit created or PR
opened. Existing workspace changes were preserved.

Subsequent non-agent work completed the manual profile endpoint's transaction
boundary; see [atomic manual profile commands](manual-profile-transactions.md).
The latest combined suite passes 2,125 tests. Counts/preservation details in the
original implementation record below are historical. Agent/checkpointer/worker
changes and agent-related migrations are now paused at the owner's request.

## Implemented checklist

| Area | Implemented behavior | Principal owners |
|---|---|---|
| Session/cache isolation | Auth notifications invalidate old token lookups; logout stays authoritative; obsolete actor responses are rejected; cache entries are actor-scoped; failed predecessors cannot evict successors; mutations invalidate before and after completion; explicit retry evicts prior cached reads; bearer tokens are limited to same-origin API requests | `lib/api-client.ts`, `components/layout/auth-provider.tsx` |
| Truthful, correctly scoped reads | SDK failures no longer become successful zero/empty/default data in the changed analytics/settings/report paths; report cohort scope joins through decks; platform detail reads paginate with completeness guards; unpublished job artifacts are withheld in the changed summary/version/job readers | `lib/workspace/analytics/*`, `app/api/admin/analytics`, `lib/evaluation/admin-evaluation-results.ts`, version/report and evaluation-job APIs, `lib/profiles/settings-manager.ts` |
| Consistent access checks | Server authentication checks the active matching profile once; role checks reuse it; client gates reject loading/error/inactive/mismatched profiles; cohort lookup failures cannot grant access or silently remove scope; privileged evaluation creation has an explicit deck-access check | `lib/server-auth.ts`, `hooks/use-require-role.ts`, `lib/workspace/cohort-utils.ts`, evaluation APIs |
| Evaluation retry/recovery | Only failed jobs can be retried; a conditional status update claims a job before dispatch; losing/obsolete runners cannot clear completed artifacts; cleanup, progress and required deck writes are checked; startup/reset failures enter recovery; async route work registers with Next's request-lifetime `after` mechanism | `lib/evaluation-agent/{persistence,progress,job-runner,dispatch}.ts`, retry/evaluate/comparison APIs |
| Approval ownership/replay protection | Active session ownership is checked explicitly; canonical server-issued proposals bind tool arguments to the relevant draft/surface/entity; conditional claims reject duplicate decisions; finalization must succeed before an applied patch is returned; browser ledger writes are removed by migration 49; privileged ledger writes use the server-only client after the ownership check | `lib/assistant/approvals/persistence.ts`, existing profile-assistant APIs, migration 49 |
| Save validation and command recovery | All supplied save stages and referenced versions are preflighted before configuration mutation; malformed/ambiguous metric IDs and non-finite weights are rejected; save/delete acknowledgements are required; synchronous write latches and actor/selection generations suppress duplicate or stale commands; failed saves retain the draft and failed reads expose explicit retry; closing/resetting Scout suppresses its stale response | `lib/profiles/{profile-write-preflight,editor-save,settings-manager}.ts`, `lib/profiles/client/*`, profile editor/Scout views |

The existing scoring/provider algorithms, profile API payloads and feature
ownership boundaries were retained. Scout still proposes a local draft patch;
the editor's explicit Save remains the persistence command. Client abort/ignore
guards do not cancel server-side provider execution.

## Historical agent deployment prerequisites — paused, not applied here

These agent prerequisites remain paused; they are not instructions to apply
migration 49 as part of the current non-agent rollout.

1. Review and apply
   [`49_lock_assistant_tool_ledger_writes.sql`](../../../../infra/supabase/migrations/49_lock_assistant_tool_ledger_writes.sql)
   in the intended database after its prerequisite assistant tables/policies.
   It replaces the existing tool-ledger `FOR ALL` policy with scoped audit reads,
   revokes browser/public writes and grants the service role the ledger writes.
   It does not delete rows. Existing owner/admin audit-read semantics remain.
   Without this migration, direct browser SDK writes can still forge/reset the
   canonical approval ledger; route checks alone do not close that boundary.
2. Configure the existing server-only `SUPABASE_SERVICE_ROLE_KEY` for approval
   persistence. Never expose it to a browser. Missing server configuration
   produces an explicit 503 for proposals/decisions instead of returning an
   unrecorded approval or patch. Normal proposal-free conversation need not use
   the writer. Validate owner, non-owner, inactive-account and browser-write
   denial against the deployed RLS/grants before accepting this guarantee.
3. Verify the evaluation schema in the target database. The repository's
   `infra/supabase/migrations/25_add_evaluation_agent_tables.sql` is empty;
   evaluation table definitions are present in
   `infra/supabase/manual/database_schema.sql`, while later migrations depend on
   those tables. A fresh-database bootstrap from the numbered migrations alone
   is therefore not certified. This turn does not overwrite the historical
   migration or execute the manual snapshot.

## Confirmed hosting and budget constraints

The owner confirmed **Vercel Hobby and Supabase Free**. This is a research
project; AI inference is the only currently authorized paid operating cost.
Do not add Inngest, Trigger.dev, Redis/Upstash, a separately hosted worker, a paid
workflow/queue product or a plan upgrade. No additional managed service is
authorized. Free-tier allowances are finite, not an unlimited-capacity guarantee;
exhausted limits must produce visible waiting/unavailable states rather than
silently enabling paid capacity.

The proposed crash-recovery implementation must therefore use the existing
Supabase PostgreSQL database for job checkpoints and conditional, expiring worker
claims, with bounded Vercel invocations processing resumable units. Save reviewer
results as they complete so a resumed job does not repeat already-checkpointed
inference. Fence writes with the current claim so an obsolete invocation cannot
overwrite a successor; serialize competing jobs for the same deck. Report
publication must have an atomic database boundary. This is a design constraint,
**not implemented durability**: the current `after` dispatcher and in-memory
reviewer loops do not provide these guarantees yet.

Autonomous wake-up/recovery requires an explicitly configured trigger within the
same two services. Assess Supabase-native scheduling (`pg_cron`/`pg_net`) against
the project's available extensions and current free-plan allowances; do not
assume frequent Vercel Hobby cron is available. Trigger only pending work, keep
logs/checkpoints bounded, and authenticate the worker endpoint with a server-only
secret. No scheduler/extension, secret or deployment setting was enabled here.
If a free-tier scheduler is unavailable, document that resumption requires an
authorized application request; do not claim unattended execution after users
close the app. Self-chained HTTP requests alone are not durable recovery.

Retries need attempt limits/backoff and visible manual recovery. A provider may
bill a call whose response was lost before the database checkpoint committed;
checkpointing cannot promise exactly-once inference or zero duplicate spend.
The current PDF runner also layers SDK/application retries and incomplete-cell
repair, so a new worker must coordinate those retry budgets rather than multiply
them. Preserve research model/prompt/scoring contracts instead of silently
substituting a cheaper model. Do not enable optional paid research/provider
services merely to make the worker run.

## Data and compatibility boundaries

- `evaluation_reports` has no `cohort_id` in the inspected schema. Platform report
  scope now uses the inner deck/cohort join. Report/job detail reads follow the
  selected date range and team; headline counts remain all-time. Reviewer
  metrics retain their existing cross-team scope within the selected date range;
  the UI states that distinction rather than inventing a new policy.
- Platform report/reviewer/job reads use stable timestamp/ID ordering, exact
  totals and 500-row pages, bounded to **10,000 rows per source**. Missing counts,
  short SDK-capped pages, duplicate/overlapping rows, count drift or overflow fail
  the snapshot explicitly. The UI tells users to shorten the date range. This
  is not database snapshot isolation: independent queries can still observe
  different committed states.
- Admin analytics retain the existing latest-200-report and 1,000-legacy-row
  sample boundaries. They are not now whole-dataset score aggregates. The
  existing 0–100 production/lab versus historical 0–10/0–5 score axes were not
  silently normalized. Scope/scale policy still needs an explicit decision.
- Published-job filtering in the changed report readers reduces exposure of
  incomplete report writes. It is not a transaction and was not applied to
  every historical report/analytics reader in the application.
- Conditional evaluation claims serialize execution **for one job**, not all
  jobs for a deck. Existing role aliases and successful optional/default-row
  semantics remain; failures in required settings reads are no longer defaults.

## Reproducible offline verification

From `apps/web`, using the existing installed toolchain:

```sh
npm run test:phase4
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
npm run verify:phase3-source
```

From the repository root:

```sh
node tooling/validate-structure.mjs
git diff --check
```

The combined regression command passes **2,047 tests**: 1,889 existing Node
regressions, 11 assistant guardrails and **147 new reliability tests** across
session, server, approval, save/workflow and pagination suites. Existing tests
were updated where they asserted the unsafe fallback/cache behavior; unrelated
contracts were retained. TypeScript passes. Lint has no errors and the same nine
pre-existing warnings. Structure, import/cycle and whitespace checks pass.

Tests use the actual changed source with native Fetch/Headers/NextResponse,
controlled promise ordering and explicit SDK/hook doubles. They exercise failed
and malformed reads/writes, stale actor/selection callbacks, lost claims,
duplicate approvals, unacknowledged saves and capped/drifting pagination. The SQL
test checks the migration's textual privilege/policy contract, not executed SQL
or live RLS. No test result proves React concurrent scheduling, browser keyboard
behavior, deployed SDK joins, JWT revocation, SQL atomicity or provider quality.

The current source audit covers **480 TS/TSX modules, 44 page entries and 79 API
handlers**. It finds no unresolved literal local imports, runtime cycles,
numbered copies, empty source directories, trailing whitespace, feature-native
buttons, fake dialog overlays or six-digit feature utility palettes.

Preservation was measured against this turn's **already-dirty starting
workspace**, not clean `main`: of 516 starting source/test/helper files, 479 are
unchanged, 37 changed and none deleted; nine source/test files were added.
Additional scoped edits are the package test commands, this document, a forward
link in the Phase 3 closeout and the new SQL migration. The source-wide changed
file count includes prior work and must not be attributed entirely to Phase 4.
Cloud onboarding/runtime guidance was used to reuse the offline toolchain; no
dependency installation, lockfile/secret change or service startup was needed.

## Remaining production requirements — finite, explicit

| Requirement | Current limitation | Next acceptance |
|---|---|---|
| Atomic multi-step saves | Manual migration 50 is owner-confirmed applied. Active non-agent upload, membership and settings commands now have scoped offline transaction/recovery coverage; new migration 51 is not applied here. Legacy/direct writers and AI report-parent/child writes do not acquire those guarantees | Apply migration 51 before deploying its callers and validate live grants/schema/storage; retain AI report work for the later agent task |
| Crash-safe evaluation execution | `after` ties work to request lifetime; it is not a durable queue/lease. Host termination can strand queued/running jobs. Per-job claims do not stop separate jobs for the same deck or provide cancellation/deck-level idempotency | Hosting is confirmed as Vercel Hobby + Supabase Free only. Implement checkpointed bounded execution/reconciliation using that stack, validate the free-tier wake-up trigger and coordinated inference retry budget, and test timeout, process loss and competing deck jobs |
| Metric policy and real data | Cross-team reviewer scope, mixed score axes, bounded admin samples and independent snapshots remain intentional disclosed boundaries, not reconciled science/data guarantees | Agree scope/scale policy and compare deployed results to representative authorized datasets |
| Live security/provider/release acceptance | New grants, RLS/tenant boundaries, auth expiry/revocation, provider evidence/quality/cost/timeouts, storage/artifact safety and deployment behavior were not exercised | An explicitly authorized database/provider/release pass; browser/accessibility acceptance remains separate because browser access was prohibited |

These are not hidden additional slices or claims that Phase 3 reopened. The
source checklist is complete; Phase 4 production acceptance remains conditional
on the prerequisites and requirements above.

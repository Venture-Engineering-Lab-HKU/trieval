# Durable Codex Evaluation Workflow

Status: implemented, migrated, deployed, and production-recovered on 2026-08-16

## Problem statement

Controlled Codex evaluations currently cross three durable systems—Supabase,
the hosted Linux worker, and Vercel—but the web evaluator still owns a
long-lived synchronous request. The Vercel route calls the complete evaluation
runner and then polls `provider_jobs` for up to 30 minutes even though the
function is limited to 300 seconds. When Vercel terminates the request, the
worker retries the parent orchestration job while `evaluation_jobs` remains
`running/reviewing`.

The same flow has three related consistency defects:

- `reviewing` is written before a provider job is durably admitted.
- `finalize_provider_job` records provider output but the parent report still
  depends on a later web request surviving long enough to collect it.
- `admit_provider_job` checks concurrency before resolving an idempotency key
  and increments quota reservations after an `ON CONFLICT`, so a retry can be
  rejected or counted twice.

## Reliability invariants

The implementation must preserve these invariants:

1. No Vercel invocation waits for Codex execution.
2. Every provider request is durable before the web route returns.
3. Retrying the same admission key returns the existing provider job without
   changing quota counters.
4. A parent evaluation can always be reconstructed from its immutable job
   snapshot, controlled input bundle, provider jobs, and provider usage output.
5. A normal wait does not consume an orchestration retry attempt.
   Explicit user retries reset the failure budget and create a new stable
   provider-run identity; coordinator retries within that run reuse the same
   provider idempotency keys.
6. A terminal evaluation cannot be moved back to `running` by a stale request.
7. Exhausted orchestration retries become an explicit terminal failure instead
   of an unclaimable `running` row.
   Provider admission reconciles its concurrency counter from durable provider
   rows so interrupted finalization cannot permanently block capacity.
8. UI progress is derived from durable state: representation preparation,
   provider admission, provider execution, report construction, or terminal
   completion.

## Target flow

```text
evaluation_jobs INSERT
  -> evaluation_orchestration_jobs queued
  -> Linux worker leases parent
  -> POST /api/internal/evaluation-jobs/run
       -> representation missing: return 202 waiting_for_representation
       -> provider capacity unavailable: return 202 waiting_for_provider_capacity
       -> provider admitted/running: return 202 waiting_for_provider
       -> provider succeeded: collect output, save report, return 200 completed
       -> terminal provider failure: save parent failure, return 200 failed
  -> worker defers any 202 without consuming an attempt
  -> worker finalizes the orchestration row only on a terminal response
```

Provider execution remains entirely on the Linux worker. Vercel performs only
bounded database/storage work: preparation lookup, prompt admission, provider
result collection, and report persistence.

## Phase 1 — Database contract

Create a new Supabase migration that:

- changes `admit_provider_job` to resolve an existing idempotency key before
  provider availability, quotas, or concurrency checks;
- reserves quota only when a new provider row is inserted;
- returns the existing job's current status for idempotent retries;
- validates that an idempotency key cannot be reused for a different user,
  provider, or evaluation job;
- keeps all provider/orchestration RPCs unavailable to `PUBLIC`, `anon`, and
  `authenticated`, granting execution only to `service_role`;
- makes `claim_evaluation_orchestration_job` terminally fail exhausted rows and
  their parent evaluation/deck before claiming another job;
- leaves normal 202 deferrals attempt-neutral;
- preserves RLS on all public control-plane tables.

No new browser-readable table is required.

## Phase 2 — Resumable Codex reviewer

Refactor the Codex reviewer into a non-blocking state machine:

- Build the exact prompt and output schema deterministically.
- Admit provider jobs using the existing stable idempotency keys.
- Never poll in a loop from Vercel.
- Read each admitted provider job once per orchestration attempt.
- Return one of:
  - `waiting_for_provider_capacity`
  - `waiting_for_provider`
  - `completed` with parsed reviewer evaluations
- Treat `failed`, `cancelled`, or `expired` provider jobs as terminal errors.
- Store judge index and repetition identity in provider metadata so results are
  collected deterministically.
- Persist exact prompts before returning a waiting state.

For Codex, controlled artifact hydration must not download page image bytes.
The worker already receives private storage paths and downloads only the
selected controlled images inside its isolated workspace. Gemini and other
direct engines retain byte hydration where required.

## Phase 3 — Evaluation runner and API route

Change `runEvaluationJob` to return a typed attempt outcome rather than waiting
until every provider finishes:

- `waiting_for_representation`
- `waiting_for_provider_capacity`
- `waiting_for_provider`
- `completed`
- `failed`
- `partial`

When the Codex reviewer reports a waiting outcome, the runner must return
without clearing artifacts, marking failure, building a partial report, or
changing the deck to a terminal state. On a later attempt, existing provider
jobs are reused and successful raw outputs are parsed into the same reviewer
and report persistence path used today.

The internal Vercel route must:

- remain service-secret authenticated;
- call one bounded evaluation attempt;
- map every waiting outcome to HTTP 202 with `retry_after_seconds`;
- map terminal outcomes to HTTP 200;
- use structured logs containing job ID, outcome, duration, and provider job
  counts, but no prompt text or credentials;
- use a substantially shorter maximum duration because no provider wait is
  permitted.

## Phase 4 — State fencing and recovery

Progress updates must be conditional:

- non-terminal progress may update only `queued` or `running` jobs;
- terminal jobs may never be moved back to non-terminal steps;
- report completion must re-check that the job has not been cancelled/failed;
- retries must repair a report whose data exists but whose parent completion
  write was interrupted;
- orchestration attempt exhaustion must write a user-visible error and deck
  failure.

The current schema has no first-class evaluation `cancelled` status. This fix
uses the existing terminal `failed` state for operator cancellation but fences
it against stale writes. A separate product-level cancelled status can be added
later without being required for reliability.

## Phase 5 — Worker compatibility

The checked-in worker defers every HTTP 202 through
`defer_evaluation_orchestration_job`. Production validation found that the
older installed worker instead forwards the 202 payload message through the
legacy release RPC. The database therefore recognizes both the new defer call
and the bounded legacy wait messages as attempt-neutral. Runtime worker changes
add clearer status-aware logging and a shorter request timeout, but the
reliability fix does not depend on a worker redeploy.

## Phase 6 — Tests

Add deterministic tests for:

- existing idempotency key returned before concurrency checks;
- retries do not increment token/request reservations;
- provider capacity produces a waiting outcome without a long sleep;
- queued/leased/running provider jobs produce `waiting_for_provider`;
- succeeded provider jobs are collected without re-execution;
- failed/cancelled/expired provider jobs fail the parent;
- repeated attempts reuse the same provider job IDs;
- terminal parent state cannot be overwritten by stale progress;
- orchestration attempt exhaustion marks the parent and deck failed;
- the internal route never calls a provider polling loop.

Run:

- `pnpm --dir apps/web exec tsc --noEmit`
- `pnpm --dir services/agent-worker run check` if worker code changes
- focused offline state-machine tests
- `pnpm run check:web`
- `pnpm run lint:web`
- `git diff --check`
- Supabase migration verification and database advisors

Provider-backed smoke tests remain opt-in.

## Rollout and recovery

1. Apply the verified Supabase migration.
2. Deploy the web app through the documented direct, git-free Vercel path.
3. Verify the internal route returns within the bounded duration for a prepared
   test deck.
4. Confirm a provider job is created exactly once and quota is reserved once.
5. Confirm the worker completes Codex and a later short orchestration attempt
   builds the report.
6. Requeue the two latest affected jobs only after the deployed route and
   migration pass the smoke test.
7. Monitor orchestration status, provider status, evaluation status, and quota
   counters until both jobs reach a terminal state.

Rollback is code-first: redeploy the previous web build. The migration remains
compatible with the previous worker and retains all existing data; it only
strengthens idempotency and terminal recovery behavior.

## Acceptance criteria

- A Codex run longer than five minutes completes without holding a Vercel
  request open.
- Submitting many decks does not create duplicate provider jobs or duplicate
  quota reservations.
- Every non-terminal evaluation has either a representation job, an active
  orchestration row, or a durable provider job explaining its state.
- No orchestration row becomes permanently unclaimable while its parent still
  says `running`.
- Cancelling/failing a job cannot be undone by an older in-flight request.
- The latest two affected decks can be safely resumed and complete through the
  repaired flow.

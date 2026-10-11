# Atomic manual profile commands

The manual `/api/user/evaluation-profiles` write endpoint now calls one
PostgreSQL function for save, archive and delete. Saves cover the profile, rubric,
instructions, custom judge group and default flag in one transaction. A late
failure rolls back earlier writes, including judge deletion when a parent delete
is blocked by a foreign key. Reusable rubric/prompt history is retained on delete.

The existing request/response envelopes, validator rules and copy/group-selection
behavior are retained. Invalid UUIDs cannot silently become new profiles. Missing
or foreign targets cannot produce a successful no-op. Ownership/reference checks
repeat inside the transaction; a preceding API read is not an authorization grant.
The SQL uses the caller's identity and existing RLS, not a service-role bypass.
An account-scoped transaction lock serializes cooperating manual editor commands,
including competing default changes. Legacy endpoints/direct SDK writes do not
participate in this lock or acquire this endpoint's atomicity guarantee.

## Required deployment order

The owner subsequently confirmed migration 50 applied. That is owner-reported,
not live database verification by this workspace. The new non-agent workspace
commands have a separate [migration 51 rollout](workspace-write-reliability.md).

1. Verify the target's configuration tables/columns and policies from migrations
   26, 42, 45 and 46. The numbered migration and manual schema snapshot disagree
   about a profile/job delete constraint; live behavior must be checked.
2. Apply
   [`50_atomic_manual_profile_writes.sql`](../../../../infra/supabase/migrations/50_atomic_manual_profile_writes.sql).
   It adds an invoker-rights function, not new tables or a hosted service. It grants
   execution only to authenticated callers and additionally checks active-account
   access and explicit ownership, even where legacy admin RLS is broad.
3. Deploy the web endpoint afterward. Missing RPC configuration returns 503;
   there is deliberately no fallback to the unsafe separate-write path.

No migration or deployment was performed by this workspace. Migration 49 and all agent work
remain paused at the owner's request. Agent execution, LangGraph/checkpointing,
worker scheduling, model/prompt/scoring code and AI report persistence were not
changed. Editing manually supplied instructions still saves their supplied text;
this is not a redesign of agent prompts or generated content.

## Offline evidence and remaining acceptance

```sh
# From apps/web, for a fresh isolated web dependency installation:
pnpm install --ignore-workspace --frozen-lockfile
npm run test:phase4
node node_modules/typescript/bin/tsc --noEmit --incremental false
node scripts/run-eslint.mjs
npm run verify:phase3-source
```

The combined suite passes **2,125 tests**, including **78 new transaction/API
tests**. These execute the actual SQL/PLpgSQL using in-memory PGlite PostgreSQL,
existing configuration migrations, explicit auth/prerequisite fixtures and
failure-injection triggers. They cover create/edit rollback at each write stage,
late default failure, archive/delete recovery, scoped identity/reference checks,
legacy selections, response envelopes, missing migration and ambiguous transport
outcomes. PGlite is a pinned development-only dependency, not an application
runtime/hosting service. In this workspace it was installed in an isolated `/tmp`
test-tool directory; `PROFILE_SQL_TEST_MODULE` selected that module for the run.

TypeScript, lint (zero errors, nine existing warnings), source and structure checks
pass. The web-only frozen lock check passes. A whole-workspace frozen install
fails on an existing unrelated desktop/root-lock mismatch; that lock was not
rewritten or its dependency pins changed to repair it.

SQL tests do not prove deployed JWT handling, live RLS/grants, schema parity or
multiprocess lock contention. Verify those against the target before rollout.
Browser and live database/provider checks remain unrun. An interrupted response
can follow a committed transaction: the API tells the user to reload before
retrying rather than falsely promising rollback or exactly-once creation.

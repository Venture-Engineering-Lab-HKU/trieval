# Production boundary closeout

## Subsequent design correction and existing pitches — 27 October 2026

The owner rejected the decorative growth treatment. The corrected sections use
existing report controls and the supplied report board's flat numbered/divided
rows, without sparkle icons, decorative header, avatars or nested feature cards.
Discovery no longer depends on reports: saved text, parsed documents, older
source evidence or the uploaded PDF/image can identify the business directly.
Material reads happen after quota claims, through bounded workspace-storage
access. Scanned files use the existing configured vision provider. No evaluation,
score, report publication, agent implementation or migration is changed.

The implementation is validated offline. No browser session or real-provider
check is authorized by this source correction; no visual/live acceptance is
inferred from the checks. See [current contracts](submission-growth-workspaces.md).

## Subsequent results-first growth revision — 27 October 2026

The owner rejected the form-heavy growth UI and approved automatic discovery
from the submitted deck. The three sections now share a tabbed workspace, direct
action completion, automatic company/program cards and saved application shortcuts.
The default reader's placeholder summary is replaced by a projection of already
saved canonical observations; no evaluator/agent execution was changed. Existing
migration 53 stores the expanded JSON snapshots; no new SQL is required.

The owner reported applying migration 53 manually. No live database inspection
certifies the entire migration-52 policy rollout. Browser/mobile acceptance and
real-provider quality remain unverified; source publication is a separate gate.
See [the current implementation](submission-growth-workspaces.md) for contracts.

The previous implementation and its verification below are historical.

## Subsequent saved growth workspaces — 27 October 2026

The owner approved implementing saved action checklists, automatic source-backed
competitor discovery, comparisons and saved competition/accelerator applications.
See [submission growth workspaces](submission-growth-workspaces.md) for the
implemented source, local validation and exact scope. Migration **53** is prepared
after **52**; neither was applied in this session. Live saving, real-provider
quality, release build, deployment and browser acceptance remain unverified.
The existing agent/checkpointer, LangGraph and migration-49 pause is preserved.
The full offline `test:phase5` run passed 2,564 tests with zero failures/skips;
TypeScript, lint, source/structure and whitespace checks also passed. Lint retains
nine existing warnings. This evidence does not establish live Supabase/provider
operation, visual acceptance or deployment.

The baseline status below predates this feature and does not certify its rollout.

Migrations 50/51 are owner-confirmed applied, not independently verified here.
The source fixes below are implemented. They are not a deployed-release sign-off.
Use Vercel Hobby and Supabase Free only. The verification below predates Git
publication; no browser, development server, provider call, live migration or
deployment was performed for these checks. Committing and pushing source is a
separate delivery step and does not complete the remaining rollout gates.

## Subsequent approved default-agent replacement — 2026-10-18

The owner subsequently approved replacing the default Pitch Deck evaluator with
the [judge-owned Pitch Deck agent](judge-owned-pitch-agent.md). That implementation
uses three score-free shared-evidence reads, ten fixed judge profiles and only
judge × category scores with one decimal. Compatibility aggregate columns remain
internal because the present schema requires them; result UI, report/job APIs,
raw views, exports, version summaries and analytics withhold them. PDF, image,
video and multi-version support remain on their existing material paths.

This is a narrowly approved evaluation-pipeline change. Statements below that
the agent files were unchanged describe the earlier boundary baseline, not the
current checkout. LangGraph, a durable worker/checkpointer, migration 49,
deployment and live acceptance remain paused or incomplete. Migration 52 remains
corrected but unapplied.

## Implemented

- Migration **52** explicitly enables RLS on sixteen remaining public tables when
  present: comparison groups/judges, jobs/reports/reviewers/rubric rows, evidence,
  events, legacy evaluations, visual/OCR data, legacy settings/rubrics and two
  historical backup tables. Restrictive policies contain inherited open policies;
  definer helpers use fixed empty search paths and authenticated caller identity.
  Parent references and immutable identities prevent foreign-record reparenting.
  Assigned reviewers retain reads and their own human-result writes, not AI/job
  management. Active scoped managers and trusted service-role writes remain.
- Storage intake in `pitch-decks` requires an active authenticated object owner;
  overwrite is denied, fresh-owner cleanup remains possible, and objects still
  linked to submissions cannot be deleted through ordinary Storage permissions.
  Assigned reviewers/admins can sign associated audio/material objects. The old
  anonymous upload/update/delete manual setup is retired. Other buckets are not
  silently given new permissions.
- The owner's migration-52 attempt failed on `ALTER TABLE storage.objects`:
  Supabase owns that managed table. The existing migration now checks its RLS
  baseline without attempting table ALTER or an ownership/role change. Supabase's
  policy-management grant permits policy DDL separately from table ownership;
  it does not grant arbitrary table ALTER privileges.
- All five active CSV serialization owners use the shared formula/control-text
  protection, including dynamic headers. Rejection reasons are namespaced so
  they cannot overwrite fixed fields. Numeric cells and ordinary CSV schemas
  are preserved. Legacy `total_score_100` is blank without a declared compatible
  zero-based weighted scale; the old unconditional `score * 10` is removed.
- Bulk/detail exports and comparison-summary source reads use exact counts,
  stable ID ordering, 500-row pages, duplicate/count-drift guards and a 10,000-row
  limit per source. Oversized, unavailable or truncated reads fail without a
  partial file. Bulk exports also check embedded reviewer counts/unique IDs and
  require explicit cohort scope for non-system managers. FK filters avoid large
  discovered-ID URLs. Comparison summaries retain latest published-agent versus
  legacy precedence; detailed comparison CSV remains explicitly legacy-only.
- Platform reviewer details follow the selected team, through their jobs/decks.
  Platform/admin analytics include completed-job reports only. Headline totals
  remain all-time and the admin API's 200-report/1,000-legacy samples still expose
  exact returned/available coverage. Counts are not transactionally synchronized.
- Stored direct-reviewer provenance identifies 0–100 scores even when configured
  legacy metrics say 0–10. Mixed/unknown/out-of-range scales withhold incomparable
  averages/trends; raw reports, counts and decisions remain. Verified chart axes
  use the declared scale. Legacy versus agent criterion/evaluator averages are
  not blended without compatible provenance. Stored scores/prompts and AI-agent
  execution/checkpointer/persistence implementation remain unchanged.

## Verification

The complete `npm run test:phase5` suite passes **2,431 tests**, including 61 new
boundary regressions (34 executed SQL cases and 27 data/export cases).
The workspace SQL command tests now apply **51 and 52 together**; migration 52
also has a separate tenant/reviewer/Storage matrix with intentionally broad old
policies, repeated application and prerequisite rollback. These execute local
PostgreSQL, not deployed JWTs. The new fixture reuses real migration-51 scope
helpers; isolated SQL cases do not prove live grants or concurrent DB scheduling.
The Storage fixture now has a separate table owner and already-enabled RLS. A
test-only DDL guard rejects any Storage table ALTER, including the original
failing statement, while the full migration can be reapplied without changing
ownership. Missing Storage RLS fails closed and rolls back earlier public-table
changes. Ordinary non-owner policy DDL is separately denied. PGlite does not
contain Supabase's supautils policy-grant extension: these regressions validate
the migration's behavior, not the hosted role's actual policy-management grant.

TypeScript, lint, source/structure and whitespace checks are separate gates.
Lint retains nine preexisting warnings. No dependencies were added or lockfiles
changed. Cloud onboarding/runtime guidance was used to reuse installed tools,
inspect binding readiness and keep failed release configuration checks honest.

From `apps/web`, this existing installation uses:

```sh
PROFILE_SQL_TEST_MODULE=file:///tmp/trieval-profile-sql.4DZ5d8/node_modules/@electric-sql/pglite/dist/index.js npm run test:phase5
node node_modules/typescript/bin/tsc --noEmit --incremental false
npm run lint
npm run verify:phase3-source
```

Normal installations resolve the already-pinned PGlite dependency directly.

The preceding implementation was checked against its dirty 641-file baseline:
615 unchanged, 26 changed, no deletions and eight additions. All AI-agent,
assistant and prompt implementation files, previous migrations and lockfiles are
unchanged. The subsequent Storage-ownership correction changes only migration
52, its SQL regression test and this closeout document. The whole-worktree diff
includes earlier work, not only this correction.

## Actual remaining gates

1. **Direct migration-52 rollout is blocked, not complete.** The owner reported
   the managed-table ownership error; the corrected existing transaction has not
   been executed remotely. Its `BEGIN`/`COMMIT` wrapper means that error should
   roll back the attempt; live state has not been independently inspected.
   Supabase CLI 2.120.0 was installed outside the checkout and runs with its
   supported `SUPABASE_HOME` override because the normal profile directory is
   read-only. `projects list` fails with "Access token not provided". There is
   no configured database connection, linked project, ready credential binding
   or Supabase SQL connector in this runtime. The owner's no-management-token
   constraint is preserved; no credentials or new public SQL endpoint were
   requested. Application URL/anon access cannot authorize schema or policy DDL.
   No replacement SQL-copy task is being handed back to the owner.
2. Full build/deployment and deployed-role/Storage acceptance remain unverified.
   `verify:release` fails its preflight because neither public Supabase input is
   exposed in this runtime. No fake credentials or configuration bypass was used.
   This does not establish a failure of the separately configured Vercel project.
   Reuse the supplied URL/anon key when its existing bindings are available.
3. Public bucket downloads **remain public**. RLS protects SDK listing/mutation
   permissions, not public-object URLs. Private media requires a coordinated
   signed-reader cutover, including the active evaluation agent's material reader.
   Do not flip `storage.buckets.public` and break current evaluation/media reads.
4. The default Pitch Deck evaluation path is replaced as documented above, but
   LangGraph, crash-durable execution/report publication and migration 49's
   approval-ledger boundary remain paused. The current `after()` dispatcher is
   not a durable queue. These tenant policies do not make user-scoped report
   writes canonical server-only research evidence. Scientific normalization and
   history policy still requires an explicit research decision; unknown scales
   are disclosed/withheld rather than guessed.

Only application URL/anon access is authorized. No management-token or privileged
credential request is part of this workflow. An anon key cannot execute these
schema changes or expose private policy catalogs. No live success is inferred
from the owner's migration confirmation or offline fixtures.

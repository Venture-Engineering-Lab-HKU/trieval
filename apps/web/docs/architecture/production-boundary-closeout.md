# Production boundary closeout

## Scout private-storage repair — deployed 1 November 2026

The owner requested completion of the deployed template flow after the diagnosis
below. A zero-row recheck with the existing server credential also returns
`PGRST205` for `agent_sessions` and `agent_tool_calls`; the ordinary profile table
and `write_manual_evaluation_profile` RPC are available.

Scout can now select `SCOUT_PERSISTENCE_BACKEND=storage` to persist its sessions,
canonical proposals, decision claims and audit records in the existing Supabase
service's private `scout-private` bucket. The default remains `database`; this is
an explicit deployment choice, not a silent fallback on arbitrary SQL errors.
The API refuses a missing/public bucket. Browser clients must have no object
read/write/delete grants in this bucket. Server code retains session ownership,
canonical argument validation and draft/surface fingerprints. Proposals expire
after 30 minutes. Exclusive object creation (`upsert: false`) claims an approval;
successful/rejected claims remain durable, so concurrent/replayed requests cannot
apply the same proposal twice. A validation failure releases only its own claim.
Conversation auditing is optional; session/proposal/decision persistence fails
closed. Explicit editor Save still uses the existing atomic profile-write RPC.

The shared proposal validation is reused by both persistence implementations.
No model, prompt, LangGraph, checkpoint, evaluation pipeline or SQL migration is
changed. Migration 49 remains paused; the new backend does not grant browser
writes to its canonical approval records. Switching an existing deployment's
backend requires users to reset older conversations; records are not implicitly
moved between stores.

The full offline suite passes 2,621 tests, including seventeen storage/route
regressions and the judge-field regression below; focused approval/storage/judge
tests pass 52 cases. TypeScript and
lint pass, with nine existing lint warnings. The operator-only
`scripts/scout-production-smoke.mjs --allow-production-writes` provisions a
private bucket, uses a temporary ordinary account and synthetic material, checks
anonymous/authenticated storage denial, generates a real proposal, rejects
tampering and concurrent/replayed approvals, saves/reloads the template, records
its approval, and cleans up test data/account. Test credentials stay in memory.
The script is not part of offline test commands. `--via-vercel` uses the
authenticated Vercel CLI to test a protected candidate before promotion; its
request credentials are passed through stdin, not process arguments or files.

Full-editor verification also exposed the existing judge normalizer discarding
an entire proposed group when optional model fields used numeric traits, a list
of industries or null text. Those compatible representations now normalize to
the editor's string fields without weakening required names or approval checks.
An offline model fixture reproduces the previous empty-group failure and now
passes proposal and application with three judges. The provider/model/prompt
selection is unchanged. The corrected production candidate passed the complete
rubric plus three-judge flow, actual editor Save validation, full profile payload
save/reload and approval audit. The judge request needed one conversational
follow-up before its proposal; this was recorded, not treated as a first-turn
generation success. Its temporary account and all test records were removed. The smoke script uses the real blank-draft, approved
patch merge, editor Save validation and save-payload functions, and generates
both a rubric and a three-judge group before saving a complete template.

The owner explicitly approved private storage provisioning and temporary-account
verification after the initial automatic-review rejection. The private bucket is
provisioned. Live anonymous and authenticated clients cannot list/read, insert,
overwrite or delete its records. A temporary ordinary user generated a real
model rubric proposal, rejected a tampered proposal, submitted simultaneous
approvals (one 200 and one 409), applied the canonical patch, rejected replay,
saved/reloaded its template and recorded the approval audit. These checks passed
both on the protected candidate and the ordinary production URL. Test templates,
storage objects and accounts were removed; credentials stayed in memory.

Final release `dpl_DvGJZg3BMC459XSbjWYuhSSU6G8u`
(`https://trieval-djngyyuvm-harsimran1869gmailcoms-projects.vercel.app`) completed
its Vercel production build and all three Scout runtime-package checks. It was
promoted after candidate acceptance; inspection confirms `https://trieval.vercel.app`
resolves to that exact release. Vercel Production and the existing local
environment now explicitly select `SCOUT_PERSISTENCE_BACKEND=storage`, retaining
the choice for subsequent production deployments. No browser or development
server was used. The following initial diagnosis is historical; its pending
SQL migration no longer blocks the selected storage-backed template flow.

## Scout template-creation storage blocker — 1 November 2026

After the runtime-package deployment below, the owner reported that Scout still
cannot create templates. The profile-assistant route checks an owned
`agent_sessions` row before model execution and stores proposed changes in
`agent_tool_calls` before returning an approval. The dashboard does not use these
prerequisites.

Read-only, zero-row requests using the configured public Supabase inputs return
HTTP 404 / `PGRST205` for both tables: PostgREST cannot find them in its schema
cache. The Supabase URL in the deployed application's JavaScript matches the
checked database. No private rows were read. This establishes unavailable API
relations, not whether the physical tables are absent or the schema cache needs
repair. The captured production route logs contain only an unauthenticated smoke
request, so they do not establish the owner's exact signed-in error.

The existing repair sources are migration **47** (assistant storage) and **49**
(server-only approval-ledger writes). An ephemeral PGlite check executes both
actual SQL files and verifies owned session creation, cross-user isolation,
denial of client-forged approvals, server proposal writes, owner-scoped reads,
single-use claims and completion. Applying 47 alone would leave client ledger
writes enabled; these checks do not authorize that intermediate state.

Production schema inspection/repair remains pending: first establish physical
table state, then repair the missing schema or cache and verify the restricted
ledger grants. Migration 49 remains explicitly paused by `AGENTS.md`, and no
approved SQL-admin connection is configured. No migration, runtime change or
additional deployment was made for this diagnosis. Template creation remains
unverified and unresolved in production; the earlier bundle/authentication smoke
checks do not certify this flow.

## Scout reply rendering and release verification — 1 November 2026

The owner confirmed the dashboard failure text and supplied a local reply showing
literal Markdown and `[/user/new-submission]()`. Shared message rendering now
formats assistant replies and links recognized app routes, including that empty
destination. Raw HTML, remote images and unsafe links are excluded; user messages
and code remain literal. This is the scoped correction recorded in `design.md`;
no assistant prompt, runtime, session/approval or migration changes are included.

`postbuild` now inspects both production route traces for the actual Groq runtime
files and the profile route's PDF parser before a build can pass. Deployment
inputs omit local environment files, incremental caches and non-runtime import,
report and output folders through `.vercelignore`.

The full offline `test:phase5` run passes 2,603 tests, including twelve new reply
rendering cases. The final reference-link correction also passes those twelve
rendering tests. TypeScript, structure, source and lint checks pass; lint retains
nine existing warnings.

Vercel deployment `dpl_72T1LreJFUiprCRDnj7Tki8v3UPz` completed its production build
and all three Scout runtime-file checks, then was promoted to the existing
production domains on 1 November 2026. HTTP checks at `https://trieval.vercel.app`
confirm `/user` returns 200, all sixteen referenced JavaScript assets load, and
the new Scout renderer is served. Both Scout POST endpoints return their expected
JSON 401 response without a bearer token. Production Groq and Supabase variable
names are present; their secret values were not printed or changed.

No signed-in model reply was tested because no user test bearer is configured.
These build, bundle and authentication-boundary checks do not certify real
provider answer quality or the profile approval/session prerequisites. The owner
requested verification without a browser; no browser session was accessed.

## Scout deployment dependency correction — 1 November 2026

The production tracing configuration excluded `groq-sdk` despite both Scout
surfaces importing it at runtime. It also excluded `pdf-parse-fork`, used to read
profile-editor PDF attachments. Both exclusions are removed; their server-only
externalization remains in place so Next can package the required runtime files.
The performance-readiness suite checks the loaded configuration with Next's glob
matcher for both Scout routes and reproduces the previous Groq exclusion failure.
All 301 targeted performance-readiness, dashboard and approval tests pass.
`pnpm run check:web`, `pnpm run lint:web` and structure validation pass; lint
retains nine existing warnings.

The initial packaging correction did not independently confirm the live failure's
cause. Subsequent build/deployment evidence is recorded above. The assistant
runtime, approval/session requirements and migrations remain unchanged; the
agent/checkpointer and migration-49 pause remains in effect.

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

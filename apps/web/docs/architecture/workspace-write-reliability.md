# Non-agent workspace reliability closeout

Migrations 50 and 51 are **owner-confirmed applied**, not independently verified here.
The later [production boundary closeout](production-boundary-closeout.md) records
migration 52, export/analytics corrections and the current access limitations.
The remaining active workspace write paths now use atomic commands and explicit
failure recovery. They require the **new migration 51 before web deployment**.
No live migration, deployment, browser, dev server or AI request was performed.
Vercel Hobby and Supabase Free remain the only hosting services.

## Covered owners

| Workflow | Atomic boundary / recovery |
|---|---|
| Team creation | `POST /api/cohorts`: cohort and initial admin membership commit together; actor comes from the authenticated caller |
| Invitation acceptance | `PATCH /api/invitations/[token]`: verified Auth email, eligibility, membership and invitation status; repeated acceptance never reinstalls a removed membership |
| Rubrics | Cohort create, shared update and cohort/system activation: rubric metrics, settings pointer and active flags commit together; create/update-and-activate is one request |
| Manual team settings | `PUT /api/cohorts/[id]/settings`: scoped profile/rubric references, settings, linked rubric metrics and active flags |
| Manual system settings | Evaluation settings PUT/reset: settings, submitted judge-pool updates and active system rubric sync; refresh failure after a commit is reported as committed |
| Submission intake/revisions | Personal document/video creation, branches, versions, managed team versions, managed video, admin document intake and comparison PDF intake: team/version allocation, deck and optional video asset |

`51_atomic_workspace_commands.sql` provides six caller-authenticated commands,
ten account/scope/eligibility helpers and three trigger guards. Creation and invitation acceptance
use explicit scoped definer checks; other commands retain invoker rights.
Cooperating settings and version commands share transaction locks. This does not
serialize unrelated legacy/direct SDK writers or prove multiprocess contention.
Existing success envelopes and scoring/provider behavior are preserved.

The corrected migration explicitly enables RLS on `profiles`, `teams`, `decks`,
`judges`, `assignments`, `rubric_groups`,
`admin_evaluation_settings`, `cohort_evaluation_settings`, `video_assets` and
`video_analyses`; creating a policy alone does not enable RLS. Active accounts can
read system defaults, members can read their cohort settings/rubrics, and video
reads use owner/admin/assigned-reviewer deck visibility rules. Writes require system/cohort
management or deck ownership/management as appropriate. Restrictive read,
update and delete boundaries prevent inherited permissive policies from reopening
these ten tables. Anonymous and inactive access is denied; an inactive account
may still inspect its own profile so server auth can reject it correctly. Assigned
reviewers retain read-only deck/video access and can update their human-assignment
status, not assignment identity or deletion. Existing table grants are retained,
not broadened. Owners may delete non-running deck versions, not entire submission
containers through an FK cascade. Known legacy core policies are replaced because
their deck/assignment reads otherwise recurse when RLS is enabled on both tables.
The server `service_role` retains its existing RLS-bypass behavior but is not
granted execution of these caller-authenticated commands/helpers.

The migration now repairs the reported disabled `profiles`/`teams`/`decks`/`judges`
baseline itself, plus the assignment permissions on which reviewer deck access
depends. It requires the existing numbered cohort schema to have already enabled
RLS on `cohorts`, `cohort_members` and `cohort_admins`. This preflight checks enablement, not the
correctness of every existing policy. It does not certify database-wide security
or resolve unrelated comparison/report/job/evidence, backup-table or Storage
policy gaps. Live policy verification remains necessary.

Profile trigger guards permit ordinary display fields (`full_name`,
`organization`, `expertise`, `updated_at`) while denying self-assigned roles,
identity changes or reactivation. Auth signup still uses the existing trusted
profile trigger. Permission helpers use fixed-search-path definer checks to avoid
recursive policy evaluation and derive the actor only from `auth.uid()`.
`teams.created_by_user_id` records the creator of new ownerless managed containers;
historical rows are not backfilled with invented creators, and non-system users
cannot spoof/reassign it. Existing ownerless containers use their deck/cohort scope.

Membership and invitation POSTs use `workspace_cohort_profile_eligibility` for
not-yet-member candidates. It verifies management of the requested cohort and
returns only `role`, `roles`, `is_active`, not the candidate's full private profile.
Managers can read full profiles of their current cohort members/admins; ordinary
members do not gain a private profile directory.

Account eligibility recognizes migration 39's unified `user` account separately
from entrepreneur/evaluator/team-admin membership. Existing-account invitations
check the membership acknowledgement before reporting `joined`; inactive accounts
are rejected. Auth directory lookup paginates with a bounded, fail-closed guard
instead of treating users beyond the first page as new accounts. Without a server
directory key, invitations remain pending rather than pretending to join a user.

## Storage and analytics boundaries

All active submission upload owners use unique paths with overwrite disabled.
Cleanup targets only acknowledged fresh objects from that attempt, before database
persistence or after an explicit transaction rejection. Lost/malformed replies or
committed refresh failures retain files and require a reload before retrying.
Cleanup failures are visible. Optional audio remains optional with a warning.
Storage and PostgreSQL are **not** one transaction; an unacknowledged upload may
leave an orphan. Imported/preexisting objects are never removed by this helper.

Creation forms reject simultaneous submits before a render. Confirmed batch items
are not recreated on a deliberate retry; failed admin intake rows remain visible.
These are in-memory safeguards, not durable idempotency across reloads or unknown
commit outcomes. There is no automatic mutation retry or orphan-cleanup scheduler.

Admin/team analytics scopes reports and legacy rows through foreign-key joins,
avoiding capped deck discovery and large ID URLs. Latest-200 report and
latest-1,000 legacy samples expose returned/available counts and sampling flags.
Unexpected short windows fail explicitly. Reviewer details paginate up to 10,000
rows, with exact-count, overlap and truncation guards. Counts and sources remain
independent reads, not snapshot isolation. Score axes, mixed-scale aggregation and
scientific reviewer-scope policy were not normalized or redefined.

## Deployment order and evidence

1. Verify the existing application schema, RLS and grants. Relevant numbered
   prerequisites include 16, 18, 19, 22, 28–34, 36, 39, 40, 42 and 45. Also verify
   the existing manual ownership/comparison extensions. Do not blindly rerun
   manual historical scripts: numbered migrations alone are not a certified
   fresh-database bootstrap. Migration 51 supplies missing nullable
   `video_assets.audio_storage_path` / `audio_storage_bucket` columns itself;
   rerunning the unrelated transcript-analysis script is unnecessary. It reports
   all missing required columns and cohort-membership RLS tables before replacing functions or
   policies. A prerequisite failure rolls back its additive changes too. It does
   not require the paused migration 49.
2. Apply [migration 51](../../../../infra/supabase/migrations/51_atomic_workspace_commands.sql)
   to the intended Supabase project before deploying these callers. Run the
   **entire file, from `BEGIN;` through `COMMIT;`, with no partial text selected**.
   Reapplying the corrected file also repairs the legacy new-team settings
   trigger so it resolves `public.user_settings` inside fixed-search-path
   workspace transactions; without that repair, initial submission creation
   fails with PostgreSQL `42P01` even though the table exists.
   The reported `42601`, `LINE 1: v_type text := ...` is reproduced by executing
   that declaration alone; it belongs inside `create_workspace_material`'s
   `CREATE FUNCTION … DECLARE … BEGIN … END` block. The full script executes and
   can be reapplied in the local PostgreSQL fixture. Missing RPCs fail closed with
   503; there is no separate-write fallback. No tables, paid infrastructure or
   dependency pins were added by this correction. Migration 51 is not applied or
   independently verified on the live project here.
3. Supply `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` securely in
   this cloud environment and rerun `npm run verify:release`. Both are absent here;
   compilation/type checking pass but page-data collection is blocked. This does
   not establish a problem with the separately configured Vercel deployment.
4. Check deployed owner/non-owner/inactive/secondary-admin behavior, invoker
   grants, storage compensation and PostgREST relationship/schema-cache parity
   before live acceptance. Offline SQL fixtures are not deployed JWT/RLS proof.

The owner has rejected management-token access. Only the existing application
URL and anon key are authorized; do not request a management token or another
privileged credential. Those inputs do not grant arbitrary SQL execution or
private policy-catalog inspection. The owner subsequently confirmed migration
51 applied; that confirmation supersedes the historical rollout status above,
not the distinction between offline fixtures and deployed verification.

`npm run test:phase5` includes the new executed PostgreSQL rollback and route/upload
failure tests through `test:workspace-reliability`. In this workspace use
`PROFILE_SQL_TEST_MODULE=file:///tmp/trieval-profile-sql.4DZ5d8/node_modules/@electric-sql/pglite/dist/index.js`
for the existing isolated test installation; normal installations use the pinned
PGlite development dependency. Tests do not call real providers or live accounts.

The preceding workspace closeout passed **2,309 tests**, including **55 executed
workspace SQL tests** and **69 route/storage/directory recovery tests**. TypeScript, lint
(zero errors, the same nine existing warnings), source/structure and whitespace
checks pass. The source audit covers 490 TS/TSX modules, 44 pages and 79 API routes.
The build compiles and passes type checking but cannot complete page-data
collection without the public Supabase bindings; no release sign-off is claimed.

Against that closeout's already-dirty 664-file baseline, 621 were unchanged, 43 changed,
none deleted and seven added. Existing migrations, both lockfiles, agent pipelines
and auth/cache source hashes were unchanged. Evaluation/retry handler tails in both
creation wizards were byte-identical; the manual version-upload method was the only
changed behavior in the shared admin-results client. Those historical counts do
not attribute earlier workspace changes to the migration 51 correction.

Scope exclusions: the legacy `POST /api/decks` and `POST /api/user/evaluation-settings`
remain outside these commands (no active frontend callers found); there is no
global guarantee for every historical/direct SDK write. Agent/checkpointer/job,
AI report persistence and migration 49 work remain paused for the later LangGraph
task. Scientific metric policy and live release acceptance remain unresolved.

## Earlier settings/video correction evidence

The corrected `npm run test:phase5` passes **2,341 tests**, including **87 executed
workspace SQL tests** and **69 route/storage/directory recovery tests**. The SQL
fixture no longer pre-enables RLS on the four previously unprotected settings/video
tables: migration 51 must supply it. Tests exercise anonymous, inactive, unrelated,
member, assigned-reviewer, owner and secondary-admin access with an intentionally
overly permissive inherited policy, plus prerequisite rollback, repeat application
and the exact standalone `v_type` syntax error.

The installed TypeScript compiler, lint (zero errors; the same nine warnings),
source audit, structure validator and whitespace checks pass. The `pnpm` wrappers
attempted dependency auto-installation into an unavailable home-directory path;
the equivalent installed tools were used without reinstalling dependencies.
No new build or live database validation was performed for that SQL-only fix.

Against the correction's 637-file SQL/source/test/architecture baseline, only
migration 51, its executed SQL tests and this document changed; no files were
added or deleted. Migrations 49/50, application code and paused agent logic remain
unchanged by that correction.

## Core baseline repair evidence

The combined regression suite passes **2,370 tests**, including **116 executed
workspace SQL tests** and **69 route/storage/directory recovery tests**. The SQL
fixture starts with all nine historically unprotected core/settings/video tables
disabled, installs the real legacy manual core policies and an additional open
policy, then applies migration 51 twice. It reproduces and repairs the exact
disabled core-table state without changing existing rows. Cases cover private
profile isolation, safe display edits, denied role/identity escalation, real
migration 39 signup behavior, managed-container creation/provenance, foreign
team/cohort insertion and reparenting, running-version deletion, reviewer status
updates, denied forged assignments and server-role table writes. The migration
also explicitly requests PostgREST schema reload when its transaction commits.

Types, lint (zero errors; the same nine warnings), source/structure and whitespace
checks pass. The current 637-file baseline has exactly six changed files: migration
51, two membership/invitation APIs, their two test suites and this document; 631
are unchanged and none added/deleted. Dependency declarations/lockfiles, previous
migrations, Auth implementation and all AI-agent/checkpointer/prompt/report code
remain unchanged. There was no browser, provider request, deployment or live SQL
execution. These are historical offline results, not a live security sign-off.
Current status and the accepted URL/anon-only workflow are in the production
boundary closeout linked above.

# Trieval web application

## Purpose

The web application is the hosted, multi-user Trieval product. It manages startup
submissions, versioned pitch decks and videos, cohorts, evaluation profiles,
rubrics, simulated judges, AI evaluations, human review, comparisons, analytics,
and exports. Its source is under `apps/web`; shared database infrastructure is
under `infra/supabase` and OCR is under `services/ocr`.

This guide describes the recovered implementation as it exists in the monorepo.
Historical proposals are explicitly not treated as proof that a feature shipped.

## Technology and runtime boundary

- Next.js 15 App Router, React 19, TypeScript, and Tailwind CSS 4.
- Supabase PostgreSQL for relational state, authentication context, and row-level
  access control.
- Supabase Storage for uploaded deck material.
- Server-side integrations for OpenAI, DeepSeek, Gemini, Groq, and optional Opik
  tracing; only configured providers are usable.
- Modal-hosted DeepSeek OCR with native PDF text extraction as fallback.
- PDF, video, audio, Loom, YouTube transcript, and visual-analysis adapters.

Browser code must never receive service-role or provider credentials. Supabase
administrative access, model calls, document processing, and persistence of AI
results happen in server routes or server-only modules.

## Shared website foundation

The following describes implemented code, not approved visual direction. The
owner rejected the restructuring's design changes, including the global sidebar.
Read the [design preservation contract](../../design.md) before future UI work;
any visible change or restoration requires explicit owner approval.

The web app now has one root main landmark, actor-driven grouped navigation,
desktop rail/small-screen drawer, contextual mobile-footer policy and shared
page-frame/header/state primitives. Existing feature-shell exports delegate to
those primitives; web design tokens have a single CSS owner. Shared submission,
profile and selected comparison dialogs use an owned native-dialog lifecycle.
Role gates, URLs, server access and evaluation/persistence contracts are unchanged.

Start with the [current architecture index](../../apps/web/docs/architecture/README.md),
[feature contracts](../../apps/web/docs/architecture/feature-development-contracts.md)
and [styling system](../../apps/web/docs/architecture/styling-system.md).
The [latest closeout](../../apps/web/docs/architecture/production-boundary-closeout.md)
records the completed non-agent source work and actual rollout prerequisites.
The older [foundation map](../../apps/web/docs/architecture/layout-foundation.md)
and [44-route coverage](../../apps/web/docs/architecture/layout-route-coverage.md)
retain historical compatibility/responsibility detail. Browser accessibility
acceptance and production runtime verification remain unverified. Migration 52
is corrected but unapplied; 50/51 are owner-confirmed applied, not independently
verified here. Agent/LangGraph and migration 49 work remain paused.

## User and product model

The implementation contains four operating perspectives:

- Entrepreneur or normal user: creates submissions, uploads new versions, chooses
  evaluation settings, sees results, and works inside team contexts.
- Evaluator: accepts or receives human-review assignments, saves drafts, submits
  rubric evaluations, and sees only authorized material.
- Team or cohort administrator: manages members, invitations, rubric groups,
  submissions, reviewers, and cohort-level evaluation configuration.
- Super administrator: manages global users, roles, judges, platform evaluation
  settings, quality labs, assignments, comparisons, and analytics.

Users may have more than one role or team context. Authorization is not a UI-only
concern: route handlers and database row-level policies must enforce the same
scope.

## Main product areas

### User workspace

The `/user` area contains the dashboard, submission creation, personal and team
submissions, version detail, team workspaces, human review, evaluation profiles,
the profile-assistant playground, and settings. A submission can have versions
and branches so a revised pitch is not silently substituted for its predecessor.

Important route families include:

- `/user/submissions` and `/user/submissions/[id]`;
- `/user/team-submissions` and versioned team-submission detail;
- `/user/teams/[id]` with analysis, members, settings, and submissions;
- `/user/evaluation-profiles`;
- `/user/reviews` and `/user/human-review`.

The two team-submission detail routes now share an owned client/controller and
presentation workspace, while their existing route gates and team context remain
separate. Report DTOs now belong to `lib/evaluation/reports`; version/branch DTOs
stay under `lib/workspace/submissions`, with compatible older type exports. See the
[implemented submission-detail boundaries](../../apps/web/docs/architecture/submission-detail-responsibilities.md)
for ownership, preserved differences, offline tests and remaining work. This is
one restructuring slice, not a completed website-wide redesign.

### Administrative workspace

The `/admin` area includes submissions, teams, users, judges, human assignments,
shortlisting, analytics, comparison groups, evaluation settings, quality labs,
and direct-PDF labs. They use a mix of server APIs and browser Supabase queries;
route gates are presentation boundaries, while server checks and database
policies remain responsible for data authorization.

Current/legacy report compatibility mapping, evidence parsing, summary folds and
display derivation now have an evaluation-domain owner shared by the migrated
consumers. Existing source selection, scores, filters and wire contracts remain.
See the [report-read responsibility map](../../apps/web/docs/architecture/report-read-responsibilities.md)
for preserved differences, verified parity and unresolved historical-data risks.

Admin results now separates its super-admin route gate, controller, SDK/HTTP
transport, historical report assembly, admin CSV and feature-owned views. The
comparison summary also separates query contracts from ranking/aggregation,
while retaining its compatibility entry. See the
[admin-results and summary responsibility map](../../apps/web/docs/architecture/admin-results-responsibilities.md)
for preserved selectors, partial-load behavior, offline verification and provider/
retry gaps. Neither extraction changes the job handlers or certifies readiness.

### Cohorts and teams

Cohorts are the access and configuration boundary for program work. Membership,
invitations, rubric groups, AI evaluators, settings, and submissions can be scoped
to a cohort. Rubric groups can be versioned and activated, preserving the rubric
used for an earlier result.

Team settings now separate the public panel adapter, owned form sections, local
rubric editing, configuration transport and explicit save commands. Existing
routes still expose only profile and submission rules, with unchanged management
gates. See the [team-settings responsibility map](../../apps/web/docs/architecture/team-settings-responsibilities.md)
for null/inheritance contracts, partial-write risks and offline verification.

Team discovery, overview, submissions, analytics, people, setup framing and admin
creation now adopt common page patterns. Team reads have explicit failure/retry
and independent partial-result states, with a team-ID-keyed cache; personal
creation uses the shared native dialog. See the
[team-workspace pattern and read-ownership map](../../apps/web/docs/architecture/team-workspace-patterns.md)
for the exact seven-page scope, preserved mutations, offline tests and limits.
The report/detail interior, legacy settings controls and directory/auth races
are not included in that completion claim.

The subsequent [report/detail reading-pattern slice](../../apps/web/docs/architecture/report-detail-patterns.md)
adopts shared frames, headings, selection/reading patterns, comparison disclosure
and source/profile/version overlays across personal, standalone-team,
team-scoped and admin result detail routes. The diagnostic Gemini lab inherits
the shared reader only. Route grants, score interpretation, version/evaluation
commands and distinct exports remain unchanged.

The subsequent [review/comparison-pattern slice](../../apps/web/docs/architecture/review-workflow-patterns.md)
adopts the review queue, manual evaluation, human assignment/request management
and comparison-group detail interiors. Shared headings, labeled review controls,
native assignment/result/PDF dialogs, chart-data disclosures and explicit read
states retain their distinct access, scoring, draft/final and approval contracts.
Creation/setup forms, remaining read/write reliability and browser acceptance
remain unfinished; no live services or browser were used.

The subsequent [creation/setup-pattern slice](../../apps/web/docs/architecture/creation-workflow-patterns.md)
adopts personal/admin creation, PDF/image and video intake, the current material
shelf and comparison-group creation. One wizard heading/section system, labeled
fields, named source/reviewer selection, shared progress, wrapping actions and
native creation/preview dialogs preserve separate upload, profile/team, self-review,
SDK/version and comparison command owners. Its remaining version-dialog work is
recorded in the subsequent slice below. Write idempotency/partial persistence,
media races and browser acceptance remain unfinished; no browser or live service
was used for this slice.

The subsequent [existing-version/re-evaluation slice](../../apps/web/docs/architecture/version-workflow-patterns.md)
adopts shared labeled version dialogs and personal/team setup/progress across
personal, standalone-team, team-scoped and admin results. Admin re-evaluation
retains its distinct profile selection. Reviewer reads expose loading, valid
empty, unavailable and read-only retry, ignoring obsolete responses. Different
upload paths, requested modes, command bodies, custom-reviewer preference,
fresh-judge carry-over/reset, permissions and busy-dismissal rules remain with
their existing owners. Persistence/job races, other interiors and browser/live
acceptance remain outside this completion claim.

The subsequent [settings-form slice](../../apps/web/docs/architecture/settings-form-patterns.md)
separates account/system form screens from their existing command owners and
adopts shared team workflow fields in both personal and admin setup. Common
sections, labeled controls, generic UI choice cards, named metric actions and
instance-local prompt insertion preserve distinct account SDK, system-default,
profile-clearing and workflow/date contracts. Membership/configuration failures
have read-only recovery rather than misleading empty/editable fallback states;
optional system group retry retains unsaved metrics and obsolete reads are ignored.
Dormant team rubric/instruction interiors, other administration forms, persistence
races and browser/live acceptance remain outside this completion claim.

The subsequent [administration-form slice](../../apps/web/docs/architecture/admin-form-patterns.md)
separates reviewer assignment and platform user-directory screens from their SDK/
HTTP command owners and extracts the admin team's metadata form. Shared sections,
stats, reviewer cards, labeled role/table controls and pane-sized fields retain
the existing role gates, writable roles, panel counts and command payloads.
Required-read recovery blocks partially loaded assignment/team forms; failed
reviewer-conflict lookup no longer permits unverified assignment. Independent
lead-directory retry keeps metadata drafts and the current lead. Judge authoring,
human-review queues, team people/list interiors, write atomicity/concurrency and
browser/live acceptance remain outside this completion claim.

The subsequent [reviewer-administration slice](../../apps/web/docs/architecture/reviewer-admin-patterns.md)
separates judge-library/editor and admin human-review queue views from their
command owners. A shared native assignment form/status serves admin and personal
management without merging assignment/approval commands. Stable judge reads no
longer refetch on selection or overwrite open drafts; independent deck/evaluator
recovery preserves search/form edits, and deck-keyed assignment reads prevent
stale rows/counts. Admin feedback distinguishes an approval request from an
immediate assignment. Existing API authorization and payloads are retained;
snapshot-write races, server atomicity, team membership/list interiors and
browser/live acceptance remain separate production boundaries.

The subsequent [admin team-management slice](../../apps/web/docs/architecture/team-management-patterns.md)
separates the team-directory and embedded membership views from their read/write
owners. Shared labeled search/status/role controls, semantic table/list patterns
and independent roster/candidate recovery distinguish unavailable data from empty
results. Status/team-keyed reads ignore obsolete results, while original archive,
add/remove, eligibility and search contracts remain. Archive confirmation now
describes a status change without promising server-enforced read-only access;
missing lead names are not shown as unassigned when a lead ID exists. Personal
email invitations and all inspected APIs are unchanged. Archive policy, server
partial-count signaling, mutation feedback/concurrency and live/browser acceptance
remain separate production boundaries.

The subsequent [submission-directory slice](../../apps/web/docs/architecture/submission-directory-patterns.md)
separates admin submission/shortlist views, display contracts and read projections
from route-owned access, filtering, pagination and exports. Common labeled pane-
sized controls, wrapping submission cards, semantic shortlist table and keyed
read recovery distinguish failed reads from empty/current output. Original deck-
first grouping/filtering, automatic quota/track refresh, ranking and CSV commands
remain; shared cards/sections also reach personal list/dashboard presentation
without changing those controllers. The page/API shortlist role mismatch,
silent score-source failures, legacy-only shortlist, large-directory completeness,
CSV formula safety and browser/live acceptance remain separate production work.

The subsequent [personal-directory slice](../../apps/web/docs/architecture/personal-directory-patterns.md)
separates own grouped submissions from accessible individual deck/version views
without merging their API scope, statistics or report targets. A shared actor-
keyed read lifecycle masks obsolete data and recovers explicitly; malformed or
failed reads no longer look empty. Retry bypasses the existing response cache,
while initial/global cache behavior is retained. Associated filters, wrapping
version facts and honest accessible scope/count labels replace the legacy team
list. The original personal login redirect remains; the accessible route offers
an explicit anonymous sign-in prompt without a new redirect or server role grant.
Server pagination/completeness, score-source failure signaling, auth/cache races,
dashboard interiors and browser/live acceptance remain separate production work.

The subsequent [dashboard-workspace slice](../../apps/web/docs/architecture/dashboard-workspace-patterns.md)
separates `/user` composition, projections, source adapters, read lifecycle and
presentation. Six sources settle/recover independently; failed reads no longer
look empty or delay unrelated sections. Actor/admin-tier activation masks obsolete
data and remounts Scout presentation; additive availability context supplements
the unchanged assistant contracts. Shared pane-sized cards/sections and explicit
count states retain destinations, statistics, analytics gate and source scope.
Backend silent count/score failures, limited review/large-list completeness,
auth/cache races, assistant overlay UX and browser/live acceptance remain separate
production work.

The subsequent [platform-analytics slice](../../apps/web/docs/architecture/platform-analytics-patterns.md)
separates `/admin/analytics` into SDK reads, projections, actor/selection lifecycle
and feature-owned views. Required query failures now produce unavailable data,
not zero/empty charts; active-team options recover independently. Common metric,
panel and filter patterns plus native chart-data tables retain original
calculations, limits and SuperAdmin access. Scope notes disclose all-time headline
counts, reviewer/judge metrics that ignore the team filter and unnormalized score
axes. Report queries still assume a cohort column absent from the inspected
repository schema; live schema, pagination/completeness, metric correction and
browser acceptance remain separate work. Research inherits shared adapter styling,
but its catalog/detail ownership was subsequent work at that historical handoff.

The [Phase 3 closeout](../../apps/web/docs/architecture/phase-3-closeout.md)
finishes all four remaining structural groups in one pass: research catalog/detail,
assistant playground/native overlays, labs/dormant team-settings interiors, and
whole-application consistency. Research now separates authenticated reads,
activation/recovery, artifact commands and provenance presentation. Playground
separates scoped reads from local-only approved-patch state; Scout and Drive use
shared native dialogs, while the workbench remains mounted behind its drawer.
Diagnostic routes retain their provider/access/score contracts through separate
model, command and view owners. Shared controls, tokens and pane patterns cover
the current 44-route source inventory, with specialist public/editor/media
compositions explicitly retained. The closeout records reproducible offline
verification and a separate production blocker register. Phase 3 has no remaining
subdivision on that checklist; production/competition readiness, live backend/AI
acceptance and browser/accessibility verification are not claimed.

### Evaluation profiles and assistant

Evaluation profiles package the scoring dimensions, rubric behavior, judge group,
and execution settings used by an evaluation. The profile assistant can propose
changes, but approval and persistence are separate operations. Assistant drafts,
approvals, and messages have their own database tables and guardrail tests.

The profile workbench now separates its route gate, domain draft/save/Scout
adapters, authenticated client/controller, and owned form sections. The assistant
playground shares conversion and patch logic while retaining its distinct draft
fallback behavior. See the [profile-editor responsibility map](../../apps/web/docs/architecture/profile-editor-responsibilities.md)
for preserved contracts, offline verification and remaining restructuring work.

### Comparison groups

Comparison list/create and detail routes now separate their role gates, workflow
controllers, HTTP/storage client, PDF queue/read adapters, CSV serialization and
feature-owned views. Group creation and adding PDFs share one persistence
sequence, retaining different eligibility and partial-success rules. The server
run/job handler is unchanged. Summary, historical drawer and detailed CSV still
have different source policies; detailed CSV is currently legacy-only. See the
[comparison responsibility map](../../apps/web/docs/architecture/comparison-workflow-responsibilities.md)
for exact contracts, offline parity and unresolved persistence/export risks.
Its summary query/fold ownership is now documented in the
[admin-results and summary slice](../../apps/web/docs/architecture/admin-results-responsibilities.md);
ranking and ignored-read-error behavior are unchanged.

## Evaluation lifecycle

The principal flow is:

1. A user or administrator uploads a PDF or video submission.
2. The server validates the request, stores the source, and records submission and
   version metadata.
3. PDF text is extracted natively or sent to the configured OCR service. Video
   inputs may be transcribed and visually analyzed through their adapters.
4. The selected evaluation profile and rubric snapshot are resolved.
5. Judge-selection logic creates the intended panel while respecting comparison
   and conflict rules.
6. The evaluation job packages deck evidence, calibrated reviewer instructions,
   prompt-security constraints, and model configuration.
7. Provider output is parsed and validated before persistence. Job state and
   progress remain visible and failed jobs can be retried.
8. Results are aggregated into rubric scores, evidence, feedback, reports,
   comparisons, analytics, and exports.

There are both the legacy evaluation generator and the newer evaluation-agent
modules. The latter separates evidence reading, judge selection, reviewer model,
prompt construction, calibration, persistence, progress, and aggregation. Any
future consolidation must preserve old result provenance.

## Human review lifecycle

Human review is a separate evidence stream from AI scoring. Administrators can
create assignments or users can request them; evaluators can save drafts and
submit rubric-level results. Human output should not be overwritten by model
results or silently used as a calibration target without an explicit study
design.

## API surface

The app currently contains 79 route-handler files. Major API families are:

- `api/decks`, `api/ocr`, and media routes for intake and parsing;
- `api/evaluations` and version evaluation routes for generation, retry, and
  report retrieval;
- `api/cohorts`, `api/teams`, `api/rubric-groups`, and invitations for workspace
  management;
- `api/user/*` for user-scoped submissions, versions, branches, profiles,
  reviewers, assignments, team contexts, and Drive imports;
- `api/admin/*` for platform operations;
- `api/comparison-groups` and exports;
- `api/dev/*` for calibrated evaluation, architecture, and direct-PDF labs.

Development and lab routes are not automatically production-safe. Deployment
must explicitly restrict or disable them.

## Database and storage

Ordered SQL migrations are in `infra/supabase/migrations`. The history begins
with teams, decks, judges, assignments, evaluations, and seed judges, then adds
detailed scoring, model tracking, visual/video support, comparison modes, dynamic
rubrics, OCR state, agents, roles, cohorts, human-review drafts, submissions and
branches, evaluation depth, evaluation profiles, judge groups, and profile
assistant tables.

Apply migrations in filename order to a new Supabase project. Do not infer the
current production schema from the first six migrations alone. Migration 25 is a
retained empty historical placeholder and must not be repurposed.

The conventional storage bucket is `pitch-decks`. Storage visibility and row-level
policies must match application authorization; a public test bucket is not an
acceptable production default for participant decks.

## Configuration

Copy `apps/web/.env.example` to `apps/web/.env.local`. Core variables are:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=

OPENAI_API_KEY=
DEEPSEEK_API_KEY=
GEMINI_API_KEY=
GROQ_API_KEY=

OPIK_API_KEY=
OPIK_WORKSPACE=
WORKSPACE_ASSISTANT_GROQ_MODEL=openai/gpt-oss-120b

MODAL_OCR_ENDPOINT=
MODAL_OCR_SECRET=
OCR_PROVIDER=modal-deepseek-ocr
OCR_MAX_PAGES=40
```

Only browser-safe Supabase values use `NEXT_PUBLIC_`. Never commit `.env.local`.

## Local development and validation

From the repository root:

```bash
pnpm install -r
pnpm --dir apps/web dev
pnpm check:web
pnpm lint:web
pnpm build:web
```

The development preflight repairs/materializes the expected runtime dependency
layout before Next.js starts. Use application scripts instead of bypassing them.

## Research relationship

The web app contains product execution code; canonical experiments live under
`research/studies`. Root commands and web package scripts intentionally call
those pipelines. A completed experiment does not become a production default
until its scope, limitations, and validity are reviewed. The canonical history is
`research/EXPERIMENT_REGISTER.md`.

## Detailed references

- `apps/web/docs/CURRENT_SYSTEM_TECHNICAL_DOCUMENTATION.md` — system diagrams,
  access control, API notes, video flow, and implementation boundaries.
- `apps/web/docs/PRODUCT_FLOW_PLAN.md` — roles, cohorts, journeys, and feature
  matrix.
- `apps/web/docs/EVALUATION_PROFILE_AGENT_BOT_PLAN.md` — profile/assistant design.
- `apps/web/docs/CALIBRATED_EVALUATION_PIPELINE.md` — calibrated review pipeline.
- `apps/web/docs/EVALUATION_LAB.md` — controlled evaluation lab.
- `apps/web/docs/TRIEVAL_GEMINI_EXPERIMENT_RUNBOOK.md` — experiment operations.
- `apps/web/README.md` — application-specific installation details.

## Known boundaries

- Historical documents mix implemented, planned, and superseded behavior; check
  routes, migrations, and tests before claiming a feature is active.
- Provider model names in configuration do not prove provider-attested execution.
- OCR and multimodal review have different failure modes and must retain source
  and extraction provenance.
- Consequential ranking requires human-anchored calibration and reliability
  evidence beyond successful model calls.

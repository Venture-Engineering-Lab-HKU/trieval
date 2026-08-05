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

### Administrative workspace

The `/admin` area includes submissions, teams, users, judges, human assignments,
shortlisting, analytics, comparison groups, evaluation settings, quality labs,
and direct-PDF labs. These screens are backed by server APIs rather than direct
unrestricted browser database access.

### Cohorts and teams

Cohorts are the access and configuration boundary for program work. Membership,
invitations, rubric groups, AI evaluators, settings, and submissions can be scoped
to a cohort. Rubric groups can be versioned and activated, preserving the rubric
used for an earlier result.

### Evaluation profiles and assistant

Evaluation profiles package the scoring dimensions, rubric behavior, judge group,
and execution settings used by an evaluation. The profile assistant can propose
changes, but approval and persistence are separate operations. Assistant drafts,
approvals, and messages have their own database tables and guardrail tests.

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

The app currently contains 75 route-handler files. Major API families are:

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

# Hosted Provider Control Plane: Complete Implementation Plan

## Status

The first implementation slice is now in the repository and the additive
control-plane migration is live on the `vc-deck` Supabase project. It includes
the shared provider contracts, Linux worker foundation, Codex app-server
device-code login, provider verification, durable provider queue, atomic quota
admission, usage attribution, admin provider control, per-user limits, usage
views, kill switch, worker health, and audit events.

The remaining delivery work is intentionally isolated: route the existing
evaluation runner through the durable provider queue, add production adapters
for Claude Code, Gemini CLI, and Antigravity, and complete end-to-end provider
job/result persistence for full evaluations. Until those phases are completed,
the current legacy evaluation routes remain unchanged and the dashboard's
provider test job is the supported worker smoke test.

## 1. Outcome

Users sign in to the hosted Trieval website with Supabase Auth, submit and
evaluate materials in the browser, and see progress and results. A dedicated
Linux worker runs the provider tools under controlled service accounts. An
administrator can connect providers, monitor workers, set per-user limits,
inspect usage, pause execution, cancel jobs, and re-authenticate providers from
the admin dashboard.

The provider account remains server-side. A user never receives a Codex,
Claude, Gemini, or Antigravity credential and never needs to install Codex,
Claude Code, Gemini CLI, or Antigravity.

The initial shared-account model is:

| Layer | Identity |
| --- | --- |
| Website login | Individual Supabase user |
| Application authorization | Trieval roles, teams, cohorts, and RLS |
| Provider execution | One or more administrator-managed server provider accounts |
| Metering | Per Supabase user, job, provider, model, and billing period |
| Provider quota | Shared global quota for the connected provider account |

Per-user limits are enforced by Trieval. They do not create separate provider
quotas when multiple users share one provider account.

## 2. Repository baseline and required architectural change

The repository already contains useful building blocks:

- `apps/web` is a Next.js 15 App Router application with Supabase Auth,
  Supabase Storage, server API routes, evaluation jobs, progress events, and
  admin pages.
- `apps/web/src/lib/evaluation-agent` contains the current evaluation pipeline,
  persistence, progress, result validation, and report aggregation logic.
- `apps/desktop/src-tauri/src/codex.rs` uses the official Codex app-server,
  ChatGPT-managed login, isolated workspaces, no approvals, read-only sandboxing,
  and streamed token usage.
- `apps/desktop/src-tauri/src/claude.rs` runs Claude Code headlessly with JSON
  output and persists usage/model metadata.
- `apps/desktop/src-tauri/src/gemini.rs` runs Antigravity CLI headlessly with
  JSON output, isolated workspaces, and provider statistics.
- Existing web evaluation routes currently execute work inline or detach work
  from a request using a background promise. A Next.js restart can lose that
  work, and a web request is not a durable worker.

The central change is to move provider execution out of the web request
process:

```text
Browser
  -> Next.js API route
  -> Supabase Auth/RLS + atomic quota reservation
  -> durable provider/evaluation job
  -> Linux provider worker
  -> provider adapter
  -> result, usage event, and progress written to Supabase
  -> browser polling or Realtime subscription
```

The web application remains the control plane and user interface. The worker
becomes the execution plane.

## 3. Decisions to make before implementation

These decisions should be recorded in a short architecture decision record
before code is written:

1. **Deployment topology:** self-host the Next.js web process and worker on the
   Linux server, while continuing to use the existing hosted Supabase project.
2. **Queue:** use Supabase PostgreSQL as the durable source of truth and queue
   for the first release. Add Redis or another queue only if measured workload
   requires it.
3. **Codex authentication:** use the official Codex app-server with the
   administrator-managed ChatGPT login selected in the previous discussion;
   do not replace it with a regular API key for the primary path.
4. **Worker runtime:** implement a standalone `services/agent-worker` service.
   It should use provider-neutral TypeScript contracts shared with the web
   application and provider-specific adapters for Codex, Claude Code, Gemini
   CLI, and Antigravity CLI.
5. **Provider enablement:** Codex is the first production provider. Claude is
   the second. Gemini CLI is enabled after headless Linux authentication is
   verified. Antigravity is feature-gated until its Linux authentication and
   unattended execution are confirmed.
6. **Usage policy:** count provider-reported tokens when available; also record
   request count, duration, model, status, and raw provider usage in a restricted
   audit record. Do not pretend that token counts are available if a provider
   only reports coarse statistics.

## 4. Target repository structure

Add the following areas without coupling packages to application internals:

```text
services/
  agent-worker/
    src/
      main.ts
      config.ts
      queue/
      providers/
        provider.ts
        codex.ts
        claude-code.ts
        gemini-cli.ts
        antigravity.ts
      execution/
      usage/
      security/
      health/
    package.json
    README.md
    systemd/trieval-agent-worker.service

packages/
  provider-contracts/
    src/
      jobs.ts
      usage.ts
      provider-status.ts
      json-schemas.ts

apps/web/src/lib/provider-control-plane/
  authorization.ts
  connections.ts
  jobs.ts
  limits.ts
  usage.ts
  worker-health.ts

apps/web/src/app/admin/providers/
  page.tsx
  [provider]/page.tsx
  jobs/page.tsx
  usage/page.tsx
  limits/page.tsx

infra/supabase/migrations/
  <next-number>_provider_control_plane.sql
  <next-number>_provider_control_plane_rls.sql
  <next-number>_provider_control_plane_functions.sql
```

The existing desktop adapters remain the behavior reference for prompt
construction, workspace isolation, output parsing, and result validation. They
should not be made a runtime dependency of the Linux worker during the first
release. Shared provider behavior should be extracted only after the worker
path is stable.

## 5. Provider-neutral backend contracts

Create a versioned contract package for the web app, worker, and future desktop
integration.

### Provider adapter interface

Each adapter should implement:

```ts
type ProviderAdapter = {
  provider: 'codex' | 'claude_code' | 'gemini_cli' | 'antigravity'
  capabilities(): Promise<ProviderCapabilities>
  verifyConnection(input: VerifyConnectionInput): Promise<ProviderStatus>
  beginAuthentication(input: BeginAuthenticationInput): Promise<LoginSession>
  pollAuthentication(input: PollAuthenticationInput): Promise<LoginSession>
  execute(input: ProviderExecutionInput): Promise<ProviderExecutionResult>
  cancel(input: CancelExecutionInput): Promise<void>
}
```

The adapter must return normalized data:

- provider and resolved model;
- provider account label and authentication category, never a secret;
- normalized result payload;
- input, output, cached, reasoning, and total token counts when reported;
- duration and exit status;
- provider request/session/thread identifiers where safe;
- structured error category and redacted message;
- raw provider metadata in a restricted server-side field.

### Job contract

Every execution must carry:

- Supabase user ID;
- originating `evaluation_job_id`, if applicable;
- provider and model policy;
- immutable prompt/rubric/profile snapshot references;
- input material references, never untrusted arbitrary filesystem paths;
- timeout, output-size, and concurrency policy;
- an idempotency key;
- a cancellation token or cancellation state;
- a usage attribution policy.

The worker must reject jobs with missing ownership, unsupported provider/model,
expired reservation, invalid material references, or an already-used
idempotency key.

## 6. Supabase data model

Add a migration after verifying the actual deployed schema. The repository's
manual schema contains `evaluation_jobs`, but the creation of that table is not
obvious from the ordered migrations, so the implementation must first compare
the production schema and migration history. Do not assume the manual schema
alone is the deployment source of truth.

### `provider_connections`

One row per configured provider account or logical connection.

Suggested fields:

- `connection_id UUID PRIMARY KEY`;
- `provider TEXT` with a check constraint;
- `display_name TEXT`;
- `auth_mode TEXT` such as `codex_chatgpt`, `claude_oauth`,
  `claude_api_credential`, `gemini_vertex_adc`, `gemini_api_key`, or
  `antigravity_cli_config`;
- `status TEXT`: `disconnected`, `authenticating`, `ready`, `degraded`,
  `paused`, `error`;
- `account_label TEXT` and `plan_label TEXT`, both non-secret;
- `default_model TEXT`;
- `allowed_models JSONB`;
- `credential_ref TEXT`, a pointer to a local secret/configuration name, never
  the credential itself;
- `last_verified_at`, `last_error_code`, `last_error_message`;
- `enabled BOOLEAN`;
- timestamps.

### `provider_login_sessions`

Tracks an admin-initiated authentication attempt without storing credentials.

- `login_session_id UUID`;
- `connection_id UUID`;
- `provider TEXT`;
- `status TEXT`: `pending`, `awaiting_user`, `completed`, `failed`, `expired`,
  `cancelled`;
- `display_url TEXT` only when safe to show;
- `display_code TEXT` only when the provider explicitly supplies a short-lived
  device code;
- `expires_at`;
- `created_by_user_id`;
- `provider_metadata JSONB` restricted to non-secret state;
- timestamps.

Never store OAuth access tokens, refresh tokens, API keys, service-account
private keys, or full CLI credential files in this table.

### `provider_workers`

One row per worker process/host.

- `worker_id UUID`;
- `worker_name TEXT`;
- `hostname TEXT`;
- `version TEXT`;
- `status TEXT`: `starting`, `healthy`, `draining`, `unhealthy`, `offline`;
- `supported_providers JSONB`;
- `last_heartbeat_at`;
- `active_job_count`;
- `last_error_code`;
- timestamps.

This is an operational table and should not be exposed to ordinary users.

### `provider_jobs`

Represents each provider call. One evaluation may create multiple provider
runs.

- `provider_job_id UUID`;
- `evaluation_job_id UUID NULL`;
- `requested_by_user_id UUID`;
- `provider_connection_id UUID`;
- `provider TEXT`;
- `model_requested TEXT` and `model_resolved TEXT`;
- `status TEXT`: `queued`, `leased`, `running`, `succeeded`, `failed`,
  `cancel_requested`, `cancelled`, `expired`;
- `priority INTEGER`;
- `attempt_count`, `max_attempts`;
- `idempotency_key TEXT UNIQUE`;
- `lease_owner`, `lease_expires_at`;
- `started_at`, `completed_at`, `last_heartbeat_at`;
- `error_code`, `redacted_error_message`;
- `input_reference JSONB` containing safe IDs/paths only;
- `metadata JSONB` containing non-secret execution metadata;
- timestamps.

Do not put full prompts or source documents in queue rows. Keep existing
evaluation snapshots in `evaluation_jobs` and pass references to the worker.

### `provider_usage_events`

Append-only usage records, written once per provider job.

- `usage_event_id UUID`;
- `provider_job_id UUID UNIQUE`;
- `evaluation_job_id UUID NULL`;
- `user_id UUID`;
- `provider TEXT`;
- `model TEXT`;
- `input_tokens BIGINT NULL`;
- `output_tokens BIGINT NULL`;
- `cached_input_tokens BIGINT NULL`;
- `reasoning_tokens BIGINT NULL`;
- `total_tokens BIGINT NULL`;
- `request_units NUMERIC NOT NULL DEFAULT 1`;
- `duration_ms BIGINT`;
- `usage_confidence TEXT`: `provider_reported`, `estimated`, `unavailable`;
- `raw_usage JSONB` restricted to admin/service roles;
- `observed_at` and `created_at`.

The unique provider-job constraint makes usage recording idempotent.

### `user_provider_limits`

One row per user/provider override, plus optional default rows.

- `user_id UUID`;
- `provider TEXT`;
- `enabled BOOLEAN`;
- `daily_token_limit BIGINT NULL`;
- `monthly_token_limit BIGINT NULL`;
- `daily_request_limit INTEGER NULL`;
- `monthly_request_limit INTEGER NULL`;
- `max_concurrent_jobs INTEGER NOT NULL DEFAULT 1`;
- `max_job_duration_seconds INTEGER`;
- `max_evaluation_depth TEXT`;
- `updated_by_user_id UUID`;
- timestamps;
- unique `(user_id, provider)`.

Add a separate global policy table if limits need to be configured for users
without an override.

### `usage_period_counters`

Maintain transactionally updated daily/monthly counters for admission checks.
Do not calculate quota from a large event table during every request.

- `user_id`, `provider`, `period_type`, `period_start` as a unique key;
- `reserved_tokens`, `consumed_tokens`;
- `reserved_requests`, `consumed_requests`;
- `active_jobs`;
- timestamps.

Reservations are released or reconciled when a job fails before provider
execution. Actual provider usage is recorded after execution.

### `provider_audit_events`

Append-only administrator and worker actions:

- connection created/disabled;
- authentication started/completed/failed;
- limit changed;
- job cancelled/retried;
- global kill switch changed;
- provider configuration changed.

Do not log secrets, prompts, uploaded source text, raw provider output, or full
CLI stderr.

## 7. RLS and privileged access model

Enable RLS on every exposed table. Use explicit policies based on the current
role model (`super_admin`, `admin`, `team_admin`, evaluator, and user). Do not
use editable `user_metadata` for authorization.

Recommended access:

- Ordinary users can select their own `provider_jobs` and redacted usage
  summaries.
- Ordinary users can never select `provider_connections`, login sessions,
  worker heartbeats, raw usage, or audit records.
- `super_admin` can manage all provider connections, limits, workers, jobs, and
  audit records.
- `admin` or `team_admin` can view and operate only the jobs/users allowed by
  the existing product scope, unless explicitly elevated for provider control.
- Workers use a separate service credential and do not impersonate browser
  users.

For atomic queue operations, use narrowly scoped internal functions such as:

- `private.reserve_provider_quota(...)`;
- `private.claim_provider_job(...)`;
- `private.heartbeat_provider_job(...)`;
- `private.complete_provider_job(...)`;
- `private.record_provider_usage(...)`;
- `private.request_provider_job_cancel(...)`.

If these functions require `SECURITY DEFINER`, keep them in a non-exposed
schema, set a fixed `search_path`, validate all arguments, grant execute only to
the required service role, and never use `SECURITY DEFINER` merely to bypass an
RLS design problem. Run Supabase security advisors after the migration.

## 8. Backend services and execution flow

### 8.1 Web/API responsibilities

The Next.js server should:

1. Verify the Supabase bearer token with the existing server-auth helpers.
2. Check the user's active role and resource access.
3. Validate input and resolve the allowed provider/model policy.
4. Call the quota reservation function in the same transaction that creates the
   job.
5. Return `202 Accepted` with the job ID and current quota state.
6. Read job status and redacted events for the browser.

The web server must not launch provider CLIs, own provider login sessions, or
hold provider credentials.

### 8.2 Worker responsibilities

The worker should:

1. Register itself and heartbeat on startup.
2. Poll/claim jobs with a short lease and `FOR UPDATE SKIP LOCKED` semantics.
3. Revalidate provider availability, kill-switch state, and job ownership.
4. Create a unique temporary workspace under a worker-owned directory.
5. Materialize only approved source references into that workspace.
6. Run the provider adapter with explicit timeout, output limits, and process
   cancellation handling.
7. Stream redacted progress events and heartbeats.
8. Parse and validate structured output against the existing evaluation
   contracts.
9. Write the normalized result and provider usage event exactly once.
10. Mark the job terminal, release/reconcile quota reservations, and remove the
    workspace.

The worker must recover leases after a crash. A reaper should mark jobs with an
expired lease as retryable or failed according to the attempt policy.

### 8.3 Evaluation pipeline migration

Refactor the existing evaluation flow as follows:

- Change `apps/web/src/app/api/evaluations/generate/route.ts` to create and
  enqueue a job, then return `202`.
- Change user evaluation and retry routes to use the same admission and queue
  path.
- Move the long-running portion of `runEvaluationJob` into a worker-callable
  module. Preserve existing evidence, report, rubric, and progress persistence.
- Make the provider call an explicit child `provider_job` so one evaluation can
  attribute usage for deck reading, reviewer calls, video analysis, and other
  provider work separately.
- Remove detached `runEvaluationJob(...).catch(...)` execution from request
  handlers after the worker path is active.
- Keep a controlled local synchronous mode only for tests and development.

The migration must preserve existing `evaluation_jobs`,
`evaluation_job_events`, `evaluation_evidence`, `evaluation_reports`, and
`reviewer_evaluations` provenance.

## 9. Provider implementation plans

### 9.1 Codex: first production provider

Use the official Codex app-server/SDK path with the server's ChatGPT-managed
account. Do not expose or substitute a normal OpenAI API key for this path.

Worker implementation:

- Run the Codex app-server as a child process under the worker's dedicated
  provider environment.
- Use the same account inspection, thread creation, no-approval policy,
  read-only sandbox, structured output schema, and token usage event behavior
  already implemented in `apps/desktop/src-tauri/src/codex.rs`.
- Store the Codex auth file in a dedicated worker-owned directory, not in the
  repository or Supabase. Restrict it to mode `0600` and back it up only through
  an encrypted server backup process.
- Record account type, plan label, available model, and rate-limit status as
  non-secret connection state.
- Capture streamed token-usage updates and reconcile them with the final result.
- Do not allow arbitrary user-supplied model names; use an allowlist configured
  by the administrator.

Admin login flow:

1. Admin clicks **Connect Codex**.
2. The API asks the worker to start the supported ChatGPT login flow.
3. The worker returns a short-lived URL/device-code state when the app-server
   supplies one.
4. The dashboard displays the official login URL/code and an expiration timer.
5. The admin completes authentication on the official provider page.
6. The worker receives/polls completion, stores local credentials, verifies the
   account, and updates `provider_connections`.
7. The dashboard displays ready/degraded/error state without displaying tokens.

If the installed app-server exposes a different login method on Linux, the
adapter must use that documented method and show a manual SSH/browser
provisioning instruction instead of inventing a login protocol.

### 9.2 Claude Code: second provider

Use Claude Code's headless CLI execution with JSON output. The current desktop
adapter is a strong reference for command flags, permission mode, MCP
restriction, output parsing, and usage metadata.

Supported server credential modes, in priority order:

1. Organization-managed credential/authentication approved for unattended use.
2. `CLAUDE_CODE_OAUTH_TOKEN` created through the documented setup-token flow,
   stored as a local server secret.
3. An organization API/cloud credential only if the product owner explicitly
   chooses usage-based billing rather than the shared subscription path.

Worker requirements:

- Set a dedicated `CLAUDE_CONFIG_DIR` for the worker.
- Keep credentials outside the repository and outside Supabase.
- Invoke Claude Code with non-interactive JSON output, strict MCP configuration,
  no arbitrary tools, plan/read-only permissions, and explicit model allowlists.
- Parse `usage` and `modelUsage` when present.
- Detect authentication errors separately from model errors and quota errors.
- Add Linux verification and provisioning; the current desktop `begin_login`
  path is macOS-specific and must not be reused unchanged.

Admin login flow:

- Preferred: admin generates/provides a short-lived setup token through a
  one-time HTTPS form; the server sends it directly to the worker over an
  internal authenticated channel and never returns it in API JSON or logs.
- Alternative: operator performs one-time SSH provisioning as the worker user,
  then clicks **Verify connection** in the dashboard.
- The dashboard must explain whether the connection is subscription-backed or
  usage-billed.

### 9.3 Gemini CLI

Use Gemini CLI headlessly. For an unattended Linux server, prefer Vertex AI
with Application Default Credentials or another organization-managed Google
Cloud credential. A Gemini API key is a possible fallback when usage-based
billing is intended.

Worker requirements:

- Set a dedicated config directory and project/environment variables.
- Prefer instance identity/ADC over a long-lived service-account JSON file.
- If a credential file is unavoidable, store it outside the repo with mode
  `0600`, rotate it, and never place it in Supabase.
- Invoke non-interactively with structured JSON output and an explicit schema.
- Parse the CLI's model and statistics fields and mark usage confidence when
  token details are missing.
- Enforce model allowlists and provider-specific rate/concurrency limits.

Admin UI must distinguish Google-account cached login from Vertex/API
authentication and show the expected billing/quota source.

### 9.4 Antigravity

Reuse the existing Antigravity command shape and result parsing only after a
Linux smoke test establishes that the installed CLI supports unattended
authentication and JSON execution.

The current desktop implementation reports that sign-in is available in the
macOS app, so the Linux plan must include an explicit capability gate:

- `unsupported`: do not show a misleading connect action;
- `manual_provisioning`: show exact operator instructions and a Verify button;
- `ready`: permit queued execution;
- `degraded`: permit no new jobs but preserve status and diagnostics.

When enabled, use a dedicated config directory, isolated workspaces, no
unapproved tools, JSON output, strict timeouts, and the existing `stats` parser.
Do not claim that Antigravity supports the same device-code flow as Codex until
the installed Linux CLI and official documentation confirm it.

## 10. Admin backend API

Add server routes under `apps/web/src/app/api/admin/providers`.

### Provider connections

- `GET /api/admin/providers` — list redacted connection status, account label,
  selected model, last verification, and worker availability.
- `GET /api/admin/providers/:provider` — detail, capabilities, models, recent
  errors, and rate-limit snapshot where available.
- `POST /api/admin/providers/:provider/connect` — create a login session or
  return manual provisioning instructions.
- `POST /api/admin/providers/:provider/login/:sessionId/poll` — poll a supported
  login session.
- `POST /api/admin/providers/:provider/verify` — run a harmless connection
  check.
- `POST /api/admin/providers/:provider/pause` and `/resume` — disable/enable
  new work without deleting the credential.
- `POST /api/admin/providers/:provider/disconnect` — disable the connection and
  revoke/remove local credentials according to provider support.

### Workers

- `GET /api/admin/providers/workers` — worker status, version, heartbeat,
  active jobs, and supported providers.
- `POST /api/admin/providers/workers/:workerId/drain` — stop new claims and
  allow active jobs to finish.
- `POST /api/admin/providers/workers/:workerId/restart` — request a controlled
  service restart; the API must not execute arbitrary shell commands.

### Limits and usage

- `GET /api/admin/provider-usage` — aggregate by user, provider, model, day,
  month, status, and evaluation.
- `GET /api/admin/provider-limits` — list effective limits.
- `PUT /api/admin/provider-limits/:userId` — update validated per-provider
  limits and write an audit event.
- `POST /api/admin/provider-limits/bulk` — apply a named policy to a selected
  set of users, with a confirmation requirement.
- `POST /api/admin/providers/kill-switch` — pause all new provider execution.

### Jobs

- `GET /api/admin/provider-jobs` — filterable queue/history view.
- `GET /api/admin/provider-jobs/:id` — detail with redacted diagnostics,
  timeline, usage, and linked evaluation.
- `POST /api/admin/provider-jobs/:id/cancel` — request cancellation.
- `POST /api/admin/provider-jobs/:id/retry` — retry only when policy allows.

All routes must use `requireRole`/`superAdminOnly`-style checks and server-side
Supabase clients. Never accept a user ID, role, provider connection ID, or
limit override without validating the caller's authorization.

## 11. User-facing backend API and product behavior

Add or update:

- `POST /api/user/evaluation-jobs` or the existing evaluation-start routes to
  reserve quota and return `202`;
- `GET /api/user/evaluation-jobs/:jobId` to return status, events, safe usage,
  and report availability;
- `POST /api/user/evaluation-jobs/:jobId/cancel`;
- `POST /api/user/evaluation-jobs/:jobId/retry` with admission checks;
- `GET /api/user/provider-usage` for the current user;
- `GET /api/user/provider-capabilities` for providers/models that the user is
  allowed to request.

When a limit blocks a request, return a stable error code such as
`PROVIDER_QUOTA_EXCEEDED`, `CONCURRENCY_LIMIT_REACHED`, or
`PROVIDER_PAUSED`, plus a safe human-readable message and reset time. Do not
leak provider credentials or internal host details.

## 12. Frontend implementation

### 12.1 Admin provider control center

Add `/admin/providers` and link it from the existing admin navigation.

The landing page should contain:

- provider cards for Codex, Claude Code, Gemini CLI, and Antigravity;
- connection state: Ready, Needs authentication, Paused, Degraded, Error,
  Unsupported;
- account label, billing/auth mode, default model, last verification;
- worker availability and active job count;
- connect, verify, pause, resume, and disconnect actions;
- a warning that connected provider accounts may be shared across users;
- a clear indicator of whether usage is provider-reported or estimated.

### 12.2 Provider detail page

Each provider page should include:

- authentication panel;
- device-code/official URL panel when supported;
- manual provisioning instructions when required;
- model allowlist and default model;
- connection test result;
- provider quota/rate-limit snapshot when available;
- recent failures grouped by authentication, quota, timeout, validation, and
  provider errors;
- audit history.

Secrets must never appear in initial page data, browser storage, URL query
parameters, logs, or error toasts.

### 12.3 Queue and operations pages

Add:

- `/admin/providers/jobs` — queued/running/completed/failed jobs with filters;
- `/admin/providers/usage` — charts and tables by period, user, provider,
  model, request count, total tokens, and duration;
- `/admin/providers/limits` — searchable users table with effective limits,
  current usage, concurrency, enable/disable, and edit action;
- worker health panel — heartbeat age, version, host label, supported providers,
  active jobs, and drain state.

The job detail view should show the timeline from queue admission through
provider execution and result persistence, but only redacted diagnostics.

### 12.4 User experience

Update the existing submission/evaluation UI to:

- show a preflight estimate or at least the selected provider/model and depth;
- show remaining user quota before submission;
- return immediately after enqueueing;
- show queued, waiting for worker, authenticating, reading, reviewing,
  persisting, completed, failed, cancelled, and retrying states;
- show safe usage after completion;
- provide cancel and retry actions when allowed;
- explain quota exhaustion and reset time without exposing global account
  credentials or other users' usage.

Add a user settings/usage panel showing daily and monthly consumption per
provider. Do not expose provider account labels unless product policy allows it.

### 12.5 Live updates

Release 1 may use short polling of the existing job status route. This is the
lowest-risk path and works with the current API.

Release 2 can add Supabase Realtime subscriptions to redacted job/event rows,
with RLS verified first. Do not expose worker heartbeats or raw provider logs
through Realtime.

## 13. Authentication and secret handling

The system has two independent authentication layers:

1. **Supabase Auth:** signs users into the website and authorizes product data.
2. **Provider credentials:** allow the Linux worker to operate a provider
   account.

Recommended Linux layout:

```text
/var/lib/trieval-worker/
  workspaces/
  provider-config/
/etc/trieval-worker/
  worker.env
  secrets/
    codex-auth.json
    claude-oauth-token
    gemini-api-key
    google-application-credentials.json
```

Use the smallest possible permissions, separate credentials per provider, and
an OS user dedicated to the worker. Prefer system identity/ADC or a secret
manager over long-lived files.

Credential rules:

- never commit credentials or production environment files;
- never store provider secrets in Supabase tables;
- never send provider secrets to the browser;
- never include secrets in worker logs, exception messages, or audit events;
- redact known token/key patterns before persisting diagnostics;
- rotate/revoke credentials through an operator runbook;
- make disconnect remove or disable the local credential reference.

## 14. Linux deployment

### Server processes

Run at minimum:

- Next.js web service;
- `trieval-agent-worker` service;
- optional worker reaper/maintenance timer;
- reverse proxy with TLS.

Supabase remains the hosted database/auth/storage system.

### systemd worker hardening

The worker unit should use a dedicated user and explicit directories. Configure
appropriate systemd hardening such as:

- `NoNewPrivileges=yes`;
- `PrivateTmp=yes`;
- `ProtectSystem=strict`;
- `ProtectHome=yes` unless a provider specifically requires a controlled home
  directory;
- `ReadWritePaths` only for the worker state/workspace directories;
- `CapabilityBoundingSet=` and `RestrictSUIDSGID=yes`;
- resource limits for CPU, memory, processes, open files, and runtime;
- restart-on-failure with bounded restart rate;
- separate stdout/stderr journald units with redaction.

Provider CLIs may require a writable config directory, so hardening must be
tested against the actual installed binaries rather than disabled broadly.

### Web service

- build with `pnpm build:web`;
- run a production Next.js process behind TLS;
- keep `SUPABASE_SERVICE_ROLE_KEY` server-only;
- set a stable `NEXT_PUBLIC_SUPABASE_URL` and publishable/anon key;
- add production environment documentation because the current repository
  documentation references an `apps/web/.env.example` that should be verified
  and added if absent;
- disable or protect `api/dev/*` routes in production;
- configure request body, upload, timeout, and rate limits at the proxy and app.

### Internal worker communication

The first version can use Supabase as the worker command/status channel. This
avoids exposing a new worker HTTP port. If direct control actions are needed,
use an internal Unix socket or loopback-only authenticated endpoint; never expose
provider control endpoints directly to the public internet.

## 15. Observability and operations

Record structured, redacted events for:

- queue admission and quota decision;
- lease claim and heartbeat;
- provider process start/finish;
- authentication state changes;
- normalized usage;
- result validation;
- retries and cancellations;
- worker crashes and reaped leases.

Metrics:

- queue depth by provider;
- job age and time-to-start;
- success/failure/cancellation rate;
- provider authentication failures;
- timeout rate;
- usage totals and unknown-usage rate;
- active jobs and worker heartbeat age;
- quota rejection count.

Use existing Opik tracing only for approved evaluation observability. Do not
send provider credentials, raw private submissions, or unrestricted prompts to
third-party observability systems.

Create runbooks for:

- Codex reauthentication;
- Claude credential rotation;
- Google credential rotation;
- Antigravity unsupported/degraded state;
- provider account quota exhaustion;
- worker disk exhaustion;
- stuck job recovery;
- emergency global pause;
- restoring encrypted provider state after server replacement.

## 16. Testing and verification

### Unit tests

- provider contract normalization;
- token usage parsing for each provider's JSON shape;
- redaction of keys/tokens and sensitive stderr;
- quota reservation, release, and reconciliation;
- concurrent admission and maximum concurrency;
- idempotent completion and usage recording;
- lease expiry and retry policy;
- model allowlist validation;
- cancellation state transitions;
- provider capability/status mapping.

### Database/RLS tests

- user can see only own jobs and redacted usage;
- user cannot read provider credentials, raw usage, worker state, or audit data;
- super admin can manage provider connections and limits;
- team admin scope matches existing cohort rules;
- worker-only functions reject browser/authenticated calls;
- quota functions cannot be called to change another user's limits;
- updates require both `USING` and `WITH CHECK` where applicable.

### Worker tests

Use fake provider adapters by default:

- successful structured result;
- malformed provider output;
- authentication failure;
- quota/rate-limit failure;
- timeout;
- process crash;
- cancellation;
- duplicate delivery;
- worker restart during a leased job;
- disk cleanup failure.

Provider-backed tests should be explicit deployment tests, not default CI tests.

### Browser acceptance tests

Test as:

- normal user;
- evaluator;
- team admin;
- super admin;
- inactive user;
- unauthenticated visitor.

Verify the full path:

```text
Supabase login
  -> upload/select submission
  -> quota admission
  -> queued job
  -> worker claim
  -> provider execution
  -> usage event
  -> evaluation report
  -> user result view
  -> admin usage/limit view
```

Run repository checks proportional to each change:

```bash
pnpm run validate:structure
pnpm run check:web
pnpm run lint:web
pnpm run build:web
```

Add worker-specific typecheck, lint, unit-test, and build scripts. Run provider
smoke tests only when explicitly enabled with the required server credentials.

## 17. Phased delivery

### Phase 0 — Baseline and decisions

- Verify deployed Supabase schema, migration history, RLS, Data API exposure,
  and current role helpers.
- Verify the Linux server's Node/runtime, systemd, disk, TLS, and outbound
  network requirements.
- Confirm provider terms, account ownership, billing mode, and whether shared
  subscription credentials are appropriate for the intended users.
- Document the chosen Codex login method and provider model allowlists.

**Exit:** architecture decision record approved; no credential storage design
depends on browser or database secrets.

### Phase 1 — Contracts and schema

- Add `packages/provider-contracts`.
- Add the provider control-plane migration(s), private functions, indexes,
  RLS, and audit triggers if needed.
- Add generated/manual TypeScript database types for the new tables.
- Implement quota reservation/reconciliation functions and tests.

**Exit:** migrations apply cleanly to a staging Supabase project and RLS tests
pass.

### Phase 2 — Worker foundation

- Scaffold `services/agent-worker`.
- Add configuration, structured logging, redaction, worker registration,
  heartbeat, queue lease, retry, cancellation, and workspace cleanup.
- Implement fake provider adapter and end-to-end queue test.
- Add systemd unit and operator README.

**Exit:** a fake job can be submitted, claimed, completed, usage-recorded, and
observed from Supabase after a worker restart.

### Phase 3 — Codex production path

- Implement Codex app-server adapter.
- Port the existing desktop behavior for account verification, thread setup,
  sandbox/approval policy, structured results, and token usage.
- Implement admin connect/poll/verify endpoints and UI.
- Implement per-user admission limits and Codex queue execution.
- Migrate one evaluation route from inline execution to the worker.

**Exit:** one staging admin can connect Codex on Linux, run a real controlled
evaluation, see usage, and enforce a test user's limit.

### Phase 4 — Admin operations and user migration

- Complete provider dashboard, jobs, workers, usage, limits, audit, pause, and
  kill-switch UI.
- Migrate all evaluation-start/retry routes to durable jobs.
- Add user quota display, status polling, cancel, retry, and stable error codes.
- Disable or restrict legacy inline execution in production.

**Exit:** administrators can operate the entire Codex lifecycle from the
dashboard except any official provider-page interaction required for login.

### Phase 5 — Claude Code

- Implement Claude headless adapter and Linux credential provisioning.
- Add usage/model parsing and auth/quota error categories.
- Add provider capability and model policy.
- Run fake tests plus an explicit staging smoke test.

**Exit:** Claude can be connected, verified, limited, executed, cancelled, and
metered through the same control plane.

### Phase 6 — Gemini CLI and Antigravity gate

- Implement Gemini CLI adapter using the selected Google auth mode.
- Verify Vertex/ADC or API-key behavior in a controlled staging environment.
- Implement Antigravity adapter capability detection and Linux headless auth
  verification.
- Enable Antigravity only if the capability gate reaches `ready`.

**Exit:** each enabled provider has a documented auth mode, health check,
structured output parser, usage confidence, and recovery runbook.

### Phase 7 — Hardening and rollout

- Apply systemd hardening and reverse-proxy limits.
- Add backup/restore and credential rotation drills.
- Run RLS, browser, load, restart, and failure-injection tests.
- Roll out to an internal admin cohort, then a small user cohort.
- Monitor unknown usage, queue age, error rate, and provider quota before wider
  access.

**Exit:** production launch checklist is signed off and emergency pause/recovery
has been tested.

## 18. Definition of done

The implementation is complete when all of the following are true:

- users can sign in with Supabase and use the hosted product without local
  provider installation;
- Codex runs through the server's official app-server path with the selected
  ChatGPT-managed authentication model;
- Claude Code and Gemini/Antigravity are integrated through provider adapters,
  with unsupported auth modes clearly gated rather than misrepresented;
- all long-running provider work is durable and survives web/worker restarts;
- every provider call is attributable to a Supabase user and evaluation/job;
- token/request usage and usage confidence are recorded idempotently;
- per-user daily/monthly/concurrency limits are enforced transactionally;
- admins can connect, verify, pause, resume, monitor, cancel, retry, and limit
  provider execution from the dashboard;
- provider credentials never enter the browser, database tables, repository,
  logs, or third-party observability payloads;
- RLS and role checks prevent cross-user and cross-cohort access;
- the Linux worker has a documented systemd deployment and recovery runbook;
- fake-provider CI tests and explicit staging provider smoke tests pass;
- the production app does not rely on detached background promises inside Next.js
  request handlers.

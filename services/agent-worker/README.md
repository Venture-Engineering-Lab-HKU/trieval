# Trieval agent worker

This is the Linux execution service for server-side provider connections. It
uses the Supabase service role only from the worker host, claims durable
evaluation and provider jobs through Supabase SQL functions, and keeps provider credentials in
the worker's local environment/configuration directory.

## Local start

```bash
cp services/agent-worker/.env.example services/agent-worker/.env
pnpm --dir services/agent-worker run start
```

The start script loads `services/agent-worker/.env` automatically. For a
production install, prefer the systemd `EnvironmentFile` instead of keeping
the service key in the repository.

The service exposes a loopback-only control endpoint:

- `GET /health`
- `POST /login/codex` — starts the Codex ChatGPT device-code flow and returns a verification URL/code
- `GET /login/status/:loginId` — returns the private login state for the dashboard
- `POST /login/cancel/:loginId` — cancels a pending login
- `POST /verify/codex`

Both require `Authorization: Bearer $TRIEVAL_WORKER_CONTROL_SECRET`.

The current worker enables Codex first. The dashboard can operate Codex’s
headless device-code login without a GUI on the Linux host. Claude Code, Gemini CLI, and
Antigravity are represented in the control plane but remain disabled until
their Linux headless credential path is provisioned and verified.

Representation preparation runs locally on the Linux worker. The worker must
have Poppler installed (`pdftoppm` and `pdftotext`, normally provided by the
`poppler-utils` package). Set `MODAL_OCR_ENDPOINT` and `MODAL_OCR_SECRET` on
the worker when OCR representations are enabled. If existing submissions can
contain loopback source URLs such as `http://localhost:3000/examples/...`, set
`TRIEVAL_WEB_BASE_URL` to a worker-reachable web origin so those URLs can be
resolved before download.

Controlled Codex evaluations are also orchestrated by this worker. The web
application only creates the evaluation row; this process claims the parent
evaluation lease, calls the authenticated internal evaluator endpoint, and
retries interrupted attempts. Existing provider idempotency keys allow a retry
to reuse Codex work that already succeeded. The deployed web origin must have
the matching `TRIEVAL_WORKER_CONTROL_SECRET` configured, and the worker must
set `TRIEVAL_WEB_BASE_URL` to that origin. The web application must be
redeployed with the durable-evaluation changes before restarting this worker.

The evaluator endpoint is synchronous for one resumable attempt. The worker
keeps provider execution in its own loop so an evaluator attempt can wait for
Codex without blocking the provider queue. `TRIEVAL_EVALUATION_REQUEST_TIMEOUT_MS`
defaults to 330 seconds and should remain below the deployed web function's
maximum execution time plus a small network margin.

## Linux installation

Run the worker as a dedicated unprivileged user. Keep the Supabase service key,
Codex auth state, and other provider credentials outside the repository with
mode `0600`. Use the systemd unit in `systemd/trieval-agent-worker.service` and
place the actual environment in `/etc/trieval-worker/worker.env`.

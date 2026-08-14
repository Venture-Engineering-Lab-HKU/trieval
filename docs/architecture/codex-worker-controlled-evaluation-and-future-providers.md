# Controlled evaluation provider rollout

## Current production path: Codex

Standard PDF and image evaluations now use the following path:

```text
Web evaluation setup
  -> controlled representation preview
  -> durable representation preparation job
  -> immutable artifact and input bundle
  -> Codex provider job
  -> Linux worker downloads only selected page artifacts
  -> Codex app-server receives selected text and local page images
  -> structured reviewer JSON and token usage are persisted
  -> report and recorded payload inspector
```

The Codex worker never receives the original source URL or provider-native PDF. Its input reference must include the input-bundle ID, artifact hash, representation ID/version, selected text prompt, output schema, and private page-storage paths. Page paths are validated against the deck and artifact storage prefix before the worker downloads them.

Reasoning effort is fixed to `medium` for this hosted path. The model is resolved from the connected Codex provider connection and recorded on the input bundle and provider usage event.

## User-facing controls

- “Preview AI input” prepares the selected controlled representation before submission.
- The preview shows the exact Codex prompt, output schema, extracted text, ordered page images, and artifact hashes.
- Completed experiment results expose “View AI input” from the raw report payload.
- The result inspector shows the recorded prompt, schema, page images, page hashes, OCR metadata, representation metadata, and provider/model information.

## Deferred provider workers

Claude Code and Antigravity/Gemini remain selectable in the shared contract for compatibility with saved profile snapshots, but the new controlled-document UI disables them until their adapters are implemented. New controlled document jobs reject non-Codex execution engines for now.

### Claude Code implementation to add later

1. Add a Claude worker adapter under `services/agent-worker/src/providers/claude.ts`.
2. Reuse the same `WorkerJob.input_reference` contract and validation rules.
3. Materialize selected text and page images into a read-only isolated workspace.
4. Invoke Claude Code in non-interactive mode with no source URL and no network access.
5. Require the recorded output schema and return structured JSON, request identifiers, duration, and usage.
6. Add mocked adapter tests for workspace isolation, path validation, cancellation, and redacted failures.

### Antigravity/Gemini implementation to add later

1. Add a Gemini/Antigravity adapter under `services/agent-worker/src/providers/antigravity.ts`.
2. Copy only controlled text and page artifacts into an isolated workspace or provider file upload area.
3. Keep provider-native PDF disabled; the adapter must receive page images and/or the selected text artifact only.
4. Record resolved model, session/thread identifiers, token usage, latency, and raw provider metadata in restricted storage.
5. Add opt-in provider smoke tests after the mocked contract is stable.

### Shared future adapter contract

Every adapter must reject:

- `provider_native_pdf`
- original document URLs
- storage paths outside the validated input bundle
- missing or failed artifacts
- expired/cancelled jobs
- reused idempotency keys

Every adapter must accept the same representation metadata and return the same redacted result envelope so reports, quotas, and the payload inspector remain provider-independent.

## Operational rollout

1. Deploy the web app with `TRIEVAL_WORKER_CONTROL_SECRET` and the worker with the matching secret plus `TRIEVAL_WEB_BASE_URL`.
2. Ensure the Linux worker has Codex authenticated through the existing device-code flow and has `pdftoppm` installed for preparation jobs.
3. Keep provider-backed smoke tests opt-in. CI should use mocked provider jobs.
4. Enable Claude Code and Antigravity only after their adapters pass the same controlled-input and usage-attribution tests.

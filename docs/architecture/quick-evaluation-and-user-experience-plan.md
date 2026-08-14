# Quick Evaluation and User Experience Implementation Plan

## Goal

Make the hosted evaluation flow understandable for first-time users while
preserving the existing desktop-compatible advanced configuration. Material
must be durable as soon as it is added, and users must see an honest estimate
of the work and cost before starting an evaluation.

## Product behavior

### 1. Durable material shelf

When a user adds a file, Drive item, example, or supported link:

1. The browser uploads or imports the source immediately.
2. The web API creates the submission/version record immediately.
3. The UI marks the item as `Saving`, `Saved`, or `Needs attention`.
4. The saved submission and version IDs are retained in browser storage so the
   setup can be restored after navigation or a refresh.
5. The setup page restores the latest saved material for that user and offers a
   clear remove action. The source remains in private Supabase storage and is
   never stored in local storage.

The existing submission/version API remains the source of truth. This is a
client-orchestrated draft flow for now; a future server-side draft table can
add cross-device drafts without changing the evaluation contract.

### 2. Two levels of configuration

The setup screen has two explicit modes:

- **Quick evaluation** (default): uses the system profile, all profile
  dimensions, automatic judge selection, fast/efficient reasoning, hybrid
  text + page images, one repetition, and Codex.
- **Advanced setup**: exposes the current profile, dimension, representation,
  output-field, judge, repetition, concurrency, and instruction controls.

Quick mode must explain the defaults in plain language and provide a single
primary action. Advanced mode keeps the reproducible desktop-compatible run
snapshot and the existing input preview.

### 3. Usage and cost estimate

The evaluation preview endpoint returns a structured estimate derived from the
same prompts and selected artifacts that will be used for the run:

- prompt/input text tokens;
- estimated page-image tokens when images are selected;
- expected output tokens;
- judge count and repetition count;
- total estimated tokens;
- estimated cost when a provider/model price is configured.

Codex hosted-worker runs do not have a public per-token API price, so the UI
must say `Tracked by Codex worker` instead of inventing a dollar amount. The
pricing table is versioned in code and can be extended for future direct API
providers. Estimates are labeled as estimates and actual usage remains the
authoritative post-run value.

## Implementation design

### Frontend

- Extend the material shelf item contract with a persisted version reference.
- Persist each item from `new-submission/page.tsx` as soon as it becomes ready.
- Restore the latest saved submission using the existing authenticated
  submission detail endpoint.
- Add a visible persistence state to each shelf item and disable continuation
  while an item is still saving.
- Add a Quick/Advanced segmented control to the setup phase.
- Keep the existing `ControlledInputPreview` available in both modes; in Quick
  mode it is an optional “See exactly what Codex will receive” action.
- Add an estimate summary beside the start action and in the input preview.

### Backend

- Reuse the authenticated submission and version APIs for immediate persistence.
- Extend `evaluation-preview` with an `estimate` object. It must be calculated
  from the generated prompts, selected pages, repetitions, and provider.
- Keep provider-native PDF rejected for new requests.
- Do not store secrets or source files in browser storage.

### Cost model

The estimate uses deterministic character-to-token approximations for the
preflight display and records the approximation version. Image usage is shown
separately because provider image tokenization varies by model. A configured
price table may return a dollar estimate; hosted Codex returns a null cost with
an explanatory label.

#### Initial API pricing guidance

For direct API adapters, estimate cost with:

```text
cost = (input_tokens / 1,000,000 * input_price)
      + (output_tokens / 1,000,000 * output_price)
```

As a planning baseline, the current published list prices are approximately:

| Model family | Input / 1M tokens | Output / 1M tokens |
| --- | ---: | ---: |
| GPT-5.6 Luna | $1.00 | $6.00 |
| DeepSeek V4 Flash | $0.14 | $0.28 |
| Claude Sonnet 4.6 | $3.00 | $15.00 |
| Gemini 2.5 Flash | $0.30 | $2.50 |
| Gemini 3.5 Flash | $1.50 | $9.00 |
| Kimi K3 | $3.00 | $15.00 |

These values are planning inputs, not permanent application constants. The
pricing registry must be versioned and updated from the provider pricing pages
before relying on it for billing or user limits. Cache-hit input prices can be
substantially lower for some providers.

For a representative 15-page deck with three judges, one repetition, roughly
10,000 text input tokens per judge, approximately 1,500 image tokens per page
per judge, and 900 output tokens per judge, the total is about 97,500 input
tokens plus 2,700 output tokens. The rough API cost is then:

| Model family | Approximate cost per evaluation |
| --- | ---: |
| DeepSeek V4 Flash | $0.01–$0.02 |
| Gemini 2.5 Flash | $0.04 |
| GPT-5.6 Luna | $0.11 |
| Gemini 3.5 Flash | $0.17 |
| Claude Sonnet 4.6 | $0.33 |
| Kimi K3 | $0.33 |

The estimate scales with judge count and repetitions. Actual reasoning tokens,
retries, OCR, tool calls, caching, and provider-specific image tokenization can
change the result. The UI must label this as an estimate and show the actual
recorded usage after completion. For hosted Codex, Claude Code, or other
subscription-backed workers, show token usage and quota/worker accounting
instead of presenting the API list price as the user's actual charge.

## Acceptance criteria

- Adding a PDF creates a saved version before the user leaves the upload step.
- Navigating away and back restores the saved material without re-uploading.
- Failed persistence is visible and retryable; it cannot be mistaken for a
  ready submission.
- Quick mode can start a standard Codex run without asking the user to choose a
  rubric, representation, or reasoning setting.
- Advanced mode preserves the current standard evaluation configuration.
- The preflight estimate changes when representation, repetitions, judges, or
  requested output fields change.
- Every estimate says whether cost is available and never presents a false
  price for a subscription-backed worker.
- Existing controlled payload preview and post-run payload inspection continue
  to work.

## Rollout and follow-up

Ship the durable shelf and Quick mode together behind the existing web route.
Monitor failed uploads, restored drafts, preview latency, and the difference
between estimates and recorded worker usage. The next iteration should move
draft persistence server-side for cross-device resume and add provider-specific
pricing configuration for direct API adapters.

Production note: controlled PDF page-image preparation currently depends on
`pdftoppm`. The Linux worker should own that preparation before production users
rely on image-enabled modes; text-only PDFs can continue to use the web path
until that handoff is complete.

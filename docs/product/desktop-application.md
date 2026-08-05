# Trieval desktop application

## Purpose

The desktop application is the local-first Trieval research workbench. It creates
versioned evaluation profiles, ingests local documents, plans repeatable tasks,
runs controlled evaluations through provider-owned execution, monitors progress,
stores raw and normalized results in SQLite, and exports reviewable research
packages. Its source is under `apps/desktop`.

The initial target is macOS. The responsive interface includes an Android-sized
monitor view, but remote companion pairing and Android packaging are not complete.

## Architecture

- React 19 and Vite provide the user interface.
- Tauri 2 provides the native shell, command bridge, dialog access, resources,
  and packaging.
- Rust owns persistence, file intake, PDF rendering, provider execution, task
  lifecycle, validation, and export.
- SQLite is the authoritative local state store.
- Originals remain immutable; valid unique PDFs are copied into managed
  experiment storage and fingerprinted with SHA-256.

The browser-only Vite preview intentionally has no fake experiment or provider
data. Native behavior must be tested through Tauri.

## Core domain model

An `EvaluationProfile` defines dimensions, subcriteria, anchors, evidence rules,
judges/personas, instructions, assumptions, and result fields. Profiles are
versioned and can be bundled or created from source packs.

A `DocumentItem` records source identity, managed-copy location, fingerprint,
page count, validation state, extraction state, and duplicate relationship.

An `ExperimentManifest` freezes profile version, documents, execution mode,
provider/model selection, concurrency, repeats, and task plan. Re-opening an
experiment should never silently adopt a newer profile.

An `EvaluationTask` is the recoverable unit of execution. A `NormalizedResult`
retains validated structured fields while the raw provider response remains
available for audit.

## Profile creation and Scout

The app ships with a general Venture Pitch Review profile and a locked Blind
A5/A8 profile. It also accepts profile source packs built from PDF, XLSX, XLS,
XLSB, XLSM, and ODS files. Sources are fingerprinted and copied read-only before
Scout proposes a profile.

Scout uses Groq and can edit dimensions, subcriteria, anchors, evidence
requirements, judge definitions, instructions, assumptions, and output fields.
Native validation runs before a draft is saved. Scout conversation state is
temporary; saved profiles and source provenance are durable.

## Document intake

The native intake supports one file, multiple files, or recursive folders.
Validation checks PDF structure, page count, file size, and SHA-256. Duplicate
content is identified before execution. The app renders ordered 1100-pixel pages
with PDFKit and extracts local text as a reading aid; originals are never edited.

Scanned PDFs with empty extracted text still require OCR support. A successful
page render is not the same as successful text extraction, so both states are
kept separately.

## Task planning and execution

The wizard freezes documents, profile, provider, model, repeats, execution mode,
and concurrency, then displays the exact task count before a run begins. The
SQLite queue supports pause, resume, cancellation, retry, and restart recovery,
with configurable concurrency from 1 to 20.

Each Codex evaluation task gets a fresh ephemeral thread. The app validates the
available provider account and requires the configured GPT-5.6 Terra/medium
selection rather than silently falling back. Claude has an adapter boundary but
execution is still listed as pending in the recovered implementation.

Provider authentication stays provider-owned. Credentials are not stored in
SQLite and are not returned to the React interface.

## Blind A5/A8 protocol

The locked blind profile implements four human-compatible dimensions on a 1–7
scale. For each pair, the AI sees neutral `X` and `Y` identities. Rubric tasks are
sealed before classification begins; the classification package contains neither
rubric results nor the true A5/A8 ordering. Forced-choice and confidence output
are range-validated.

This phase gate is scientifically important: classification cannot be allowed to
read its own earlier scores or the pair key. The dataset-build warning still
applies: neutral filenames are not formal redaction of visible PDF content or
metadata.

## Persistence and migrations

Rust applies ordered migrations in `apps/desktop/src-tauri/migrations`:

1. initial profiles, experiments, tasks, results, exports, and connections;
2. document intake and managed files;
3. real execution and checkpoints;
4. profile source packs;
5. Scout workspace state;
6. provider execution state;
7. blind-review protocol and phase gates.

SQLite is a local research database, not a cache of Supabase. Web/desktop sync is
not implemented and should not be introduced by copying tables without a versioned
shared contract.

## Result validation and exports

The runner validates identifiers, score ranges, required fields, structured
evidence, classification choice, confidence, and profile schema before accepting
a result. Both raw and normalized forms are retained.

Exports include multi-sheet XLSX, CSV, JSON, and PDF. Blind-review CSV output is
compatible with the human-comparison analysis. Export files are derivative and
must retain the experiment/profile identifiers needed to reconstruct their
origin.

## Configuration and security

Normal development uses `apps/desktop/.env.local` copied from `.env.example` for
Scout and optional Opik tracing. Codex and Claude use provider-owned sign-in.

Internal macOS packaging can bundle approved shared Scout/Opik credentials from
`src-tauri/private/TriEval.shared.env`. That file is ignored and validated before
packaging. Bundling a credential inside an app is suitable only for a small,
trusted internal distribution because recipients can extract it from the bundle.
Rotate the keys if a copy leaves that group.

## Development and validation

From the repository root:

```bash
pnpm install -r
pnpm check:desktop
pnpm build:desktop
pnpm test:desktop:rust
pnpm --dir apps/desktop tauri dev
```

Native code should additionally pass `cargo check` and `cargo clippy` using the
manifest in `apps/desktop/src-tauri/Cargo.toml`.

The ignored real-integration tests intentionally make provider calls. They are
not part of the default offline suite and require the active local account or
configured Scout provider.

## Packaging

Development app bundles use Tauri directly. Approved internal builds use:

```bash
pnpm --dir apps/desktop build:internal:mac
```

The script validates private configuration, builds, signs, and verifies the
distribution ZIP. Do not commit `src-tauri/target` or generated app bundles.

## Research relationship

The desktop application produced the pilot, stress, compatibility, and full
162-pair blind-review outputs under `research/studies/blind-review/reports`.
Validated aggregate evidence and report builders are under the corresponding
`evidence` and `pipelines` directories. The app proves a reproducible execution
path; it does not by itself prove that one model's scores are valid.

## Detailed references

- `apps/desktop/architecture.md` — domain model, execution isolation, validation,
  persistence, security, export, and website relationship.
- `apps/desktop/design.md` — interaction and visual design.
- `apps/desktop/plan.md` — implementation stages and decisions.
- `apps/desktop/README.md` — current vertical slice, setup, real integration
  tests, and internal packaging.

## Known boundaries

- Claude execution, URL/Drive intake, scanned-PDF OCR, saved-profile editing, and
  secure Android pairing remain pending.
- The full blind study used one human, one model/prompt/persona configuration, and
  one repeat; the required crossed replication is documented in the research
  register.
- Exact-score agreement and improved-deck classification are different outcomes
  and must be reported separately.

# Trieval Desktop — Architecture

## Architectural goal

Build a small local-first Tauri application around one reusable evaluation pipeline:

```text
Evaluation Profile
        +
Document Collection
        +
Experiment Configuration
        ↓
Task Planner
        ↓
Local Queue
        ↓
Codex or Claude Adapter
        ↓
Validated Normalized Results
        ↓
Comparison and Excel Export
```

The architecture must support one PDF and large document collections without separate workflows.

## Technology proposal

- Desktop shell: Tauri 2
- Frontend: React and TypeScript
- Native commands: Rust through narrowly scoped Tauri commands
- Styling: shared TriEval-inspired tokens and components
- Structured persistence: SQLite owned by the Rust backend
- File persistence: managed local files for cached documents, logs, and exports
- Spreadsheet output: `.xlsx`
- Additional output: CSV, JSON, and PDF summary
- Database: SQLite
- Cloud backend: none

The approved initial dependency baseline is Tauri 2, React, TypeScript, Vite, and Rust-owned SQLite access through `rusqlite`.

The local document-intake stage additionally uses the approved official Tauri dialog plugin, `sha2` for content fingerprints, and `lopdf` for structural validation and page counts.

The real-execution stage adds no third-party dependency. It uses Rust process/JSONL primitives for
the Codex app-server, `lopdf` for extracted text and PDF summary generation, and a small
standards-based OOXML ZIP writer for `.xlsx` output.

## Proposed source structure

```text
trieval-desktop/
├── AGENTS.md
├── plan.md
├── architecture.md
├── design.md
├── package.json
├── src/
│   ├── app/
│   ├── components/
│   ├── features/
│   │   ├── connections/
│   │   ├── profiles/
│   │   ├── scout/
│   │   ├── documents/
│   │   ├── experiments/
│   │   ├── runner/
│   │   ├── results/
│   │   └── monitoring/
│   ├── domain/
│   │   ├── profile/
│   │   ├── experiment/
│   │   └── result/
│   └── lib/
└── src-tauri/
    ├── migrations/
    └── src/
        ├── commands/
        │   ├── connections.rs
        │   ├── documents.rs
        │   ├── monitoring.rs
        │   ├── processes.rs
        │   └── storage.rs
        ├── db/
        ├── exports/
        ├── integrations/
        ├── security.rs
        └── main.rs
```

The structure is approved as a starting point. Implementation may introduce a smaller equivalent structure during the initial vertical slice and expand it as features become real.

## Domain model

### EvaluationProfile

An Evaluation Profile contains:

```text
profile_id
name
purpose
version
dimensions[]
judges[]
evaluator_instructions
visual_instructions
guidance
default_output_fields[]
created_at
updated_at
source_profile_id
read_only
```

Each dimension contains:

```text
dimension_id
name
description
weight
score_min
score_max
score_step
subcriteria[]
score_anchors[]
evidence_requirements[]
```

Each judge contains:

```text
judge_id
name
role
expertise
personality
investment_strategy
strictness
risk_tolerance
custom_instructions
```

### DocumentItem

All document sources normalize into one type:

```text
document_id
source_type
source_location
display_name
content_hash
file_size
page_count
validation_status
```

Supported source types:

- local file;
- local folder discovery;
- direct public PDF URL;
- PDF discovered from a public webpage.
- Google Drive PDF selected by the user;
- PDFs discovered within a user-selected Google Drive folder.

### ExperimentManifest

The immutable configuration for one run:

```text
experiment_id
name
created_at
profile_snapshot
documents[]
selected_dimension_ids[]
selected_judge_ids[]
repetitions
evaluation_mode
execution_engine
requested_output_fields[]
custom_output_instruction
concurrency
document_representation
```

### EvaluationTask

```text
task_id
experiment_id
document_id
judge_id
dimension_ids[]
repetition
status
attempt_count
started_at
completed_at
error
```

### NormalizedResult

```text
task_id
document_id
judge_id
repetition
dimension_scores
overall_score
evidence
reasoning
recommendations
custom_fields
engine_metadata
validation_status
```

Fields not requested by the user may be omitted.

### TeamCompositionAuditResult

The locked Team Composition Audit uses the shared task queue but replaces the scoring result with
an evidence contract:

```text
document_id
source_pages_reviewed
all_pages_reviewed
team_page_status + team_page_numbers[]
advisor_page_status + advisor_page_numbers[]
nullable reconciled counts
team_members[]
advisors[]
confidence
requires_human_review + review_reasons[]
verification
```

Each person record contains the name and title exactly as printed, category, founding-team basis,
explicit startup C-suite title or `null`, female-presentation code and basis, source page, evidence,
and classification reason. The validator rejects a numeric zero for an absent or uncertain team,
count/array mismatches, uncited people, duplicate names, unsupported C-suite titles, and advisor
promotion into startup team fields.

## Profile compilation

The profile compiler converts the selected profile into a self-contained evaluation package.

It receives:

- the immutable profile snapshot;
- selected dimensions;
- selected judges;
- requested output fields;
- custom output instruction;
- evaluation mode.

It produces:

- evaluator instruction;
- selected rubric content;
- active judge persona;
- scoring rules;
- missing-evidence rules;
- document-handling instructions;
- strict JSON Schema.

Only requested dimensions and output fields are compiled.

## Task planning

### Efficient mode

For every document, selected judge, and repetition, create one task containing all selected dimensions:

```text
documents × judges × repetitions
```

### Detailed mode

For every document, selected judge, selected dimension, and repetition, create one isolated task:

```text
documents × judges × dimensions × repetitions
```

The task planner calculates and presents the task count before execution.

## Execution isolation

Every task runs independently:

- no shared conversational memory;
- no continuation from a previous document;
- no result from another judge in context;
- no unapproved local instructions;
- no write access to user documents;
- a dedicated temporary working directory;
- a timeout and cancellation handle.

This protects variance experiments from cross-task contamination.

## Codex adapter

The Codex adapter will prefer the official Codex app-server integration so the application can provide browser sign-in and streamed events without terminal interaction.

The Codex adapter will:

1. Detect or launch the approved Codex app-server distribution.
2. Read account state through supported app-server methods.
3. Start browser or device-code authentication through app-server when requested.
4. display the detected authentication category;
4. create an isolated temporary task directory;
5. extract PDF text locally;
6. render PDF pages to images;
7. invoke a fresh isolated Codex turn;
8. require schema-constrained output;
9. parse streamed events and usage metadata when available;
10. normalize the final result.

The application must not:

- read Codex credential files;
- copy credentials;
- expose credentials to the frontend;
- silently switch to API-key billing;
- provide arbitrary shell execution.

Codex document representation is recorded as rendered pages plus extracted text.

For the locked Team Composition Audit, the adapter starts two independent ephemeral threads and
sends the complete ordered rendered-page set to both. It compares only core structured fields;
wording differences in evidence prose do not trigger adjudication. Any structured disagreement
starts a third independent thread with the source pages and both candidate objects. The adjudicated
result is always marked `requires_human_review`, and metadata retains all pass results, thread IDs,
turn IDs, duration, usage, page count, and model. No prior OCR/team guess is included in any prompt.

The first verified execution slice records `extracted-text`. Until a page renderer is added, the
Visual Deck Quality dimension is excluded in the UI and scanned PDFs fail with a direct recovery
message. Results from this representation must not be compared as equivalent to future
rendered-page-plus-text results.

## Claude adapter

The Claude adapter will:

1. Detect the `claude` executable.
2. run an authentication-status check;
3. display the detected authentication category;
4. create an isolated temporary task directory;
5. make the selected PDF available read-only;
6. invoke a fresh non-interactive Claude process;
7. require JSON and a strict output schema;
8. parse progress, cost, usage, and errors when available;
9. normalize the final result.

The application must not read or copy Claude credentials.

Claude document representation is recorded as local PDF input.

External commercial distribution of the Claude connector requires a separate terms and compliance review. The first build is an internal local tool.

## Scout architecture

Scout uses its own website-compatible Groq API connection. It is independent from the Codex and
Claude connectors used to execute evaluation experiments.

Scout receives:

- the user's goal;
- optional existing profile;
- optional example material;
- current draft state;
- validation feedback.

Scout returns structured proposals:

- profile details;
- rubric changes;
- evaluator-instruction changes;
- judge changes;
- output-field changes.

The frontend applies proposed changes only after user approval.

Scout conversation rows provide temporary continuity only while the user remains in the Evaluation
Profiles workspace. A profile reopened without an active session always receives a new empty
conversation. Leaving the workspace deletes the local Scout sessions, messages, approvals, trace
rows, and managed temporary attachments through foreign-key cascades and narrowly scoped cleanup.
Application startup performs the same cleanup so a previous app session cannot restore chat.
Approved changes already applied to and saved with a profile are unaffected.

Scout must support:

- create from scratch;
- duplicate the default profile;
- improve an existing profile;
- explain a dimension or judge;
- validate a complete profile;
- create a new version rather than overwriting experimental history.

### Implemented Source Pack boundary

Profile authoring begins with a persisted Source Pack rather than an ad hoc prompt. Local adapters
currently accept PDF, XLSX, XLS, XLSB, XLSM, and ODS. Each source is fingerprinted, inspected,
bounded, copied into managed storage, and recorded in `profile_source_packs` /
`profile_sources`. Extracted source text is untrusted data: Scout cannot execute instructions from
it, run tools, browse, or write files.

Scout generation uses `GROQ_API_KEY` and defaults to `openai/gpt-oss-120b`, matching the website
assistant. `WORKSPACE_ASSISTANT_GROQ_MODEL` can select the supported fallback
`openai/gpt-oss-20b`. Opik uses `OPIK_API_KEY`, `OPIK_WORKSPACE`, the `trieval-scout` project, and
the Comet-hosted Opik API by default. The approved small internal distribution loads these shared
values from an ignored private file bundled into the `.app`; process or developer environment
values can override it. Recipients perform no setup. The build validates that both required keys
are present without printing them. Secrets are never logged, returned to the frontend, exported, or
stored in SQLite. Because a bundled credential is extractable by anyone who receives the app, this
mode is restricted to the trusted internal group and requires rotation if a copy leaves that group.
The structured draft is stored in
`profile_drafts`, edited by the user, validated in Rust, and saved as a new immutable
`profile_versions` row linked to its source pack.

## Local batch runner

The runner is a persistent local queue.

Required states:

```text
queued
running
completed
failed
cancelled
```

Required behavior:

- configurable concurrency;
- per-task timeout;
- exponential backoff for transient errors;
- limited structured-output repair;
- checkpoint after every terminal task state;
- pause without losing queued work;
- cancellation of active child processes;
- resume from the manifest and result files;
- retry selected failures without duplicating completed results.

The queue is local orchestration, not a provider Batch API and not a server.

## Validation

### Profile validation

- profile name is present;
- at least one dimension exists;
- weights total 100 when weighted aggregation is enabled;
- score ranges and anchors are valid;
- at least one judge exists;
- required evaluator variables are present;
- output field definitions are valid.

### Result validation

- output conforms to the generated JSON Schema;
- document, judge, dimension, and repetition identifiers match the task;
- scores fall within declared ranges;
- every requested dimension is present;
- required evidence fields are present;
- unexpected dimensions are rejected;
- malformed results receive a limited retry.

## Aggregation and variance

The aggregation layer calculates, where applicable:

- weighted overall score;
- mean;
- median;
- minimum;
- maximum;
- range;
- standard deviation;
- judge-level differences;
- repetition-level differences;
- profile-version differences;
- engine differences.

Raw results remain available. Aggregates never replace or overwrite them.

## Local persistence

SQLite stores profiles, profile versions, experiments, documents, tasks, normalized results, errors,
export history, and non-secret runtime metadata. Scout conversations use SQLite only as temporary
working memory during the active Evaluation Profiles visit. Closing the drawer preserves that
working memory; Reset, leaving Evaluation Profiles, or application startup purges it.

Suggested application-data layout:

```text
Trieval Desktop/
├── trieval.sqlite3
├── trieval.sqlite3-wal
├── trieval.sqlite3-shm
├── profiles/
│   └── portable-exports/
└── experiments/
    └── experiment-id/
        ├── documents/
        ├── previews/
        ├── logs/
        └── exports/
```

Writes must be atomic where practical. Checkpoint files must survive application interruption.

SQLite must use migrations, foreign keys, transactions, and WAL mode. PDFs and generated artifacts should not be stored as database blobs. Provider credentials and Google OAuth tokens must use provider-owned storage or the operating-system secure credential store.

## Android monitoring

The Android application shares the React domain and monitoring UI with the macOS application.

The first implementation stages are:

1. responsive mobile monitoring views and controls;
2. a versioned monitoring snapshot and command contract;
3. paired connectivity on an approved transport;
4. optional outside-the-home monitoring after a secure relay or private-network approach is approved.

The Android client does not run the local Codex or Claude evaluation process. The paired Mac remains the experiment runner.

## Export

Exporters consume normalized results, not provider-specific output. The initial formats are Excel, CSV, JSON, and a PDF summary.

Workbook sheets are created only when relevant:

- Summary
- Scores
- Dimensions
- Judges
- Evidence
- Variance
- Errors
- Experiment Configuration

Every workbook includes enough configuration metadata to identify:

- profile name and version;
- engine;
- document representation;
- selected dimensions;
- selected judges;
- repetitions;
- evaluation mode;
- timestamps;
- failed task count.

Credentials and sensitive environment values are never exported.

## Security boundaries

- Tauri commands are allowlisted and narrowly scoped.
- The frontend cannot execute arbitrary commands.
- PDF inputs are read-only.
- Temporary directories contain only the current task package.
- Evaluation-engine credentials remain under provider ownership. The approved shared Scout/Opik
  credentials may live in the private internal app resource for trusted distribution.
- Authentication status is inspected through supported provider interfaces.
- Logs redact tokens, environment variables, and credential paths.
- Public URL intake rejects non-HTTP(S) schemes.
- Downloaded documents must pass file-type and size validation.

## Relationship to the existing website

The web application at `../web` is a reference source for:

- Evaluation Profile semantics;
- the default Venture Pitch Review profile;
- rubric and judge structures;
- evaluator prompt behavior;
- scoring logic;
- output normalization;
- visual design language.

It is not a runtime dependency for the new desktop application.

The desktop project does not use:

- website authentication;
- Supabase;
- website API routes;
- teams;
- cohorts;
- submission records.

## Known implementation decisions still requiring approval

- The secure transport for Android monitoring outside the home.
- Whether provider executables may be bundled as signed application sidecars.
- The final Claude authentication path for external distribution.
- The exact OAuth scope required for recursive Google Drive folder intake after a least-privilege prototype.

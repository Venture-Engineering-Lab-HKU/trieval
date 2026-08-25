# Trieval Desktop — Final Product Plan

## Status

This document is the approved product plan for a new, standalone Tauri project.

Implementation was authorized on 2026-07-27 with macOS as the first target, a shared Android-capable codebase, SQLite persistence, nontechnical browser-based provider connection flows, Google Drive intake, and multiple export formats.

### Implementation checkpoint — 2026-07-27

The initial vertical slice now includes:

- a packaged Tauri macOS application shell;
- a responsive Android-sized monitoring interface;
- Rust-owned SQLite migrations and seed data;
- a bundled Venture Pitch Review profile;
- persisted experiment drafts and pause/resume status controls;
- staged document-source, export, profile, and provider-connection screens.

The next implementation slice is native document intake and provider connection adapters. Android project generation still requires Android Studio and the Android SDK/NDK. Monitoring away from the Mac's local network also requires an approved secure relay or private-network transport.

### Implementation checkpoint — 2026-07-28

Local document intake is implemented:

- macOS-native PDF and folder selection;
- one-file and multi-file selection;
- recursive PDF folder discovery;
- structural validation and page counting;
- SHA-256 duplicate detection;
- file-size and invalid-file warnings;
- managed read-only copies per experiment;
- atomic SQLite experiment and document persistence;
- schema migration from version 1 to version 2.

At this document-intake checkpoint, public URL intake, Google Drive intake, provider connections,
and execution were still pending; the next checkpoint records the implemented Codex path.

### Implementation checkpoint — 2026-07-28 (real execution)

The first genuine end-to-end path is implemented and verified:

- demo experiments and browser fake data were removed;
- Codex account state and browser login are driven by the official local app-server;
- the adapter selects a model advertised by the installed Codex version;
- the four-step flow creates exact document × judge × dimension × repetition tasks;
- each task extracts real PDF text, runs in a fresh ephemeral Codex thread, requires strict
  structured output, validates identifiers and score ranges, and checkpoints into SQLite;
- live monitoring, pause, resume, cancel, retry, and restart recovery use persisted queue state;
- completed data is exportable as multi-sheet Excel, CSV, JSON, and PDF;
- an authenticated non-sensitive PDF → Codex → SQLite → all-export-formats integration test
  passed.

Rendered-page/scanned-PDF input, Scout authoring, public URL intake, Google Drive intake, Claude,
and approved Android transport remain later slices. The Visual Deck Quality dimension is disabled
for text-only runs so the product does not pretend that visual evidence was evaluated.

### Implementation checkpoint — 2026-07-28 (Source Pack and Scout profiles)

The first generic profile-authoring path is implemented and verified:

- users can select one or more PDF, XLSX, XLS, XLSB, XLSM, or ODS sources;
- sources are fingerprinted, inspected locally, copied read-only into managed storage, and linked
  through SQLite source-pack records;
- workbooks are read without running macros or fetching external links;
- readable, partially readable, OCR-required, encrypted/damaged, empty, oversized, and unsupported
  cases receive explicit status or recovery messages;
- Scout uses the website-compatible Groq API path through `GROQ_API_KEY`, with
  `openai/gpt-oss-120b` as the default Scout model and Opik tracing configured independently;
- the approved small internal macOS release bundles shared Scout and Opik credentials from a
  Git-ignored private configuration, validates both before packaging, and requires no recipient
  setup;
- the Connections screen contains only Codex and Claude Code, the two user-selectable evaluation
  engines; shared Scout and Opik services remain automatic and do not appear as user connections;
- Codex browser sign-in and Claude Code provider-owned sign-in are available without asking the
  user to enter API keys in TriEval;
- closing and reopening the Scout drawer preserves its active conversation, while Reset, leaving
  Evaluation Profiles, or restarting the app clears the temporary conversation and attachments;
- Scout returns a strict structured profile containing dimensions, subcriteria, evidence
  requirements, score anchors, synthetic judge personas, instructions, assumptions, and outputs;
- every proposed field is editable before saving, and the native validator enforces identifiers,
  compatible scoring scales, 100% weights, judge ranges, and supported outputs;
- approved profiles are versioned in SQLite and are immediately selectable in the real experiment
  wizard;
- a local-only extraction test passed against the supplied workbook, and a live non-sensitive
  synthetic XLSX → Scout → validation → SQLite → reload integration test passed.

Scanned-PDF OCR, Google Drive and public URL source adapters, updating an already-saved profile,
drag-and-drop, and secure Android pairing remain later slices.

### Implementation checkpoint — 2026-07-29 (selectable evaluation engines)

The experiment runner now uses the engine selected by the user instead of forcing Codex:

- the Configure step shows Codex and Claude Code with their current connection state;
- the selected engine is stored in the immutable experiment manifest and attached to every task;
- Codex startup diagnostics are preserved as safe recovery messages instead of being discarded;
- Claude Code runs each task in a fresh non-interactive session with a read-only local PDF,
  locally extracted text, restricted tools, strict JSON instructions, native result validation,
  provider metadata, retries, and SQLite checkpoints;
- the Confirm step and run controls describe the selected engine and document representation;
- a real synthetic PDF → GPT-5.6 Terra medium → SQLite → XLSX/CSV/JSON/PDF integration check
  passed with the current provider-owned ChatGPT sign-in.

### Implementation checkpoint — 2026-08-11 (Codex Team Composition Audit)

A locked, non-scoring team-composition workflow replaces both rejected non-LLM parsers:

- **Team Composition Audit** is a first-class experiment option backed by a read-only system
  profile and Codex only;
- one queued task per PDF runs two independent fresh app-server threads over all ordered rendered
  pages plus extracted text;
- a third fresh thread adjudicates whenever core structured findings differ, and the final record
  remains flagged for human review;
- strict validation requires named people, printed titles, page numbers, evidence, and counts that
  reconcile to the person arrays;
- absent or uncertain team evidence uses `null`, never numeric zero;
- advisor-only people cannot be promoted into the startup founding team or startup C-suite, even
  when their biographies include external CEO or CTO titles;
- female presentation is stored with an explicit visual/textual basis as an observational deck
  code, not as gender identity;
- the result screen exposes every person and page citation, while Excel adds separate deck-summary
  and person-evidence sheets; CSV, JSON, and PDF use the same evidence contract;
- raw independent/adjudication results and thread metadata are checkpointed in SQLite for audit.

The local test checkpoint passed all 53 runnable Rust tests; 18 live-provider/private-data tests
remained intentionally ignored. This establishes the software controls, not extraction accuracy on
the private pitch-deck corpus. No aggregate composition result is valid until a real Codex run is
completed and review flags are resolved.

## Problem statement

Dr. Li needs to run evaluation experiments herself without:

- adding PDFs one at a time;
- repeatedly asking a developer to change rubrics, judges, prompts, or outputs;
- paying avoidable API costs;
- receiving every raw field when she only needs one dimension;
- performing repetitive setup work between experiments.

The product must let her:

1. Create an Evaluation Profile with Scout or through manual editing.
2. Add one PDF, several PDFs, a local folder, public PDF links, or approved Google Drive files and folders.
3. Select only the dimensions, judges, repetitions, and output fields needed for the experiment.
4. Run evaluations through a browser-connected Codex or Claude integration without requiring terminal interaction.
5. Monitor and recover batch runs.
6. Export structured Excel results.
7. Modify a profile, rerun the same materials, and compare evaluation variance.

## Product definition

Trieval Desktop is a local-first Tauri application for designing and running repeatable PDF evaluation experiments. macOS owns the initial evaluation runner. Android initially provides monitoring and lightweight controls for a paired Mac runner.

It is not a desktop copy of the existing TriEval website. The website supplies the established evaluation concepts, default profile, algorithm semantics, and visual direction. Website-only systems such as teams, cohorts, submissions, administration, and Supabase are not copied.

The core product flow is:

```text
Scout and Profile Creation
        ↓
Add Documents
        ↓
Configure Experiment
        ↓
Run Local Batch
        ↓
Review, Export, and Compare
```

## Primary user journey

### 1. Start an experiment

The home screen presents one primary action: **New Experiment**.

The user may:

- build a new Evaluation Profile with Scout;
- create a profile manually;
- use the bundled default profile;
- duplicate and modify a saved profile;
- import a portable profile file.

A saved profile is never required before starting.

### 2. Create the Evaluation Profile

Scout is a central profile-authoring assistant.

The user describes the intended experiment in plain language. Scout asks only essential questions and drafts:

- profile name and purpose;
- evaluation dimensions and subcriteria;
- weights;
- scoring scale and anchors;
- evidence requirements;
- judge personas;
- evaluator instructions;
- desired output fields.

The user reviews the draft in a visual editor, changes it through chat or form controls, and explicitly approves it before saving.

Scout never silently saves or applies changes.

### 3. Add documents

One universal **Add PDFs** area accepts:

- one local PDF;
- multiple selected PDFs;
- a local folder;
- dragged-and-dropped files or folders;
- direct public PDF URLs;
- a public webpage containing links to PDF files.
- user-approved Google Drive PDF files;
- user-approved Google Drive folders containing PDFs.

The document list supports:

- adding more documents later;
- removing documents;
- editing display names without renaming source files;
- search and filtering;
- reordering;
- duplicate detection;
- invalid-file warnings;
- file size and page-count display.

One PDF and 100 PDFs use the same workflow. A single PDF is a batch containing one document.

### 4. Configure the experiment

The user chooses:

- one, several, or all dimensions;
- one, several, or all judges;
- the number of repetitions;
- Efficient or Detailed evaluation mode;
- Codex or Claude as the execution engine;
- required result fields;
- an optional custom output instruction;
- concurrency.

Before execution, the application displays:

- number of documents;
- exact number of evaluation tasks;
- selected dimensions and judges;
- repetition count;
- active execution engine;
- visible authentication category;
- estimated workload;
- a warning when API-key authentication may produce separate usage charges.

The run begins only after user confirmation.

### 5. Run and monitor

The local runner supports:

- live progress per document;
- expandable progress per task;
- controlled concurrency;
- pause;
- resume;
- cancel;
- automatic retry for transient failures;
- retry of selected failed tasks;
- checkpointing after every completed task;
- recovery after the application restarts.

### 6. Review and export

The results screen supports:

- raw and aggregated results;
- filtering and sorting;
- dimension and judge views;
- evidence and reasoning inspection;
- error inspection;
- repeated-run variance;
- comparison by judge, dimension, repetition, profile version, engine, and document.

The user can rerun selected documents or duplicate and revise the profile without rebuilding the experiment manually.

### 7. Excel workbook

Excel output is mandatory. CSV, JSON, and a PDF summary are also required export choices.

The user selects the desired fields before the run. Unrequested fields are not generated merely to hide them later.

The workbook may contain:

- `Summary`
- `Scores`
- `Dimensions`
- `Judges`
- `Evidence`
- `Variance`
- `Errors`
- `Experiment Configuration`

If the user asks for one dimension and only scores, the evaluation prompt and workbook should contain only the relevant fields.

## Default Evaluation Profile

The application includes a bundled **Venture Pitch Review** profile based on the existing website profile.

It is:

- available immediately;
- read-only in its original form;
- duplicable;
- editable after duplication;
- available as a starting template for Scout.

Its default dimensions are:

1. Investor Readiness
2. Evidence & Traction
3. Narrative & Emotion
4. Risk & Execution
5. Visual Deck Quality

Users can also create entirely new profiles.

## Evaluation modes

### Efficient mode

Efficient mode is the default.

```text
task count = documents × judges × repetitions
```

Each task evaluates all selected dimensions together. Only the selected dimensions and requested output fields enter the prompt and response schema.

### Detailed mode

```text
task count = documents × judges × dimensions × repetitions
```

Each dimension is evaluated independently. This is intended for controlled experiments involving dimension isolation or prompt interference.

## Token and cost controls

The application reduces unnecessary usage by:

- sending only selected dimensions;
- requesting only selected output fields;
- using Efficient mode by default;
- showing the task count before execution;
- using fresh isolated evaluations to prevent cross-document memory;
- allowing failed tasks to be retried without rerunning completed tasks;
- detecting and displaying the active authentication category;
- avoiding an application-managed cloud evaluation service.

The application must never claim that a run is free. Actual limits and billing depend on the user's active Codex or Claude authentication.

## Explicit exclusions

The initial product does not include:

- Supabase;
- a cloud database;
- a cloud batch server;
- a public remote-monitoring relay until its security and operating model are approved;
- team or cohort management;
- website submission flows;
- administrator features;
- investor workflow features;
- a second incompatible scoring framework;
- storage or copying of Codex or Claude credentials.

## Two-day implementation target

### Day 1

- Create the Tauri application shell.
- Establish the design system.
- Implement Codex and Claude connection checks.
- Implement the local Evaluation Profile model.
- Bundle the default profile.
- Build Scout-assisted and manual profile creation.
- Add validation and local profile versioning.
- Build universal PDF intake.
- Build experiment configuration and task estimation.

### Day 2

- Implement Codex and Claude execution adapters.
- Implement the local queue and checkpoints.
- Implement retry, pause, resume, and cancellation.
- Normalize and validate structured results.
- Build results and variance views.
- Build multi-sheet Excel export.
- Test single-PDF and multi-PDF runs.
- Produce an installable build for the agreed first operating system.

## Completion criteria

The first product is complete when Dr. Li can:

1. Open the application.
2. Use Scout to create a new Evaluation Profile from one or more local Excel/PDF sources.
3. Review and approve the profile.
4. Add either one PDF or a large PDF collection.
5. Select only one dimension if desired.
6. See the exact planned workload.
7. Run through her local Codex or Claude connection.
8. Pause, resume, or retry the run.
9. Export the requested results to Excel.
10. Modify the profile, rerun the same documents, and compare variance.

## Implementation decisions

Confirmed on 2026-07-27:

1. macOS is the first packaging target.
2. Provider connection must be browser-based and understandable to a nontechnical user; terminal interaction is not part of the product workflow.
3. SQLite stores structured local state.
4. Large files, cached documents, and exports remain in managed application storage rather than SQLite blobs.
5. The proposed source-folder structure in `architecture.md` is approved as the starting point.
6. The initial dependency baseline is Tauri 2, React, TypeScript, Vite, and `rusqlite`.
7. Android is a companion monitoring target; secure outside-the-home connectivity still requires a separately approved transport or relay.

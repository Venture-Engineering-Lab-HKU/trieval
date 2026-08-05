# TriEval Experiment Desktop — Agent Instructions

## Purpose

This folder is a standalone implementation workspace for a Tauri application that lets a nontechnical user create Evaluation Profiles, run single-PDF or bulk-PDF evaluation experiments through Codex or Claude connections, and export or compare structured results.

The first packaging target is macOS. The shared Tauri codebase must remain mobile-capable, with Android initially serving as a monitoring and lightweight-control companion for a Mac runner.

## Required reading

Before proposing changes or writing code, read these files completely:

1. `plan.md`
2. `architecture.md`
3. `design.md`

The web application at `../web` may be inspected as a reference for Evaluation Profile semantics, the default profile, evaluation algorithms, and visual design.

## Current project state

- Planning documents exist and implementation was authorized on 2026-07-27.
- The initial Tauri/React vertical slice, SQLite schema, bundled default profile, responsive monitor, and macOS debug application bundle are implemented.
- Native local PDF intake is implemented for one file, multiple files, and recursive folders, including validation, page counts, SHA-256 duplicate detection, managed copies, and SQLite document records.
- The first genuine Codex path is implemented through the official app-server: account checks, browser login start, compatible model discovery, isolated turns, strict output schemas, checkpoints, monitoring, retries, and structured results.
- XLSX, CSV, JSON, and PDF exports are generated from persisted normalized results.
- Demo experiment seeding and browser fake-data fallbacks were removed in schema version 3.
- The authenticated end-to-end PDF → Codex → SQLite → export integration test passed on 2026-07-28.
- The first packaging target is macOS.
- The Connections screen is limited to the two user-selectable evaluation engines: Codex and
  Claude Code. Shared Scout/Opik configuration is loaded automatically and is not exposed there.
- Codex uses provider-owned browser sign-in. Claude Code connection detection, its provider-owned
  sign-in launcher, and isolated non-interactive evaluation execution are implemented.
- Scout conversations are workspace-session memory only: closing and reopening the Scout drawer
  preserves the active conversation, the visible Reset action clears it on demand, and leaving
  Evaluation Profiles or restarting the app clears chat records and temporary attachments.
- Android monitoring is approved as a companion direction.
- Android project generation is blocked until Android Studio and the Android SDK/NDK are installed.
- SQLite is approved for structured local persistence.
- Google Drive file and folder intake is approved but not implemented in the current local-file vertical slice.
- No remote relay or cloud runner has been approved.

## Approval rule

Application implementation is authorized.

The approved initial dependency baseline is:

1. Tauri 2;
2. React and TypeScript;
3. Vite;
4. Rust-owned SQLite access through `rusqlite`.

Approved for the local document-intake stage on 2026-07-28:

1. the official Tauri dialog plugin;
2. `sha2` for SHA-256 duplicate detection;
3. `lopdf` for structural validation and page counts.

Provider command-line tools must not be exposed as a user workflow. Prefer official embeddable/provider-owned authentication surfaces, including Codex app-server browser authentication. For the approved small trusted internal distribution, Scout's shared `GROQ_API_KEY` and Opik's shared `OPIK_API_KEY` may be packaged as an ignored private app resource so recipients perform no technical setup. This exception does not apply to Google OAuth tokens or evaluation-engine credentials. No credential may be logged, returned to the frontend, committed, or stored in SQLite.

Before adding a dependency outside the initial baseline, explain why it is needed and obtain user approval.

If a proposed feature, folder, dependency, database, service, or architectural direction is not present in the approved documents, explain it and obtain user approval before adding it.

Do not silently expand scope.

## Product invariants

The product must:

- start from the user's experimental goal;
- make Scout central to Evaluation Profile creation;
- allow manual profile editing;
- include a read-only, duplicable default Venture Pitch Review profile;
- accept one PDF, multiple PDFs, folders, drag-and-drop, and approved public PDF URLs;
- accept user-approved Google Drive PDF files and folders;
- treat one PDF and many PDFs as the same document-collection workflow;
- allow one, several, or all evaluation dimensions;
- allow selectable judges and repetitions;
- request only user-selected output fields;
- use local Codex or Claude execution;
- show the planned task count before running;
- provide a recoverable local queue;
- export Excel, CSV, JSON, and a PDF summary;
- support variance comparison;
- keep evaluation-engine credentials under provider ownership and load Scout/Opik keys from the approved private internal app resource, runtime environment override, or operating-system secure credential store.
- provide an Android-friendly monitoring and lightweight-control experience;
- use SQLite for structured local application state and recoverable queue checkpoints.
- treat Scout chat as temporary working memory, not reusable profile history.

## Explicit exclusions

Do not introduce these without new user approval:

- Supabase;
- a cloud batch server;
- a public remote-monitoring relay;
- a cloud evaluation runner;
- website teams, cohorts, submissions, or administration;
- an app-managed provider login;
- storage or copying of provider credentials;
- an incompatible second evaluation-profile format;
- a generic clone of the existing website.

## User-experience principle

Always reason from Dr. Li's perspective.

The successful journey is:

```text
Describe experiment
→ Scout creates profile
→ Review and approve
→ Add one or many PDFs from local files, URLs, or Google Drive
→ Select dimensions and outputs
→ Confirm workload
→ Run
→ Export and compare
```

Do not assume:

- a profile already exists;
- the user always has a folder;
- the user always wants every dimension;
- the user wants every raw result field;
- the user understands model terminology;
- the user can repeat technical setup manually.

## Evaluation integrity

- Every task must be independent by default.
- Never reuse conversational memory across documents, judges, or repetitions.
- Snapshot the full profile and run configuration.
- Record engine and document representation.
- Keep raw results.
- Do not compare results as equivalent when profile, model, judge, prompt, memory, or document representation differs.

## Filesystem and security

- Preserve user documents.
- Never modify source PDFs.
- Use narrowly scoped Tauri commands.
- Do not expose arbitrary shell execution to the frontend.
- Do not read provider credential files.
- Redact secrets and sensitive environment data from logs.
- Validate downloaded files and URL schemes.
- Prefer recoverable, atomic local persistence.

## Working style for the next conversation

1. Summarize the approved plan in a few sentences.
2. Surface any required decision before expanding implementation.
3. Ask for approval only when the decision materially affects the product.
4. After approval, implement in small verifiable stages.
5. Report issues immediately instead of silently changing the plan.
6. Verify single-PDF and bulk-PDF behavior.
7. Keep the user informed about every material scope or architecture change.

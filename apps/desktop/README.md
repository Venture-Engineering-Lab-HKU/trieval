# Trieval Desktop

Trieval Desktop is a local-first research workbench for creating Evaluation Profiles, running repeatable PDF evaluation experiments, and comparing or exporting structured results.

The initial implementation targets macOS. The same Tauri application is designed to provide an Android companion experience for monitoring a paired Mac runner.

## Current testable vertical slice

Implemented:

- responsive desktop workspace and Android-sized monitor interface;
- Rust-owned SQLite database with versioned profiles, experiments, documents, tasks, results, exports, and connection metadata;
- bundled Venture Pitch Review profile with five dimensions and ten judge personas;
- bundled, locked Blind A5/A8 profile matching the official four-dimension 1–7 human rubric;
- real Codex app-server account inspection and provider-owned browser sign-in;
- exact GPT-5.6 Terra / medium validation through `model/list`, with no silent fallback;
- generic profile source packs from PDF, XLSX, XLS, XLSB, XLSM, and ODS;
- local extraction status, OCR/protected-file recovery messages, SHA-256 fingerprints, and managed
  read-only source copies;
- Groq-powered Scout profiles with editable dimensions, subcriteria, score anchors,
  evidence requirements, judges, instructions, assumptions, and result fields;
- native profile validation, SQLite draft/source provenance, versioned saves, and immediate profile
  selection in the experiment wizard;
- four-step experiment configuration with exact task counts;
- a recoverable SQLite task queue with pause, resume, cancellation, retry, and restart recovery;
- configurable execution concurrency from 1 to 20 tasks, with blind A5/A8 runs defaulting to 20;
- one fresh ephemeral Codex thread per evaluation task, including one thread per blind-review rubric;
- ordered 1100 px PDFKit page rendering plus local PDF text extraction, with immutable originals and a per-document page cache;
- hard database phase gates that seal all blind-review rubric tasks before score-blind X/Y classification can begin;
- classification task packages that contain neither rubric results nor A5/A8 truth, with confidence and forced-choice validation;
- strict output schemas, identifier/range validation, raw result retention, and human-compatible blind-review CSV output;
- live task monitoring and structured score, evidence, reasoning, and recommendation views;
- genuine multi-sheet `.xlsx`, CSV, JSON, and PDF report generation;
- native single-file, multi-file, and recursive folder PDF intake;
- structural PDF validation, page counts, file sizes, SHA-256 duplicate detection, and clear rejected-file warnings;
- read-only source handling with unique valid PDFs copied into per-experiment managed storage;
- profile, experiment, result, export, and provider-connection screens;
- packaged release and debug macOS application bundles.

The browser-only preview intentionally contains no fake experiment or provider data. Run the
native application to select local documents and use real provider connections.

Next source and companion stages:

- public URL downloading and Google Drive OAuth/Picker;
- Claude execution;
- OCR support for scanned PDFs whose extracted-text reading aid is empty;
- editing or duplicating an already-saved profile;
- secure remote pairing between Android and the Mac runner.

## Development

Prerequisites:

- Node.js 20 or newer
- pnpm
- Rust
- Apple command-line developer tools

Install and validate:

```sh
pnpm install
pnpm check
pnpm build
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

Run the macOS application:

```sh
pnpm tauri dev
```

## Scout and Opik configuration

Scout uses the same provider configuration as the website. It does not use Codex.

For normal development, copy `.env.example` to `.env.local`, add your own keys locally, and restart
Trieval Desktop. Those values override the internal distribution defaults.

```dotenv
GROQ_API_KEY=
WORKSPACE_ASSISTANT_GROQ_MODEL=openai/gpt-oss-120b

OPIK_API_KEY=
OPIK_WORKSPACE=hku
OPIK_PROJECT_NAME=trieval-scout
OPIK_URL_OVERRIDE=https://www.comet.com/opik/api
```

For a shared internal macOS build, the app owner—not the end user—adds the team's approved keys to:

```text
src-tauri/private/TriEval.shared.env
```

Ordinary development builds and Rust tests do not bundle or require this private
file. `build:internal:mac` supplies the private resource to Tauri only after its
build-time validation succeeds.

The file already exists locally with blank values and is ignored by Git. Do not send its values
through chat or commit them. Package the internal release with:

```sh
pnpm build:internal:mac
```

The internal build stops before packaging if either the Scout or Opik key is blank. It creates and
verifies `src-tauri/target/release/bundle/macos/Trieval Desktop-signed.zip`.
Double-click that ZIP and move the contained app to Applications. The app is ad-hoc signed after
the private resource is bundled and reads that configuration automatically, so the recipient does
not enter keys, edit
files, or use a command line. The values are never returned to the interface, logged, or stored in
SQLite.

Connections contains only the user-selectable evaluation engines: Codex and Claude Code. Codex
opens provider-owned ChatGPT browser sign-in. Claude Code uses the user-level Claude Code
configuration, so a compatible provider selected through CC Switch is used by TriEval; official
Claude sign-in remains provider-owned. Scout and Opik start automatically from the packaged
internal configuration and do not appear as connections.

Scout conversations are temporary workspace memory. Closing and reopening the Scout drawer keeps the
current conversation. Reset clears it immediately; leaving Evaluation Profiles or restarting TriEval
removes local chat messages, pending chat proposals, trace rows, and temporary chat attachments.
Saved evaluation profiles are not removed.

This distribution mode deliberately places the shared credentials inside the `.app` bundle. It is
appropriate only for the approved small, trusted internal group: a recipient with access to the app
bundle can extract them. Rotate the shared keys if a copy leaves that group.

Build an application bundle:

```sh
pnpm tauri build --debug --bundles app
```

The current debug bundle is generated at:

```text
src-tauri/target/debug/bundle/macos/Trieval Desktop.app
```

The current release bundle is generated at:

```text
src-tauri/target/release/bundle/macos/Trieval Desktop.app
```

The verified internal distribution ZIP is generated at:

```text
src-tauri/target/release/bundle/macos/Trieval Desktop-signed.zip
```

The DMG step can require an interactive macOS packaging session; the `.app` bundle is independently
launchable.

Android packaging additionally requires Android Studio, the Android SDK/NDK, and Rust Android targets. Those tools are not installed automatically by this repository.

## Real integration verification

The ignored integration test uses a small generated, non-sensitive PDF and the locally
authenticated Codex app-server. It exercises PDF extraction, structured evaluation, SQLite
checkpointing, and all four exporters:

```sh
cargo test --manifest-path src-tauri/Cargo.toml \
  real_codex_pdf_to_sqlite_to_exports_round_trip -- --ignored --nocapture
```

This is a real provider call and uses the active Codex account. It is not part of the default
offline test suite.

The profile-source integration test creates a synthetic workbook, calls Scout through Groq,
validates the returned profile, saves it locally, and reloads it:

```sh
cargo test --manifest-path src-tauri/Cargo.toml \
  real_source_pack_to_saved_profile_round_trip -- --ignored --nocapture
```

No user document is sent by this test.

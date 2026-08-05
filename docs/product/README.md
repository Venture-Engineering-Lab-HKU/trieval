# Trieval product documentation

Trieval is one evaluation system with two independently deployable product
surfaces:

| Surface | Primary purpose | Persistence | Execution model |
|---|---|---|---|
| [Web application](web-application.md) | Multi-user submission, cohort, rubric, AI-review, and human-review workflows | Supabase PostgreSQL and Storage | Hosted Next.js server routes and external providers |
| [Desktop application](desktop-application.md) | Local research profiles, controlled experiments, blind review, and export | Local SQLite and managed files | Tauri/Rust task runner and provider-owned sessions |

The applications share the Trieval name and research principles, but neither is
a runtime dependency of the other. Shared stable contracts belong in
`packages/`; experimental code and evidence belong in `research/`.

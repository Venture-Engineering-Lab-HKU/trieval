# Team-page coding pipeline

> **Invalidated historical pipeline.** Both the flattened OCR/title parser and
> the later Apple Vision/layout parser were rejected by the reviewer and must
> not be used as composition data. The commands below remain only for audit
> reproducibility.

This pipeline applied a local-only, deterministic team-page and printed-title
parser to the 313 target decks. No pitch deck or derived deck content was
uploaded to an external provider.

```bash
pnpm research:a5-a8:team-pages
```

Aggregate QA is written to `data/processed/a5-a8/team-page-coding-2026-08/`.
Private machine deck/person rows remain under ignored `data/interim`. Their
composition fields are invalidated audit history.

Build the local review application after the machine run:

```bash
pnpm research:a5-a8:team-review
```

The historical review page and comparator remain available for provenance:

```bash
pnpm research:a5-a8:team-compare -- /path/to/a5-a8-team-page-human-review.json
```

The active replacement is **Team Composition Audit** in Trieval Desktop. It
uses two independent full-page Codex reviews plus third-pass adjudication on
structured disagreement. Its evidence contract and validation rules are in
[`../../../../../apps/desktop/plan.md`](../../../../../apps/desktop/plan.md).

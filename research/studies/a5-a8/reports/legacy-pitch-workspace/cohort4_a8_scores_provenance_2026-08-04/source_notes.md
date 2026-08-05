# Source and QA notes

## Reporting job

- Question: What prompt, model, scoring parameters, provenance, and reproducibility information can be recovered for `Cohort 4 - A8 scores.xlsx`?
- Audience: technical.
- Decision supported: determine whether the workbook can be treated as a reproducible AI-generated report and what must be recovered before model attribution or reuse.
- Scope: the named workbook plus adjacent workspace evidence; no attribution is inferred from unrelated later LLM pilot prompts.
- Success criterion: every requested parameter is classified as verified, inferred, unresolved, unknown, or not implemented, with evidence and confidence.

## Required-structure mapping

- Title: artifact title block.
- Technical summary: `technical-summary`.
- Key findings with visual evidence: provenance finding, score-distribution finding/chart, and authorship-style finding/table.
- Scope, data, and metric definitions: `scope-definitions`, score schema, and exact rubric tables.
- Methodology: `methodology` plus the worksheet package inventory.
- Limitations, uncertainty, and robustness: `limitations`.
- Recommended next steps: `recommended-next-steps`.
- Further questions: `further-questions`.

## Report spine

- Decision-useful answer: the workbook does not contain an exact LLM prompt or model configuration and is not self-identifying as an AI run.
- Population: 50 teams, three evaluator tabs, one record per team per evaluator.
- Score denominator: 1,250 numeric score cells; Fanny/Hoss have eight fields per team and Scott has nine.
- Primary evidence: OOXML structure, exact workbook cells, deterministic score summaries, and descriptive comment-language patterns.
- Sensitivity/validation: cross-evaluator comparisons use only the eight shared criteria; Scott's ninth field remains in Scott's all-score distribution and is disclosed.
- Caveat: formulaic text is not forensic model attribution.
- Next step: recover original spreadsheet history and primary chat/API provenance before assigning authorship or model identity.

## Chart contract

- Section: evaluator calibration.
- Analytical question: how differently did the three evaluators use the 1–5 scale?
- Takeaway: score distributions differ materially, so a naive pooled composite is not defensible.
- Family and variant: Comparison & Ranking; grouped vertical bar.
- Data sufficiency: 15 rows at evaluator-by-rating grain, based on 1,250 reviewed score cells.
- Fields: rating (x), share within evaluator (y), evaluator (color), raw and total score counts in tooltip.
- Palette: categorical `blue-orange`; evaluator labels and grouped position provide non-color distinction.
- Final surface: canonical portable HTML report.
- QA surface: packaged enhanced reader at desktop and narrow widths plus semantic fallback.

## Table rationale

Tables are used for exact lookup because the principal task is a provenance audit. A chart is omitted for provenance status, rubric text, score-schema wording, and language-pattern counts because exact wording and evidence classification matter more than visual shape.

## Source inventory

- `Cohort 4 - A8 scores.xlsx`: original workbook, SHA-256 `a75b0fa36951dbda9ca53a9c371c7e2a8c6acb97ea2039d759379b6948eb4637`.
- `evidence/workbook_ooxml_audit.json`: deterministic workbook/package extraction.
- `evidence/analysis_summary.json`: normalized aggregate score and language-pattern checks.

No SQL was used. The extraction and analysis scripts use Python standard-library ZIP, XML, CSV, hashing, and statistics modules. The HTML report is generated from `artifact.json` with the plugin's canonical portable-artifact builder.

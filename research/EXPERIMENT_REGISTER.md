# Trieval experiment register

This is the canonical chronological inventory of the **109 recovered research activities** found across the former VC Deck, pitch-deck workspace, and Trieval desktop workspaces. It intentionally includes failed and partial work; status is part of the evidence.

Generated from [research/catalog/experiments.json](catalog/experiments.json). Rebuild with `pnpm research:build-catalog` and validate with `pnpm research:validate`.

## How to read the statuses

- `complete`: the activity and its audit are complete.
- `complete_with_caveats`: the run completed, but the listed design limitations materially constrain interpretation.
- `planned`: the protocol survives, but no empirical run is recorded.
- `partial`: some planned conditions completed; do not treat it as the intended balanced design.
- `blocked`: the planned empirical run did not produce a usable result.
- `invalidated`: outputs exist, but a later quality audit found that they must not be used as valid findings.

Counts: `blocked` 3 · `complete` 5 · `complete_with_caveats` 84 · `invalidated` 3 · `partial` 11 · `planned` 3

The activity type also matters. Deterministic proxies, smoke tests, compatibility checks, audits, and derived analyses are not presented as equivalent to live scoring experiments.

## Dataset construction and foundational studies

33 recovered activities.

### DATA-001 — 744-file PDF text-extraction audit

- Date: 2026-05-21
- Study: `a5-a8`
- Type: `data_quality_audit`
- Status: `complete_with_caveats`
- Question: How much machine-readable text could be recovered from the collected pitch-deck corpus before comparative analysis?
- Design: Attempted or reused text extraction for every located PDF and recorded word, character, warning, low-text, and failure status.
- Provider/model: Deterministic PDF parsers; no LLM
- Sample: 744 PDF files
- Planned/completed: 744/744
- Result: 221 files parsed normally, 33 reused valid cache, 42 were low-text, 8 reused low-text cache, and 440 failed; recovered 239,131 words and 1,633,912 characters with 29 parser warnings.
- Limitation: A failed text layer does not imply an unreadable visual deck; OCR and direct multimodal PDF inspection were separate paths.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/extract-pdf-text.mjs](studies/a5-a8/pipelines/dataset-and-review/extract-pdf-text.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/pdf-text/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/pdf-text/summary.json)

### DATA-002 — 744-file PDF visual-structure scan

- Date: 2026-05-21
- Study: `a5-a8`
- Type: `data_quality_audit`
- Status: `complete_with_caveats`
- Question: What coarse visual structure was detectable across the collected deck files?
- Design: Fast byte-level scan of all PDFs for embedded images and table signatures.
- Provider/model: Deterministic fast-bytes scanner; no LLM
- Sample: 744 PDF files
- Planned/completed: 744/744
- Result: All 744 files were scanned and 99,364 embedded images were counted; the fast scanner detected no tables.
- Limitation: Byte-level counts are a coarse proxy and cannot establish slide semantics, layout quality, or true table absence.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/extract-pdf-visuals.mjs](studies/a5-a8/pipelines/dataset-and-review/extract-pdf-visuals.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/pdf-visuals/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/pdf-visuals/summary.json)

### DATA-003 — Initial 159-team pitch-comparison dataset

- Date: 2026-05-21
- Study: `a5-a8`
- Type: `dataset_construction`
- Status: `complete_with_caveats`
- Question: Could the 744 collected files be mapped into A5/A8 comparisons for the 159-team roster?
- Design: Roster-to-file matching combined text and visual extraction summaries, confidence labels, and a manual-review queue.
- Provider/model: Deterministic matching and feature extraction; no LLM
- Sample: 159 roster rows; 744 deck files
- Planned/completed: 159/159
- Result: 123 A5 and 144 A8 matches were high confidence; 124 rows needed manual review. Visual counts increased for 84 rows and decreased for 34; word counts increased for 44 and decreased for 34.
- Limitation: Filename matching and extraction proxies were not sufficient to resolve every pair or characterize substantive changes.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/build-pitch-comparison-dataset.mjs](studies/a5-a8/pipelines/dataset-and-review/build-pitch-comparison-dataset.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/pitch-comparison/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/pitch-comparison/summary.json)

### DATA-004 — Original Drive roster and PDF inventory

- Date: 2026-05-25
- Study: `a5-a8`
- Type: `source_inventory`
- Status: `complete`
- Question: Did the original seven Drive folders contain the expected source decks for 159 teams?
- Design: Fetched the roster, traversed seven listed folders, and classified each entry.
- Provider/model: Google Drive inventory tooling; no LLM
- Sample: 159 roster rows; 7 folders; 329 inventory rows
- Planned/completed: 7/7
- Result: All seven folders were listed successfully and contained 314 PDF entries among 329 inventory rows.
- Limitation: Inventory presence alone did not establish correct A5/A8 pairing.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/inventory-drive-roster.mjs](studies/a5-a8/pipelines/dataset-and-review/inventory-drive-roster.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/drive-roster-inventory/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/drive-roster-inventory/summary.json)

### DATA-005 — Original Drive PDF acquisition validation

- Date: 2026-05-25
- Study: `a5-a8`
- Type: `source_validation`
- Status: `complete`
- Question: Were all 314 inventoried source PDFs locally available and structurally valid?
- Design: Downloaded or reused each PDF and validated its header, EOF marker, and parser readability.
- Provider/model: Deterministic downloader and PDF validation; no LLM
- Sample: 314 PDF entries
- Planned/completed: 314/314
- Result: 314 of 314 files validated as PDFs with no missing or invalid files.
- Limitation: Structural validity does not guarantee correct team/version identity or complete page rendering.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/download-drive-pdfs.mjs](studies/a5-a8/pipelines/dataset-and-review/download-drive-pdfs.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/drive-pdf-downloads/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/drive-pdf-downloads/summary.json)

### DATA-006 — Original 159-team pair-readiness audit

- Date: 2026-05-25
- Study: `a5-a8`
- Type: `pairing_audit`
- Status: `complete_with_caveats`
- Question: How many roster teams had a high-confidence A5/A8 pair in the original Drive collection?
- Design: Audited 314 valid PDFs against 159 roster rows and separated ready, manual-review, missing, and unmatched cases.
- Provider/model: Deterministic matching audit; no LLM
- Sample: 159 teams; 314 valid PDFs
- Planned/completed: 159/159
- Result: 112 teams were ready at high confidence; 47 were not ready, comprising 32 missing/unmatched and 15 manual-match cases.
- Limitation: Only high-confidence automatic matches were accepted, so usable manual matches were intentionally left unresolved.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/audit-drive-pdf-pairs.mjs](studies/a5-a8/pipelines/dataset-and-review/audit-drive-pdf-pairs.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/drive-pair-audit/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/drive-pair-audit/summary.json)

### SCI-001 — Gemini direct-PDF sample v1

- Date: 2026-05-25
- Study: `a5-a8`
- Type: `model_smoke_test`
- Status: `complete_with_caveats`
- Question: Could the selected Gemini model inspect complete pitch-deck PDFs and return the requested structured output?
- Design: Direct-PDF inspection of five sample decks with a first-pass structured prompt.
- Provider/model: Gemini 3.5 Flash
- Sample: 5 PDFs
- Planned/completed: 5/5
- Result: All five sample PDF analyses completed successfully.
- Limitation: Compatibility smoke test only; five decks and no accuracy reference.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/analyze-drive-pdf-sample-gemini.mjs](studies/a5-a8/pipelines/dataset-and-review/analyze-drive-pdf-sample-gemini.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/gemini-pdf-sample/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/gemini-pdf-sample/summary.json)

### SCI-002 — Gemini direct-PDF sample v2

- Date: 2026-05-25
- Study: `a5-a8`
- Type: `model_smoke_test`
- Status: `complete_with_caveats`
- Question: Did the revised PDF-review prompt preserve successful structured inspection?
- Design: Second direct-PDF sample of five decks using the revised workbook-oriented extraction prompt.
- Provider/model: Gemini 3.5 Flash
- Sample: 5 PDFs
- Planned/completed: 5/5
- Result: All five revised sample analyses completed successfully.
- Limitation: Small compatibility sample; success is schema completion, not coding validity.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/analyze-drive-pdf-sample-gemini.mjs](studies/a5-a8/pipelines/dataset-and-review/analyze-drive-pdf-sample-gemini.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/gemini-pdf-sample-v2/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/gemini-pdf-sample-v2/summary.json)

### SCI-003 — Gemini five-pair comparison sample

- Date: 2026-05-25
- Study: `a5-a8`
- Type: `model_smoke_test`
- Status: `complete_with_caveats`
- Question: Could Gemini compare paired A5/A8 decks and produce a team-level comparison workbook?
- Design: Five high-confidence team pairs were analyzed as direct PDF pairs.
- Provider/model: Gemini 3.5 Flash
- Sample: 5 A5/A8 pairs
- Planned/completed: 5/5
- Result: All five pair comparisons completed and a review workbook was produced.
- Limitation: Small selected sample without blinded human validation.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/analyze-drive-pdf-pair-sample-gemini.mjs](studies/a5-a8/pipelines/dataset-and-review/analyze-drive-pdf-pair-sample-gemini.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/gemini-pair-sample-v1/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/gemini-pair-sample-v1/summary.json)

### SCI-004 — Gemini 3.5 Flash 112-pair full report

- Date: 2026-05-25
- Study: `a5-a8`
- Type: `full_corpus_analysis`
- Status: `partial`
- Question: What A5-to-A8 changes would the first full direct-PDF analysis identify across all automatically ready pairs?
- Design: Analyzed 224 unique decks and compared 112 high-confidence pairs, retaining deck, team, page, section, and manual-review tables.
- Provider/model: Gemini 3.5 Flash
- Sample: 112 pairs; 224 decks; 4,729 page rows
- Planned/completed: 112/109
- Result: The run produced the full report tables, with 4 failed deck analyses and 3 failed pair comparisons.
- Limitation: Excludes 47 manual/missing pairs and has no human-coded gold standard; model identifier reflects run configuration.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs](studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/final-pitch-deck-report/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/final-pitch-deck-report/summary.json)

### SCI-005 — Gemini 2.5 Flash 112-pair full report

- Date: 2026-06-02
- Study: `a5-a8`
- Type: `full_corpus_analysis`
- Status: `partial`
- Question: Could the full paired-deck report be reproduced with Gemini 2.5 Flash?
- Design: Repeated the 112-pair report pipeline across 224 decks and 4,729 page rows with the specified model.
- Provider/model: Gemini 2.5 Flash
- Sample: 112 pairs; 224 decks; 4,729 page rows
- Planned/completed: 112/108
- Result: The report tables were produced with 6 failed deck analyses and 4 failed pair comparisons.
- Limitation: Same 47-pair source-coverage gap and no adjudicated human truth set.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs](studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/final-pitch-deck-report-gemini-2.5-flash/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/final-pitch-deck-report-gemini-2.5-flash/summary.json)

### SCI-006 — Five-pair 35-variable codebook pilot v1

- Date: 2026-06-03
- Study: `a5-a8`
- Type: `codebook_pilot`
- Status: `partial`
- Question: Could Gemini translate paired decks into the required 35-variable coding schema?
- Design: Coded five selected pairs and ten decks with justifications enabled.
- Provider/model: Gemini 2.5 Flash
- Sample: 5 pairs; 10 decks
- Planned/completed: 5/4
- Result: All deck analyses completed, but one of five pair comparisons failed.
- Limitation: Tiny convenience sample and initial prompt/schema version.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs](studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/demo-5-pitch-codebook-gemini-2.5-flash/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/demo-5-pitch-codebook-gemini-2.5-flash/summary.json)

### SCI-007 — Five-pair 35-variable codebook pilot v2

- Date: 2026-06-03
- Study: `a5-a8`
- Type: `codebook_pilot`
- Status: `complete_with_caveats`
- Question: Did the revised codebook prompt repair the failed pair comparison?
- Design: Re-ran the same five-pair coding pilot after prompt/schema correction.
- Provider/model: Gemini 2.5 Flash
- Sample: 5 pairs; 10 decks
- Planned/completed: 5/5
- Result: All ten deck analyses and all five pair comparisons completed.
- Limitation: Completion on five pairs does not establish coding accuracy or inter-rater reliability.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs](studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/demo-5-pitch-codebook-gemini-2.5-flash-v2/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/demo-5-pitch-codebook-gemini-2.5-flash-v2/summary.json)

### SCI-008 — Five-pair codebook without justifications

- Date: 2026-06-03
- Study: `a5-a8`
- Type: `codebook_pilot`
- Status: `complete_with_caveats`
- Question: Could the 35-variable codebook remain structurally complete when free-text justifications were removed?
- Design: Coded five pairs and ten decks with justification fields disabled.
- Provider/model: Gemini 2.5 Flash
- Sample: 5 pairs; 10 decks
- Planned/completed: 5/5
- Result: All five pair rows completed with no failed deck or pair analyses.
- Limitation: The ablation assessed completion and compactness, not whether unsupported codes became more frequent.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs](studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/demo-5-pitch-codebook-gemini-2.5-flash-no-justifications/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/demo-5-pitch-codebook-gemini-2.5-flash-no-justifications/summary.json)

### SCI-009 — Thirteen-pair manual-match supplement

- Date: 2026-06-03
- Study: `a5-a8`
- Type: `supplemental_coding`
- Status: `complete_with_caveats`
- Question: Could manually resolved source pairs expand the codebook beyond the 112 automatic matches?
- Design: Analyzed 13 reviewed supplement pairs and 26 decks with the no-justification codebook.
- Provider/model: Gemini 2.5 Flash
- Sample: 13 pairs; 26 decks
- Planned/completed: 13/13
- Result: All 13 supplement rows completed with no failed deck or pair analyses.
- Limitation: Pair selection depended on prior manual matching and still left unresolved source gaps.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/build-available-manual-supplement-pair-plan.mjs](studies/a5-a8/pipelines/dataset-and-review/build-available-manual-supplement-pair-plan.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/final-pitch-deck-codebook-gemini-2.5-flash-no-justifications-manual-supplement/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/final-pitch-deck-codebook-gemini-2.5-flash-no-justifications-manual-supplement/summary.json)

### SCI-010 — 125-row Gemini 35-variable codebook

- Date: 2026-06-03
- Study: `a5-a8`
- Type: `full_codebook_run`
- Status: `partial`
- Question: How much of the 159-team roster could be coded after automatic pairs, manual supplements, compression overrides, and direct repair?
- Design: Ran the no-justification codebook on 112 base pairs, added 13 supplements, and applied documented repairs.
- Provider/model: Gemini 2.5 Flash
- Sample: 125 final pair rows; 250 deck instances represented
- Planned/completed: 159/125
- Result: Produced 125 complete rows with no blank variables or failed output rows; 13 were supplements and one was a direct pair-level repair. Thirty-four teams remained missing.
- Limitation: Thirty-two missing/unmatched and two rejected pairs remained; repairs and compression overrides reduce uniformity of execution.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs](studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/final-pitch-deck-codebook-gemini-2.5-flash-no-justifications/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/final-pitch-deck-codebook-gemini-2.5-flash-no-justifications/summary.json)

### DATA-007 — Assignment-list source inventory

- Date: 2026-06-09
- Study: `a5-a8`
- Type: `source_inventory`
- Status: `complete`
- Question: Did the newer assignment-list source improve deck coverage for the 159-team roster?
- Design: Inventoried eight local/Drive folders referenced by the assignment roster.
- Provider/model: Drive inventory tooling; no LLM
- Sample: 159 roster rows; 8 folders; 351 inventory rows
- Planned/completed: 8/8
- Result: All eight folders were listed and 339 PDF entries were found.
- Limitation: Inventory counts included one invalid PDF and potential duplicate/ambiguous source files.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/inventory-drive-roster.mjs](studies/a5-a8/pipelines/dataset-and-review/inventory-drive-roster.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/assignment-list-drive-inventory/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/assignment-list-drive-inventory/summary.json)

### DATA-008 — Assignment-list PDF acquisition validation

- Date: 2026-06-09
- Study: `a5-a8`
- Type: `source_validation`
- Status: `complete_with_caveats`
- Question: Were the 339 assignment-list PDFs structurally usable?
- Design: Downloaded 339 entries and applied PDF header, EOF, and parser checks.
- Provider/model: Deterministic downloader and validation; no LLM
- Sample: 339 PDF entries
- Planned/completed: 339/339
- Result: 338 PDFs validated and one failed header, EOF, and parser checks.
- Limitation: Validation is structural and does not prove pair identity or visual completeness.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/download-drive-pdfs.mjs](studies/a5-a8/pipelines/dataset-and-review/download-drive-pdfs.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/assignment-list-pdf-downloads/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/assignment-list-pdf-downloads/summary.json)

### DATA-009 — Regenerated assignment-list pair audit

- Date: 2026-06-09
- Study: `a5-a8`
- Type: `pairing_audit`
- Status: `complete_with_caveats`
- Question: How many of the 159 assignment-list teams had a valid high-confidence source pair after accounting for the invalid PDF?
- Design: Re-audited the 339-file manifest using only 338 valid PDFs and explicit manual-review categories.
- Provider/model: Deterministic pair audit; no LLM
- Sample: 159 teams; 338 valid PDFs
- Planned/completed: 159/159
- Result: 154 teams were ready and five were not: one invalid-PDF case, two missing/unmatched cases, and two manual-review cases.
- Limitation: Five source decisions still required human resolution.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/audit-drive-pdf-pairs.mjs](studies/a5-a8/pipelines/dataset-and-review/audit-drive-pdf-pairs.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/assignment-list-pair-audit-regenerated/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/assignment-list-pair-audit-regenerated/summary.json)

### SCI-011 — 42-pair assessment codebook and repair run

- Date: 2026-06-09
- Study: `a5-a8`
- Type: `codebook_recovery_run`
- Status: `complete_with_caveats`
- Question: Could the new and rerun subset close the remaining coverage gap for the final 159-team codebook?
- Design: Coded 42 pairs and 84 decks, then directly repaired two failed pair rows; one oversized A8 deck was split into smaller PDF parts.
- Provider/model: Gemini 2.5 Flash
- Sample: 42 pairs; 84 decks
- Planned/completed: 42/42
- Result: The initial run had two failed decks and two failed pairs; both rows were repaired, yielding 42 final rows and zero failed rows.
- Limitation: Two rows used non-uniform repair paths and the split-PDF case may differ from whole-document context.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs](studies/a5-a8/pipelines/dataset-and-review/analyze-final-pitch-deck-report-gemini.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/assessment-42-codebook-gemini-2.5-flash-no-justifications/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/assessment-42-codebook-gemini-2.5-flash-no-justifications/summary.json)

### SCI-012 — Final 159-team codebook merge

- Date: 2026-06-09
- Study: `a5-a8`
- Type: `dataset_merge`
- Status: `complete_with_caveats`
- Question: Could prior reusable rows and the 42-row recovery run be merged into one complete assignment-roster dataset?
- Design: Merged 117 reusable prior rows with 42 new or rerun rows using assignment cohort, team ID, and team name as identity keys.
- Provider/model: Derived from Gemini 2.5 Flash codebook outputs
- Sample: 159 final team rows
- Planned/completed: 159/159
- Result: The merged dataset contains 159 rows, zero blank required cells, zero blank change summaries, and zero duplicate assignment keys.
- Limitation: Structural completeness does not resolve model coding validity or the non-uniform repair history of source rows.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/merge-final-codebook-supplement.mjs](studies/a5-a8/pipelines/dataset-and-review/merge-final-codebook-supplement.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/final-159-codebook-merged-current-assignment/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/final-159-codebook-merged-current-assignment/summary.json)

### DATA-010 — Strict assignment-source mapping

- Date: 2026-06-15
- Study: `a5-a8`
- Type: `source_mapping_audit`
- Status: `complete_with_caveats`
- Question: Which assignment-list deck pairs could be mapped under strict exact, duplicate, and alias rules?
- Design: Applied exact-name, duplicate-hash, full-deck, alias, invalid-file, and manual-review rules to all 159 teams and 339 manifest entries.
- Provider/model: Deterministic Python mapping; no LLM
- Sample: 159 roster rows; 339 manifest rows
- Planned/completed: 159/159
- Result: 154 pairs were ready for coding and five required manual review; the output records how duplicates and aliases were resolved.
- Limitation: Five unresolved cases remained and historical output paths embedded in the summary are machine-specific provenance.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/build_strict_assignment_source_mapping.py](studies/a5-a8/pipelines/dataset-and-review/build_strict_assignment_source_mapping.py)
- Evidence: [data/processed/a5-a8/working-analysis/vcdeck_analysis/strict-assignment-source-mapping/summary.json](../data/processed/a5-a8/working-analysis/vcdeck_analysis/strict-assignment-source-mapping/summary.json)

### SCI-013 — Five-pair structured startup-deck comparison

- Date: 2026-06-18
- Study: `a5-a8`
- Type: `structured_case_series`
- Status: `complete_with_caveats`
- Question: What concrete message, evidence, slide, and design changes appeared in five selected A5/A8 startup pairs?
- Design: Full-page inspection of ten decks with per-pair Markdown, combined JSON, and normalized CSV tables for facts, judgments, slide classes, and quantitative claims.
- Provider/model: Structured human/AI-assisted review; provider identity not attested in surviving package
- Sample: 5 complete pairs; 10 decks
- Planned/completed: 5/5
- Result: All pages were inspected; four of five A8 decks improved the core message, all five changed user-needs framing, four added quantitative evidence, and none supplied a five-year revenue projection.
- Limitation: Small selected case series and surviving package does not independently attest the model/provider execution path.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review](studies/a5-a8/pipelines/dataset-and-review)
- Evidence: [data/raw/a5-a8/source-workspace/startup_pitch_deck_results/combined_results.md](../data/raw/a5-a8/source-workspace/startup_pitch_deck_results/combined_results.md)

### PLAN-001 — Crossed AI-versus-human re-scoring pilot protocol

- Date: 2026-06-22
- Study: `ai-human-rescoring`
- Type: `planned_protocol`
- Status: `planned`
- Question: How should model, persona, and run-to-run variance be separated when re-scoring A5/A8 decks against the two original human rubrics?
- Design: Planned 20 teams × 2 deck waves × 2 rubrics × 5 randomly drawn frozen personas × 5 models × 2 repeats, with fresh stateless calls, identical deck representations, temperature 0.7, strict JSON, raw-response retention, and long-format output; a two-team 800-call plumbing test was recommended first.
- Provider/model: Planned DeepSeek, GPT, Gemini, Claude, and Grok flagship models; exact IDs intentionally left pending confirmation
- Sample: Planned 8,000 calls for 20 teams; optional 800-call plumbing test
- Planned/completed: 8000/0
- Result: No run is recorded. The protocol corrected an earlier confounded one-model-per-persona design into a fully crossed design and specified prerequisites, parse QC, cost logging, and a stop gate before the full 166-team study.
- Limitation: Rubric anchors, Rubric A item count, deck representation, persona seed, team selection, and exact model IDs were explicitly unresolved; this is a retained protocol, not empirical evidence.
- Pipeline: [research/protocols/ai-evaluator-rescoring-pilot.md](protocols/ai-evaluator-rescoring-pilot.md)
- Evidence: [research/protocols/ai-evaluator-rescoring-pilot.md](protocols/ai-evaluator-rescoring-pilot.md)

### SCI-014 — Five-model, five-judge, two-repeat manual LLM pilot

- Date: 2026-07-01
- Study: `a5-a8`
- Type: `manual_multi_model_experiment`
- Status: `complete_with_caveats`
- Question: How did five LLMs score the same ten decks across five investor personas, and were two manual repeats structurally complete?
- Design: Five models × ten decks × five judge personas × two repeats, with raw Markdown outputs normalized and validated into one record table.
- Provider/model: Gemini, GPT, DeepSeek, Kimi, and Grok
- Sample: 500 records
- Planned/completed: 500/500
- Result: All ten model/repeat batches passed 50-record validation. Mean scores were Gemini 76.90, DeepSeek 73.10, GPT 68.76, Kimi 63.24, and Grok 62.61; judge means ranged from 60.24 for financial risk to 74.91 for early-stage vision.
- Limitation: Manual execution, two repeats, ten selected decks, provider/model versions not cryptographically attested, and no human accuracy target.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/build_manual_llm_pilot_kit.py](studies/a5-a8/pipelines/dataset-and-review/build_manual_llm_pilot_kit.py)
- Evidence: [research/studies/a5-a8/reports/manual-llm-pilot/final_llm_pilot_500_records.csv](studies/a5-a8/reports/manual-llm-pilot/final_llm_pilot_500_records.csv)

### SCI-015 — Two-workbook 159-team coding reconciliation

- Date: 2026-07-16
- Study: `a5-a8`
- Type: `reconciliation_audit`
- Status: `complete_with_caveats`
- Question: Were the assignment workbook and the Gemini-generated coding workbook interchangeable?
- Design: Compared roster, schema, every shared numeric field, and team-level disagreement across two 159-row workbooks.
- Provider/model: Derived audit of randomized five-model assignment workbook versus Gemini-coded workbook
- Sample: 159 teams; 40 comparable columns
- Planned/completed: 159/159
- Result: Rosters matched, but zero rows had identical numeric coding; the median team had 12 mismatches and the maximum had 24. Assignment coding marked more added sections, while the Gemini workbook marked more substantive revisions.
- Limitation: The audit did not re-open the original PDFs, so it cannot adjudicate which workbook is correct.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review](studies/a5-a8/pipelines/dataset-and-review)
- Evidence: [data/raw/a5-a8/source-workspace/comparison_output/two_workbook_comparison_2026-07-16/pitch_deck_coding_workbook_comparison_report.md](../data/raw/a5-a8/source-workspace/comparison_output/two_workbook_comparison_2026-07-16/pitch_deck_coding_workbook_comparison_report.md)

### DATA-011 — Official 162-team Drive inventory

- Date: 2026-08-01
- Study: `blind-review`
- Type: `source_inventory`
- Status: `complete`
- Question: What source coverage existed for the official 162-team roster?
- Design: Inventoried eight folders linked by the official roster and classified all entries.
- Provider/model: Drive inventory tooling; no LLM
- Sample: 162 roster rows; 8 folders; 353 inventory rows
- Planned/completed: 8/8
- Result: All eight folders were listed; 340 PDF entries and one subfolder were identified.
- Limitation: Inventory presence did not guarantee successful download or unique pair selection.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/inventory-drive-roster.mjs](studies/a5-a8/pipelines/dataset-and-review/inventory-drive-roster.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/official-162-drive-inventory/summary.json](../data/processed/a5-a8/working-analysis/official-162-drive-inventory/summary.json)

### DATA-012 — Official 162-team Drive download attempt

- Date: 2026-08-01
- Study: `blind-review`
- Type: `source_recovery_attempt`
- Status: `partial`
- Question: Could all 340 official Drive PDFs be acquired and validated directly?
- Design: Downloaded or reused 340 inventory entries and ran structural PDF validation.
- Provider/model: Deterministic downloader and PDF validation; no LLM
- Sample: 340 PDF entries
- Planned/completed: 340/249
- Result: 249 files validated; 90 downloads failed and one downloaded file was invalid, leaving 91 missing or invalid.
- Limitation: Drive access/download failures made this source insufficient for the full official dataset.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/download-drive-pdfs.mjs](studies/a5-a8/pipelines/dataset-and-review/download-drive-pdfs.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/official-162-drive-downloads/summary.json](../data/processed/a5-a8/working-analysis/official-162-drive-downloads/summary.json)

### DATA-013 — Official 162-team ZIP dataset audit

- Date: 2026-08-01
- Study: `blind-review`
- Type: `source_archive_audit`
- Status: `complete_with_caveats`
- Question: Could the official ZIP archive replace the incomplete Drive download as the blind-study source?
- Design: Validated extracted files, assigned cohort/wave labels, audited pair readiness, duplicate candidates, and unmatched files.
- Provider/model: Deterministic archive and PDF audit; no LLM
- Sample: 162 teams; 348 files; 340 PDFs
- Planned/completed: 340/340
- Result: All 340 PDFs validated; 150 teams were immediately ready, 12 had duplicate candidates, and three files were unmatched.
- Limitation: Duplicate candidates required curation before the final 162-pair selection.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/audit-official-zip-dataset.mjs](studies/a5-a8/pipelines/dataset-and-review/audit-official-zip-dataset.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/official-162-zip-audit/summary.json](../data/processed/a5-a8/working-analysis/official-162-zip-audit/summary.json)

### DATA-014 — Official 162-pair blind-review dataset build

- Date: 2026-08-01
- Study: `blind-review`
- Type: `blind_dataset_build`
- Status: `complete_with_caveats`
- Question: Could the curated official archive be transformed into a neutralized 162-pair review set?
- Design: Created seeded neutral filenames for both decks in every official pair and retained a restricted administrative pair key.
- Provider/model: Deterministic dataset builder; no LLM
- Sample: 162 pairs; 324 neutral deck files
- Planned/completed: 324/324
- Result: Created 324 neutral files for 162 pairs with a reproducible assignment seed.
- Limitation: Only filenames and wave-folder paths were concealed; visible PDF content and metadata had not passed a formal redaction workflow.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/build-blind-review-sample.mjs](studies/a5-a8/pipelines/dataset-and-review/build-blind-review-sample.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/blind-review-official-v1/build-summary.json](../data/processed/a5-a8/working-analysis/blind-review-official-v1/build-summary.json)

### DATA-015 — 159-pair blind-review sample build

- Date: 2026-08-01
- Study: `blind-review`
- Type: `blind_dataset_build`
- Status: `complete_with_caveats`
- Question: Could the earlier confirmed 159-team roster be packaged into the same blind-review interface?
- Design: Mapped 159 confirmed pairs to 318 reusable neutral deck files and generated a restricted key.
- Provider/model: Deterministic dataset builder; no LLM
- Sample: 159 pairs; 318 neutral deck files
- Planned/completed: 318/318
- Result: All 318 neutral files were reused and assigned to 159 pairs with a fixed seed.
- Limitation: As with the official build, filename neutralization was not full document-content or metadata redaction.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review/build-blind-review-sample.mjs](studies/a5-a8/pipelines/dataset-and-review/build-blind-review-sample.mjs)
- Evidence: [data/processed/a5-a8/working-analysis/blind-review-sample/build-summary.json](../data/processed/a5-a8/working-analysis/blind-review-sample/build-summary.json)

### PLAN-003 — Thai/English slide-text OCR re-extraction

- Date: 2026-08-09
- Study: `a5-a8`
- Type: `planned_protocol`
- Status: `planned`
- Question: Can the 340-deck corpus be re-exported as an auditable slide-level table that separates native and OCR text and recovers Thai image-borne content?
- Design: Planned extraction of every source page with preserved native text, separate Thai/English OCR, page-level method and character counts, OCR confidence, canonical roster keys, exact source filenames and checksums, blank-page rows, and explicit duplicate-version provenance.
- Provider/model: Deterministic PDF text extraction plus Thai/English OCR; no LLM required
- Sample: Planned 340 PDFs and approximately 6,834 slide rows
- Planned/completed: 6834/0
- Result: No compliant re-run is recorded. The existing 340-file English-only snapshot remains useful provenance but merges native and OCR text and lacks the required page-level confidence and long-table fields.
- Limitation: The referenced prior workbook and machine-coded comparison file are absent; expected page count must be reconciled against selected-version provenance before final delivery.
- Pipeline: [research/protocols/a5-a8-slide-text-ocr-rerun.md](protocols/a5-a8-slide-text-ocr-rerun.md)
- Evidence: [research/studies/a5-a8/evidence/august-2026-team-data-intake/README.md](studies/a5-a8/evidence/august-2026-team-data-intake/README.md)

### DATA-016 — Complete Thai/English slide-level OCR reprocessing

- Date: 2026-08-11
- Study: `a5-a8`
- Type: `data_quality_audit`
- Status: `complete_with_caveats`
- Question: Can every source slide be re-extracted locally with separate native and Thai/English OCR text, page confidence, and version provenance?
- Design: All 340 raw-manifest PDFs were checksum-verified, rendered page by page at 1,600 px, processed with local Tesseract tha+eng, cached per PDF, and aggregated without merging native and OCR text.
- Provider/model: Tesseract 5.5.2 with tessdata_fast Thai plus system English; no LLM
- Sample: 340 source PDF rows; 338 unique contents; 6,834 pages
- Planned/completed: 6834/6834
- Result: 340/340 PDFs and 6,834/6,834 pages completed with zero failures; 5,295 pages contained Thai OCR, 398 pages were recovered by OCR alone, 858 native-sparse pages gained substantive OCR, and mean valid-word confidence was 81.0.
- Limitation: OCR remains imperfect on low-resolution and mixed-layout slides; 146 pages had confidence below 50, and the missing legacy workbook prevented exact old-versus-new row comparison.
- Pipeline: [research/studies/a5-a8/pipelines/slide-text-ocr/run-slide-text-ocr.mjs](studies/a5-a8/pipelines/slide-text-ocr/run-slide-text-ocr.mjs)
- Evidence: [research/studies/a5-a8/evidence/august-2026-team-data-intake/execution-summary.md](studies/a5-a8/evidence/august-2026-team-data-intake/execution-summary.md)

## A5/A8 coding and calibration

23 recovered activities.

### A5A8-001 — Lenkila A5/A8 35-variable coding

- Date: 2026-05-31
- Study: `a5-a8`
- Type: `manual_case_study`
- Status: `complete_with_caveats`
- Question: What substantive and presentational changes occurred between one team's A5 and A8 decks?
- Design: Manual paired-deck coding across 35 variables; 13 A5 slides versus 22 A8 slides.
- Provider/model: Human coding; no LLM
- Sample: 1 paired team; 35 variables
- Planned/completed: 1/1
- Result: A8 added 9 slides and 11 substantively new slide-level items; substantive change 5/5 and surface change 1/5.
- Limitation: Single-case exploratory coding; not generalizable and not a reliability test.
- Pipeline: [research/studies/a5-a8/pipelines/dataset-and-review](studies/a5-a8/pipelines/dataset-and-review)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/lenkila_a5_a8_coding_report.html](studies/a5-a8/evidence/legacy-calibration/lenkila_a5_a8_coding_report.html)

### A5A8-002 — Four-rubric deterministic pitch comparison

- Date: 2026-06-28
- Study: `a5-a8`
- Type: `offline_proxy`
- Status: `complete_with_caveats`
- Question: Could a deterministic evidence proxy detect A5-to-A8 changes under four rubrics?
- Design: Seven paired decks scored by four hand-coded proxy rubrics.
- Provider/model: Deterministic Python proxy; no live LLM
- Sample: 7 pairs × 4 rubrics = 28 comparisons
- Planned/completed: 28/28
- Result: Each rubric showed 5 improving and 2 regressing pairs; mean deltas ranged from +15.2 to +18.9.
- Limitation: Proxy results do not demonstrate production-model validity.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/four_rubric_pitch_results.py](studies/a5-a8/pipelines/legacy-calibration/four_rubric_pitch_results.py)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/four_rubric_pitch_results_2026-06-28](studies/a5-a8/evidence/legacy-calibration/four_rubric_pitch_results_2026-06-28)

### A5A8-003 — Deterministic judge-differentiation proof

- Date: 2026-06-28
- Study: `a5-a8`
- Type: `offline_proxy`
- Status: `complete_with_caveats`
- Question: Can six encoded judge profiles produce differentiated scores?
- Design: Seven pitches × four rubrics × six deterministic judge transforms.
- Provider/model: Deterministic Python proxy; no live LLM
- Sample: 28 panels; 168 judge rows
- Planned/completed: 168/168
- Result: 28/28 panels differentiated; mean within-panel range 12.8.
- Limitation: Engineered score transforms prove code behavior, not live persona fidelity.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/judge_differentiation_probe.py](studies/a5-a8/pipelines/legacy-calibration/judge_differentiation_probe.py)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/judge_differentiation_proof_2026-06-28](studies/a5-a8/evidence/legacy-calibration/judge_differentiation_proof_2026-06-28)

### A5A8-004 — Live LLM judge differentiation

- Date: 2026-06-28
- Study: `a5-a8`
- Type: `live_experiment`
- Status: `complete_with_caveats`
- Question: Do four live LLM judge personas differentiate scores on the same pitches?
- Design: Five pitches × four rubrics × four judges, one call per condition.
- Provider/model: Groq openai/gpt-oss-120b
- Sample: 80 calls
- Planned/completed: 80/79
- Result: 79 valid calls and 1 error; 18/20 panels differentiated (90%); mean panel range 10.7.
- Limitation: One repeat, five decks, one provider; differentiation is not accuracy.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/live_llm_judge_differentiation.mjs](studies/a5-a8/pipelines/legacy-calibration/live_llm_judge_differentiation.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/live_llm_judge_differentiation_2026-06-28](studies/a5-a8/evidence/legacy-calibration/live_llm_judge_differentiation_2026-06-28)

### A5A8-005 — Full-scale anchored scoring algorithm

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `live_experiment`
- Status: `complete_with_caveats`
- Question: Would full-scale score anchors improve score distribution while preserving judge differentiation?
- Design: Five pitches × four rubrics × four judges with a revised anchored prompt.
- Provider/model: Groq openai/gpt-oss-120b
- Sample: 80 calls
- Planned/completed: 80/80
- Result: Mean 37.4, mean panel range 14.1, 95% differentiated; distribution health still failed.
- Limitation: Prompt algorithm remained strongly low-scoring; no human gold standard.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/live_llm_score_health_algorithms.mjs](studies/a5-a8/pipelines/legacy-calibration/live_llm_score_health_algorithms.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/live_score_health_algorithms_2026-06-29](studies/a5-a8/evidence/legacy-calibration/live_score_health_algorithms_2026-06-29)

### A5A8-006 — Evidence-ledger scoring algorithm

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `live_experiment`
- Status: `complete_with_caveats`
- Question: Would an explicit evidence ledger improve score health?
- Design: Five pitches × four rubrics × four judges with ledger-first prompting.
- Provider/model: Groq openai/gpt-oss-120b
- Sample: 80 calls
- Planned/completed: 80/80
- Result: Mean 38.9, mean panel range 9.4, 85% differentiated; distribution health still failed.
- Limitation: One small deck set and no external validity target.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/live_llm_score_health_algorithms.mjs](studies/a5-a8/pipelines/legacy-calibration/live_llm_score_health_algorithms.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/live_score_health_algorithms_2026-06-29](studies/a5-a8/evidence/legacy-calibration/live_score_health_algorithms_2026-06-29)

### A5A8-007 — Stage-relative scoring algorithm

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `live_experiment`
- Status: `complete_with_caveats`
- Question: Would stage-relative instructions repair compressed low scores?
- Design: Five pitches × four rubrics × four judges with stage-relative anchors.
- Provider/model: Groq openai/gpt-oss-120b
- Sample: 80 calls
- Planned/completed: 80/80
- Result: Mean 34.2, mean panel range 11.1, 100% differentiated; score health still failed.
- Limitation: Differentiation improved while absolute calibration worsened.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/live_llm_score_health_algorithms.mjs](studies/a5-a8/pipelines/legacy-calibration/live_llm_score_health_algorithms.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/live_score_health_algorithms_stage_temperament_2026-06-29](studies/a5-a8/evidence/legacy-calibration/live_score_health_algorithms_stage_temperament_2026-06-29)

### A5A8-008 — Temperament-aware scoring algorithm

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `live_experiment`
- Status: `complete_with_caveats`
- Question: Would stronger judge temperament instructions improve spread and usable score range?
- Design: Five pitches × four rubrics × four judges with temperament-specific anchors.
- Provider/model: Groq openai/gpt-oss-120b
- Sample: 80 calls
- Planned/completed: 80/80
- Result: Mean 45.1, mean panel range 20.1, 100% differentiated, but only 2.5% of scores reached 70.
- Limitation: Still failed the stated score-health criterion.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/live_llm_score_health_algorithms.mjs](studies/a5-a8/pipelines/legacy-calibration/live_llm_score_health_algorithms.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/live_score_health_algorithms_stage_temperament_2026-06-29](studies/a5-a8/evidence/legacy-calibration/live_score_health_algorithms_stage_temperament_2026-06-29)

### A5A8-009 — Nine-algorithm post-processing bakeoff

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `derived_analysis`
- Status: `complete_with_caveats`
- Question: Which deterministic post-processing strategy best balances score health, differentiation, version sensitivity, and schema repair?
- Design: Nine algorithms applied to prior live and version-sensitivity outputs.
- Provider/model: Derived from Groq outputs; no new calls
- Sample: 9 algorithms
- Planned/completed: 9/9
- Result: A hybrid calibration + version-delta + schema-repair configuration was labeled the production candidate.
- Limitation: In-sample post-processing comparison; label was provisional, not a production validation.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/algorithm_bakeoff.py](studies/a5-a8/pipelines/legacy-calibration/algorithm_bakeoff.py)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/algorithm_bakeoff_2026-06-29](studies/a5-a8/evidence/legacy-calibration/algorithm_bakeoff_2026-06-29)

### A5A8-010 — Groq calibrated-pipeline benchmark attempt

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `provider_test`
- Status: `blocked`
- Question: Could the calibrated pipeline advance to the larger provider benchmark?
- Design: Health check followed by planned benchmark calls.
- Provider/model: Groq openai/gpt-oss-120b
- Sample: 1 health call
- Planned/completed: 180/1
- Result: The provider returned 403 after the health call, so the benchmark did not run.
- Limitation: No usable comparative result beyond provider-access failure.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/live_calibrated_pipeline_benchmark.mjs](studies/a5-a8/pipelines/legacy-calibration/live_calibrated_pipeline_benchmark.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/calibrated_pipeline_benchmark_2026-06-29](studies/a5-a8/evidence/legacy-calibration/calibrated_pipeline_benchmark_2026-06-29)

### A5A8-011 — OpenAI calibrated-pipeline benchmark

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `live_experiment`
- Status: `complete_with_caveats`
- Question: Does calibrated prompting improve distribution and retain differentiation relative to the current prompt?
- Design: 20 panels: current and calibrated conditions plus validation calls; 180 calls total.
- Provider/model: OpenAI gpt-4o-mini
- Sample: 180 calls
- Planned/completed: 180/180
- Result: Current mean 67.1 versus calibrated 36.0; differentiated panels fell from 75% to 50%; calibration did not advance.
- Limitation: Small in-sample set and prompt-specific comparison.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/live_calibrated_pipeline_benchmark.mjs](studies/a5-a8/pipelines/legacy-calibration/live_calibrated_pipeline_benchmark.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/calibrated_pipeline_openai_benchmark_2026-06-29](studies/a5-a8/evidence/legacy-calibration/calibrated_pipeline_openai_benchmark_2026-06-29)

### A5A8-012 — DeepSeek calibrated-pipeline benchmark

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `live_experiment`
- Status: `partial`
- Question: Does the same calibration transfer to DeepSeek?
- Design: Current and calibrated conditions with validation calls.
- Provider/model: DeepSeek deepseek-chat
- Sample: 180 calls
- Planned/completed: 180/170
- Result: Current mean 41.0; calibrated mean 22.1 across 70 valid calibrated calls with 10 errors; differentiation fell from 85% to 30%.
- Limitation: Ten invalid calibrated calls and poor transfer; did not advance.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/live_calibrated_pipeline_benchmark.mjs](studies/a5-a8/pipelines/legacy-calibration/live_calibrated_pipeline_benchmark.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/calibrated_pipeline_deepseek_benchmark_2026-06-29](studies/a5-a8/evidence/legacy-calibration/calibrated_pipeline_deepseek_benchmark_2026-06-29)

### A5A8-013 — Provider pipeline comparison

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `derived_analysis`
- Status: `complete_with_caveats`
- Question: How did current and calibrated pipelines compare across OpenAI, DeepSeek, and the available Groq reference?
- Design: Synthesis of completed provider benchmark summaries.
- Provider/model: OpenAI, DeepSeek, Groq historical reference
- Sample: 5 provider/pipeline summaries
- Planned/completed: 5/5
- Result: Calibration depressed both OpenAI and DeepSeek distributions and reduced differentiation.
- Limitation: No new calls; provider runs were not perfectly symmetric because Groq was blocked.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/build-provider-comparison-report.mjs](studies/a5-a8/pipelines/legacy-calibration/build-provider-comparison-report.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/provider_pipeline_comparison_2026-06-29](studies/a5-a8/evidence/legacy-calibration/provider_pipeline_comparison_2026-06-29)

### A5A8-014 — OpenAI distribution bakeoff

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `derived_analysis`
- Status: `complete_with_caveats`
- Question: Could deterministic transforms improve the 80-call OpenAI distribution?
- Design: Five post-processing algorithms evaluated on the same live outputs.
- Provider/model: Derived from OpenAI gpt-4o-mini
- Sample: 5 algorithms over 80 outputs
- Planned/completed: 5/5
- Result: The current direct scores had the strongest distribution-health result; transforms reduced health.
- Limitation: In-sample and no human-calibrated target distribution.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/openai_distribution_bakeoff.mjs](studies/a5-a8/pipelines/legacy-calibration/openai_distribution_bakeoff.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/openai_distribution_bakeoff_2026-06-29](studies/a5-a8/evidence/legacy-calibration/openai_distribution_bakeoff_2026-06-29)

### A5A8-015 — Multimodal PDF pipeline bakeoff

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `live_experiment`
- Status: `complete_with_caveats`
- Question: Is direct multimodal PDF evaluation stronger than Gemini evidence extraction followed by an OpenAI judge?
- Design: Five PDFs × four rubrics × four judges for each of two pipelines.
- Provider/model: Gemini 2.5 direct PDF; Gemini evidence to OpenAI judge
- Sample: 160 planned results
- Planned/completed: 160/159
- Result: Direct PDF: 79 valid, mean 63.6, 90% differentiated. Two-stage: 80 valid, mean 55.3, 25% differentiated.
- Limitation: Five PDFs and one run per cell; pipeline components confounded.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/multimodal_pdf_pipeline_bakeoff.mjs](studies/a5-a8/pipelines/legacy-calibration/multimodal_pdf_pipeline_bakeoff.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/multimodal_pdf_pipeline_bakeoff_2026-06-29](studies/a5-a8/evidence/legacy-calibration/multimodal_pdf_pipeline_bakeoff_2026-06-29)

### A5A8-016 — Gemini direct-PDF Stage 1: first 20 PDFs

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `live_experiment`
- Status: `complete_with_caveats`
- Question: Does the direct-PDF pipeline maintain health at a larger batch size?
- Design: 20 PDFs × four rubrics × four judges.
- Provider/model: Gemini direct PDF
- Sample: 320 calls
- Planned/completed: 320/317
- Result: 317 valid, 3 errors; mean 62.5, mean panel range 16.8, 83.8% differentiated.
- Limitation: No human benchmark and one repeat per cell.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/multimodal_pdf_pipeline_bakeoff.mjs](studies/a5-a8/pipelines/legacy-calibration/multimodal_pdf_pipeline_bakeoff.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/stage1_gemini_direct_20_pdf_2026-06-29](studies/a5-a8/evidence/legacy-calibration/stage1_gemini_direct_20_pdf_2026-06-29)

### A5A8-017 — Gemini direct-PDF Stage 1: next 15 PDFs

- Date: 2026-06-29
- Study: `a5-a8`
- Type: `live_experiment`
- Status: `complete_with_caveats`
- Question: Does performance persist on the next tranche?
- Design: 15 PDFs × four rubrics × four judges.
- Provider/model: Gemini direct PDF
- Sample: 240 calls
- Planned/completed: 240/238
- Result: 238 valid, 2 errors; mean 62.1, mean panel range 16.2, 81.7% differentiated; visual grounding 100% by run criteria.
- Limitation: Visual-grounding metric is automated and not a human accuracy label.
- Pipeline: [research/studies/a5-a8/pipelines/legacy-calibration/merge_stage1_gemini_direct_reports.mjs](studies/a5-a8/pipelines/legacy-calibration/merge_stage1_gemini_direct_reports.mjs)
- Evidence: [research/studies/a5-a8/evidence/legacy-calibration/stage1_gemini_direct_next15_2026-06-29](studies/a5-a8/evidence/legacy-calibration/stage1_gemini_direct_next15_2026-06-29)

### ARCH-001 — Evaluation architecture safety validation

- Date: 2026-07-09
- Study: `model-reliability`
- Type: `offline_validation`
- Status: `complete_with_caveats`
- Question: Do gating, abstention, prompt-injection, and provenance controls behave as designed?
- Design: Five deterministic validation cases with proof outputs.
- Provider/model: Offline validation harness
- Sample: 5 cases
- Planned/completed: 5/5
- Result: 5/5 cases and proofs passed.
- Limitation: Software-control validation, not an LLM scoring-accuracy experiment.
- Pipeline: [research/studies/model-reliability/pipelines/architecture-validation/validate-evaluation-architecture.mjs](studies/model-reliability/pipelines/architecture-validation/validate-evaluation-architecture.mjs)
- Evidence: [apps/web/reports/evaluation-architecture-validation](../apps/web/reports/evaluation-architecture-validation)

### PLAN-002 — Team-page visual coding and human-machine validation

- Date: 2026-08-09
- Study: `a5-a8`
- Type: `planned_protocol`
- Status: `planned`
- Question: Can founding-team, advisor, title, and C-suite composition be coded reliably from rendered A5/A8 team pages, including image-only pages?
- Design: Planned 20-deck human reference pilot across four cohorts with at least three image-only pages, followed by the same 20 decks under a stateless multimodal model, an 85% exact-agreement gate on founding-team count, a 313-deck full frame after approval, and a seeded 30-deck second-human reliability sample.
- Provider/model: Human coding plus one planned multimodal model; exact provider model and returned version are not yet locked
- Sample: Planned 313 deck rows; 20-deck human-machine pilot; 30-deck independent second-coder sample
- Planned/completed: 313/0
- Result: No coding run is recorded. The protocol preserves the deck-level codebook, adds an auditable person-level table for named C-suite analysis, and makes the unresolved gender construct and 10-versus-20 pilot conflict explicit.
- Limitation: The old machine team-information file is absent; model identity, pilot sample, gender rule, and C-suite dictionary still require confirmation before empirical coding.
- Pipeline: [research/protocols/a5-a8-team-page-coding.md](protocols/a5-a8-team-page-coding.md)
- Evidence: [research/studies/a5-a8/evidence/august-2026-team-data-intake/README.md](studies/a5-a8/evidence/august-2026-team-data-intake/README.md)

### A5A8-018 — Local full-frame team-page composition preprocessing

- Date: 2026-08-11
- Study: `a5-a8`
- Type: `full_corpus_analysis`
- Status: `invalidated`
- Question: What provisional team-page, founding-team, advisor, printed-title, and explicit C-suite structure can be recovered across the 313 target decks without uploading private decks?
- Design: A checksum-backed 156-A5/157-A8 frame was processed with a deterministic bilingual OCR/title heuristic; all rows were reconciled to person records and packaged with the original PDFs in a local manual-review application, including a deterministic 10-A8 comparison pilot.
- Provider/model: Local bilingual OCR/title heuristic v1; no external model calls
- Sample: 313 target decks across 157 teams; 10-A8 manual comparison pilot prepared
- Planned/completed: 313/313
- Result: The run was structurally complete but failed semantic review. A reviewer found founding-team counts wrong in all three decks checked (0/3 exact), including false zeros and a case where advisors were detected while the founding team was missed. All composition counts and aggregates are withdrawn.
- Limitation: Flattened OCR lost slide layout and card context; the review UI also prefilled unvalidated guesses. The OCR/source inventory remains valid, but no team-page, founder, advisor, C-suite, female, or aggregate composition value from this run may be used.
- Pipeline: [research/studies/a5-a8/pipelines/team-page-coding/run-team-page-coding-local.mjs](studies/a5-a8/pipelines/team-page-coding/run-team-page-coding-local.mjs)
- Evidence: [research/studies/a5-a8/evidence/august-2026-team-data-intake/execution-summary.md](studies/a5-a8/evidence/august-2026-team-data-intake/execution-summary.md)

### A5A8-019 — Local rendered-page team composition recovery candidate

- Date: 2026-08-11
- Study: `a5-a8`
- Type: `full_corpus_analysis`
- Status: `invalidated`
- Question: Can rendered-slide layout, local text boxes, face rectangles, and heading context recover team composition without repeating false-zero and advisor/founder errors?
- Design: All 313 target decks were revisited across 1,847 rendered candidate pages using local Apple Vision OCR/face rectangles, spatial name-title binding, page-heading classification, explicit advisor overrides, and null abstentions. Prior visual page analyses supplied page-location hints for 202 decks, while every page of the deterministic 10-A8 gate decks was rendered; all resulting evidence pages are packaged in a blank-field manual review HTML.
- Provider/model: Apple Vision on-device text recognition and face rectangles plus deterministic spatial parser; no external calls
- Sample: 313 target decks; 1,847 rendered pages; candidate withdrawn before the planned 10-A8 semantic gate
- Planned/completed: 313/313
- Result: The candidate produced 129 high-confidence and 70 medium-confidence parser dispositions and 114 abstentions without zero emissions, but the reviewer reported that the replacement was still a failure and rejected non-LLM interpretation as untrustworthy. Every composition field remains withdrawn.
- Limitation: The candidate never passed a semantic accuracy gate. Development spot checks cannot establish corpus validity, and no team-page, founder, advisor, C-suite, female-presentation, or aggregate composition value from this run may be used.
- Pipeline: [research/studies/a5-a8/pipelines/team-page-coding/run-team-page-vision-local.mjs](studies/a5-a8/pipelines/team-page-coding/run-team-page-vision-local.mjs)
- Evidence: [research/studies/a5-a8/evidence/august-2026-team-data-intake/execution-summary.md](studies/a5-a8/evidence/august-2026-team-data-intake/execution-summary.md)

### A5A8-020 — Codex Team Composition Audit desktop workflow validation

- Date: 2026-08-11
- Study: `a5-a8`
- Type: `software_validation`
- Status: `complete_with_caveats`
- Question: Can Trieval Desktop enforce an LLM-only, evidence-bound team-composition workflow that prevents false-zero absence and advisor-to-founder or advisor-to-C-suite promotion?
- Design: A locked system profile queues one audit per PDF. Each audit performs two independent fresh Codex app-server threads over every ordered rendered page plus extracted text; core disagreement triggers a third fresh-thread adjudication. Strict structured-output and application validators require page-linked people, printed titles, reconciled counts, null absence, advisor separation, uncertainty flags, and pass-level provenance. Queue, validator, schema, and export behavior were covered by local automated tests.
- Provider/model: Codex app-server workflow configured for gpt-5.6-terra with medium reasoning; implementation checkpoint used no live provider calls
- Sample: One synthetic queue-planning fixture, four targeted team-audit validator/schema tests, one evidence-export test, and the full 71-test Rust suite
- Planned/completed: 6/6
- Result: The desktop workflow now rejects numeric zero for absent teams, rejects advisor C-suite promotion, verifies exact page coverage and count reconciliation, compares independent structured passes, flags adjudicated disagreement, and exports deck-level plus person-level evidence. All 53 runnable Rust tests passed; 18 provider/private-data tests remained intentionally ignored.
- Limitation: This validates software controls, not extraction accuracy on the private deck corpus. No trusted team-composition dataset or aggregate finding exists until the provider-backed run is executed and its disagreement flags are reviewed.
- Pipeline: [apps/desktop/src-tauri/src/codex.rs](../apps/desktop/src-tauri/src/codex.rs)
- Evidence: [apps/desktop/plan.md](../apps/desktop/plan.md)

### A5A8-021 — Full A8 Codex visual team composition audit

- Date: 2026-08-11
- Study: `a5-a8`
- Type: `full_corpus_analysis`
- Status: `complete_with_caveats`
- Question: What team, founding-team, printed-title, C-suite, advisor, and female-presentation composition is shown across every locally available A8 pitch deck when the complete page images are interpreted by independent LLM passes?
- Design: All 157 locally available A8 PDFs were rendered page by page at 1,100 px and processed by two independent fresh Codex threads over every ordered page image plus extracted text. Structured disagreement triggered a third fresh-thread visual adjudication. Application validators enforced page-linked named rosters, printed titles, roster-derived counts, null rather than false-zero absence, advisor separation, and explicit review flags. Thirteen initially rejected structured outputs were rerun after deterministic normalization of empty absence counts, repeated cards, expanded C-suite wording, and roster-derived totals.
- Provider/model: Codex app-server; gpt-5.6-terra; medium reasoning; 2 independent visual passes per PDF plus 1 adjudication pass on disagreement
- Sample: 157 A8 PDFs; every rendered page reviewed; 157 completed deck audits; 0 failed tasks
- Planned/completed: 157/157
- Result: The run completed 157/157 decks with zero failed tasks. It identified 151 decks with a team page, 5 without a team page, and 1 uncertain roster; 695 team members, 129 founding-team members, 348 startup C-suite members, 80 advisors, and 263 female-presenting team members were recorded. Eighty-nine decks matched exactly across the first two passes, 68 required third-pass adjudication, and 70 total decks remain in the manual-review queue.
- Limitation: The 70 review-flagged decks remain provisional until manual confirmation, including all third-pass adjudications and visible but unreadable rosters. Female-presentation is an observational deck code rather than gender identity. The corpus contains 157 locally available A8 PDFs rather than 162, so five teams have no A8 PDF in this source set.
- Pipeline: [apps/desktop/src-tauri/src/codex.rs](../apps/desktop/src-tauri/src/codex.rs)
- Evidence: [research/reports/team-composition-a8-visual-audit/report.html](reports/team-composition-a8-visual-audit/report.html)

## Model reliability and sensitivity

41 recovered activities.

### MR-001 — Seven-deck stratified selection

- Date: 2026-07-22
- Study: `model-reliability`
- Type: `data_preparation`
- Status: `complete_with_caveats`
- Question: Which compact deck sample spans cohorts and visual-density conditions for reliability testing?
- Design: Seven A8 decks selected from 99 candidates; four representation variants built per deck.
- Provider/model: No scoring model
- Sample: 7 of 99 decks; 28 PDF variants
- Planned/completed: 7/7
- Result: A fixed seven-deck manifest and original/text-layout/linear-text/visuals-only variants were produced.
- Limitation: Purposive sample, not statistically representative.
- Pipeline: [research/studies/model-reliability/pipelines/core/select-trieval-decks.mjs](studies/model-reliability/pipelines/core/select-trieval-decks.mjs)
- Evidence: [research/studies/model-reliability/evidence/deck-manifest.json](studies/model-reliability/evidence/deck-manifest.json)

### MR-002 — Gemini screening smoke test

- Date: 2026-07-22
- Study: `model-reliability`
- Type: `smoke_test`
- Status: `complete_with_caveats`
- Question: Could the experiment schema and provider path complete two initial cells?
- Design: Two conditions before releasing the larger screening run.
- Provider/model: Gemini 3 Flash preview / 3.6-era endpoint
- Sample: 2 cells
- Planned/completed: 2/2
- Result: Both cells completed and the screening run was approved.
- Limitation: Technical smoke test only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-experiment.mjs](studies/model-reliability/pipelines/core/run-trieval-experiment.mjs)
- Evidence: [research/studies/model-reliability/evidence/smoke-approved](studies/model-reliability/evidence/smoke-approved)

### MR-003 — Initial model/prompt/persona/representation screening

- Date: 2026-07-22
- Study: `model-reliability`
- Type: `screening_experiment`
- Status: `complete_with_caveats`
- Question: Which experimental factors materially change rubric scores?
- Design: 175 planned conditions: model 35, prompt 35, persona 77, representation 28; one repeat per condition.
- Provider/model: Five model configurations plus prompt/persona/representation factors
- Sample: 183 result records; 182 unique conditions
- Planned/completed: 175/176
- Result: Model mean gap 15.4; prompt range 2.7; risk-persona gap 16.3; original-to-linear representation delta -13.1.
- Limitation: One repeat, extra provider attempts, and seven failed records; screening estimates were not final effects.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-experiment.mjs](studies/model-reliability/pipelines/core/run-trieval-experiment.mjs)
- Evidence: [research/studies/model-reliability/evidence/run](studies/model-reliability/evidence/run)

### MR-004 — Initial multi-provider smoke

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `provider_test`
- Status: `partial`
- Question: Which provider adapters complete the common schema?
- Design: Fifteen planned provider/model conditions.
- Provider/model: OpenAI, Gemini, Anthropic, DeepSeek, Tinker
- Sample: 15 attempts
- Planned/completed: 15/3
- Result: 3 successes and 12 failures exposed adapter, format, and access issues.
- Limitation: Technical compatibility run; failures are not model-quality results.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/provider-pilot/initial-smoke](studies/model-reliability/evidence/provider-pilot/initial-smoke)

### MR-005 — Initial provider smoke retry

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `provider_test`
- Status: `partial`
- Question: Did targeted adapter fixes recover failed providers?
- Design: Six retry conditions.
- Provider/model: Multiple provider adapters
- Sample: 6 attempts
- Planned/completed: 6/3
- Result: 3 successes and 3 failures.
- Limitation: Small technical retry only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/provider-pilot/initial-smoke-retry](studies/model-reliability/evidence/provider-pilot/initial-smoke-retry)

### MR-006 — DeepSeek format debug

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `provider_test`
- Status: `blocked`
- Question: Would an isolated format change resolve DeepSeek parsing?
- Design: One debug condition.
- Provider/model: DeepSeek
- Sample: 1 attempt
- Planned/completed: 1/0
- Result: The attempt failed, leading to a revised formatter.
- Limitation: No scoring result.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/provider-pilot/deepseek-format-debug](studies/model-reliability/evidence/provider-pilot/deepseek-format-debug)

### MR-007 — DeepSeek fixed smoke

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `provider_test`
- Status: `complete_with_caveats`
- Question: Did the revised DeepSeek formatter work?
- Design: Three fixed-format conditions.
- Provider/model: DeepSeek
- Sample: 3 attempts
- Planned/completed: 3/3
- Result: 3/3 calls completed.
- Limitation: Technical compatibility only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/provider-pilot/initial-smoke-deepseek-fixed](studies/model-reliability/evidence/provider-pilot/initial-smoke-deepseek-fixed)

### MR-008 — GPT tier and reasoning-effort pilot

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `pilot_experiment`
- Status: `complete_with_caveats`
- Question: Which GPT configuration offers the best reliability/cost balance?
- Design: Thirty conditions spanning service tier and reasoning effort.
- Provider/model: GPT-5.6 Terra and Sol configurations
- Sample: 30 calls
- Planned/completed: 30/30
- Result: Terra medium was selected; it matched Sol closely with lower cost and strong reliability in the pilot.
- Limitation: Pilot sample and selection criterion, not a universal model ranking.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/provider-pilot/gpt-tier-effort-pilot](studies/model-reliability/evidence/provider-pilot/gpt-tier-effort-pilot)

### MR-009 — Prompt-complexity pilot

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `pilot_experiment`
- Status: `complete_with_caveats`
- Question: Which prompt framing is most repeatable before the full prompt screen?
- Design: Two decks × five prompts × three repeats.
- Provider/model: Gemini
- Sample: 30 calls
- Planned/completed: 30/30
- Result: Anchored prompting was most stable in the pilot.
- Limitation: Two-deck pilot; later full screen did not preserve every direction.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/provider-pilot/prompt-complexity-pilot](studies/model-reliability/evidence/provider-pilot/prompt-complexity-pilot)

### MR-010 — Persona screening pilot

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `pilot_experiment`
- Status: `complete_with_caveats`
- Question: Which persona attributes create the largest score movement?
- Design: Two decks × 13 personas, one run each.
- Provider/model: Gemini
- Sample: 26 calls
- Planned/completed: 26/26
- Result: Risk tolerance produced the largest pilot gap.
- Limitation: One repeat and two decks.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/provider-pilot/persona-screening-pilot](studies/model-reliability/evidence/provider-pilot/persona-screening-pilot)

### MR-011 — Claude/Inkling compatibility smoke v1

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `provider_test`
- Status: `partial`
- Question: Could Claude and Inkling adapters complete the common schema?
- Design: Six provider compatibility conditions.
- Provider/model: Claude and Inkling/Tinker
- Sample: 6 attempts
- Planned/completed: 6/1
- Result: 1 success and 5 failures led to adapter changes.
- Limitation: No model-quality inference.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/provider-pilot/claude-inkling-compatibility-smoke](studies/model-reliability/evidence/provider-pilot/claude-inkling-compatibility-smoke)

### MR-012 — Claude/Inkling compatibility smoke v2

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `provider_test`
- Status: `complete_with_caveats`
- Question: Did the repaired adapters complete reliably?
- Design: Six repaired compatibility conditions.
- Provider/model: Claude and Inkling/Tinker
- Sample: 6 attempts
- Planned/completed: 6/6
- Result: 6/6 conditions completed.
- Limitation: Technical compatibility only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/provider-pilot/claude-inkling-compatibility-smoke-v2](studies/model-reliability/evidence/provider-pilot/claude-inkling-compatibility-smoke-v2)

### MR-013 — Gemini seven-deck baseline

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `benchmark`
- Status: `complete_with_caveats`
- Question: What are Gemini's level, repeatability, and deck separation under the shared design?
- Design: Seven decks × three judges × three repeats.
- Provider/model: Gemini 3.5 Flash
- Sample: 63 calls
- Planned/completed: 63/63
- Result: Mean 58.35; repeat SD 1.88; between-deck SD 8.20; recorded cost $0.465.
- Limitation: Seven purposively selected decks and no human gold standard.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/full-baseline/gemini/shared-7deck-baseline](studies/model-reliability/evidence/full-baseline/gemini/shared-7deck-baseline)

### MR-014 — GPT seven-deck baseline

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `benchmark`
- Status: `complete_with_caveats`
- Question: What are GPT's level, repeatability, and deck separation under the shared design?
- Design: Seven decks × three judges × three repeats.
- Provider/model: GPT-5.6 Terra medium
- Sample: 63 calls
- Planned/completed: 63/63
- Result: Mean 51.10; repeat SD 0.98; between-deck SD 5.90; recorded cost $0.830.
- Limitation: Seven purposively selected decks and no human gold standard.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/full-baseline/openai/shared-7deck-baseline](studies/model-reliability/evidence/full-baseline/openai/shared-7deck-baseline)

### MR-015 — Claude seven-deck baseline

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `benchmark`
- Status: `complete_with_caveats`
- Question: What are Claude's level, repeatability, and rubric separation under the shared design?
- Design: Seven decks × three judges × three repeats.
- Provider/model: Claude Sonnet 5
- Sample: 63 calls
- Planned/completed: 63/63
- Result: Mean 43.91; repeat SD 1.56; rubric spread 10.97; recorded cost $1.089.
- Limitation: Seven purposively selected decks and no human gold standard.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/full-baseline/anthropic/shared-7deck-baseline](studies/model-reliability/evidence/full-baseline/anthropic/shared-7deck-baseline)

### MR-016 — DeepSeek seven-deck baseline

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `benchmark`
- Status: `complete_with_caveats`
- Question: What are DeepSeek's level, repeatability, and deck separation under the shared design?
- Design: Seven decks × three judges × three repeats.
- Provider/model: DeepSeek V4 Pro
- Sample: 63 calls
- Planned/completed: 63/63
- Result: Mean 46.44; repeat SD 0.74; between-deck SD 4.01; recorded cost $0.092.
- Limitation: Seven purposively selected decks and no human gold standard.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/full-baseline/deepseek/shared-7deck-baseline](studies/model-reliability/evidence/full-baseline/deepseek/shared-7deck-baseline)

### MR-017 — Inkling seven-deck baseline

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `benchmark`
- Status: `complete_with_caveats`
- Question: What are Inkling's level, repeatability, and deck separation under the shared design?
- Design: Seven decks × three judges × three repeats.
- Provider/model: Inkling 64K medium via Tinker
- Sample: 63 calls
- Planned/completed: 63/63
- Result: Mean 49.47; repeat SD 1.49; between-deck SD 3.66; recorded cost $0.904; first-pass completion 88.9% before recovery.
- Limitation: Recovered completion masks lower first-pass reliability; no human gold standard.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/full-baseline/tinker/shared-7deck-baseline](studies/model-reliability/evidence/full-baseline/tinker/shared-7deck-baseline)

### MR-018 — Full Gemini prompt screen

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `live_experiment`
- Status: `complete_with_caveats`
- Question: How much do five prompt frames affect scores and repeatability across all seven decks?
- Design: Seven decks × five prompts × three repeats.
- Provider/model: Gemini
- Sample: 105 calls
- Planned/completed: 105/105
- Result: Prompt means ranged 52.3–56.6; engineered prompting had repeat SD 1.39 versus 2.46 for plain prompting.
- Limitation: Single model; prompt directions did not fully transfer cross-model.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/full-prompt/gemini-7deck-5prompt](studies/model-reliability/evidence/full-prompt/gemini-7deck-5prompt)

### MR-019 — Full Gemini persona screen

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `live_experiment`
- Status: `complete_with_caveats`
- Question: Which persona attributes systematically alter scores across seven decks?
- Design: Seven decks × 13 personas, one run per condition.
- Provider/model: Gemini
- Sample: 91 calls
- Planned/completed: 91/91
- Result: Risk-tolerant minus risk-averse was +15.11 with 100% direction; British minus Hong Kong Chinese was -3.83 consistently; gender and age were inconsistent.
- Limitation: One repeat per persona; ethnicity result is a potential bias signal, not a causal demographic claim.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/full-persona/gemini-7deck-persona-screen](studies/model-reliability/evidence/full-persona/gemini-7deck-persona-screen)

### MR-020 — Gemini prior-memory experiment

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `live_experiment`
- Status: `partial`
- Question: Does exposure to earlier evaluation summaries shift subsequent deck scores?
- Design: Five decks; forward/reverse order × memory/no-memory × three repeats.
- Provider/model: Gemini
- Sample: 60 planned calls
- Planned/completed: 60/59
- Result: Average prior-memory effect +1.03 (CI -1.08 to 3.17); mean absolute cell effect 4.45.
- Limitation: One missing cell, five decks, and confidence interval crosses zero.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-memory-experiment.mjs](studies/model-reliability/pipelines/core/run-trieval-memory-experiment.mjs)
- Evidence: [research/studies/model-reliability/evidence/memory/gemini-5deck-sequences](studies/model-reliability/evidence/memory/gemini-5deck-sequences)

### MR-021 — Gemini risk/ethnicity persona confirmation

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `confirmation_experiment`
- Status: `partial`
- Question: Do the risk and ethnicity signals persist with repeats across seven decks?
- Design: Seven decks × four focal personas × three repeats.
- Provider/model: Gemini
- Sample: 84 planned conditions
- Planned/completed: 84/17
- Result: 41 records were written: 17 successes and 24 failures, covering only decks 1–4 before credits/resources were exhausted.
- Limitation: Incomplete and unbalanced; it cannot serve as the planned confirmation.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/persona-confirmation/gemini-risk-ethnicity-7deck](studies/model-reliability/evidence/persona-confirmation/gemini-risk-ethnicity-7deck)

### MR-022 — GPT prompt confirmation

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `confirmation_experiment`
- Status: `complete_with_caveats`
- Question: Does the plain-versus-engineered prompt effect transfer to GPT?
- Design: Two decks × two prompts × three repeats.
- Provider/model: GPT-5.6 Terra medium
- Sample: 12 calls
- Planned/completed: 12/12
- Result: All conditions completed; prompt direction was not stable enough to claim a universal effect.
- Limitation: Two decks only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/cross-model/openai-prompt/plain-vs-engineered](studies/model-reliability/evidence/cross-model/openai-prompt/plain-vs-engineered)

### MR-023 — GPT risk-persona confirmation

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `confirmation_experiment`
- Status: `complete_with_caveats`
- Question: Does risk tolerance shift GPT scores?
- Design: Two decks × risk-tolerant/risk-averse × three repeats.
- Provider/model: GPT-5.6 Terra medium
- Sample: 12 calls
- Planned/completed: 12/12
- Result: Risk-tolerant scores were +6.23 higher on average.
- Limitation: Two decks only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/cross-model/openai-persona/risk-pair](studies/model-reliability/evidence/cross-model/openai-persona/risk-pair)

### MR-024 — Claude prompt confirmation

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `confirmation_experiment`
- Status: `complete_with_caveats`
- Question: Does the plain-versus-engineered prompt effect transfer to Claude?
- Design: Two decks × two prompts × three repeats.
- Provider/model: Claude Sonnet 5
- Sample: 12 calls
- Planned/completed: 12/12
- Result: All conditions completed; prompt direction was not stable enough to claim a universal effect.
- Limitation: Two decks only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/cross-model/anthropic-prompt/plain-vs-engineered](studies/model-reliability/evidence/cross-model/anthropic-prompt/plain-vs-engineered)

### MR-025 — Claude risk-persona confirmation

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `confirmation_experiment`
- Status: `complete_with_caveats`
- Question: Does risk tolerance shift Claude scores?
- Design: Two decks × risk-tolerant/risk-averse × three repeats.
- Provider/model: Claude Sonnet 5
- Sample: 12 calls
- Planned/completed: 12/12
- Result: Risk-tolerant scores were +10.77 higher on average.
- Limitation: Two decks only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/cross-model/anthropic-persona/risk-pair](studies/model-reliability/evidence/cross-model/anthropic-persona/risk-pair)

### MR-026 — DeepSeek prompt confirmation

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `confirmation_experiment`
- Status: `complete_with_caveats`
- Question: Does the plain-versus-engineered prompt effect transfer to DeepSeek?
- Design: Two decks × two prompts × three repeats.
- Provider/model: DeepSeek V4 Pro
- Sample: 12 calls
- Planned/completed: 12/12
- Result: All conditions completed; prompt direction was not stable enough to claim a universal effect.
- Limitation: Two decks only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/cross-model/deepseek-prompt/plain-vs-engineered](studies/model-reliability/evidence/cross-model/deepseek-prompt/plain-vs-engineered)

### MR-027 — DeepSeek risk-persona confirmation

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `confirmation_experiment`
- Status: `complete_with_caveats`
- Question: Does risk tolerance shift DeepSeek scores?
- Design: Two decks × risk-tolerant/risk-averse × three repeats.
- Provider/model: DeepSeek V4 Pro
- Sample: 12 calls
- Planned/completed: 12/12
- Result: Risk-tolerant scores were +3.07 higher on average.
- Limitation: Two decks only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/cross-model/deepseek-persona/risk-pair](studies/model-reliability/evidence/cross-model/deepseek-persona/risk-pair)

### MR-028 — Inkling prompt confirmation

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `confirmation_experiment`
- Status: `complete_with_caveats`
- Question: Does the plain-versus-engineered prompt effect transfer to Inkling?
- Design: Two decks × two prompts × three repeats.
- Provider/model: Inkling 64K medium
- Sample: 12 calls
- Planned/completed: 12/12
- Result: All conditions completed; prompt direction was not stable enough to claim a universal effect.
- Limitation: Two decks only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/cross-model/tinker-prompt/plain-vs-engineered](studies/model-reliability/evidence/cross-model/tinker-prompt/plain-vs-engineered)

### MR-029 — Inkling risk-persona confirmation

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `confirmation_experiment`
- Status: `complete_with_caveats`
- Question: Does risk tolerance shift Inkling scores?
- Design: Two decks × risk-tolerant/risk-averse × three repeats.
- Provider/model: Inkling 64K medium
- Sample: 12 calls
- Planned/completed: 12/12
- Result: Risk-tolerant scores were +6.73 higher on average.
- Limitation: Two decks only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/cross-model/tinker-persona/risk-pair](studies/model-reliability/evidence/cross-model/tinker-persona/risk-pair)

### MR-030 — Gemini one-deck PDF representation smoke

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `representation_test`
- Status: `complete_with_caveats`
- Question: Can Gemini process all four deck representations?
- Design: One deck × four representation variants.
- Provider/model: Gemini
- Sample: 4 calls
- Planned/completed: 4/4
- Result: 4/4 variants completed.
- Limitation: Technical smoke only; no repeats.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs](studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs)
- Evidence: [research/studies/model-reliability/evidence/pdf-representation/gemini/one-deck-smoke](studies/model-reliability/evidence/pdf-representation/gemini/one-deck-smoke)

### MR-031 — GPT one-deck PDF representation smoke

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `representation_test`
- Status: `complete_with_caveats`
- Question: Can GPT process all four deck representations?
- Design: One deck × four representation variants.
- Provider/model: GPT-5.6 Terra medium
- Sample: 4 calls
- Planned/completed: 4/4
- Result: 4/4 variants completed.
- Limitation: Technical smoke only; no repeats.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs](studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs)
- Evidence: [research/studies/model-reliability/evidence/pdf-representation/openai/one-deck-smoke](studies/model-reliability/evidence/pdf-representation/openai/one-deck-smoke)

### MR-032 — GPT two-deck PDF representation screen

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `representation_test`
- Status: `complete_with_caveats`
- Question: How strongly does removing readable text affect GPT scores?
- Design: Two decks × four variants × three repeats.
- Provider/model: GPT-5.6 Terra medium
- Sample: 24 calls
- Planned/completed: 24/24
- Result: Visuals-only scored 22.47 points below original on average; text-preserving variants differed by only a few points.
- Limitation: Two decks; representation construction may alter more than one perceptual feature.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs](studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs)
- Evidence: [research/studies/model-reliability/evidence/pdf-representation/openai/two-deck-screen](studies/model-reliability/evidence/pdf-representation/openai/two-deck-screen)

### MR-033 — Claude one-deck PDF representation smoke

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `representation_test`
- Status: `complete_with_caveats`
- Question: Can Claude process all four deck representations?
- Design: One deck × four representation variants.
- Provider/model: Claude Sonnet 5
- Sample: 4 calls
- Planned/completed: 4/4
- Result: 4/4 final conditions completed after compatibility work.
- Limitation: Seven attempts were recorded for four final conditions; technical smoke only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs](studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs)
- Evidence: [research/studies/model-reliability/evidence/pdf-representation/anthropic/one-deck-smoke](studies/model-reliability/evidence/pdf-representation/anthropic/one-deck-smoke)

### MR-034 — Claude two-deck PDF representation screen

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `representation_test`
- Status: `complete_with_caveats`
- Question: How strongly does removing readable text affect Claude scores?
- Design: Two decks × four variants × three repeats.
- Provider/model: Claude Sonnet 5
- Sample: 24 final calls
- Planned/completed: 24/24
- Result: Visuals-only scored 17.03 points below original on average; 31 attempts were needed for 24 final conditions.
- Limitation: Two decks and retry-dependent completion.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs](studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs)
- Evidence: [research/studies/model-reliability/evidence/pdf-representation/anthropic/two-deck-screen](studies/model-reliability/evidence/pdf-representation/anthropic/two-deck-screen)

### MR-035 — Inkling one-deck PDF representation smoke

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `representation_test`
- Status: `complete_with_caveats`
- Question: Can the Inkling adapter process all four deck representations?
- Design: One deck × four representation variants.
- Provider/model: Inkling 64K medium
- Sample: 4 calls
- Planned/completed: 4/4
- Result: 4/4 variants completed.
- Limitation: Technical smoke only.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs](studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs)
- Evidence: [research/studies/model-reliability/evidence/pdf-representation/tinker/one-deck-smoke](studies/model-reliability/evidence/pdf-representation/tinker/one-deck-smoke)

### MR-036 — Inkling two-deck PDF representation screen

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `representation_test`
- Status: `complete_with_caveats`
- Question: How does representation alter Inkling scores?
- Design: Two decks × four variants × three repeats.
- Provider/model: Inkling 64K medium
- Sample: 24 calls
- Planned/completed: 24/24
- Result: 24/24 final conditions completed and contributed to the combined readable-text effect estimate.
- Limitation: Two decks and provider-specific rasterization path.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs](studies/model-reliability/pipelines/core/run-trieval-pdf-representation.mjs)
- Evidence: [research/studies/model-reliability/evidence/pdf-representation/tinker/two-deck-screen](studies/model-reliability/evidence/pdf-representation/tinker/two-deck-screen)

### MR-037 — SnapPink traction counterfactual

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `counterfactual_experiment`
- Status: `complete_with_caveats`
- Question: Does removing traction evidence affect the evidence-sensitive rubric more than the narrative rubric?
- Design: Three deck variants × three repeats.
- Provider/model: GPT-5.6 Terra medium
- Sample: 9 calls
- Planned/completed: 9/9
- Result: Removing traction reduced overall score by 5.07, evidence strength by 15.33, and narrative by 0.33.
- Limitation: Single deck and a manually constructed counterfactual.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-counterfactual-experiment.mjs](studies/model-reliability/pipelines/core/run-trieval-counterfactual-experiment.mjs)
- Evidence: [research/studies/model-reliability/evidence/counterfactual/gpt-snappink-traction](studies/model-reliability/evidence/counterfactual/gpt-snappink-traction)

### MR-038 — Joint-versus-independent rubric scoring

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `rubric_test`
- Status: `complete_with_caveats`
- Question: Does scoring rubrics separately change results versus one joint response?
- Design: Two decks × five rubrics × three repeats under joint and separate modes.
- Provider/model: GPT-5.6 Terra medium
- Sample: 30 calls
- Planned/completed: 30/30
- Result: Mean absolute joint-versus-separate gap was 5.83; visual quality gap was 10.67.
- Limitation: Two decks and one model.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-rubric-independence.mjs](studies/model-reliability/pipelines/core/run-trieval-rubric-independence.mjs)
- Evidence: [research/studies/model-reliability/evidence/rubric-independence/gpt-two-deck](studies/model-reliability/evidence/rubric-independence/gpt-two-deck)

### MR-039 — Claude Opus ceiling comparison

- Date: 2026-07-25
- Study: `model-reliability`
- Type: `ceiling_test`
- Status: `complete_with_caveats`
- Question: Does the larger Claude tier materially improve calibration or reliability over Sonnet?
- Design: Two decks × three judges × three repeats.
- Provider/model: Claude Opus versus Sonnet reference
- Sample: 18 Opus calls
- Planned/completed: 18/18
- Result: Opus mean 52.1; higher calibration level but similar deck separation/repeatability at about 1.9× cost.
- Limitation: Two decks; not a full model benchmark.
- Pipeline: [research/studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs](studies/model-reliability/pipelines/core/run-trieval-provider-pilot.mjs)
- Evidence: [research/studies/model-reliability/evidence/claude-ceiling/opus-vs-sonnet-two-deck](studies/model-reliability/evidence/claude-ceiling/opus-vs-sonnet-two-deck)

### MR-040 — GPT/Gemini score-mixing analysis

- Date: 2026-07-26
- Study: `model-reliability`
- Type: `derived_analysis`
- Status: `complete_with_caveats`
- Question: Are GPT and Gemini scores interchangeable enough to combine without calibration?
- Design: Matched comparison across seven decks and five rubrics using baseline outputs.
- Provider/model: GPT-5.6 Terra medium and Gemini 3.5 Flash
- Sample: 35 deck-rubric comparisons
- Planned/completed: 35/35
- Result: Median absolute gap 8, maximum 31, and 23/35 band disagreements.
- Limitation: Derived from the same seven-deck baseline; no new calls.
- Pipeline: [research/studies/model-reliability/pipelines/core/analyze-gpt-gemini-score-mixing.mjs](studies/model-reliability/pipelines/core/analyze-gpt-gemini-score-mixing.mjs)
- Evidence: [research/studies/model-reliability/evidence/gpt-gemini-score-mixing](studies/model-reliability/evidence/gpt-gemini-score-mixing)

### MR-041 — Matched reliability and explanatory-effects synthesis

- Date: 2026-07-26
- Study: `model-reliability`
- Type: `derived_analysis`
- Status: `complete_with_caveats`
- Question: Which factors dominate score variation across the finalized experiment suite?
- Design: Matched synthesis of 315 core evaluations plus confirmation and representation studies.
- Provider/model: Gemini, GPT, Claude, DeepSeek, Inkling
- Sample: 315 matched core evaluations
- Planned/completed: 315/315
- Result: Largest reported effects: readable text 19.44, risk persona 15.40, model 8.69, prompt 7.66, memory 5.87, rubric mode 5.83, judge 5.10.
- Limitation: Seven decks, no human truth set, some factors tested on smaller subsets, and effects are not all directly comparable causal estimates.
- Pipeline: [research/studies/model-reliability/pipelines/core/analyze-trieval-full-experiment.mjs](studies/model-reliability/pipelines/core/analyze-trieval-full-experiment.mjs)
- Evidence: [research/studies/model-reliability/evidence/final-report](studies/model-reliability/evidence/final-report)

## Cohort scale evaluation and provenance

5 recovered activities.

### COHORT-001 — Davoy Tech cohort pilot

- Date: 2026-07-26
- Study: `a5-a8`
- Type: `pilot_experiment`
- Status: `complete_with_caveats`
- Question: Can the application pipeline grade one A5/A8 pair with three judges and five rubrics without overlap or retry defects?
- Design: Two PDFs × three judges × five rubrics.
- Provider/model: User-configured GPT-5.6 Terra medium
- Sample: 30 calls
- Planned/completed: 30/30
- Result: No overlaps, retries, or errors; A5 panel 47.7 and A8 panel 49.2.
- Limitation: One team and model identity recorded from user configuration rather than independent provider attestation.
- Pipeline: [research/studies/a5-a8/pipelines/cohort-evaluation/run-cohort-a5-a8-evaluations.mjs](studies/a5-a8/pipelines/cohort-evaluation/run-cohort-a5-a8-evaluations.mjs)
- Evidence: [research/studies/a5-a8/evidence/cohort-evaluation/pilot-results.json](studies/a5-a8/evidence/cohort-evaluation/pilot-results.json)

### COHORT-002 — Thirty-nine-team A5/A8 batch

- Date: 2026-07-26
- Study: `a5-a8`
- Type: `cohort_run`
- Status: `invalidated`
- Question: What score movement appears across the full paired cohort?
- Design: 39 teams × two versions × three judges × five rubrics; 3,042 subcriterion records.
- Provider/model: User-configured model, independently unverified
- Sample: 78 PDFs; 234 assignments; 1,170 rubric cells
- Planned/completed: 1170/1170
- Result: Structurally complete archive: A5 mean 55.60, A8 mean 60.51, delta +4.91. Independent audit found copied rationales and inadequate judge independence, so the scores are not valid final three-judge evaluations.
- Limitation: All 1,014 team/version/subcriterion groups repeated identical reasons and slide references across judges; 86.1% template reasons; median judge range 1.6.
- Pipeline: [research/studies/a5-a8/pipelines/cohort-evaluation/run-cohort-a5-a8-evaluations.mjs](studies/a5-a8/pipelines/cohort-evaluation/run-cohort-a5-a8-evaluations.mjs)
- Evidence: [research/studies/a5-a8/evidence/cohort-evaluation/independent-audit](studies/a5-a8/evidence/cohort-evaluation/independent-audit)

### COHORT-003 — Independent cohort-results audit

- Date: 2026-07-27
- Study: `a5-a8`
- Type: `audit`
- Status: `complete`
- Question: Are the 39-team outputs defensible as independent three-judge evaluations?
- Design: Structural, textual-duplication, variance, retry, and pilot-consistency audit.
- Provider/model: No new model calls
- Sample: 1,014 judge-triplet subcriterion groups; 78 panels
- Planned/completed: 1014/1014
- Result: Audit verdict: needs revision; do not submit as final independent three-judge evaluations. Forty-four of 78 panels had judge range under 2, and one repeated judge/PDF differed by +14.22 from the pilot.
- Limitation: Audit diagnoses output quality but cannot reconstruct provider-side execution.
- Pipeline: [research/studies/a5-a8/pipelines/cohort-evaluation/audit-cohort-work-results.mjs](studies/a5-a8/pipelines/cohort-evaluation/audit-cohort-work-results.mjs)
- Evidence: [research/studies/a5-a8/evidence/cohort-evaluation/independent-audit](studies/a5-a8/evidence/cohort-evaluation/independent-audit)

### COHORT-004 — Isolated-grading rerun attempt

- Date: 2026-07-27
- Study: `a5-a8`
- Type: `rerun_attempt`
- Status: `blocked`
- Question: Can one team be regraded using isolated judge calls to restore independence?
- Design: One team, two PDFs, six planned calls, concurrency three.
- Provider/model: GPT-5.6 Terra medium
- Sample: 6 planned calls
- Planned/completed: 6/0
- Result: The paid-run plan was created, but the audit found 0 completed calls and 0 completed panels.
- Limitation: No empirical output; this is an unfinished rerun attempt.
- Pipeline: [research/studies/a5-a8/pipelines/cohort-evaluation/run-cohort-isolated-grading.mjs](studies/a5-a8/pipelines/cohort-evaluation/run-cohort-isolated-grading.mjs)
- Evidence: [research/studies/a5-a8/evidence/cohort-evaluation/isolated-quality-audit.json](studies/a5-a8/evidence/cohort-evaluation/isolated-quality-audit.json)

### COHORT-005 — Cohort provenance reconciliation

- Date: 2026-08-04
- Study: `a5-a8`
- Type: `audit`
- Status: `complete_with_caveats`
- Question: What can be verified about source decks, model configuration, runtime, and output lineage?
- Design: Cross-file provenance and consistency audit over manifests, run logs, results, and source checksums.
- Provider/model: No new model calls
- Sample: 39 teams; 78 PDFs and associated artifacts
- Planned/completed: 78/78
- Result: The archive is structurally traceable, but model identity remains user-configured/unverified and the result-quality failure remains unresolved.
- Limitation: Provenance completeness cannot repair invalid judge independence.
- Pipeline: [research/studies/a5-a8/pipelines/cohort-evaluation/audit-cohort-work-results.mjs](studies/a5-a8/pipelines/cohort-evaluation/audit-cohort-work-results.mjs)
- Evidence: [research/studies/a5-a8/evidence/cohort-evaluation](studies/a5-a8/evidence/cohort-evaluation)

## Desktop blind-review study

7 recovered activities.

### BLIND-001 — Two-pair technical blind pilot

- Date: 2026-08-02
- Study: `blind-review`
- Type: `pilot_experiment`
- Status: `complete_with_caveats`
- Question: Can the desktop runner execute blinded pair classification and rubric tasks end to end?
- Design: Pairs P001 and P148; 18 fresh-turn tasks.
- Provider/model: One configured AI reviewer
- Sample: 2 pairs; 18 tasks
- Planned/completed: 18/18
- Result: AI classified both pairs correctly; the human classified 1/2. Runtime 350 seconds; 947,857 input and 6,062 output tokens.
- Limitation: Technical pilot only; n=2 is not an accuracy estimate.
- Pipeline: [research/studies/blind-review/pipelines/analyze-blind-pilot.mjs](studies/blind-review/pipelines/analyze-blind-pilot.mjs)
- Evidence: [research/studies/blind-review/evidence/two-pair-pilot/ai-blind-pilot-P001-P148-summary.md](studies/blind-review/evidence/two-pair-pilot/ai-blind-pilot-P001-P148-summary.md)

### BLIND-002 — Ten-pair concurrency-six pilot

- Date: 2026-08-02
- Study: `blind-review`
- Type: `pilot_experiment`
- Status: `complete_with_caveats`
- Question: Does the blind-review architecture complete reliably under moderate concurrency?
- Design: Ten pairs; nine tasks per pair; concurrency six.
- Provider/model: One configured AI reviewer
- Sample: 10 pairs; 90 tasks
- Planned/completed: 90/90
- Result: 0 failures/retries in 8m19s; AI pair accuracy 70% and human pair accuracy 70%.
- Limitation: Small sample and one model/prompt configuration.
- Pipeline: [research/studies/blind-review/pipelines/analyze-blind-pilot.mjs](studies/blind-review/pipelines/analyze-blind-pilot.mjs)
- Evidence: [research/studies/blind-review/evidence/ten-pair-pilot/validated-pilot-report.md](studies/blind-review/evidence/ten-pair-pilot/validated-pilot-report.md)

### BLIND-003 — Five-pair concurrency-twenty stress test

- Date: 2026-08-02
- Study: `blind-review`
- Type: `stress_test`
- Status: `complete_with_caveats`
- Question: Can the runner sustain the intended full-study concurrency without task failure?
- Design: Five pairs; 45 tasks; concurrency twenty.
- Provider/model: One configured AI reviewer
- Sample: 5 pairs; 45 tasks
- Planned/completed: 45/45
- Result: 0 failures in 5m13s.
- Limitation: Operational stress test, not a scoring-quality experiment.
- Pipeline: [research/studies/blind-review/pipelines/analyze-blind-pilot.mjs](studies/blind-review/pipelines/analyze-blind-pilot.mjs)
- Evidence: [research/studies/blind-review/evidence/five-pair-stress/README.md](studies/blind-review/evidence/five-pair-stress/README.md)

### BLIND-004 — P040 PDFKit compatibility check

- Date: 2026-08-02
- Study: `blind-review`
- Type: `compatibility_test`
- Status: `complete_with_caveats`
- Question: Can the text-extraction fallback process the previously problematic P040 pair?
- Design: One pair; nine tasks.
- Provider/model: One configured AI reviewer with PDFKit extraction
- Sample: 1 pair; 9 tasks
- Planned/completed: 9/9
- Result: 9/9 tasks completed with no failure in 32 seconds.
- Limitation: Single-file compatibility result only.
- Pipeline: [research/studies/blind-review/pipelines/extract-pdf-text-pdfkit.js](studies/blind-review/pipelines/extract-pdf-text-pdfkit.js)
- Evidence: [research/studies/blind-review/evidence/p040-compatibility/README.md](studies/blind-review/evidence/p040-compatibility/README.md)

### BLIND-005 — Full 162-pair blind review

- Date: 2026-08-03
- Study: `blind-review`
- Type: `full_study`
- Status: `complete_with_caveats`
- Question: How well does one AI review configuration distinguish A5 from A8 and reproduce human 1–7 trait scores?
- Design: 162 blinded pairs; eight rubric tasks plus one classifier per pair; concurrency twenty.
- Provider/model: One model, prompt, and persona; one repeat
- Sample: 162 pairs; 324 decks; 1,458 tasks; 6,680 pages
- Planned/completed: 1458/1458
- Result: 0 failures/retries in 37.864 minutes. AI pair accuracy 126/162 (77.8%, Wilson 70.8–83.5) versus human 97/162 (59.9%); McNemar p≈0.0000817. Agreement 67.3%, kappa 0.353.
- Limitation: One human, one model/prompt/persona, one repeat; eight decks lacked machine-readable text; classifier advantage does not imply trait-score agreement.
- Pipeline: [research/studies/blind-review/pipelines/analyze-full-blind-study.mjs](studies/blind-review/pipelines/analyze-full-blind-study.mjs)
- Evidence: [research/studies/blind-review/evidence/full-study/validated-study-metrics.json](studies/blind-review/evidence/full-study/validated-study-metrics.json)

### BLIND-006 — AI–human trait-score agreement analysis

- Date: 2026-08-03
- Study: `blind-review`
- Type: `derived_analysis`
- Status: `complete_with_caveats`
- Question: Do AI 1–7 trait scores agree with the human ratings even when pair classification is stronger?
- Design: Trait-level exact agreement, correlations, mean shifts, and distribution comparison over the full study.
- Provider/model: No new calls; full-study outputs
- Sample: 162 paired evaluations across scored traits
- Planned/completed: 162/162
- Result: Exact agreement 25.6–28.7%; correlations 0.198–0.376. AI scored lower on informational, logical, and overall traits; presentational mean was similar. Sixty-five percent of all AI scores were 4 and none were 7.
- Limitation: Single human reference and strong AI score compression prevent a reliability claim.
- Pipeline: [research/studies/blind-review/pipelines/build-detailed-ai-human-report-artifact.mjs](studies/blind-review/pipelines/build-detailed-ai-human-report-artifact.mjs)
- Evidence: [research/studies/blind-review/evidence/full-study/detailed-report-source-notes.md](studies/blind-review/evidence/full-study/detailed-report-source-notes.md)

### BLIND-007 — Score-sequence and compression analysis

- Date: 2026-08-03
- Study: `blind-review`
- Type: `derived_analysis`
- Status: `complete_with_caveats`
- Question: Are scoring sequence and pace associated with the compressed AI score pattern?
- Design: Post-hoc order, range, and pace-proxy analysis over the full run.
- Provider/model: No new calls; full-study outputs
- Sample: 162 pairs
- Planned/completed: 162/162
- Result: Human mean range was 1.44 versus AI 0.69 on the first three traits; the AI distribution was materially more compressed.
- Limitation: Sequence and pace are observational proxies and cannot establish causality.
- Pipeline: [research/studies/blind-review/pipelines/analyze-score-sequence-effects.mjs](studies/blind-review/pipelines/analyze-score-sequence-effects.mjs)
- Evidence: [research/studies/blind-review/evidence/full-study/score-sequence-analysis.json](studies/blind-review/evidence/full-study/score-sequence-analysis.json)

## Evidence boundary

The repository contains complete surviving report trees, structured source workbooks, processed tables and caches, curated evidence, literature PDFs, and reproducibility code. Participant pitch-deck PDFs, rendered-page duplicates, build caches, deployment copies, and provider credentials remain outside version control. Historical evidence files may retain old machine paths as immutable provenance; executable defaults now use repository-relative `data/raw`, `data/interim`, and environment-variable inputs.

The literature library is indexed separately and is not counted as locally executed experiments.

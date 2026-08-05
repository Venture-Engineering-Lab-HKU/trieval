# Strict Assignment Source Mapping

Generated from:

- `pitch_deck_pdf_evaluation_workspace/notes/assignment_list_roster_from_xlsx.csv`
- `pitch_deck_pdf_evaluation_workspace/working_analysis/vcdeck_analysis/assignment-list-pdf-downloads/manifest.csv`

This mapping intentionally does not use the older `comparison_output/pitch_deck_comparison_output/final_pair_plan.csv` as an authority because that plan was built from a different roster/source universe and its team IDs do not match the assignment-list IDs.

## Matching Rules

1. Match only within the A5/A8 Drive folder assigned to the row's cohort/version.
2. Require an exact normalized file-title pattern:
   - `Team {Team Name}-cohort {Cohort}- A5.pdf`
   - `Team {Team Name}-cohort {Cohort}- A8.pdf`
3. Use fuzzy matching only as a diagnostic signal, not as an automatic source of truth.
4. If exact duplicate candidates exist:
   - accept identical hashes;
   - accept the only full deck when the competing exact candidate is a one-page artifact;
   - otherwise mark the row as manual review required.
5. Keep invalid PDFs, missing exact matches, aliases, and unresolved duplicate full decks out of `ready_source_mapping.csv`.

## Outputs

- `strict_source_mapping.csv`: all 159 assignment-list teams with selected/provisional source fields, page counts, hashes, and review reasons.
- `ready_source_mapping.csv`: 154 teams cleared by the strict rules.
- `manual_review_required.csv`: 5 teams that need human confirmation before coding.
- `summary.json`: status counts.

## Manual Review Required

- Cohort 2, Team 64, `@WISE2`: only `@WISE` files exist; likely alias, but not auto-approved.
- Cohort 3, Team 98, `SwagOn`: exact A8 file exists but failed PDF validation.
- Cohort 4, Team 118, `Bio ink Co.,Ltd.`: two plausible A8 full-deck candidates.
- Cohort 4, Team 136, `Meya`: A8 exists, A5 exact match missing.
- Cohort 4, Team 142, `PairCare`: two plausible A8 full-deck candidates.

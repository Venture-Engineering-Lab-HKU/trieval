# Pitch Deck Coding Workbook Comparison

## Executive Summary

- **Recommended output:** submit this as a coding-reconciliation report, not as a pitch-deck design critique. The two files are Excel coding datasets for A5-to-A8 pitch deck changes, not the original pitch deck PDFs.
- **Main result:** the two workbooks agree on the team roster and broad schema, but they disagree substantially on how pitch deck changes were coded.
- **Most important pattern:** `Assignment List (2).xlsx` marks more newly added sections, while `pitch_deck_32_vars.xlsx` marks many more substantial revisions and higher change magnitudes.
- **Submission recommendation:** do not merge or average the two outputs without adjudication. The report should recommend manual review or a single reconciliation rule for high-disagreement variables.

## Files Compared

| Item | `Assignment List (2).xlsx` | `pitch_deck_32_vars.xlsx` |
|---|---:|---:|
| Nonblank team rows | 159 | 159 |
| Team roster match | Same 159 teams | Same 159 teams |
| Columns | 42 | 40 |
| Shared comparable columns | 40 | 40 |
| Extra fields | A5 PDF link, A8 PDF link | None |
| LLM assignment field | Randomized across five models | Gemini for all 159 rows |

The assignment workbook distributes teams across Gemini, DeepSeek, Claude, ChatGPT (GPT-5), and Grok. `pitch_deck_32_vars.xlsx` records Gemini as the actual coding pipeline for every team. This difference matters because the two files should be compared as coding outputs, not as duplicate copies of the same process.

## Headline Findings

| Metric | Result |
|---|---:|
| Teams compared | 159 |
| Roster mismatches | 0 |
| Rows with identical numeric coding | 0 |
| Median numeric mismatches per team | 12 |
| Maximum numeric mismatches for one team | 24 |
| Common comparable fields | 40 |

Every team has at least one numeric coding difference between the two files. The median team has 12 numeric field differences, which means the disagreement is not limited to a few outlier rows.

## Coding Direction Differences

| Coding group | Assignment total | Mine total | Assignment mean per team | Mine mean per team |
|---|---:|---:|---:|---:|
| Added-section flags | 251 | 113 | 1.58 | 0.71 |
| Substantive revision flags | 596 | 1,067 | 3.75 | 6.71 |
| Evidence and strategy flags | 483 | 560 | 3.04 | 3.52 |
| Surface and format flags | 304 | 232 | 1.91 | 1.46 |

The strongest interpretive split is between added sections and revised sections. The assignment workbook is more likely to say a section was newly added. Your workbook is much more likely to say an existing section was substantially revised. This suggests the two workflows applied the codebook differently, especially around the boundary between "added" and "revised."

## Highest-Disagreement Fields

| Field | Type | Assignment value | Mine value | Mismatches | Mismatch rate |
|---|---|---:|---:|---:|---:|
| `slides_with_substantive_new_content` | Count total | 1,583 | 1,366 | 143 | 89.9% |
| `overall_change_magnitude` | Rating average | 3.27 | 4.39 | 125 | 78.6% |
| `surface_change_magnitude` | Rating average | 2.55 | 3.97 | 125 | 78.6% |
| `substantive_change_magnitude` | Rating average | 3.38 | 4.43 | 123 | 77.4% |
| `traction_section_substantially_revised` | Binary total | 22 | 136 | 116 | 73.0% |
| `slide_order_reorganized` | Binary total | 114 | 19 | 101 | 63.5% |
| `visual_design_overhauled` | Binary total | 41 | 114 | 87 | 54.7% |
| `customer_section_substantially_revised` | Binary total | 68 | 137 | 79 | 49.7% |
| `competition_section_substantially_revised` | Binary total | 49 | 108 | 77 | 48.4% |
| `stock_photos_or_logos_added` | Binary total | 81 | 86 | 75 | 47.2% |

The highest-disagreement fields are analytically important: substantive new content, magnitude ratings, traction revisions, visual overhaul, and slide order. These are not cosmetic metadata differences. They directly affect any conclusion about how much the pitch decks changed.

## LLM Assignment Does Not Fully Explain the Gap

| Assignment LLM | Teams | Mean numeric mismatches | Median numeric mismatches | Mean binary mismatches |
|---|---:|---:|---:|---:|
| ChatGPT (GPT-5) | 32 | 11.66 | 11.0 | 7.97 |
| Claude | 32 | 12.62 | 12.5 | 8.91 |
| DeepSeek | 32 | 12.19 | 12.0 | 8.97 |
| Gemini | 32 | 12.41 | 12.0 | 8.88 |
| Grok | 31 | 12.61 | 13.0 | 9.19 |

The average mismatch level is similar across the randomized assignment-model groups. This means the disagreement is probably not caused by one isolated model bucket. The bigger issue is likely the coding definition, prompt, or pipeline interpretation.

## Recommended Submission Framing

The report should make three claims:

1. **Coverage is strong:** both files cover the same 159 teams, so row coverage is not the problem.
2. **Coding consistency is weak:** no team has identical numeric coding across the two files, and high-value interpretation fields differ heavily.
3. **Adjudication is required:** the two outputs should not be treated as interchangeable or merged without reviewing the original deck pairs for the high-disagreement variables.

## Recommended Reconciliation Rule

For submission, use this rule:

> When one workbook codes a change as a newly added section and the other codes it as a substantial revision, review the original A5 and A8 deck pair and apply one documented definition before finalizing the dataset.

This rule is defensible because the largest disagreement pattern is not random. It is concentrated around the difference between "added section" and "substantially revised section."

## Caveats

- This comparison only analyzes the two Excel workbooks in `pitch_deck_pdf_evaluation_workspace/folder`.
- It does not inspect the original A5 and A8 pitch deck PDFs, so it cannot decide which coding output is objectively correct.
- The assignment workbook includes two `NA` and two zero values in each magnitude rating field. Averages treat text `NA` values as missing.
- The report should not claim that one workbook is correct unless the original decks are reviewed directly.

## Practical Output Package

Use this Markdown report as the main submission draft. Use the CSV appendices as supporting evidence if the reader asks for row-level or field-level detail:

- `appendix_field_comparison.csv`: field-level totals and mismatch rates.
- `appendix_team_mismatch_summary.csv`: team-level mismatch counts.

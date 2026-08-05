# Data Dictionary

## pair_identification.csv
- `team_name`: Team/startup name inferred from deck files and visible deck content.
- `a5_file_name`, `a8_file_name`: Source PDF filenames.
- `a5_page_count`, `a8_page_count`: Page counts in the inspected PDFs.
- `were_all_a5_pages_inspected`, `were_all_a8_pages_inspected`: Inspection completion flag.
- `unreadable_or_unclear_pages`: Any page-level readability notes.
- `missing_files`: Missing A5/A8 status.

## deck_facts.csv
One row per team per deck stage. Includes slide counts, page references, business model summary, customers, needs, competitor framing, solution, aesthetics, roadmap, business logic, quantitative evidence, TAM, and 5-year projection.

## a5_vs_a8_judgments.csv
One row per comparison question per team with answer `yes`, `no`, or `unclear`, plus explanation.

## quantitative_evidence_claims.csv
Rows are grouped claim summaries split from the full deck evidence field. The count field preserves the deck-level count used in the evaluation.

## overall_evaluation.csv
One row per team with components added/reduced in A8, overall judgment, improvements, weaknesses, confidence, page references, and manual-check items.

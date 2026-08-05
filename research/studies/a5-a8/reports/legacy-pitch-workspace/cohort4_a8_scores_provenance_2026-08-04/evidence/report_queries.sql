-- Final reviewed datasets for the provenance report.
-- Each SELECT was executed against evidence/report_evidence.sqlite.

SELECT "evaluator", "rating", "score_count", "total_score_cells", "share" FROM "score_distribution" ORDER BY _row_order;

SELECT "evaluator", "teams", "criteria_per_team", "score_cells", "mean_score", "median_score", "population_sd", "minimum_score", "maximum_score", "average_feedback_words" FROM "evaluator_summary" ORDER BY _row_order;

SELECT "evaluator_pair", "teams", "correlation_of_team_mean_scores", "mean_absolute_difference" FROM "pairwise_comparisons" ORDER BY _row_order;

SELECT "evaluator", "comments", "average_words", "generic_opening_count", "generic_opening_rate", "assignment_mention_count", "assignment_mention_rate", "overall_mention_count", "overall_mention_rate" FROM "linguistic_signals" ORDER BY _row_order;

SELECT "criterion", "canonical_key", "fanny_hoss_cell", "fanny_hoss_wording", "scott_cell", "scott_wording", "inclusion" FROM "scoring_schema" ORDER BY _row_order;

SELECT "order", "section", "source_cell", "instruction" FROM "rubric_lines" ORDER BY _row_order;

SELECT "order", "parameter", "status", "recovered_value", "evidence", "confidence" FROM "provenance_parameters" ORDER BY _row_order;

SELECT "sheet", "state", "observed_range", "physical_cells", "nonblank_cells", "formulas", "merged_ranges", "hyperlinks", "data_validations", "conditional_format_blocks" FROM "package_inventory" ORDER BY _row_order;

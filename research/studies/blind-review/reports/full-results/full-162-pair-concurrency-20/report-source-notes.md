# AI vs Human Blind Pitch-Deck Review — Source and Audit Notes

## Reporting job

- Audience: Dr. Li, the project manager, and evaluation stakeholders.
- Question: How did the independent AI evaluation compare with the completed human blind review, how reliable was the execution, and what does the study establish about evaluation variance?
- Decision supported: Whether to use the current AI workflow for chronology classification and how to design the next variance study.
- Assessment: Ready to share with caveats. All reported calculations reconcile to the sealed AI export, the human review CSV, and the official pair key.

## Required structure

1. Executive conclusion and headline KPIs.
2. AI versus human classification accuracy.
3. Paired comparison and confidence calibration.
4. Four-dimension score comparison: informational, logical, presentational, and overall.
5. Execution efficiency and reliability.
6. What this run can and cannot establish about model, prompt, persona, and stochastic variance.
7. Recommended next experiment and caveats.

## Source inventory

- Sealed AI CSV: `ai-blind-162-pair-concurrency-20-run-results.csv`.
- Sealed AI JSON: `ai-blind-162-pair-concurrency-20-run-results.json`.
- Human review: `pitch_deck_pdf_evaluation_workspace/sample_blind_review/blind-review-harsimran.csv`.
- Official truth key: `pitch_deck_pdf_evaluation_workspace/working_analysis/blind-review-official-v1/admin-pair-key.csv`.
- Validated aggregate metrics: `validated-study-metrics.json`.
- Pair-level comparison: `ai-human-pair-comparison.csv`.
- Runnable evidence snapshot: `report-data.sqlite`.
- Raw-export checksums: `SHA256SUMS`.

## Visual map

| Visual | Question | Family | Dataset | Claim | Palette | QA surface |
|---|---|---|---|---|---|---|
| Classification accuracy | Which reviewer selected the true A8 deck more often? | Horizontal bar | `accuracy` | AI 77.8%; human 59.9% | AI blue, human gray | Portable report |
| Paired correctness outcomes | On how many pairs did the reviewers agree or uniquely succeed? | Horizontal bar | `paired_outcomes` | AI-only wins 41; human-only wins 12 | Categorical | Portable report |
| Accuracy by AI confidence | Does self-reported confidence track correctness? | Bar | `confidence` | Confidence 5 reached 96.0% on 50 pairs | Sequential blue | Portable report |
| Mean rubric scores | Are AI and human 1–7 rubric levels comparable? | Grouped bar | `mean_scores` | Means are closest for presentational; AI is lower on the other dimensions | AI blue, human gray | Portable report |
| Score alignment table | How closely do the two reviewers match deck-level scores? | Table | `score_alignment` | Exact agreement is 25.6%–28.7%; correlations are weak | Neutral | Portable report |
| Latency table | How long did evaluation tasks take? | Table | `latency` | Full run completed in 37m54s with zero retries or failures | Neutral | Portable report |

## Validation and reconciliation

- 162 official pairs and 324 decks were present in the AI and human results.
- The AI export contains 1,296 independent rubric tasks plus 162 isolated classifier tasks: 1,458 total.
- AI CSV values reconcile to the raw JSON task records.
- Pair coverage, unique thread-per-task behavior, classifier isolation, and human truth fields all passed.
- No AI task failed or retried; the maximum recorded attempt was 1.
- The original sealed AI CSV, JSON, and PDF still match `SHA256SUMS`.
- Eight of 324 PDFs lacked usable machine-readable text; the evaluator used rendered page images for all pages, preserving slide layout.

## Important omissions and caveats

- This is one model configuration, one locked prompt, one neutral reviewer persona, and one repetition per task. It cannot decompose variance into model, prompt, persona, and stochastic components.
- The four 1–7 dimensions are judgment scores, not objective labels. The report measures AI–human alignment, not absolute score accuracy.
- Human comparison is based on one reviewer; a second independent human reviewer is needed to estimate inter-rater reliability.
- The AI confidence scale is self-reported and should be calibrated on a larger independent sample before it becomes an automation rule.

## Recommended follow-up design

Run a crossed repeated experiment with at least two models, two prompt variants, the intended persona conditions, and three to five independent repetitions per cell. Keep pair/deck as a repeated or random effect, preserve the same isolated-classifier barrier, and add a second human reviewer. This design can separate model, prompt, persona, stochastic, deck/pair, and human-rater contributions.

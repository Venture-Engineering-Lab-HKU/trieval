# Ten-pair concurrent blind-review pilot

## Overall assessment: ready to proceed to the full run

The concurrency-6 pilot completed all 90 tasks for 10 representative official pairs in 8 minutes 19 seconds of experiment wall time. There were no failed tasks, retries, schema failures, or missing outputs. The 80 rubric tasks were sealed before any of the 10 classification tasks started. All 90 results used distinct Codex thread identifiers, and every classifier recorded `scoreAccess=none` and `groundTruthAccess=none`.

The test therefore validates the execution architecture and concurrency setting. Its classification and scoring estimates must still be treated as small-sample results because the 10 pairs were deliberately selected across page-count quantiles rather than randomly sampled.

## Execution results

| Metric | Result |
|---|---:|
| Pairs / decks | 10 / 20 |
| Rubric / classification turns | 80 / 10 |
| Completed / failed / retried | 90 / 0 / 0 |
| Configured concurrency | 6 |
| Effective average concurrency | 4.78 |
| Wall time | 8.31 minutes |
| Throughput | 10.83 tasks/minute |
| Total provider duration | 39.69 minutes |
| Input / cached input / output tokens | 3,682,202 / 1,109,504 / 30,450 |
| Median turn latency | 15.18 seconds |
| P95 turn latency | 147.67 seconds |

P097, with 75 pages in X and 6 pages in Y, generated the long tail: its four X rubric turns took 176–194 seconds and its classifier took 148 seconds. This was expected and did not cause retries or block other workers.

At the same document mix, the projected 162-pair input is approximately 59.7 million tokens. Scaling the observed throughput gives about 2 hours 15 minutes at concurrency 6. For the full dataset, a safer operating range is 2–3 hours at concurrency 6 or roughly 1.75–2.5 hours at concurrency 8, allowing for the 205-page maximum pair and provider variability.

## Classification comparison after seal

The AI predictions, human review, and administrator truth key were joined only after the AI CSV, JSON, and PDF exports had been written.

| Outcome | AI | Human |
|---|---:|---:|
| Correct pairs | 7/10 | 7/10 |
| Accuracy | 70% | 70% |

AI and human selected the same A8 slot on 6/10 pairs. Five pairs were correct for both, two were correct only for AI, two were correct only for the human reviewer, and one was wrong for both. AI confidence averaged 4.0/5; it averaged 4.14 on correct choices and 3.67 on incorrect choices. This is directionally sensible but far too small for confidence calibration claims.

| Pair | Truth | AI guess | AI confidence | Human guess | Outcome |
|---|---:|---:|---:|---:|---|
| P029 | X | X | 3 | Y | AI only correct |
| P036 | Y | X | 4 | Y | Human only correct |
| P055 | Y | Y | 3 | X | AI only correct |
| P059 | X | X | 4 | X | Both correct |
| P082 | Y | X | 3 | Y | Human only correct |
| P097 | X | X | 5 | X | Both correct |
| P124 | Y | Y | 5 | Y | Both correct |
| P137 | Y | Y | 4 | Y | Both correct |
| P142 | X | X | 5 | X | Both correct |
| P162 | Y | X | 4 | X | Both incorrect |

## Score comparison with the human reviewer

| Dimension | AI mean | Human mean | Mean absolute difference | Exact agreement | Within 1 point | Pearson correlation |
|---|---:|---:|---:|---:|---:|---:|
| Informational | 4.15 | 4.80 | 1.35 | 30% | 55% | 0.07 |
| Logical | 4.00 | 4.40 | 1.00 | 30% | 75% | 0.18 |
| Presentational | 3.80 | 4.05 | 1.05 | 25% | 70% | 0.60 |
| Overall | 3.70 | 4.05 | 1.15 | 30% | 60% | 0.18 |

The AI scored more strictly than the human reviewer on every dimension. Presentational scores showed the strongest agreement; informational, logical, and overall correlations were weak in this small sample. These results are useful for detecting a likely scoring-level calibration difference, but the full 162-pair run is required before drawing conclusions about reliability or criterion validity.

## Validation checks

- The AI CSV contains exactly 21 columns and 20 deck rows.
- The JSON contains all 90 raw results and engine metadata records.
- The two-page PDF rendered without clipping, missing pairs, or unreadable text.
- Truth and correctness fields remain absent from the sealed AI exports.
- SHA-256 checksums are stored in `SHA256SUMS`.
- The comparison calculation is reproducible in `scripts/analyze-blind-pilot.mjs` and its machine-readable output is `validated-comparison.json`.

## Recommendation

Proceed with one full 162-pair experiment. Concurrency 6 is now directly validated and is the lowest-risk setting. Concurrency 8 is reasonable if finishing approximately 30–45 minutes sooner is worth accepting a higher chance of transient provider throttling. Do not split the dataset into multiple experiments, because one experiment preserves the global rubric-before-classification barrier.

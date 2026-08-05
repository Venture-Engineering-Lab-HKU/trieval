# Desktop blind-review study

This study evaluates the desktop runner and one AI review configuration on
blinded A5/A8 pairs. The AI sees `X` and `Y`, scores review traits, and predicts
which is the later/improved deck without using the pair label.

## Execution history

1. Two-pair technical pilot: 18/18 tasks; AI 2/2 classifications, human 1/2.
2. Ten-pair concurrency-six pilot: 90/90 tasks, no failures/retries, 8m19s;
   AI and human each 70% pair accuracy.
3. Five-pair concurrency-twenty stress test: 45/45 tasks, no failure, 5m13s.
4. P040 PDFKit compatibility check: 9/9 tasks, no failure, 32 seconds.
5. Full study: 162 pairs, 324 decks, 6,680 pages, and 1,458/1,458 tasks with
   no failure or retry in 37.864 minutes.

## Full-study findings

- AI classification: 126/162 = 77.8% (Wilson 70.8–83.5%).
- Human classification: 97/162 = 59.9%.
- AI-only correct 41, human-only correct 12, both correct 85, both wrong 24.
- McNemar p≈0.0000817; AI-human classification agreement 67.3%; kappa 0.353.
- AI confidence 5 predictions were correct 48/50 (96%).
- Trait-score exact agreement was only 25.6–28.7%, with correlations 0.198–0.376.
- The AI used score 4 for 65% of all ratings and never used 7, showing strong
  score compression.

The classification result and the score-agreement result answer different
questions. Stronger pair classification does not validate absolute trait scores.

## Layout

```text
pipelines/  pilot, full-study, AI-human, sequence, SQLite, and report builders
evidence/   validated aggregate metrics, source notes, checksums, and pilot reports
reports/    pilot, full-run, export, submission, SQLite, and report deliverables
```

Participant PDFs are intentionally not committed. The full surviving report and
desktop output tree is retained alongside aggregate/provenance evidence.
`SHA256SUMS` allows the publication set to be matched to the retained local
archive.

## Required replication

The study has one human reviewer, one model, one prompt, one persona, and one
repeat. The next design should cross at least two models × two prompts × the
intended persona set × three to five repeats and add a second human reviewer with
adjudication. Report classification, ordinal agreement, ranking stability, and
score calibration separately.

# Jev question panel: default Pitch Deck scoring

Since 2026-12-15 the default Pitch Deck panel (the ten default judges `J101`–`J110`
with the built-in Pitch Deck rubric) is scored by the **Jev question panel**. The
previous method, [shared evidence](judge-owned-pitch-agent.md), is kept intact and
can be switched back on in one line. Custom rubrics, custom judges and custom
profiles are not affected by either method.

The method is the one tested on the ten human-graded cohort-4 decks on 2026-12-14
(project files `judge-experiment/2026-12-14-final-result`). On those decks the
panel matched the graders' ranking at 0.88 against 0.70 for the previous method,
picked all three of the graders' top three, and cost about $0.003 a deck against
$0.057. The lead over the previous method rests mostly on one deck, so it is
"about as accurate, more distinct judges, far cheaper", not proven more accurate.

## How a deck is scored

1. **Read once.** Jev (TypeSafe's typed decision model, `jev-1.14.0`) gets one
   request per deck: the PDF's text and every slide as a 1024-pixel JPEG, plus the
   questions. It answers each question independently with a probability for each
   answer level. A single image upload is sent as one slide; a video pitch sends
   its video analysis as text.
2. **The questions.** 20 shared fact questions that every judge answers, plus each
   selected judge's own 6–8 questions (69 in all). Each question sits under one of
   four rubric parts that every judge shares: Novelty, Market, Solution and Team.
   The bank is `question-panel/questions.ts`, generated from the test; edit it only
   with a re-test.
3. **Score in code.** An answer's value is Jev's probability-weighted level divided
   by the top level (0 to 1). Half of a judge's score comes from the shared
   questions with that judge's weights (9 critical, 3 important, 1 minor) and half
   from the judge's own questions, counted equally. Each judge gets a score per
   rubric part (1 + 9 × the weighted mean of its answers) and an overall score,
   the weighted mean of the part scores. The panel score is the mean of the judges'
   overall scores. `scripts/jev-question-panel.test.mjs` checks these numbers
   against the test's results for all ten graded decks.
4. **Write the words.** DeepSeek (`deepseek-flash`, thinking off) gets the deck
   text, the scores and Jev's answers, and writes one comment per judge in that
   judge's voice and one recommendation for each of the five answers that cost the
   deck the most points. It never sets or changes a score. If it fails or has no
   key, the report keeps the scores and shows plain answers instead.

Unanswered questions count for nothing; the rest of their half is reweighted.

## Where it lives

| File | Role |
|---|---|
| `src/lib/evaluation-agent/scoring-config.ts` | **The switch** and every setting of the method. |
| `question-panel/questions.ts` | Question bank, rubric parts, judges' weights. |
| `question-panel/material.ts` | PDF text and slide images (pdf-parse, @napi-rs/canvas). |
| `question-panel/jev.ts` | Jev request, answer parsing, retries. |
| `question-panel/scoring.ts` | Judge, part and panel scores; most costly answers. |
| `question-panel/writer.ts` | DeepSeek prompt and parsing. |
| `question-panel/report.ts` | Saved report rows in the judge-owned shape. |
| `question-panel/run.ts`, `job.ts` | One deck end to end; job snapshot and material. |

`job-runner.ts` picks the method recorded on the job: a job made under
`'jev-questions'` carries `scoring_method: 'jev-questions'` in its model snapshot;
jobs without it use the shared-evidence path. A retry therefore always reruns the
method its job started with, and switching the config never changes a saved report.

## Saved report

Reports use the existing judge-owned contract
(`report_contract_version: judge-owned-pitch-report-jev-questions-v1`), so the
report pages, exports, analytics filters and the review-group category ranking
read them without change. Per judge there is one row per rubric part with its
score, the answers behind it as sub-scores, strengths, concerns and
recommendations, and the judge's DeepSeek comment. As with the previous method,
report pages do not show a judge overall or a panel score; both are saved
(`overall_score` per judge, `average_score` = panel score, and in `raw_response`).
The evidence row's `raw_model_output.question_panel` keeps Jev's answers, token
use, the scores and the writer's status for audit.

Review-group rankings rank each judge × rubric part, as before, and keep reports
of the two methods apart.

## Settings and keys

Everything is in `scoring-config.ts`. Only keys come from the environment:

- `JEV_API_KEY` (required): TypeSafe Jev. Without it the job fails with a clear
  message rather than silently using another method.
- `DEEPSEEK_API_KEY` (optional): the writer. Without it the scores are unchanged
  and the words are plain answers.

## Switch back to the previous method

In `src/lib/evaluation-agent/scoring-config.ts` set

```ts
method: 'shared-evidence' as PitchDeckScoringMethod,
```

New evaluations then use GPT-6 Luna's shared evidence again (needs
`OPENAI_API_KEY`). Nothing else changes and no data migration is needed.

## Try it without the app

```sh
pnpm run smoke:jev-question-panel public/examples/blossomtech.pdf
```

Scores one PDF with the real providers and no database (about $0.004).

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
4. **Pick the points.** Code picks every strength and concern from one of Jev's
   answers (`question-panel/points.ts`). The deck summary takes the shared
   questions: three strong answers from different parts, and the five answers
   that cost the panel the most points (the first three are shown as concerns, all
   five get a fix). Each judge adds up to two strengths and two concerns from
   their own questions, then from weighty shared ones the summary did not use.
5. **Write the words.** DeepSeek (`deepseek-flash`, thinking off) gets the deck
   text and the picked answers, and words them: one headline sentence, a title,
   one sentence and a fix for each point, an exact quote from the deck, and one
   sentence per judge in that judge's voice. Concerns name the gap to the best
   answer level. Code keeps a quote, with its slide, only if it finds it in the
   deck's text. One request writes the summary and one each five judges, in
   parallel. DeepSeek never sets or changes a score. If a request fails or there
   is no key, that part of the report keeps plain answers instead.

Unanswered questions count for nothing; the rest of their half is reweighted.

## Where it lives

| File | Role |
|---|---|
| `src/lib/evaluation-agent/scoring-config.ts` | **The switch** and every setting of the method. |
| `question-panel/questions.ts` | Question bank, rubric parts, judges' weights. |
| `question-panel/material.ts` | PDF text and slide images (pdf-parse, @napi-rs/canvas). |
| `question-panel/jev.ts` | Jev request, answer parsing, retries. |
| `question-panel/scoring.ts` | Judge, part and panel scores; most costly answers. |
| `question-panel/points.ts` | Which answers become the report's strengths and concerns. |
| `question-panel/writer.ts` | DeepSeek prompts, parsing and the quote check. |
| `question-panel/report.ts` | Saved report rows in the judge-owned shape, and the deck summary. |
| `src/components/evaluation/panel-report.tsx` | The report page's summary-first view. |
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
score, the answers behind it as sub-scores, and that judge's strengths, concerns
and fixes in that part; the judge row keeps the one-line comment, the judge's
lens and all their points (`raw_response.points`). The report's strengths,
concerns and recommendations hold the deck summary as text, and the panel score
is saved as `average_score`. The evidence row's `raw_model_output.question_panel`
keeps Jev's answers, token use, the scores and the writer's status for audit,
and the whole summary under `report.deck`.

### The report page (owner-approved 2026-12-15)

The submission pages read `report.deck` from the evidence ledger (only that part,
through the report's job) and open the report with it, summary first: the panel
score and verdict, the headline, three strengths and three concerns with fixes,
then one line per judge that opens to the judge's own notes
(`components/evaluation/panel-report.tsx`, read by
`lib/evaluation/reports/panel-summary.ts`). This is the only judge-owned view
that shows the panel score. Reports without a saved summary, from the previous
method or from before this change, keep the existing judge view. See
[design.md](../../../../design.md) for the approved layout.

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

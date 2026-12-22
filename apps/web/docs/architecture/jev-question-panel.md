# Jev question panel: how every submission is scored

Since 2026-12-15 the default Pitch Deck panel (the ten default judges `J101`–`J110`
with the built-in Pitch Deck rubric) is scored by the **Jev question panel**, and
since 2026-12-21 every template is too: Jev reads, code scores, DeepSeek writes.
No GPT or OpenAI model is used anywhere. The previous method,
[shared evidence](judge-owned-pitch-agent.md), was removed on 2026-12-21; reports
it made are still read.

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

Every job carries `scoring_method: 'jev-questions'` in its model snapshot. A job
of the removed method that is retried is scored again on the default panel.

## Templates

A template other than the default one (its own criteria or its own judges) is
scored the same way, on questions written for it (`question-panel/template-bank.ts`):

- **Criteria.** The default rubric, or the four parts with equal weights, keeps the
  tested shared questions. The four parts with other weights keep them too and use
  the template's weights. Any other criteria: DeepSeek writes 2–5 fact questions per
  criterion, in the tested bank's style, and each criterion takes its weight's
  share of every judge's score.
- **Judges.** A default judge, or an unchanged copy of one, on default criteria keeps
  its tested questions. Any other judge: DeepSeek writes 4–8 questions of the judge's
  own (each under one criterion) and rates each shared question critical, important,
  minor or ignore (9/3/1/0).
- **Written once.** Replies are cached by content in `jev_question_cache`
  (migration 59): the same criteria and judge always get the same questions. Saving
  a template writes them after the reply (`/api/user/evaluation-profiles`, `after()`),
  and a job writes any that are missing before Jev reads the deck. When several
  jobs of a batch write at once, the first stored reply wins, so every deck of the
  batch is scored on the same questions.
- **Saved on the job.** The job's `evaluation_profile_snapshot.question_set` keeps
  the whole bank it used and `model_snapshot.evaluation_template` its criteria, so
  retries, reports and leaderboard columns use the same ones.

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

## Try it without the app

```sh
pnpm run smoke:jev-question-panel public/examples/blossomtech.pdf
```

Scores one PDF with the real providers and no database (about $0.004).

## PowerPoint decks (22 December 2026)

**Converted to PDF first, on the site, with no server.** An uploaded `.pptx` or
old `.ppt` is turned into a PDF by LibreOffice running inside one Vercel
function, `POST /api/decks/convert` (`src/lib/media/presentation-pdf.ts`). The
PDF is stored beside the uploaded file and the submission points at the PDF, so
preview, human review and scoring with slide images all work as for any PDF.
The upload flows ask for the conversion through
`src/lib/workspace/presentation-convert.ts`.

- `scripts/prepare-libreoffice.mjs` runs before `next build` on Vercel's build
  machine: it fetches the official LibreOffice build, keeps what a presentation
  needs, copies the system libraries it uses (including the ones it loads only
  while running, found by watching one real conversion) and two Noto Sans CJK
  font files, and packs it into `lo/`. `next.config.ts` ships `lo/` with the
  convert route only; `scripts/verify-scout-traces.mjs` checks that, and that no
  scoring route carries it. A build that cannot prepare LibreOffice still
  deploys, and says so in the log (`[convert-build]`).
- Measured on Vercel preview builds: 203 MB shipped (limit 250 MB); 3 seconds to
  unpack on first use; a 14-slide deck in 1.2 s at 217 MB; an old `.ppt` in
  3.5 s; a 33 MB deck of 30 photo slides in 17.5 s at 656 MB. Charts, tables,
  shapes, pictures and Chinese text are drawn.
- Fonts a deck names that are not on the site are replaced by the closest free
  one (`fontSettings` in `presentation-pdf.ts`), so line breaks can shift a
  little. Decks over 60 MB are not converted (the function's `/tmp` is about
  500 MB and LibreOffice takes 366 MB of it).
- When there is no PDF (a laptop, a build without LibreOffice, a deck too large,
  a deck LibreOffice cannot open) a `.pptx` is still used and read directly, as
  described below. An old `.ppt` cannot be read directly and is refused with a
  message.
- A Supabase Edge Function cannot do this (measured in the project): it refuses
  to start programs, allows about 256 MB and about 1 second of processing.

**Read directly, when it was not converted.**

A `.pptx` deck that was not converted is read as it is (`src/lib/media/pptx.ts`,
`pptxMaterial` in `question-panel/material.ts`). Jev gets each slide's text in
presentation order, its speaker notes, the numbers behind its charts, and the
pictures placed on it. The text carries the same `-- 3 of 18 --` lines a PDF's
text has, so the report writer finds quotes and slide numbers the same way.

- Slides are not drawn: layout, shapes and drawings are not seen. Text alone
  ranked decks the same as text with slide images in the 2026-12-14 test (0.98).
- A PowerPoint deck is stored as a document with `content_type = 'pdf'`; its
  address ends in `.pptx` and its first bytes are a zip, and the readers go by
  those (`isPptxUrl`, `isZip`). No database change was needed.
- Pictures from someone's file are never decoded with `@napi-rs/canvas`: 0.1.80
  ends the process on some damaged pictures (15 of 224 cut or corrupted test
  pictures). They go through `lib/media/reader-picture.ts`, which uses sharp
  (766 damaged and odd pictures, no crash) and returns nothing for a picture
  that does not decode.
- Jev takes a picture only when each side is 300 to 1568 pixels (measured:
  256 and 1569 are refused with "Invalid image dimensions", which fails the
  whole request). A picture outside that is scaled to fit; one that already
  fits is passed on as it is. This also covers a single uploaded image, which
  before 22 December 2026 failed scoring when it was larger than 1568 pixels.
- At most 40 pictures and 12 MB in all are sent per deck; a picture under 160
  pixels on a side (an icon) or repeated across the deck (a logo) is left out.
- Keynote and OpenDocument files are refused with a message that says to save
  as `.pptx` or PDF.

Upload ceilings live in `src/lib/workspace/materials.ts` (`MAX_UPLOAD_BYTES`,
500 MB) and the Drive import route (200 MB, because that file passes through
the function's memory). Supabase Storage's own "Global file size limit" must be
at least as high, or Storage refuses the file first.

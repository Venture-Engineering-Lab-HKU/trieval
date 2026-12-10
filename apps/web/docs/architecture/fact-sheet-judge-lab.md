# Fact-sheet judge lab

A diagnostic for the proposed judging engine: two AI readers check the same
fixed facts about a deck, and code turns the agreed facts into each judge's
score. It is a lab, not production scoring. The default judge-owned agent
([judge-owned-pitch-agent.md](judge-owned-pitch-agent.md)) is unchanged.

## Why

The 2026-12-10 bench (10 graded cohort-4 decks) showed that with free-form
judging the reading model moved rankings more than the judge personality.
With typed fact questions, quote checks and a median of three runs, Claude
and DeepSeek ranked decks alike (0.89 Spearman, the same as one model run
twice, 0.88), and judges written as settings stayed distinct (0.77 between
judges) while staying stable across models (0.85).

## Flow

1. Deck text: PDF up to 4 MB (text via `pdf-parse-fork`) or pasted text,
   capped at `EVALUATION_TEXT_LIMIT` (60,000 characters).
2. Readers: Claude (`claude-haiku-5-5`, structured JSON output, low effort)
   and DeepSeek (`deepseek-flash`, JSON mode, low reasoning effort) answer
   the 20 questions in four section calls, three runs each (24 calls; a
   one-run quick mode makes 8). The prompt holds the deck and the questions
   only; no judge, weight or score.
3. Quote check: every answer above A needs a verbatim deck quote. A quote
   not found in the deck drops the answer one step.
4. Vote: per reader, the lower median of its runs; across readers, the same
   answer is `agreed`, different answers keep the lower one as `disputed`.
   `single` and `missing` mark failed calls. A fact is `surelyAbsent` only
   when every run of every reader picked A.
5. Judges: settings, not prompts. Fact weights (9 critical, 3 important,
   1 minor, 0 ignored) from the 2026-10-23 compiled priorities; critical
   facts are deal-breakers that cap the score at 5.5 only when surely
   absent; the back-it bar is production's 7.0 moved by the same
   strictness/risk offset as `judge-owned-scoring.ts`.
6. Score: `1 + 9 × weighted mean` of answered facts (unanswered facts are
   left out, not zeroed). Confidence is the share of the judge's weight on
   agreed facts.

## Owners

| Concern | Source |
|---|---|
| Questions, prompt, schema, parsing | `src/lib/evaluation-agent/fact-sheet/questions.ts`, `prompt.ts` |
| Quote check | `src/lib/evaluation-agent/fact-sheet/quote-check.ts` |
| Readers (Anthropic SDK, OpenAI SDK for DeepSeek) | `src/lib/evaluation-agent/fact-sheet/readers.ts` |
| Vote and fact sheet | `src/lib/evaluation-agent/fact-sheet/consensus.ts` |
| Judge settings and scoring | `src/lib/evaluation-agent/fact-sheet/judges.ts`, `scoring.ts` |
| On/off switch and every lab setting | `src/lib/evaluation-agent/fact-sheet/config.ts` |
| Run orchestration, retries, time budget | `src/lib/evaluation-agent/fact-sheet/run.ts` |
| Admin API | `src/app/api/admin/fact-sheet-judges/route.ts` |
| Page, controller, view model, view | `src/app/admin/quality-lab/fact-judges/page.tsx`, `src/lib/evaluation/labs/client/use-fact-judge-lab.ts`, `src/lib/evaluation/labs/fact-judge-lab-model.ts`, `src/components/admin/labs/fact-judge-lab-screen.tsx` |

## Access and limits

- Settings are in `config.ts`, not the environment: the on/off switch
  (`enabled`), reader models, run counts, input limits and call timings.
  Nothing in it is secret.
- The environment holds only the two provider keys, `ANTHROPIC_API_KEY` and
  `DEEPSEEK_API_KEY` (the second is the reviewer panel's existing key). A run
  is refused until both are set; there is no single-reader mode.
- The route is an admin API, not a dev-only one: while `enabled` is true it
  answers `super_admin` in every environment, the deployment included, and
  returns 404 to everyone when it is false. GET reports which server keys are
  present (booleans, never values); POST runs a deck.
- The page is reached by URL (`/admin/quality-lab/fact-judges`) and is not
  added to navigation. It never runs on load.
- Calls run six at a time per reader, with up to three attempts for rate
  limits, timeouts, server errors and unreadable output (refusals and auth
  errors are not retried). No new attempt starts after 220 seconds, inside
  the route's 300 second limit. A failed call is shown and left out of the
  vote. Nothing is stored.

## Not in this lab

Story and visual design have no fact questions yet. There is no written
explanation per judge (an LLM can add one later without changing scores).
Before production, confirm rankings against about 30 human-graded decks.

## Verification

`pnpm run test:fact-sheet-judges` (scripted readers and SDK doubles; no
provider calls), `pnpm exec tsc --noEmit`, the layout and Phase 3 closeout
suites (page inventory), and `node scripts/verify-phase3-source.mjs`.

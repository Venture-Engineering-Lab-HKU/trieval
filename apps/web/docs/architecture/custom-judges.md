# Write your own judge

Status: feature-flag-free library plus a CLI. No UI, no database table, no
change to the default ten-judge panel or production scoring. Nothing here runs
on its own; `run` is the only provider-backed command and it refuses to start
without `--yes`.

## Why

The default judges are generated personas over a shared evidence read. They
mostly differ in strictness, not in what they value. This feature follows
Louis-François Bouchard's "Don't let Claude Code design your LLM judges"
(Decoding AI, 2026-11-10): the person whose judgement matters writes the rubric
by hand, rates a small golden set themselves, and only trusts the judge once it
ranks decks the way they do.

It is the "write" half of train-your-judge. Training learns how much a reviewer
weighs each factor from their choices; writing says what each level means in
their own words. `scaffold --weights` takes the trained weights as a starting
point, using the same ten factor ids as the training prototype.

## What the article asks for, and where it lives

| Practice | Implementation |
|---|---|
| A person writes the rubric, not a model | `judge-spec.ts`: `author` is required; the model only applies the spec. `scaffold` writes blanks, never text. |
| Levels with descriptions, then a number inside the level | Each criterion has 3+ levels with non-overlapping 1-10 bands. The judge picks a level, then a score inside it; `parseCriterionResponse` clamps into the band. |
| Quote before scoring | The prompt orders: quote, level, score, reason. |
| One criterion at a time | One provider call per deck x criterion (`judge-runner.ts`). |
| Anchors from the author's own reading, each with a reason | `anchors[]` need `excerpt` and `reason`; fewer than 2, or all on one level, warns. |
| Score magnets | Validator warns when 3+ anchors share a score; calibration flags any score holding 25%+ of all scores. |
| Hide metadata | Every deck is sent as `deck.pdf`; the prompt never names the deck. |
| Flag broken input instead of scoring it low | `judgeable: false` gives no score, and the deck gets no overall. |
| Deterministic parts in code | Weighted overall, deal-breaker cap and backing bar are computed in `scoreOverall`, not by the model. |
| Golden set, rank-order agreement per category | `judge-calibration.ts`: Spearman, mean gap and bias per criterion and overall; 1-5 golden scales are rescaled for gaps. |
| Same draft, same score twice | `--repeats` defaults to 2; calibration reports change and same-level rate. |
| Pairwise checks | Golden `pairs` are compared with the judge's overall order; ties count as misses. |
| Pinned model | `run` uses the production direct-PDF client and its pinned model id. |
| Change one line at a time | The report names the weakest criterion to rewrite first. |

Not taken from the article: a multi-model panel (the app has one pinned PDF
model) and leave-one-out judge sensitivity, which needs a panel.

The verdict thresholds (`DEFAULT_THRESHOLDS`: Spearman 0.6, repeat change 0.75,
pair agreement 70%) are starting points chosen for a ~10-deck golden set, not
research results.

## Files

- `src/lib/evaluation-agent/custom-judges/judge-spec.ts`: spec type and validator.
- `src/lib/evaluation-agent/custom-judges/judge-prompt.ts`: prompt, JSON schema, parser, overall score.
- `src/lib/evaluation-agent/custom-judges/judge-runner.ts`: runs a spec over decks with an injected model call.
- `src/lib/evaluation-agent/custom-judges/judge-calibration.ts`: compares a run with the golden set.
- `scripts/custom-judge.mjs`: CLI. `scripts/custom-judge.test.mjs`: offline tests with a fake model.
- `docs/reference/custom-judges/example-judge.json`, `example-golden-set.json`: worked examples. The anchors
  paraphrase the cached shared-evidence ledgers for public decks; the golden ratings are illustrative, not anyone's real ratings.

## Use

```sh
cd apps/web
pnpm judge:custom scaffold --out my-judge.json --weights team=3,traction=2
pnpm judge:custom validate --spec my-judge.json
pnpm judge:custom run --spec my-judge.json --pdf-dir <decks> --out run.json          # prints call count only
pnpm judge:custom run --spec my-judge.json --pdf-dir <decks> --out run.json --yes    # paid, owner approval
pnpm judge:custom calibrate --spec my-judge.json --run run.json --golden my-ratings.json
pnpm test:custom-judges
```

Cost: decks x criteria x repeats calls. Ten decks, five criteria, two repeats is
100 calls. Keep spec, golden set and run files out of Git when they hold private
decks or ratings; use `reports/<topic>/`, which is ignored.

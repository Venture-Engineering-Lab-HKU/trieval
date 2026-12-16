# Judge-owned Pitch Deck evaluation agent

> Since 2026-12-15 new default Pitch Deck evaluations are scored by the
> [Jev question panel](jev-question-panel.md). The shared-evidence method below
> is unchanged and still selectable: set `method: 'shared-evidence'` in
> `src/lib/evaluation-agent/scoring-config.ts`. Jobs keep the method they started
> with. The product output rules below apply to both methods.

This document defines the owner-approved default Pitch Deck evaluation contract
implemented on 2026-10-18. It replaces the previous default production scoring
path when, and only when, the active rubric is the built-in Pitch Deck rubric and
the selected panel is the complete ordered set of default judges `J101`–`J110`.
Custom rubrics, custom judges and non-default manual panels retain the legacy
evaluation path. A retry uses the model snapshot stored on its job, so later
settings changes cannot silently switch the job between contracts.

This is an implementation and release contract, not a claim that the current
checkout is deployed. It does not unpause LangGraph, migration 49, a new worker,
or checkpointer work.

## Product output

- The output unit is one named judge × one rubric category.
- The default score is `1.0`–`10.0`, displayed with one decimal.
- The result surface shows judge opinions and a judge × category matrix.
- The single-deck report does **not** publish a judge overall, panel average,
  consensus, pass rate or panel decision.
- Missing, unreadable or unresolved evidence is unavailable. It is not converted
  to zero and is omitted from the compatibility criterion map.
- Every opinion retains category reasoning, evidence references, concerns and
  requested next evidence.

On 2026-12-15 the owner approved a summary-first page for reports scored by the
[Jev question panel](jev-question-panel.md#the-report-page-owner-approved-2026-12-15):
it shows the panel score, a verdict and how many judges would back the deck.
Reports of this shared-evidence method keep the rules above.

The owner's subsequent ranking request (2026-10-22) adds a separate
[review-group category ranking](comparison-workflow-responsibilities.md#simple-category-ranking--2026-10-22).
It orders existing scores from one judge/category under matching saved settings
across at least two completed PDFs in the same group. It does not create an
overall score, average judges, alter the agent or expose compatibility columns.
Unknown/missing scores stay excluded and ties share a rank. Global ranking and
scraping remain outside this implementation.

### Improvement guidance

Completed default Pitch Deck reports also expose a read-only **Action plan**.
This is not another model call or score. The pure report
projection deduplicates stored judge/category recommendations, selects the
weakest evidenced criterion in each category, prioritizes missing and weak
evidence, and retains available source references. The result surface shows at
most five actions before the individual judge views. Legacy and custom report
formats keep their existing presentation, and unavailable evidence is described
as unavailable rather than converted to a score or invented recommendation.

The plan separates **Business evidence**, **Pitch presentation** and **Source
material**. For known built-in criteria, `pitch-improvement-guidance.ts` adds one
suggested check or small test beside the stored explanation. These are authored
suggestions, not additional model findings or proof that work has not been done.
Missing support means it was not shown in the submission. Recommendations are
matched using criterion names in their headings; a truncated category list cannot
attach another criterion's recommendation to the weakest criterion's reason.
Supported criteria without a stored recommendation receive no invented weakness.
Unknown/custom criteria receive no built-in classification or test. Source
references remain available under the report's evidence display preference, and
legacy/custom reports are excluded from the default plan even in mixed histories.

The current database schema still requires reviewer and report aggregate columns.
The persistence adapter therefore stores deterministic compatibility values so
the existing tables remain valid. They are marked as non-display metadata and
are removed from result views, job/report APIs, raw-data views, CSV exports,
submission/version summaries, admin results and analytics. They are not product
scores. A later schema migration may remove them, but no new migration is stacked
on top of the still-unapplied migration 52.

## Shared evidence before opinion

The evidence reader performs three independent, score-free readings for every
category. Each criterion is classified against an explicit five-level `0`–`4`
evidence anchor. The reader must inspect the original material, treat its content
as untrusted, avoid recommendations, and return source page/slide/frame/time
references.

Canonical evidence is accepted as follows:

1. Use an exact two-of-three agreement on both evidence status and anchor level.
2. If all three reads are complete and assessable but differ, use their ordinal
   median anchor.
3. Otherwise publish the criterion as unavailable.

The resulting canonical ledger is shared by all ten judges. Persona text is not
allowed to rewrite evidence.

## How judge personality changes a category score

Each default judge has two frozen priorities per category: one decisive and one
secondary. The mapping is fixed before reading a deck and lives in
`judge-owned-scoring.ts`. A category starts from the anchored source evidence:

```text
anchor position = 2 + (anchor level × 2)
profile evidence = 0.50 × decisive
                 + 0.25 × secondary
                 + 0.25 × weighted category evidence
rater severity = (3 - strictness) × 0.4075
               + (risk tolerance - 3) × 0.37775
score = profile evidence + rater severity + priority-attainment adjustment
```

Priority attainment contributes `-1` when the decisive priority fails (level
zero, or both priorities at level one or below), `+0.5` when both priorities reach
level four, and `0` otherwise. Results are clamped to `1`–`10` and rounded once to
one decimal. This produces opinion differences from declared
priorities and severity while keeping the underlying facts identical.

Report contract v6 recalibrated the scale. Anchor levels now sit on the same
2/4/6/8/10 positions a human 1–5 panel rating occupies on a ten-point scale, so
adequate evidence (level 2) reads as 6 and strong evidence (level 3) as 8 for a
neutral judge. v5 used `1 + level × 2.25`, a `-1` penalty for an adequate
decisive priority and a `9` ceiling unless both priorities reached level four;
with deck-only evidence rarely reaching level four, that capped almost every
category below 8.

The system is still not fitted to one human reference panel.
Its claim is narrower: the declared judge profile must causally and repeatably
affect the category opinion. Variation is not forced for its own sake; identical
scores remain valid when different profiles genuinely reach the same result.

## Material and version support

- PDFs are read from original PDF bytes through the direct OpenAI material path.
- Images use the existing direct Gemini material path.
- Videos use the existing normalized video evidence path.
- Existing multiple-deck/version creation, selection, retry and comparison input
  flows remain intact. Aggregate ranking surfaces intentionally withhold the new
  reports because this contract does not define a comparable overall score.

The default template is represented explicitly as `pitch-deck-template-v1` with
`aggregation: none` and decimal-ten display metadata. This establishes the place
for future template-owned scale/display policies; it does not yet add a template
builder or convert legacy/custom templates to this scoring contract.

## Runtime and operational boundary

Evaluation routes declare a 300-second maximum duration, within the approved
Vercel Hobby/Fluid Compute boundary. Work is attached to the request lifecycle
with Next `after()`. This is not a durable queue: process loss or host timeout can
still interrupt a run. Failed jobs can be claimed and retried, but crash-durable
workers/checkpoints remain a separate explicitly paused phase.

Provider credentials stay server-side. Raw source material remains immutable and
provider output is parsed against strict schemas. No student submission, private
source document, token or production environment file belongs in Git.

## Implementation owners

| Concern | Owner |
|---|---|
| Template, fixed profiles and deterministic scoring | `src/lib/evaluation-agent/judge-owned-scoring.ts` |
| Criterion evidence anchors | `src/lib/evaluation-agent/pitch-deck-evidence-anchors.ts` |
| Three-pass evidence reading and canonicalization | `src/lib/evaluation-agent/shared-evidence-reader.ts` |
| Job selection, original-material routing and persistence composition | `src/lib/evaluation-agent/job-runner.ts` |
| Public report identification and aggregate filtering | `src/lib/evaluation/reports/report-contract.ts` |
| Judge-owned result surface | `src/components/evaluation/evaluation-results-view.tsx` |
| Deterministic contract regressions | `scripts/judge-owned-agent.test.mjs` |

## Acceptance and release gates

The research gate exercised ten public PDFs with 360 provider calls and 1,000
judge-category rows. The accepted decimal run produced 67 distinct values from
`1.0` through `8.7`; mean pair disagreement was 75.31%, the least-disagreeing
pair was 44.44%, 80% of panels had at least four distinct scores, and repeat
scoring was deterministic. The supporting manifests and previews live under
`research/studies/model-reliability/`.

The production TypeScript path was also smoked against the public repository
`blossomtech.pdf` fixture: 15 live PDF evidence calls produced all 26 criterion
anchors with zero unavailable values, then 50 judge-category rows with 33
distinct decimal scores spanning `1.0`–`8.5`. Repeating the deterministic scoring
stage returned byte-identical output. The evidence record is
`production-agent-provider-smoke-2026-10-18.json`.

Before deployment, run the web type check, lint, focused judge/report/submission
tests, full Phase 3 suite, root structure validation and release verification.
Then run a provider-backed smoke on an approved public PDF, deploy separately,
and perform live authorization, Storage, timeout/retry and result-visibility
acceptance. Migration 52 remains a separate unapplied rollout gate.

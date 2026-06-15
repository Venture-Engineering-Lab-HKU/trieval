# Scoring Research and Fix Plan

## Current Failure

The core issue is score compression: different AI judges often produce the same or near-same criterion scores and similar written opinions. Decimal scores do not solve this because the model is still asked to produce absolute scores directly from the same evidence, rubric, and prompt structure.

This is not primarily a display or rounding problem. The current pipeline:

- Builds one reviewer prompt per judge in `src/lib/evaluation-agent/reviewer-prompt.ts`.
- Adds judge-specific prompt guidance in `src/lib/evaluation-agent/reviewer-calibration.ts`.
- Parses and normalizes model scores in `src/lib/prompt-generator.ts`.
- Applies small post-hoc judge adjustments in `src/lib/evaluation-agent/reviewer-panel.ts`.
- Retries when the score profile is compressed or too similar to another judge.
- Aggregates reviewer scores with a simple average in `src/lib/evaluation-agent/report-aggregator.ts`.

The system has useful diagnostics in `src/lib/evaluation-agent/evaluation-lab.ts`, but the diagnostics do not yet drive a real calibration layer.

## Why Decimals Did Not Fix It

Decimal support only increases score resolution after the model has decided its rating. It does not create better judgment. If the model believes all criteria are around 7, allowing `7.2` and `7.3` mostly creates fake precision.

The stronger fix is to change the scoring process:

1. Extract criterion-specific evidence.
2. Convert evidence into anchored ordinal judgments.
3. Calibrate judge behavior against examples.
4. Compute scores mechanically from subratings.
5. Measure panel reliability and score spread over benchmark decks.

## Research Takeaways

### 1. LLM-as-judge works, but has known scoring biases

Zheng et al. introduced MT-Bench and Chatbot Arena and found strong LLM judges can approximate human preference, but they also documented position bias, verbosity bias, self-enhancement bias, and limited reasoning ability. They describe three judge formats: pairwise comparison, single-answer grading, and reference-guided grading. They also note single-answer grading can miss subtle differences, while pairwise comparison has scaling and bias issues.

Source: https://arxiv.org/abs/2306.05685

### 2. Direct scoring can be skewed and unstable

Stureborg et al. found LLM evaluators can show familiarity bias, skewed rating distributions, anchoring effects in multi-attribute judgments, low inter-sample agreement, and sensitivity to prompt wording.

Source: https://arxiv.org/abs/2405.01724

### 3. Rubrics need calibration, not just more prompt text

LLM-Rubric predicts human judge annotations by combining multiple rubric-question outputs with judge-specific and judge-independent parameters. The key lesson for this product is that a judge profile should be a calibrated scoring model, not only a persona paragraph.

Source: https://arxiv.org/abs/2501.00274

### 4. Modern rubric systems use analytic rubrics, few-shot calibration, ensembles, and reliability metrics

Autorubric argues for analytic rubrics with binary, ordinal, and nominal criteria; single-judge and ensemble evaluation; few-shot calibration; bias mitigations; and psychometric reliability metrics. This maps well to VC deck evaluation because each criterion can be broken into concrete subclaims.

Source: https://arxiv.org/abs/2603.00077

### 5. Pairwise comparison is useful, but not a universal replacement

Pairwise/ranking can help differentiate decks and reduce absolute-scale ambiguity. But recent work also shows pairwise protocols can be vulnerable to distractor features, while absolute scoring can be more robust in some settings. For this product, pairwise should be used as a calibration/ranking layer, not as the only scoring method.

Source: https://arxiv.org/abs/2504.14716

## Recommended Architecture

### Phase 1: Evidence-first scoring

Change reviewer output from direct final scores to a structured evidence ledger:

- For each criterion, require `supporting_evidence`, `missing_evidence`, `risk_flags`, and `confidence`.
- Require every criterion score to cite visible evidence or explicitly state that evidence is missing.
- Store this ledger with the reviewer evaluation.

This prevents the model from assigning a smooth overall impression across all criteria.

### Phase 2: Anchored ordinal subscoring

Break each 0-10 criterion into 3-5 subcriteria scored on anchored ordinal bands:

- `0`: absent or contradicted
- `1`: weak / generic claim
- `2`: partially supported
- `3`: credible and specific
- `4`: strong / differentiated

Then compute the 0-10 criterion score mechanically. This gives better spread than asking the model to invent a decimal.

Example for Business Development Potential:

- Problem significance
- Market evidence
- Customer specificity
- GTM or partnership credibility
- Unfair advantage / positioning

### Phase 3: Judge-specific weighting, not judge-specific randomness

Each judge should have explicit criterion and subcriterion weights:

- A financial risk judge weights business model, pricing, and TAM evidence higher.
- A technical diligence judge weights R&D, defensibility, and feasibility higher.
- An early-stage visionary judge tolerates missing traction but rewards differentiated insight.

The final score can still be evidence-based, but judge opinions will diverge because their weighting functions differ.

### Phase 4: Internal benchmark set

Add a small internal benchmark set:

- 5-10 real decks with human panel scores.
- Per-criterion gold examples: weak, borderline, strong, excellent.

Use these for evaluation-lab testing and scoring-regression checks. Do not expose this as a normal user-facing settings feature until the core rubric flow is stable.

### Phase 5: Panel reliability metrics

Extend the evaluation lab from diagnostics into gates:

- Criterion score range across judges.
- Standard deviation across judges.
- Same-rounded-score rate.
- Inter-judge agreement on pass/fail.
- Re-run stability for the same deck and panel.
- Rank correlation against human panel scores.

The system should fail a scoring-engine change if it improves variance by adding noise but reduces agreement with human anchors.

### Phase 6: Optional pairwise/ranking layer

For batch comparison groups, add a second pass:

- Ask each judge to compare neighboring decks or shortlisted decks within the same cohort.
- Use randomized order and swap-order checks for pairwise prompts.
- Convert pairwise preferences into ranking adjustments or confidence intervals.

This is useful for shortlisting and cohort ranking, but the single-deck report should still use anchored analytic scoring.

## Implementation Priorities

1. Add a new structured reviewer schema with `evidence_ledger`, `subscores`, `confidence`, and `score_explanation`.
2. Replace direct criterion score generation with subscore generation and deterministic score computation.
3. Add judge-specific subcriterion weights to judge profiles and custom judge forms.
4. Save internal human benchmark scores for evaluation-lab testing.
5. Upgrade `evaluation-lab` to compare against human anchors and enforce reliability thresholds.
6. Add optional pairwise ranking for comparison groups after direct scoring is reliable.

## What Not To Do

- Do not add random score noise. It creates diversity but destroys trust.
- Do not rely on decimals as the main fix.
- Do not keep adding prompt warnings like "be more different" without changing the scoring mechanism.
- Do not average all judges blindly when judge expertise differs. Use weighted aggregation or show disagreement explicitly.
- Do not optimize only for score spread. Spread is useful only when it tracks evidence and human judgment.

## Product Principle

The website should not promise that AI judges are "different personalities." It should make them different calibrated evaluators with different evidence priorities, explicit scoring anchors, and measurable agreement with human panels.

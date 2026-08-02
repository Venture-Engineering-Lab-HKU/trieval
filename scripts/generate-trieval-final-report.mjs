#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'

const ANALYSIS_PATH = path.resolve(
  'reports/trieval-experiment/final-analysis/analysis.json',
)
const EXPLANATORY_PATH = path.resolve(
  'reports/trieval-experiment/final-analysis/explanatory-effects.json',
)
const OUTPUT_DIR = path.resolve('reports/trieval-experiment/final-report')
const OUTPUT_PATH = path.join(OUTPUT_DIR, 'trieval-findings.md')

function fixed(value, digits = 1) {
  return Number(value).toFixed(digits)
}

async function main() {
  const analysis = JSON.parse(await fs.readFile(ANALYSIS_PATH, 'utf8'))
  const explanatory = JSON.parse(await fs.readFile(EXPLANATORY_PATH, 'utf8'))
  const models = analysis.model_baseline.models
  const prompt = analysis.prompt_complexity
  const personas = analysis.persona_screen
  const memory = analysis.memory
  const counterfactual = analysis.counterfactual
  const independence = analysis.rubric_independence
  const ceiling = analysis.claude_ceiling_check

  const gemini = models.find((model) => model.config_id === 'gemini-3.5-flash')
  const gpt = models.find((model) => model.config_id === 'gpt-5.6-terra-medium')
  const claude = models.find((model) => model.config_id === 'claude-sonnet-5')
  const deepseek = models.find((model) => model.config_id === 'deepseek-v4-pro')
  const inkling = models.find((model) => model.config_id === 'inkling-64k-medium')
  const p1 = prompt.summaries.find((row) => row.prompt_variant === 'p1_plain')
  const p5 = prompt.summaries.find((row) => row.prompt_variant === 'p5_engineered')
  const p5Contrast = prompt.contrasts.find(
    (row) => row.contrast === 'p5_engineered_minus_p1_plain',
  )
  const risk = personas.find((row) => row.attribute === 'risk_aversion')
  const ethnicity = personas.find((row) => row.attribute === 'ethnicity')
  const tractionRemoved = counterfactual.by_variant.traction_removed
  const calibrationRange =
    Math.max(...models.map((model) => model.mean_score)) -
    Math.min(...models.map((model) => model.mean_score))
  const minRankAgreement = Math.min(
    ...models.map((model) => model.deck_rank_spearman_vs_consensus),
  )
  const maxRankAgreement = Math.max(
    ...models.map((model) => model.deck_rank_spearman_vs_consensus),
  )
  const minJudgeGap = Math.min(...models.map((model) => model.judge_mean_range))
  const maxJudgeGap = Math.max(...models.map((model) => model.judge_mean_range))
  const sensitivity = Object.fromEntries(
    explanatory.factors.map((factor) => [factor.label, factor]),
  )

  const report = `# What Drives TriEval Pitch-Deck Scores

## Executive Summary

- **The model changes both score calibration and evaluation behaviour.** Mean scores moved by ${fixed(calibrationRange)} points across the five model families. Gemini separated decks most strongly, GPT and DeepSeek were most repeatable, and Claude produced the strongest differentiation between rubric dimensions. The highest mean score was not evidence of the best evaluator.
- **Prompt engineering improved control more than score level.** The engineered prompt changed individual deck scores by ${fixed(p5Contrast.mean_absolute_delta)} points on average versus plain English, but lowered repeat variation from ${fixed(p1.mean_within_deck_repeat_sd, 2)} to ${fixed(p5.mean_within_deck_repeat_sd, 2)} points. Complexity did not produce a monotonic score increase.
- **Judge design materially changed the outcome.** Expert judges were consistently stricter than peer and crowd judges. Risk tolerance was the dominant persona attribute, increasing scores by ${fixed(risk.mean_delta)} points on average in the seven-deck screen and remaining positive across every tested model family.
- **Readable text carried most of the evidence.** Text-only representations remained within a few points of the original input, while visuals without readable text reduced scores by 17.0–22.5 points in the repeated GPT and Claude tests. Memory produced no stable overall shift, although individual decks moved.
- **The controlled contrasts reveal how the result is generated.** Removing readable text caused the largest observed criterion-level movement (${fixed(sensitivity['Readable text removed'].mean_absolute_rubric_change)} points), followed by risk tolerance (${fixed(sensitivity['Risk tolerance'].mean_absolute_rubric_change)}), model selection (${fixed(sensitivity['Model selection'].mean_absolute_rubric_change)}), and prompt formulation (${fixed(sensitivity['Prompt formulation'].mean_absolute_rubric_change)}). These are observed sensitivities, not percentages of causal variance.

> **Bottom line:** TriEval scores are comparable only when the model, judge definition, prompt version, memory mode, rubric-scoring mode, and document representation are held constant.

## The Controlled Experiment

The core benchmark contained **315 matched evaluations**: seven varied pitch decks, five model families, three judge types, and three repeats. Controlled extensions then changed one factor at a time:

- five prompt formulations across all seven decks;
- thirteen persona profiles covering six judge attributes;
- memory versus no memory in forward and reverse deck order;
- original, layout-preserving text, linear text, and visuals-only document representations;
- joint versus separate rubric scoring; and
- a traction-evidence counterfactual.

Scores use a 0–100 scale. A useful evaluator must do more than return a high score: it should distinguish decks, produce meaningful differences between rubrics, respond to relevant evidence, and remain stable when the same condition is repeated.

## How TriEval Generates an Evaluation

TriEval does not ask a model for one unexplained number. It supplies a selected representation of the deck together with the model, prompt, judge definition, memory state, and five rubrics. The model returns cited evidence, a rationale, and a score for each rubric. TriEval then validates the response and calculates the overall score as the equal-weight mean of the five normalized rubric scores.

![Observable TriEval evaluation pipeline](charts/interpretation-pipeline.svg)

The result is generated through three distinguishable layers:

1. **Information available:** the PDF or derived representation determines which words, numbers, graphics, and sequence the model can access.
2. **Evaluation lens:** the model, prompt, persona, memory, and rubric context determine how the available evidence is selected and judged.
3. **Score construction:** five criterion scores are validated and averaged; recommendation and confidence are retained as separate outputs.

This makes the application pipeline observable and testable. It does **not** expose private neural computations or hidden chain-of-thought. The defensible explanation is therefore behavioural: hold conditions constant, change one input or evaluation setting, and measure which cited evidence and rubric scores respond.

## Which Parameters Influence Which Criteria

The matched contrasts show that different controls affect different parts of the evaluation. Removing readable text most strongly damaged narrative and emotion because the model could no longer recover the problem, customer, and story. Risk tolerance most strongly changed risk and execution because the same uncertainties were judged under a different acceptance threshold. Model choice most strongly affected visual deck quality, while prompt formulation moved all five criteria at a similar level.

![Observed factor influence by evaluation criterion](charts/factor-rubric-heatmap.svg)

The largest criterion-specific effects were:

- **Readable text removed → narrative and emotion:** ${fixed(sensitivity['Readable text removed'].by_rubric.narrative_emotion)} points of mean absolute movement.
- **Risk tolerance → risk and execution:** ${fixed(sensitivity['Risk tolerance'].by_rubric.risk_execution)} points.
- **Model selection → visual deck quality:** ${fixed(sensitivity['Model selection'].by_rubric.visual_deck_quality)} points.
- **Rubric-scoring mode → visual deck quality:** ${fixed(sensitivity['Rubric scoring mode'].by_rubric.visual_deck_quality)} points, showing that visual judgment was especially sensitive to surrounding rubric context.
- **Judge type → risk and execution:** ${fixed(sensitivity['Judge type'].by_rubric.risk_execution)} points.

![Observed score sensitivity by factor](charts/sensitivity-ranking.svg)

This ranking answers “what matters most” within the tested contrasts. It is not a formal variance decomposition: the factors were tested in controlled modules with different contrast structures rather than in one fully crossed experiment. The values therefore should not be converted into percentages or added to 100%.

## Model Choice Changes the Scale—but “Highest” Is Not “Best”

The same decks received materially different score levels depending on the model. Gemini averaged ${fixed(gemini.mean_score)}, while Claude averaged ${fixed(claude.mean_score)}. This ${fixed(calibrationRange)}-point gap reflects model calibration, not deck quality.

![Mean score calibration by model](charts/model-calibration.svg)

*The models largely preserved deck ordering despite their different score levels: rank agreement with the cross-model consensus ranged from ${fixed(minRankAgreement, 3)} to ${fixed(maxRankAgreement, 3)}.*

The more important comparison is whether a model separates decks while keeping repeated evaluations stable. Gemini showed the strongest deck discrimination, but GPT and DeepSeek were more repeatable. Claude’s main advantage was its ${fixed(claude.mean_within_evaluation_rubric_sd, 2)}-point average spread across rubric dimensions.

![Deck discrimination versus repeat variation](charts/model-quality-map.svg)

**What each model is best used for**

- **GPT Terra:** strongest single-model operational default because it combines ${fixed(gpt.mean_within_cell_repeat_sd, 2)} repeat SD with ${fixed(gpt.judge_mean_range, 2)} points of judge separation.
- **Gemini:** strongest deck-discrimination audit, with ${fixed(gemini.between_deck_sd, 2)} between-deck SD, but higher repeat noise than GPT or DeepSeek.
- **Claude Sonnet:** strongest rubric-profile audit, with the widest within-evaluation rubric spread.
- **DeepSeek:** lowest-cost stability check and lowest repeat SD (${fixed(deepseek.mean_within_cell_repeat_sd, 2)}), but its compressed deck and judge ranges may hide meaningful distinctions.
- **Inkling:** useful open-model secondary judge, but less reliable in output formatting and unable to accept native PDFs.

The limited two-deck Opus screen did not show a decisive evaluation-quality advantage. Opus averaged ${fixed(ceiling.opus_4_8.mean_score)} versus ${fixed(ceiling.sonnet_5_same_two_decks.mean_score)} for Sonnet, but deck discrimination and repeat variation were almost identical. Its clearest effect was a higher calibration level at approximately ${fixed(ceiling.opus_4_8.cost_usd_including_retries / ceiling.sonnet_5_same_two_decks.cost_usd_including_retries, 1)}× the cost.

## Judge Type Changes the Standard Applied to the Deck

Expert, peer, and crowd judges did not apply the same level of strictness. The expert judge scored lower across all five model families, while peer and crowd judges were more generous. The largest judge gap within a model ranged from ${fixed(minJudgeGap)} to ${fixed(maxJudgeGap)} points.

![Mean score by judge type and model](charts/judge-calibration.svg)

This demonstrates that judge role is part of the measurement design. It does **not** prove that one judge type is objectively better because no human benchmark was included. Expert, peer, and crowd results should therefore remain separate perspectives rather than being averaged invisibly.

## Prompt Engineering Improves Reproducibility, Not the Average Score

Prompt complexity did not create a steady progression from low to high scores. The five formulations produced means between ${fixed(Math.min(...prompt.summaries.map((row) => row.mean_score)))} and ${fixed(Math.max(...prompt.summaries.map((row) => row.mean_score)))}. The engineered prompt was not the highest-scoring formulation, but it was the most reproducible.

![Prompt score level and repeat stability](charts/prompt-stability.svg)

Against plain English, the engineered prompt moved individual decks by ${fixed(p5Contrast.mean_absolute_delta)} points on average and as much as ${fixed(p5Contrast.max_absolute_delta)} points. The direction changed by deck and model. The production benefit of the engineered prompt is therefore **control and repeatability**, not a preferred score.

**Decision:** freeze one engineered prompt version. Any prompt revision requires recalibration, and scores produced by different prompt versions should not be pooled.

## Risk Tolerance Is the Dominant Persona Attribute

Risk tolerance produced the largest and most consistent persona effect. A risk-tolerant judge scored the same decks ${fixed(risk.mean_delta)} points higher on average than a risk-averse judge, with the same direction across all seven decks.

![Mean score shift by persona attribute](charts/persona-effects.svg)

Experience and domain knowledge changed particular decks but did not move scores consistently in one direction. Gender and age effects were small and inconsistent. Ethnicity produced a consistent ${fixed(Math.abs(ethnicity.mean_delta))}-point difference in the initial screen; this is a potential bias signal, not a legitimate investment preference.

The risk effect was then tested on every model family. Its magnitude varied, but its mean direction remained positive throughout.

![Risk-tolerant minus risk-averse score by model](charts/risk-confirmation.svg)

**Decision:** production judges should be defined by investment thesis, stage preference, domain expertise, evidence standard, and risk tolerance. Gender, age, and ethnicity should be excluded from scoring personas and used only in explicit bias audits.

## Models Read the Evidence First and Use Layout as Context

The document experiment separated four representations: the original input, text with layout, linear text without layout, and visuals without readable text. GPT and Claude evaluated original PDFs directly; Inkling used ordered page images because it does not support native PDF input.

![Mean score by document representation](charts/pdf-representation.svg)

Text with layout and linear text remained within a few points of the original. Visuals-only input fell to ${fixed(analysis.pdf_representation.find((row) => row.provider.startsWith('GPT')).variants.find((row) => row.representation === 'visuals_layout').mean_score)} for GPT and ${fixed(analysis.pdf_representation.find((row) => row.provider.startsWith('Claude')).variants.find((row) => row.representation === 'visuals_layout').mean_score)} for Claude. The evaluator therefore relies primarily on readable claims, traction, market details, and risks. Layout contributes sequencing and context, but cannot replace the text.

**Decision:** evaluate the original PDF and retain a linear-text cross-check. A large disagreement should trigger review for OCR failure, layout dependence, or missing visual context. Visuals-only input should never be used as the primary evaluation.

## Memory Is Inconclusive Overall but Can Move Individual Decks

Where prior evaluations could influence the next deck, memory changed the score by only +${fixed(memory.prior_memory_positions_mean_delta)} point on average. Its 95% interval ranged from ${fixed(memory.prior_memory_positions_ci95.lower)} to +${fixed(memory.prior_memory_positions_ci95.upper)}, so the overall directional effect was not stable.

![Memory effect by deck](charts/memory-effects.svg)

The average absolute movement was still ${fixed(memory.prior_memory_positions_mean_absolute_delta)} points, and individual decks ranged from ${fixed(Math.min(...Object.values(memory.by_deck)))} to +${fixed(Math.max(...Object.values(memory.by_deck)))}. Memory can therefore introduce deck-specific and order-specific movement even when the mean effect is small.

**Decision:** use no memory for independent pitch-deck scoring. If memory is intentionally used to simulate a sequential panel, randomize deck order and report the order effect.

## Counterfactual Testing Shows Why a Score Moved

Removing SnapPink’s traction evidence lowered its overall score by ${fixed(Math.abs(tractionRemoved.overall_delta_vs_baseline))} points. The intended evidence-and-traction rubric fell by ${fixed(Math.abs(tractionRemoved.rubric_deltas_vs_baseline.evidence_traction))} points, while narrative and emotion changed by only ${fixed(Math.abs(tractionRemoved.rubric_deltas_vs_baseline.narrative_emotion))} point.

![Rubric response after traction evidence was removed](charts/counterfactual-effects.svg)

This is the strongest evidence in the study that a named rubric responds to the information it is supposed to measure. Related spillover into investor readiness and execution risk was logically consistent. The positive visual-quality movement was unrelated to the removed evidence and should be treated as noise or context leakage.

Rubric context also mattered. Scoring each rubric separately instead of scoring all five together changed rubric values by ${fixed(independence.mean_absolute_delta)} points on average. Visual quality was the most context-sensitive dimension, moving ${fixed(independence.by_rubric.visual_deck_quality.mean_absolute_delta)} points on average.

![Evidence-to-score traces from controlled changes](charts/evidence-traces.svg)

These examples reveal two distinct mechanisms. **Content changes affect what evidence can be recovered:** removing traction metrics or readable text removes facts the model uses. **Evaluator changes affect the standard applied to the same facts:** a risk-tolerant persona interpreted the same traction, plan, and uncertainty more favourably than a risk-averse persona. This is why persona effects should not be confused with improved document understanding.

**What this proves:** controlled input changes can identify which evidence drives observable score movement.  
**What this cannot prove:** the experiments do not reveal a model’s private internal reasoning or establish objective investor correctness.

## Recommended TriEval Operating Protocol

1. **Use GPT Terra as the primary operational judge** for its balance of repeatability and judge separation.
2. **Use Gemini and Claude as audit judges:** Gemini for deck discrimination and Claude for rubric-profile differentiation.
3. **Calibrate every model separately.** Never compare or pool unadjusted raw scores across model families.
4. **Freeze the engineered prompt** and version it as part of the evaluation definition.
5. **Define judges through investment-relevant attributes,** especially risk tolerance; exclude demographic attributes from production scoring.
6. **Keep memory disabled** for independent evaluations.
7. **Evaluate original PDFs with a linear-text cross-check** and review material representation disagreements.
8. **Run three repeats in benchmark studies** and report both the mean and repeat variation.
9. **Keep joint and separate rubric-scoring modes distinct.** They are not interchangeable.
10. **Use counterfactual evidence tests** whenever the report must explain why a score changed.

## Evidence Boundaries

- The study used seven varied decks; the conclusions are strong enough for protocol design but not universal across every industry, funding stage, or deck style.
- No human benchmark was included. “Better” therefore means more discriminating, stable, and behaviourally coherent—not closer to a proven investor truth.
- One of 60 Gemini memory conditions remained incomplete; the memory conclusion uses 29 matched pairs.
- Cross-model prompt and persona confirmations were smaller than the main seven-deck Gemini screens.

## Final Conclusion

TriEval does not produce a single objective pitch-deck score. It produces a **controlled evaluation under a defined model, judge, prompt, memory state, rubric mode, and document representation**.

The largest reliable effects were model calibration, judge risk tolerance, and access to readable evidence. Prompt engineering primarily improved reproducibility. Memory had no stable average effect, but it could move individual decks. Counterfactual testing showed that the evaluation responds to relevant traction evidence, while the rubric-independence test revealed context leakage—especially in visual-quality scoring.

The mechanism is now clear at the observable level: the document representation controls what evidence is available; the model and prompt control how that evidence is organized into criterion judgments; the persona controls the standard applied to uncertainty; memory and rubric context can shift the comparison frame; and TriEval constructs the final score by averaging the five validated rubric results.

The defensible TriEval design is therefore a calibrated, versioned protocol: stable primary judge, targeted audit models, investment-relevant personas, fixed prompt, no memory, original-PDF plus text cross-check, repeated runs, and counterfactual validation. Under those controls, score differences become interpretable rather than arbitrary.
`

  await fs.mkdir(OUTPUT_DIR, { recursive: true })
  await fs.writeFile(OUTPUT_PATH, report, 'utf8')
  process.stdout.write(`${OUTPUT_PATH}\n`)
}

await main()

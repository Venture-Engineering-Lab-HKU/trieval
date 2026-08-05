# AI vs Human Pitch-Deck Evaluation — Report Source Notes

## Reporting job

- Audience: product and project stakeholders, including Dr. Li and the evaluation manager.
- Decision: determine how the current AI workflow should be used, whether human sequential/range effects explain disagreement, and what the next controlled evaluation should test.
- Scope: all 162 official A5/A8 pairs, 324 decks, one human reviewer, and one GPT-5.6 Terra medium configuration.
- Comparison baseline: the official administrative A5/A8 pair key for classification; AI–human agreement for the subjective 1–7 rubric scores.
- Delivery mode: canonical self-contained HTML used solely as the source for the requested PDF.
- Validation stance: ready to share with caveats. Classification calculations are verified; causal explanations remain hypotheses unless the design measures or randomizes them.

## Executive-specification mapping

| Required role | Visible report section |
|---|---|
| Title | AI vs Human Pitch-Deck Evaluation |
| Executive summary | Executive Summary |
| Key findings with visual evidence | Accuracy, paired outcomes, slot asymmetry, human pace, confidence, score-sequence diagnostics, score distribution, score alignment, execution |
| Recommended next steps | Recommended next steps |
| Further questions | Further questions |
| Caveats and assumptions | Caveats and assumptions |

## Evidence inventory

- `validated-study-metrics.json`: reconciled classification, score-alignment, execution, and audit metrics.
- `score-sequence-analysis.json`: score proximity, score distribution, classification–score relationship, confidence, and human completion-pace proxy.
- `report-data.sqlite`: runnable SQLite snapshot of every dataset used by a card, chart, or table.
- `artifact.json`: canonical ordered report manifest and bounded snapshot.
- Sealed AI JSON/CSV and checksums remain in the full-study result directory.
- Human review CSV and official pair key remain the original sources of human observations and truth.

## Chart map

| Section | Question | Family/type | Dataset | Supported claim | Palette | QA surface |
|---|---|---|---|---|---|---|
| Classification | Which evaluator identified A8 more often? | Horizontal bar | `accuracy` | AI 77.8%; human 59.9% | Sequential blue | Portable HTML and printed PDF |
| Paired outcomes | Which evaluator uniquely succeeded on the same pairs? | Horizontal bar | `paired_outcomes` | 41 AI-only wins versus 12 human-only wins | Sequential blue | Portable HTML and printed PDF |
| Slot asymmetry | Did accuracy vary when X versus Y was truly A8? | Grouped bar | `slot_accuracy` | Human accuracy was materially lower when X was A8 | Blue/orange | Portable HTML and printed PDF |
| Human pace | How close together were pair completions? | Horizontal bar | `human_pace` | 134 of 156 active intervals were at most two minutes | Sequential orange | Portable HTML and printed PDF |
| Confidence | Did confidence distinguish correct decisions? | Grouped bar | `confidence_both` | AI confidence 3–5 was monotonic; confidence 5 reached 96% | Blue/orange | Portable HTML and printed PDF |
| Score proximity | Are neighboring rubric scores unusually similar? | Grouped bar | `score_proximity` | AI independent scores were more clustered than human scores | Blue/orange | Portable HTML and printed PDF |
| Score distribution | How fully did each evaluator use the 1–7 scale? | Grouped bar | `score_distribution` | AI assigned 4 to 65% of scores and never used 7 | Blue/orange | Portable HTML and printed PDF |
| Mean scores | How did mean levels differ by dimension? | Grouped bar | `mean_scores` | AI was lower on informational, logical, and overall means | Blue/orange | Portable HTML and printed PDF |

Repeated bar families are intentional: every visual is a categorical comparison or distribution with no temporal axis. Horizontal variants are used for long labels; grouped variants are used only when evaluator is a true second categorical dimension.

## Research sources and role

- Bellé, Cantarelli, and Belardinelli (2017), DOI `10.1177/0734371X17704891`: direct experimental evidence for anchoring and cross-dimension halo in performance appraisal.
- Pegors et al. (2015), DOI `10.1037/xge0000069`: experimental separation of previous-stimulus and previous-response effects, including cross-judgment response assimilation.
- Zhao et al. (2017), DOI `10.3389/fpsyg.2017.00933`: operational essay-rating evidence of assimilation and rater-experience moderation.
- GMAC/ACT (2006), *GMAT Analytic Rubric Study Report*: trained-rater counterexample in which one-read multi-domain scoring did not differ significantly from separate-domain readings.
- Weenig and Maarleveld (2002), DOI `10.1016/S0167-4870(02)00134-4`: complex-choice experiment showing narrower attribute search under time constraint.
- Maule, Hockey, and Bdzola (2000), DOI `10.1016/S0001-6918(00)00033-0`: experimental evidence that time pressure changes processing strategy and choices in a task-dependent way.

## Validation checks

- Recomputed AI and human accuracy from 162 pair-level decisions.
- Reconciled 126 AI-correct and 97 human-correct classifications to the official key.
- Verified paired outcome counts sum to 162 and McNemar discordant counts are 41 and 12.
- Verified 324 deck rows and 1,296 rubric scores per evaluator.
- Verified score proximity over 648 adjacent trait transitions and 324 within-deck ranges per evaluator.
- Verified 162 unique human completion timestamps; active-interval analysis excludes duplicate timestamps and gaps over 30 minutes.
- Confirmed all report datasets are present in the SQLite evidence snapshot and every structured chart/table source contains runnable SQL.

## Interpretation guardrails and omissions

- Completion intervals are not active reading time. No page-view, attention, or rubric-level timing telemetry was collected.
- Adjacent score similarity can arise from real cross-dimension quality, overlapping rubric concepts, central tendency, or halo/anchoring. The current one-reviewer observational sequence cannot separate them.
- The AI’s independent rubric tasks are a useful non-sequential comparison, not a randomized control for the human review.
- No explicit chronology-marker coding was available, so the report does not quantify whether numbers, cohort labels, dates, or milestones explain AI-only wins.
- No second human reviewer was available, so inter-rater reliability and general human accuracy cannot be estimated.
- The current run contains one model, one locked prompt, one neutral persona, and one repetition per task; model, prompt, persona, and stochastic variance cannot be decomposed.

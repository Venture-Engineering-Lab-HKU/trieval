# Judge Differentiation Proof

Generated: 2026-06-28T01:18:52

Question: does the system produce different judge behavior for the same pitch and same rubric?

Result: 28 / 28 panels differentiated (100.0%).
Mean same-pitch/same-rubric judge score range: 12.8. Mean std dev: 4.6.

A panel is counted as differentiated when the six judges have a score range >= 5 points and at least 3 distinct rounded scores.

## Rubric Summary

| Rubric | Mean range | Mean std dev | Mean unique rounded scores | Differentiated panels |
| --- | ---: | ---: | ---: | ---: |
| Investor Readiness | 11.9 | 4.3 | 5.0 | 7 / 7 |
| Evidence & Traction | 13.8 | 5.0 | 5.6 | 7 / 7 |
| Narrative & Emotion | 12.4 | 4.4 | 5.6 | 7 / 7 |
| Risk & Execution | 13.0 | 4.7 | 5.3 | 7 / 7 |

## Code Evidence

- `src/lib/evaluation-agent/reviewer-prompt.ts:39-53` - buildReviewerPrompt renders the base rubric prompt with the selected judge and appends buildJudgeCalibrationAddendum.
- `src/lib/prompt-generator.ts:255-267` - Prompt placeholders include judge name, title, firm, expertise, personality, investment strategy, traits, criteria, evidence, and JSON schema.
- `src/lib/evaluation-agent/reviewer-calibration.ts:216-240` - Judge profile fields are explicitly declared binding instructions and require different strengths, concerns, recommendations, and scoring bars.
- `src/lib/evaluation-agent/reviewer-panel.ts:315-368` - Panel diversity retry re-runs a judge if its report is too similar to an earlier evaluator.

## Largest Differentiation Cases

| Pair | Team | Rubric | Range | Std dev | Lowest judge | Highest judge |
| --- | --- | --- | ---: | ---: | --- | --- |
| C4_013 | Fuzik Connex | Evidence & Traction | 17.6 | 6.3 | Financial Risk Reviewer | Early-Stage Vision Investor |
| C2-07 | Digital4Peace | Evidence & Traction | 17.1 | 6.2 | Financial Risk Reviewer | Early-Stage Vision Investor |
| Cohort_1_12 | Kaspy | Narrative & Emotion | 15.9 | 5.7 | Financial Risk Reviewer | Early-Stage Vision Investor |
| C4_040 | SATI | Risk & Execution | 15.7 | 5.6 | Financial Risk Reviewer | Early-Stage Vision Investor |
| C4_034 | PreceptorAI | Risk & Execution | 14.9 | 5.4 | Financial Risk Reviewer | Early-Stage Vision Investor |
| C3-035 | Ecolotech | Narrative & Emotion | 14.6 | 5.1 | Financial Risk Reviewer | Early-Stage Vision Investor |
| C4_040 | SATI | Evidence & Traction | 14.6 | 5.3 | Financial Risk Reviewer | Early-Stage Vision Investor |
| C4_040 | SATI | Narrative & Emotion | 14.4 | 5.0 | Financial Risk Reviewer | Early-Stage Vision Investor |
| C2-07 | Digital4Peace | Investor Readiness | 14.2 | 5.2 | Financial Risk Reviewer | Early-Stage Vision Investor |
| C4_013 | Fuzik Connex | Investor Readiness | 14.1 | 5.1 | Financial Risk Reviewer | Early-Stage Vision Investor |
| Cohort_1_12 | Kaspy | Risk & Execution | 14.0 | 5.2 | Financial Risk Reviewer | Early-Stage Vision Investor |
| C3-035 | Ecolotech | Investor Readiness | 13.7 | 4.8 | Financial Risk Reviewer | Early-Stage Vision Investor |

## Judge Signature

| Judge | Mean score | Yes rate | Borderline rate | No rate |
| --- | ---: | ---: | ---: | ---: |
| Early-Stage Vision Investor | 48.6 | 11% | 28% | 61% |
| Design Story Operator | 44.7 | 7% | 28% | 64% |
| Founder Operator Judge | 44.7 | 7% | 28% | 64% |
| Technical Diligence Partner | 40.2 | 0% | 21% | 79% |
| Strict Growth Partner | 37.2 | 0% | 7% | 93% |
| Financial Risk Reviewer | 35.9 | 0% | 7% | 93% |

## Interpretation

- The architecture is capable of differentiated judging: same pitch and same rubric produces different scores by judge profile.
- The current proof is offline and deterministic. It does not prove the live LLM will always obey the prompts.
- Live proof should run `pnpm evaluation:lab` with a real provider and save the JSON report. That will validate model behavior, not only architecture behavior.

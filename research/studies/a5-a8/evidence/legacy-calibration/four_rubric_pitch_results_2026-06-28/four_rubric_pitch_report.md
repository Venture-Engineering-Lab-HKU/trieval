# Four-Rubric Pitch Results

Generated: 2026-06-28T01:05:04

This deterministic proxy evaluates the same before/after deck pair under four different rubrics: Investor Readiness, Evidence & Traction, Narrative & Emotion, and Risk & Execution.

## Summary By Rubric

| Rubric | Mean A5 | Mean A8 | Mean delta | Improved | Flat | Regressed |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Investor Readiness | 47.0 | 65.5 | 18.4 | 5 | 0 | 2 |
| Evidence & Traction | 41.8 | 57.0 | 15.2 | 5 | 0 | 2 |
| Narrative & Emotion | 38.6 | 54.3 | 15.7 | 5 | 0 | 2 |
| Risk & Execution | 26.9 | 45.8 | 18.9 | 5 | 0 | 2 |

## Pair/Rubric Matrix

| Pair | Team | Rubric | A5 | A8 | Delta | Verdict |
| --- | --- | --- | ---: | ---: | ---: | --- |
| C3-035 | Ecolotech | Investor Readiness | 32.0 | 76.7 | 44.7 | major improvement |
| C3-035 | Ecolotech | Evidence & Traction | 27.9 | 71.7 | 43.8 | major improvement |
| C3-035 | Ecolotech | Narrative & Emotion | 23.3 | 55.3 | 32.0 | major improvement |
| C3-035 | Ecolotech | Risk & Execution | 15.9 | 65.6 | 49.7 | major improvement |
| C3-027 | ROLLBOX TEAM | Investor Readiness | 22.9 | 87.2 | 64.3 | major improvement |
| C3-027 | ROLLBOX TEAM | Evidence & Traction | 23.7 | 79.3 | 55.6 | major improvement |
| C3-027 | ROLLBOX TEAM | Narrative & Emotion | 17.2 | 73.0 | 55.8 | major improvement |
| C3-027 | ROLLBOX TEAM | Risk & Execution | 5.8 | 66.1 | 60.3 | major improvement |
| Cohort_1_12 | Kaspy | Investor Readiness | 46.1 | 86.6 | 40.5 | major improvement |
| Cohort_1_12 | Kaspy | Evidence & Traction | 42.6 | 69.3 | 26.7 | major improvement |
| Cohort_1_12 | Kaspy | Narrative & Emotion | 57.5 | 79.6 | 22.1 | major improvement |
| Cohort_1_12 | Kaspy | Risk & Execution | 33.4 | 65.8 | 32.4 | major improvement |
| C4_040 | SATI | Investor Readiness | 20.1 | 60.9 | 40.8 | major improvement |
| C4_040 | SATI | Evidence & Traction | 30.1 | 55.3 | 25.2 | major improvement |
| C4_040 | SATI | Narrative & Emotion | 22.7 | 68.5 | 45.8 | major improvement |
| C4_040 | SATI | Risk & Execution | 9.1 | 37.3 | 28.2 | major improvement |
| C4_034 | PreceptorAI | Investor Readiness | 65.5 | 74.2 | 8.7 | clear improvement |
| C4_034 | PreceptorAI | Evidence & Traction | 44.6 | 63.0 | 18.4 | major improvement |
| C4_034 | PreceptorAI | Narrative & Emotion | 45.4 | 53.0 | 7.6 | clear improvement |
| C4_034 | PreceptorAI | Risk & Execution | 41.5 | 52.9 | 11.4 | major improvement |
| C4_013 | Fuzik Connex | Investor Readiness | 84.7 | 42.6 | -42.1 | regression |
| C4_013 | Fuzik Connex | Evidence & Traction | 77.3 | 35.3 | -42.0 | regression |
| C4_013 | Fuzik Connex | Narrative & Emotion | 70.0 | 25.2 | -44.8 | regression |
| C4_013 | Fuzik Connex | Risk & Execution | 47.8 | 13.5 | -34.3 | regression |
| C2-07 | Digital4Peace | Investor Readiness | 57.9 | 30.0 | -27.9 | regression |
| C2-07 | Digital4Peace | Evidence & Traction | 46.7 | 25.1 | -21.6 | regression |
| C2-07 | Digital4Peace | Narrative & Emotion | 34.2 | 25.3 | -8.9 | regression |
| C2-07 | Digital4Peace | Risk & Execution | 34.5 | 19.4 | -15.1 | regression |

## Interpretation

- The rubrics should move differently because they are looking for different evidence. A deck can improve in narrative but remain weak on risk execution, or improve investor readiness without enough quantified traction.
- These results are a deterministic architecture proxy. They are useful for proving sensitivity behavior and choosing benchmark cases, not for replacing a production LLM judge.
- The next production test should run the same 5+ pitch sample through real judge prompts and compare whether each rubric gives a distinct, defensible opinion.

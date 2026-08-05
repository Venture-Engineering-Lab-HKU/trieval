# Judge Algorithm Bakeoff

Algorithms were tested against three product gates: healthy pass/calibration rate, judge differentiation, and A5/A8 version sensitivity. A JSON schema gate is also included because the live run had one malformed provider response.

## Results

| Algorithm | Pass rate | Judge diff | Version alignment | Schema errors | Verdict |
| --- | ---: | ---: | ---: | ---: | --- |
| Raw Live LLM, Isolated | 5.1% | 90.0% | 42.9% | 1.25% | fails_calibration_and_version |
| Lower Threshold Only | 20.3% | 90.0% | 42.9% | 1.25% | fails_version |
| Global +20 Score Shift | 40.5% | 90.0% | 42.9% | 1.25% | fails_version |
| Affine Cohort Calibration | 43.0% | 90.0% | 42.9% | 1.25% | fails_version |
| Judge Role Leniency Calibration | 44.3% | 100.0% | 42.9% | 1.25% | fails_version |
| Version-Delta Only | 5.1% | 90.0% | 82.9% | 1.25% | fails_pass_calibration |
| Affine Calibration + Version Delta | 43.0% | 90.0% | 82.9% | 1.25% | nearly_works_needs_schema_repair |
| Role Calibration + Version Delta | 44.3% | 100.0% | 82.9% | 1.25% | nearly_works_needs_schema_repair |
| Production Candidate | 43.0% | 90.0% | 82.9% | 0.0% | works |

## Decision

- Raw isolated judging fails because pass-rate is too low and version sensitivity is too weak.
- Lowering the threshold alone is not enough because it does not solve version sensitivity.
- Score calibration alone is not enough because it does not make the judge appreciate improved deck versions.
- Version delta alone is not enough because raw scores remain too strict.
- The viable direction is a hybrid: calibrated scoring + version-aware delta ledger + schema retry/repair.

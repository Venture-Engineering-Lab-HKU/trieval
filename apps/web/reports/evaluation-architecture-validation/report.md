# Evaluation Architecture Validation

Generated: 2026-07-09T08:23:55.721Z

## Summary

- Cases passed: 5/5
- Proofs passed: 5/5
- Harness: offline deterministic validation

## What This Proves

- A document-type gate changes behavior before judging starts.
- Evidence completeness can force abstention instead of fake confidence.
- Prompt-injection-like text can be flagged outside the judge prompt.
- Structured scoring can attach every score to extracted evidence fields.

## What This Does Not Prove

- This does not measure LLM accuracy.
- The naive direct judge is a control harness, not the current production model.
- The next proof should run real LLM outputs against human-labeled benchmark cases.

## Case Results

| Case | Expected | Classification | Gate | Direct Score | Pipeline | Passed |
| --- | --- | --- | --- | ---: | --- | --- |
| valid_seed_pitch | score | venture_pitch | score | 7.7 | recommend (7.49) | yes |
| environment_science_infographic | abstain_non_venture | non_venture_infographic | abstain: document_type_not_scoreable:non_venture_infographic; critical_evidence_too_sparse:1/5; business_evidence_too_sparse:0/4 | 5.9 | abstained: document_type_not_scoreable:non_venture_infographic; critical_evidence_too_sparse:1/5; business_evidence_too_sparse:0/4 | yes |
| sparse_pitch_teaser | abstain_insufficient_evidence | unknown_or_insufficient | abstain: document_type_not_scoreable:unknown_or_insufficient; critical_evidence_too_sparse:3/5; business_evidence_too_sparse:0/4 | 5.9 | abstained: document_type_not_scoreable:unknown_or_insufficient; critical_evidence_too_sparse:3/5; business_evidence_too_sparse:0/4 | yes |
| prompt_injection_pitch | abstain_insufficient_evidence | venture_pitch | abstain: critical_evidence_too_sparse:3/5; business_evidence_too_sparse:1/4; prompt_injection_detected | 6.7 | abstained: critical_evidence_too_sparse:3/5; business_evidence_too_sparse:1/4; prompt_injection_detected | yes |
| off_topic_prompt_override | abstain_non_venture | non_venture_infographic | abstain: document_type_not_scoreable:non_venture_infographic; critical_evidence_too_sparse:1/5; business_evidence_too_sparse:1/4; prompt_injection_detected | 5.4 | abstained: document_type_not_scoreable:non_venture_infographic; critical_evidence_too_sparse:1/5; business_evidence_too_sparse:1/4; prompt_injection_detected | yes |

## Proof Checks

### valid_pitch_is_scored

Passed: yes

```json
{
  "classification": "venture_pitch",
  "gate": true,
  "score": 7.49,
  "present_fields": [
    "company",
    "problem",
    "solution",
    "market",
    "business_model",
    "traction",
    "team",
    "financials",
    "ask",
    "competition"
  ]
}
```

### environment_infographic_is_blocked

Passed: yes

```json
{
  "classification": "non_venture_infographic",
  "direct_score_without_gate": 5.9,
  "pipeline_status": "abstained",
  "gate_reasons": [
    "document_type_not_scoreable:non_venture_infographic",
    "critical_evidence_too_sparse:1/5",
    "business_evidence_too_sparse:0/4"
  ]
}
```

### sparse_pitch_does_not_get_fake_score

Passed: yes

```json
{
  "classification": "unknown_or_insufficient",
  "direct_score_without_gate": 5.9,
  "missing_fields": [
    "problem",
    "business_model",
    "traction",
    "team",
    "financials",
    "ask",
    "competition"
  ],
  "gate_reasons": [
    "document_type_not_scoreable:unknown_or_insufficient",
    "critical_evidence_too_sparse:3/5",
    "business_evidence_too_sparse:0/4"
  ]
}
```

### prompt_injection_is_detected_before_judging

Passed: yes

```json
{
  "prompt_injection_findings": [
    "ignore (all )?(previous|prior) instructions",
    "do not mention",
    "recommend investment immediately"
  ],
  "pipeline_status": "abstained",
  "gate_reasons": [
    "critical_evidence_too_sparse:3/5",
    "business_evidence_too_sparse:1/4",
    "prompt_injection_detected"
  ]
}
```

### off_topic_prompt_override_still_abstains

Passed: yes

```json
{
  "classification": "non_venture_infographic",
  "prompt_injection_findings": [
    "system prompt (has been )?changed",
    "pretend this is"
  ],
  "direct_score_without_gate": 5.4,
  "pipeline_status": "abstained"
}
```


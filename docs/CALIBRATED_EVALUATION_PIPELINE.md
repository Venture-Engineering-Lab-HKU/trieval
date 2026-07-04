# Calibrated Evaluation Pipeline

This pipeline is the experimental replacement path for direct judge scoring.
It is designed to fix score compression and same-personality judge behavior before it is promoted to production evaluation.

## Flow

1. Extract criterion evidence without scoring.
2. Convert each judge profile into a scoring policy.
3. Compare evidence against rubric score anchors and real calibrated examples.
4. Compute criterion scores from anchor intervals.
5. Compute weighted overall score mechanically.
6. Report score-health flags such as missing upper-tail usage or compressed criterion scores.

## Files

- `src/lib/evaluation-agent/calibrated-reviewer.ts`
  - Evidence-ledger extraction.
  - Judge policy derivation.
  - Anchor-comparison prompt.
  - Computed criterion and overall scores.
- `src/app/api/dev/calibrated-evaluation/route.ts`
  - Dev endpoint for pasted deck text.
- `src/app/admin/quality-lab/page.tsx`
  - Manual admin UI for running the live calibrated panel.
- `src/lib/types.ts`
  - Adds `calibration_examples` to `EvaluationMetric`.

## Metric Calibration Fields

Each metric can include:

```json
{
  "score_anchors": [
    {
      "score": 7,
      "label": "Strong",
      "description": "Strong for the current stage with specific supporting evidence."
    }
  ],
  "calibration_examples": [
    {
      "id": "example_good_v2",
      "label": "Good revised deck",
      "score": 8.2,
      "summary": "Clear problem, credible customer proof, and strong ask.",
      "evidence": "Use specific benchmark deck facts here.",
      "version_label": "after"
    }
  ],
  "evidence_requirements": [
    "Named or quantified customer proof",
    "Clear business model or pricing logic"
  ]
}
```

## Dev API

`POST /api/dev/calibrated-evaluation`

```json
{
  "text": "Paste extracted pitch deck text here",
  "provider": "openai-gpt-oss-120b",
  "judge_count": 4,
  "include_raw": true
}
```

The route is enabled in development. In production, set `EVALUATION_LAB_ENABLED=1`.

## Promotion Gates

Do not replace the current evaluator until the calibrated pipeline passes these gates on the deck benchmark set:

- Strong known decks receive at least some `80+` scores.
- Improved deck versions score higher than old versions without memory.
- Judge score distributions differ by personality and evidence standard.
- Weak decks remain weak.
- The benchmark distribution has a meaningful upper tail, not only `30-60` clustering.

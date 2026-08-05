# Rubric JSON Testing

Use this file to test the temporary JSON rubric importer.

## Where To Test

1. Open the app.
2. Go to either:
   - Super admin: `Settings -> Evaluation -> Default Rubric`
   - Team admin: `Team Settings -> Rubric`
3. Click `Import JSON`.
4. Paste the JSON below.
5. Click `Use this JSON`.
6. Click `Save rubric` or `Save team rubric`.
7. Run an evaluation with three different AI evaluators.

The score scale is fixed by the platform: `1-10`, with `0.1` increments. Do not include score bounds in rubric JSON.

## Test Rubric JSON

```json
{
  "metrics": [
    {
      "id": "team_execution",
      "name": "Team Execution",
      "description": "Founder-market fit, relevant expertise, execution history, and ability to adapt.",
      "weight": 30,
      "subcriteria": [
        {
          "id": "domain_fit",
          "name": "Domain fit",
          "description": "The team has credible experience or insight in the problem domain.",
          "weight": 30
        },
        {
          "id": "execution_record",
          "name": "Execution record",
          "description": "The deck shows concrete progress, prototypes, pilots, or shipped work.",
          "weight": 30
        },
        {
          "id": "role_completeness",
          "name": "Role completeness",
          "description": "The team covers the critical business, technical, and operational roles.",
          "weight": 20
        },
        {
          "id": "learning_speed",
          "name": "Learning speed",
          "description": "The team shows evidence of iteration, customer learning, or adaptability.",
          "weight": 20
        }
      ]
    },
    {
      "id": "market_and_gtm",
      "name": "Market and GTM",
      "description": "Problem significance, customer specificity, market evidence, and go-to-market credibility.",
      "weight": 25,
      "subcriteria": [
        {
          "id": "problem_urgency",
          "name": "Problem urgency",
          "description": "The customer pain is clear, specific, and important enough to pay for.",
          "weight": 25
        },
        {
          "id": "customer_specificity",
          "name": "Customer specificity",
          "description": "The target customer segment is narrow and believable.",
          "weight": 25
        },
        {
          "id": "market_evidence",
          "name": "Market evidence",
          "description": "The deck supports demand with credible market, customer, or trend evidence.",
          "weight": 25
        },
        {
          "id": "gtm_path",
          "name": "GTM path",
          "description": "The acquisition, partnership, or sales motion is specific and plausible.",
          "weight": 25
        }
      ]
    },
    {
      "id": "innovation_defensibility",
      "name": "Innovation and Defensibility",
      "description": "Novelty, differentiation, defensibility, and advantage over alternatives.",
      "weight": 25,
      "subcriteria": [
        {
          "id": "novel_approach",
          "name": "Novel approach",
          "description": "The solution is meaningfully different from existing alternatives.",
          "weight": 30
        },
        {
          "id": "customer_value",
          "name": "Customer value",
          "description": "The differentiation creates clear value for the customer.",
          "weight": 25
        },
        {
          "id": "defensibility",
          "name": "Defensibility",
          "description": "The advantage is hard to copy through data, technology, workflow, IP, or distribution.",
          "weight": 25
        },
        {
          "id": "competitive_awareness",
          "name": "Competitive awareness",
          "description": "The deck understands competitors and substitutes clearly.",
          "weight": 20
        }
      ]
    },
    {
      "id": "technical_and_product_readiness",
      "name": "Technical and Product Readiness",
      "description": "Product maturity, technical feasibility, R&D depth, and readiness for next milestones.",
      "weight": 20,
      "subcriteria": [
        {
          "id": "product_evidence",
          "name": "Product evidence",
          "description": "The deck shows a real product, prototype, demo, experiment, or validated workflow.",
          "weight": 30
        },
        {
          "id": "technical_feasibility",
          "name": "Technical feasibility",
          "description": "The technical claims are plausible and supported by visible evidence.",
          "weight": 30
        },
        {
          "id": "rd_plan",
          "name": "R&D plan",
          "description": "The next product or research milestones are specific and realistic.",
          "weight": 20
        },
        {
          "id": "implementation_risk",
          "name": "Implementation risk",
          "description": "The deck identifies or reduces major implementation risks.",
          "weight": 20
        }
      ]
    }
  ]
}
```

## What To Check

- The rubric editor should not show score-scale controls.
- Imported metrics should appear as editable cards.
- Saving should succeed only when weights sum to 100.
- Evaluation outputs should still show criterion scores out of 10.
- The raw reviewer response should include `subscores` and `evidence_ledger`.

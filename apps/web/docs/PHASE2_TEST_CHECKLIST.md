# Phase 2 Test Checklist

## Preconditions
- Run `sql/manual/phase2_apply_panel_tier_schema.sql`.
- Deploy app code containing Phase 2 changes.

## Functional checks
1. Upload a new deck and assign judges.
- Expected: exactly 3 judges required.
- Expected: assignments include `panel_name` values (`Panel 1`, `Panel 2`, `Panel 3`).

2. Generate evaluations for the deck.
- Expected: each evaluation stores `recommend_vote` (`Y` or `N`).

3. Open `/shortlist`.
- Expected: teams are grouped into tiers by yes-vote count.
- Expected: tier logic follows:
  - Tier 1 = 3Y
  - Tier 2 = 2Y
  - Tier 3 = 1Y
- Expected: selected list respects quota with vote-priority over score.

4. Change quota to a low number (e.g., 5) and recompute.
- Expected: selection recalculates ranking within tiers by average score.

5. Export shortlist CSV.
- Expected: output includes team, tier, yes/no votes, selected, rank.

## Data safety checks
1. Historical evaluations still visible in results/submissions.
2. No existing deck/evaluation records deleted.
3. Old records without `recommend_vote` still render and are interpreted via fallback logic.

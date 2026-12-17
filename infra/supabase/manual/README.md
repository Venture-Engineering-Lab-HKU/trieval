# Manual SQL Rollout Scripts

Use these scripts when DB permissions are restricted and migrations must be run manually.

## Scripts

### Phase 1: Scoring Config
- `phase1_apply_new_scoring_config.sql`
  - Applies the new 4-criterion 1-10 rubric for all existing teams.
  - Updates `user_settings` defaults so all future new teams also use the new method.
  - Creates backup rows before applying updates.
- `phase1_rollback_scoring_config.sql`
  - Restores all teams and defaults from latest backup rows.

### Phase 2: Panel/Tier Additions
- `phase2_apply_panel_tier_schema.sql`
  - Adds additive schema fields for panel/tier workflow:
    - `teams.track`
    - `assignments.panel_name`
    - `evaluations.recommend_vote`
  - Adds validation/indexes for shortlist processing.
- `phase2_rollback_panel_tier_schema.sql`
  - Non-destructive rollback of phase 2 indexes/constraint/default.
  - Keeps columns to avoid data loss.

### Phase 3: Role/Auth Foundation
- `phase3_apply_role_auth_schema.sql`
  - Adds app role model (`admin`, `evaluator`, `entrepreneur`) via `profiles`.
  - Adds ownership/request metadata on `teams` and `decks`.
  - Adds signup trigger to auto-create `profiles` rows.
- `phase3_rollback_role_auth_schema.sql`
  - Non-destructive rollback of phase 3 behavior (disables trigger/defaults/indexes only).

### Phase 4: Human Evaluator Schema
- `phase4_apply_human_evaluator_schema.sql`
  - Adds `assignment_type` (`ai`/`human`) and evaluator linkage to `assignments`.
  - Adds source metadata to `evaluations` (`evaluation_source`, `evaluator_user_id`).
  - Adds deck-level `requested_human_evaluators` and supporting constraints/indexes.
- `phase4_rollback_human_evaluator_schema.sql`
  - Non-destructive rollback of phase 4 constraints/indexes/defaults.
  - Keeps data and columns intact.

### Phase 5: Role RLS Policies
- `phase5_apply_role_rls_policies.sql`
  - Enables RLS and adds role/ownership policies for `admin`, `entrepreneur`, `evaluator`.
  - Adds helper functions (`current_app_role`, `is_admin`) used by policies.
  - Blocks self-profile role updates to avoid privilege escalation.
  - Allows evaluators to read `user_settings` for teams they are assigned to.
  - Should be run only after role-aware backend/frontend code is deployed.
- `phase5_rollback_role_rls_policies.sql`
  - Removes Phase 5 policies and disables RLS as a fallback.

### Phase 6: Comparison Groups (Bulk AI Batch)
- `phase6_apply_comparison_groups_schema.sql`
  - Adds `comparison_groups` and `comparison_group_judges` tables.
  - Adds `decks.comparison_group_id` linkage for batch runs.
  - Adds indexes/constraints for group status, panel order, and judge uniqueness.
- `phase6_rollback_comparison_groups_schema.sql`
  - Non-destructive rollback of phase 6 constraints/indexes.
  - Keeps tables/columns and historical records intact.

### Phase 7: Track-Aware Comparison Metadata
- `phase7_apply_comparison_track_schema.sql`
  - Adds `comparison_groups.track` (`AI`, `Med`, `Others`) for track-scoped batches.
  - Adds `judges.comparison_tracks` (`text[]`) for expertise-based judge matching.
  - Adds constraints/indexes and backfills judge track tags from existing profile text.
- `phase7_rollback_comparison_track_schema.sql`
  - Non-destructive rollback of phase 7 constraints/indexes.
  - Keeps columns and historical records intact.

### Migration 55: Private deck storage
- `55_rollback_private_deck_storage.sql`
  - Emergency switch: makes `pitch-decks`/`pitch-deck` public again. Signed
    links keep working, so the app needs no change. Leaves 55's clean-up
    columns/functions and advisor fixes in place.

## Important
- Scripts are designed to avoid destructive changes to historical records.
- Apply order:
  1. `phase1_apply_new_scoring_config.sql`
  2. `phase2_apply_panel_tier_schema.sql`
  3. `phase3_apply_role_auth_schema.sql`
  4. `phase4_apply_human_evaluator_schema.sql`
  5. Deploy role-aware code changes
  6. `phase5_apply_role_rls_policies.sql`
  7. `phase6_apply_comparison_groups_schema.sql`
  8. `phase7_apply_comparison_track_schema.sql`
- Rollback order (logical/non-destructive):
  1. `phase7_rollback_comparison_track_schema.sql`
  2. `phase6_rollback_comparison_groups_schema.sql`
  3. `phase5_rollback_role_rls_policies.sql`
  4. `phase4_rollback_human_evaluator_schema.sql`
  5. `phase3_rollback_role_auth_schema.sql`
  6. `phase2_rollback_panel_tier_schema.sql`
  7. `phase1_rollback_scoring_config.sql`

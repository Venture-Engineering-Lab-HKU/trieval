# VCDeck Phase Execution Plan (Safe Rollout)

This plan is designed for your current production state:
- 100+ decks already uploaded
- existing evaluation records must remain untouched
- database scripts are run manually by you

## Safety Principles
- Never update or delete rows in `decks`, `assignments`, `evaluations`, or `visual_analyses` for this rollout.
- Apply changes forward-only to `user_settings` (future evaluations only).
- Every manual SQL update must create a backup snapshot first.
- Every phase must pass a test gate before moving to the next phase.

## Phase 0: Freeze Requirements
Goal:
- Lock business rules before implementation and testing.

Deliverables:
- Signed rule sheet for scoring, recommendation tiers, quotas, and tie-breakers.
- Acceptance test scenarios (normal + edge cases).

Exit gate:
- You approve final rules in writing.

## Phase 1: Scoring Framework (Current Sprint)
Goal:
- Enable new 4 criteria and 1-10 scoring for new evaluations.
- Keep all historical results intact and readable.

Scope:
- Dynamic metrics now support score ranges via `min_score` / `max_score` metadata.
- New default rubric:
  - Team Competency (40)
  - Business Development Potential (20)
  - Innovativeness (25)
  - Research & Development (15)
- Parser/schema support per-metric range clamping and validation.
- UI displays score denominator using metric config (`/7` for legacy, `/10` for new).

Data impact:
- No historical evaluations are modified.
- `user_settings` is updated for all current teams (manual script).
- `user_settings` defaults are updated so all future teams also use the new method.

Manual SQL:
- Apply script: `sql/manual/phase1_apply_new_scoring_config.sql`
- Rollback script: `sql/manual/phase1_rollback_scoring_config.sql`

Exit gate:
- Existing completed decks still load and display correctly.
- New test deck uses 4 criteria and scores in 1-10 range.

## Phase 2: Panel Vote and Tier Engine
Goal:
- Implement recommendation-first selection with tier logic.

Scope:
- Explicit recommendation vote (`Y/N`) per panel.
- Tiering logic:
  - Tier 1: 3Y
  - Tier 2: 2Y
  - Tier 3 fallback: 1Y if needed to fill quota
- Top-30 selection policy and tie-breakers.

Safety:
- Additive schema changes only.
- No rewrite of old evaluations.

Manual SQL:
- Apply script: `sql/manual/phase2_apply_panel_tier_schema.sql`
- Rollback script: `sql/manual/phase2_rollback_panel_tier_schema.sql`

Exit gate:
- Engine output matches acceptance scenarios exactly.

## Phase 3: Bulk Upload and Bulk Download
Goal:
- Process large batches (100+ files) efficiently.

Scope:
- Multi-file upload with status tracking and error reporting.
- Bulk export with clean, normalized columns (scores, votes, tiers, ranking).

Safety:
- Batch operations must be idempotent and resumable.

Exit gate:
- Dry run with 100+ files completes with verifiable output.

## Phase 4: Chinese Pitch Support
Goal:
- Evaluate Chinese decks with English output.

Scope:
- Chinese text handling in prompt pipeline.
- Optional OCR fallback strategy for scanned/image PDFs.

Exit gate:
- Chinese sample decks produce stable evaluation output.

## Phase 5: UAT and Rollout
Goal:
- Controlled production rollout with fallback options.

Scope:
- UAT checklist, regression checks, rollback runbook.

Exit gate:
- Business signoff.

## What I Need From You Before Final Rollout
1. Final tie-breaker order when two teams have same tier and same score.
2. Track and quota model (single global 30 or per-track quotas).
3. Bulk file naming convention confirmation (for example: `TeamName-before.pdf` / `TeamName-after.pdf`).
4. 10-20 anonymized expected-output cases for tiering validation.
5. 3-5 Chinese pitch decks for UAT (text-based PDFs preferred).

-- Phase 2 rollback script (manual, non-destructive)
-- Purpose: disable Phase 2 constraints/defaults/indexes while preserving data.
-- Note: this does NOT drop columns to avoid data loss.

BEGIN;

-- Remove indexes used by shortlist logic
DROP INDEX IF EXISTS idx_assignments_deck_panel;
DROP INDEX IF EXISTS idx_evaluations_recommend_vote;

-- Drop recommend_vote validation constraint
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_evaluations_recommend_vote'
  ) THEN
    ALTER TABLE evaluations DROP CONSTRAINT chk_evaluations_recommend_vote;
  END IF;
END $$;

-- Remove default for new teams
ALTER TABLE teams
  ALTER COLUMN track DROP DEFAULT;

COMMIT;

-- Verification
SELECT conname
FROM pg_constraint
WHERE conname = 'chk_evaluations_recommend_vote';

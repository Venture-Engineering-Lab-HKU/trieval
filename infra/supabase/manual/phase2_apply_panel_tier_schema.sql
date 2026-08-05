-- Phase 2 apply script (manual)
-- Purpose: add panel/vote/track fields needed for recommendation-tier selection.
-- Safety: additive schema only. No updates/deletes to existing deck/evaluation records.

BEGIN;

-- 1) Add optional track field for teams (used for per-track shortlists)
ALTER TABLE teams
  ADD COLUMN IF NOT EXISTS track VARCHAR(100);

ALTER TABLE teams
  ALTER COLUMN track SET DEFAULT 'General';

-- 2) Add panel marker on assignments (Panel 1/2/3)
ALTER TABLE assignments
  ADD COLUMN IF NOT EXISTS panel_name VARCHAR(50);

-- 3) Add explicit recommendation vote on evaluations (Y/N)
ALTER TABLE evaluations
  ADD COLUMN IF NOT EXISTS recommend_vote VARCHAR(1);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_evaluations_recommend_vote'
  ) THEN
    ALTER TABLE evaluations
      ADD CONSTRAINT chk_evaluations_recommend_vote
      CHECK (recommend_vote IN ('Y', 'N') OR recommend_vote IS NULL);
  END IF;
END $$;

-- 4) Indexes for shortlist query performance
CREATE INDEX IF NOT EXISTS idx_assignments_deck_panel
  ON assignments(deck_id, panel_name);

CREATE INDEX IF NOT EXISTS idx_evaluations_recommend_vote
  ON evaluations(recommend_vote);

COMMIT;

-- 5) Verification
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'teams'
  AND column_name = 'track';

SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'assignments'
  AND column_name = 'panel_name';

SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'evaluations'
  AND column_name = 'recommend_vote';

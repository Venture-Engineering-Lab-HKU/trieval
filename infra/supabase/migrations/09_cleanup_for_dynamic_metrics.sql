-- Cleanup migration - Remove existing evaluations before implementing dynamic metrics
-- This ensures a clean slate with no conflicts between old and new schema

-- Step 1: Delete all existing evaluations
-- This will cascade delete related data if there are any foreign keys
DELETE FROM evaluations;

-- Step 2: Reset assignments to pending status
-- This allows decks to be re-evaluated with the new dynamic system
UPDATE assignments SET status = 'pending';

-- Step 3: Reset deck statuses to 'assigned' if they were in evaluation states
-- This allows them to be re-evaluated with new metrics
UPDATE decks
SET status = 'assigned'
WHERE status IN ('evaluating', 'completed', 'failed')
  AND deck_id IN (SELECT deck_id FROM assignments);

-- Step 4: Optional - Reset judge workload
-- Since we deleted evaluations, reset judge current_workload to 0
UPDATE judges SET current_workload = 0;

-- Verification queries (these will show 0 if cleanup was successful)
-- SELECT COUNT(*) as remaining_evaluations FROM evaluations;
-- SELECT COUNT(*) as pending_assignments FROM assignments WHERE status = 'pending';

-- Summary
DO $$
BEGIN
  RAISE NOTICE 'Cleanup completed successfully!';
  RAISE NOTICE 'All evaluations deleted';
  RAISE NOTICE 'Assignments reset to pending';
  RAISE NOTICE 'Deck statuses reset to assigned';
  RAISE NOTICE 'Judge workload reset';
  RAISE NOTICE 'Ready to run: 10_create_user_settings.sql';
END $$;

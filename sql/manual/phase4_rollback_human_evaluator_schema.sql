-- Phase 4 rollback script (manual, non-destructive)
-- Purpose: disable strict Phase 4 constraints/index behavior without deleting data.
-- Safety: keeps all added columns and existing records.

BEGIN;

-- 1) Remove Phase 4 indexes
DROP INDEX IF EXISTS public.idx_decks_requested_human_evaluators;
DROP INDEX IF EXISTS public.idx_assignments_assignment_type_status;
DROP INDEX IF EXISTS public.idx_assignments_evaluator_queue;
DROP INDEX IF EXISTS public.idx_assignments_assigned_by_user;
DROP INDEX IF EXISTS public.idx_assignments_unique_human_per_deck;
DROP INDEX IF EXISTS public.idx_assignments_unique_ai_per_deck;
DROP INDEX IF EXISTS public.idx_evaluations_source_created_at;
DROP INDEX IF EXISTS public.idx_evaluations_evaluator_user;

-- 2) Remove Phase 4 constraints
ALTER TABLE public.decks
  DROP CONSTRAINT IF EXISTS chk_decks_requested_human_evaluators;

ALTER TABLE public.assignments
  DROP CONSTRAINT IF EXISTS chk_assignments_assignment_type,
  DROP CONSTRAINT IF EXISTS chk_assignments_actor_by_type;

ALTER TABLE public.evaluations
  DROP CONSTRAINT IF EXISTS chk_evaluations_source,
  DROP CONSTRAINT IF EXISTS chk_evaluations_actor_by_source;

-- 3) Drop defaults added in Phase 4 (columns retained)
ALTER TABLE public.decks
  ALTER COLUMN requested_human_evaluators DROP DEFAULT;

ALTER TABLE public.assignments
  ALTER COLUMN assignment_type DROP DEFAULT,
  ALTER COLUMN assigned_at DROP DEFAULT;

ALTER TABLE public.evaluations
  ALTER COLUMN evaluation_source DROP DEFAULT,
  ALTER COLUMN submitted_at DROP DEFAULT;

COMMIT;

-- Notes:
-- - This rollback intentionally does NOT:
--   * delete human assignment/evaluation data
--   * remove Phase 4 columns
--   * force assignments.judge_id back to NOT NULL (would be destructive once human rows exist)

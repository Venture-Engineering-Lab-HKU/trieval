-- Phase 6 rollback script (manual)
-- Purpose: disable comparison-group schema behavior while preserving historical data.

BEGIN;

-- Remove indexes first (non-destructive)
DROP INDEX IF EXISTS public.idx_decks_comparison_group_id;
DROP INDEX IF EXISTS public.idx_comparison_group_judges_group_position;
DROP INDEX IF EXISTS public.idx_comparison_group_judges_group_panel;
DROP INDEX IF EXISTS public.idx_comparison_group_judges_group_judge;
DROP INDEX IF EXISTS public.idx_comparison_group_judges_judge;
DROP INDEX IF EXISTS public.idx_comparison_group_judges_group;
DROP INDEX IF EXISTS public.idx_comparison_groups_created_by_user;
DROP INDEX IF EXISTS public.idx_comparison_groups_status_created_at;

-- Keep columns/tables for data retention, but relax constraints/defaults.
ALTER TABLE public.decks
  DROP CONSTRAINT IF EXISTS decks_comparison_group_id_fkey;

ALTER TABLE public.comparison_group_judges
  DROP CONSTRAINT IF EXISTS comparison_group_judges_group_id_fkey,
  DROP CONSTRAINT IF EXISTS comparison_group_judges_judge_id_fkey;

ALTER TABLE public.comparison_groups
  DROP CONSTRAINT IF EXISTS chk_comparison_groups_status;

COMMIT;

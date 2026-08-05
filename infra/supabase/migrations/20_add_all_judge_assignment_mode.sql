-- Migration 20: Add 'all' as a valid judge_assignment_mode
-- Allows a comparison group to run every judge in the system against every deck.

-- Drop the existing check constraint
ALTER TABLE public.comparison_groups
  DROP CONSTRAINT IF EXISTS chk_comparison_groups_judge_assignment_mode;

-- Re-add with 'all' included
ALTER TABLE public.comparison_groups
  ADD CONSTRAINT chk_comparison_groups_judge_assignment_mode
  CHECK (judge_assignment_mode IN ('fixed', 'flexible', 'all'));

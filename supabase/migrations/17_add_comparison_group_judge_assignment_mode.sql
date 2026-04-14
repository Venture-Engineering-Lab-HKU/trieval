ALTER TABLE public.comparison_groups
  ADD COLUMN IF NOT EXISTS judge_assignment_mode VARCHAR(20) NOT NULL DEFAULT 'fixed';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_comparison_groups_judge_assignment_mode'
  ) THEN
    ALTER TABLE public.comparison_groups
      ADD CONSTRAINT chk_comparison_groups_judge_assignment_mode
      CHECK (judge_assignment_mode IN ('fixed', 'flexible'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_comparison_groups_assignment_mode_created_at
  ON public.comparison_groups(judge_assignment_mode, created_at DESC);


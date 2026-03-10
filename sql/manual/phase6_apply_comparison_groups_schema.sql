-- Phase 6 apply script (manual)
-- Purpose: add MVP schema for comparison groups (bulk upload + shared judges/model + ranking/export).
-- Safety: additive schema only; keeps existing deck/evaluation flows unchanged.

BEGIN;

-- 1) Comparison group master table
CREATE TABLE IF NOT EXISTS public.comparison_groups (
  group_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'draft',
  llm_provider VARCHAR(80) NOT NULL DEFAULT 'openai-gpt4',
  created_by_user_id UUID REFERENCES auth.users(id),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_comparison_groups_status'
  ) THEN
    ALTER TABLE public.comparison_groups
      ADD CONSTRAINT chk_comparison_groups_status
      CHECK (status IN ('draft', 'running', 'completed', 'failed'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_comparison_groups_status_created_at
  ON public.comparison_groups(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_comparison_groups_created_by_user
  ON public.comparison_groups(created_by_user_id, created_at DESC);

-- 2) Group -> judges mapping
CREATE TABLE IF NOT EXISTS public.comparison_group_judges (
  comparison_group_judge_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id UUID NOT NULL REFERENCES public.comparison_groups(group_id) ON DELETE CASCADE,
  judge_id VARCHAR NOT NULL REFERENCES public.judges(judge_id),
  panel_name VARCHAR(50) NOT NULL,
  position SMALLINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comparison_group_judges_group
  ON public.comparison_group_judges(group_id);

CREATE INDEX IF NOT EXISTS idx_comparison_group_judges_judge
  ON public.comparison_group_judges(judge_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_comparison_group_judges_group_judge
  ON public.comparison_group_judges(group_id, judge_id);

CREATE UNIQUE INDEX IF NOT EXISTS idx_comparison_group_judges_group_panel
  ON public.comparison_group_judges(group_id, panel_name);

CREATE UNIQUE INDEX IF NOT EXISTS idx_comparison_group_judges_group_position
  ON public.comparison_group_judges(group_id, position);

-- 3) Deck linkage to comparison group
ALTER TABLE public.decks
  ADD COLUMN IF NOT EXISTS comparison_group_id UUID REFERENCES public.comparison_groups(group_id);

CREATE INDEX IF NOT EXISTS idx_decks_comparison_group_id
  ON public.decks(comparison_group_id, created_at DESC);

COMMIT;

-- 4) Post-apply verification
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'decks'
  AND column_name = 'comparison_group_id';

SELECT
  table_name,
  column_name,
  data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name IN ('comparison_groups', 'comparison_group_judges')
ORDER BY table_name, ordinal_position;

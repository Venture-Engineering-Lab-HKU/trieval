-- Phase 4 apply script (manual)
-- Purpose: add schema support for human evaluator assignments and manual evaluations.
-- Safety: additive schema only; no destructive updates/deletes to historical records.

BEGIN;

-- 1) Deck-level request metadata for human/hybrid workflow tuning
ALTER TABLE public.decks
  ADD COLUMN IF NOT EXISTS requested_human_evaluators INTEGER;

UPDATE public.decks
SET requested_human_evaluators = COALESCE(requested_human_evaluators, 1)
WHERE requested_human_evaluators IS NULL;

ALTER TABLE public.decks
  ALTER COLUMN requested_human_evaluators SET DEFAULT 1,
  ALTER COLUMN requested_human_evaluators SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_decks_requested_human_evaluators'
  ) THEN
    ALTER TABLE public.decks
      ADD CONSTRAINT chk_decks_requested_human_evaluators
      CHECK (requested_human_evaluators BETWEEN 1 AND 10);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_decks_requested_human_evaluators
  ON public.decks(requested_human_evaluators);

-- 2) Assignment model extension to support AI and Human assignment types
ALTER TABLE public.assignments
  ADD COLUMN IF NOT EXISTS assignment_type VARCHAR(10),
  ADD COLUMN IF NOT EXISTS evaluator_user_id UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS assigned_by_user_id UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS assigned_at TIMESTAMPTZ;

UPDATE public.assignments
SET
  assignment_type = COALESCE(assignment_type, 'ai'),
  assigned_at = COALESCE(assigned_at, created_at::timestamptz)
WHERE assignment_type IS NULL
   OR assigned_at IS NULL;

ALTER TABLE public.assignments
  ALTER COLUMN assignment_type SET DEFAULT 'ai',
  ALTER COLUMN assignment_type SET NOT NULL,
  ALTER COLUMN assigned_at SET DEFAULT NOW(),
  ALTER COLUMN assigned_at SET NOT NULL;

-- IMPORTANT: human assignments require judge_id to be nullable.
ALTER TABLE public.assignments
  ALTER COLUMN judge_id DROP NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_assignments_assignment_type'
  ) THEN
    ALTER TABLE public.assignments
      ADD CONSTRAINT chk_assignments_assignment_type
      CHECK (assignment_type IN ('ai', 'human'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_assignments_actor_by_type'
  ) THEN
    ALTER TABLE public.assignments
      ADD CONSTRAINT chk_assignments_actor_by_type
      CHECK (
        (assignment_type = 'ai' AND judge_id IS NOT NULL AND evaluator_user_id IS NULL)
        OR
        (assignment_type = 'human' AND evaluator_user_id IS NOT NULL AND judge_id IS NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_assignments_assignment_type_status
  ON public.assignments(assignment_type, status);

CREATE INDEX IF NOT EXISTS idx_assignments_evaluator_queue
  ON public.assignments(evaluator_user_id, status, assigned_at DESC)
  WHERE evaluator_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_assignments_assigned_by_user
  ON public.assignments(assigned_by_user_id, assigned_at DESC)
  WHERE assigned_by_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_assignments_unique_human_per_deck
  ON public.assignments(deck_id, evaluator_user_id)
  WHERE assignment_type = 'human' AND evaluator_user_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_assignments_unique_ai_per_deck
  ON public.assignments(deck_id, judge_id)
  WHERE assignment_type = 'ai' AND judge_id IS NOT NULL;

-- 3) Evaluations extension to track source (ai/human) and submitter
ALTER TABLE public.evaluations
  ADD COLUMN IF NOT EXISTS evaluation_source VARCHAR(10),
  ADD COLUMN IF NOT EXISTS evaluator_user_id UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS submitted_at TIMESTAMPTZ;

UPDATE public.evaluations
SET
  evaluation_source = COALESCE(evaluation_source, 'ai'),
  submitted_at = COALESCE(submitted_at, created_at::timestamptz)
WHERE evaluation_source IS NULL
   OR submitted_at IS NULL;

ALTER TABLE public.evaluations
  ALTER COLUMN evaluation_source SET DEFAULT 'ai',
  ALTER COLUMN evaluation_source SET NOT NULL,
  ALTER COLUMN submitted_at SET DEFAULT NOW(),
  ALTER COLUMN submitted_at SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_evaluations_source'
  ) THEN
    ALTER TABLE public.evaluations
      ADD CONSTRAINT chk_evaluations_source
      CHECK (evaluation_source IN ('ai', 'human'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_evaluations_actor_by_source'
  ) THEN
    ALTER TABLE public.evaluations
      ADD CONSTRAINT chk_evaluations_actor_by_source
      CHECK (
        (evaluation_source = 'ai' AND evaluator_user_id IS NULL)
        OR
        (evaluation_source = 'human' AND evaluator_user_id IS NOT NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_evaluations_source_created_at
  ON public.evaluations(evaluation_source, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_evaluations_evaluator_user
  ON public.evaluations(evaluator_user_id, created_at DESC)
  WHERE evaluator_user_id IS NOT NULL;

COMMIT;

-- 4) Post-apply verification
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'assignments'
  AND column_name IN ('assignment_type', 'evaluator_user_id', 'assigned_by_user_id', 'assigned_at', 'judge_id')
ORDER BY column_name;

SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'evaluations'
  AND column_name IN ('evaluation_source', 'evaluator_user_id', 'submitted_at')
ORDER BY column_name;

SELECT
  assignment_type,
  COUNT(*) AS count_rows
FROM public.assignments
GROUP BY assignment_type
ORDER BY assignment_type;

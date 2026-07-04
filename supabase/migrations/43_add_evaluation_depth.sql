-- Purpose: persist Fast vs Detailed reviewer output depth for production evaluation jobs.

ALTER TABLE public.evaluation_jobs
  ADD COLUMN IF NOT EXISTS evaluation_depth TEXT NOT NULL DEFAULT 'fast';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_evaluation_jobs_evaluation_depth'
  ) THEN
    ALTER TABLE public.evaluation_jobs
      ADD CONSTRAINT chk_evaluation_jobs_evaluation_depth
      CHECK (evaluation_depth IN ('fast', 'detailed'));
  END IF;
END $$;

UPDATE public.evaluation_jobs
SET evaluation_depth = 'fast'
WHERE evaluation_depth IS NULL;

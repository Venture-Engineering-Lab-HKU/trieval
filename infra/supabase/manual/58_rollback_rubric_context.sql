-- Rollback for 58_rubric_context.sql. Deploy web code that no longer reads
-- these columns first.
BEGIN;
ALTER TABLE public.blind_rubric_runs DROP COLUMN IF EXISTS context;
ALTER TABLE public.cohorts DROP COLUMN IF EXISTS rubric_context;
COMMIT;

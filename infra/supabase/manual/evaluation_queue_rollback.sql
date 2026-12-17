-- Rollback for migration 54 (scoring queue). Run only after the web app no
-- longer calls the evaluation_queue_* functions (redeploy the code before the
-- queue first). The one-time clean-up of abandoned jobs is not undone: those
-- jobs had stopped long before and keep last_error saying so.
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job
    WHERE jobname IN ('trieval-evaluation-queue', 'trieval-cron-history-cleanup');
  END IF;
END;
$$;

DROP FUNCTION IF EXISTS public.evaluation_queue_wake();
DROP FUNCTION IF EXISTS public.evaluation_queue_token_matches(text);
DROP FUNCTION IF EXISTS public.evaluation_queue_finish_groups();
DROP FUNCTION IF EXISTS public.evaluation_queue_recover(integer, integer, integer);
DROP FUNCTION IF EXISTS public.evaluation_queue_claim(integer, integer);
DELETE FROM vault.secrets WHERE name IN ('evaluation_queue_token', 'evaluation_queue_url');

DROP INDEX IF EXISTS public.evaluation_jobs_queue_ready_idx;
DROP INDEX IF EXISTS public.evaluation_jobs_running_progress_idx;
DROP INDEX IF EXISTS public.evaluation_jobs_comparison_group_idx;
ALTER TABLE public.evaluation_jobs
  DROP COLUMN IF EXISTS comparison_group_id,
  DROP COLUMN IF EXISTS last_error,
  DROP COLUMN IF EXISTS next_attempt_at,
  DROP COLUMN IF EXISTS attempts;

COMMIT;

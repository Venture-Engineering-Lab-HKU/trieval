-- 54: Scoring queue.
--
-- Every AI evaluation waits in public.evaluation_jobs (status 'queued') until a
-- worker claims it. At most N evaluations run at once across all servers; the
-- app passes N and the retry settings from EVALUATION_QUEUE_CONFIG in
-- apps/web/src/lib/evaluation-agent/scoring-config.ts. A failed try is retried
-- after a delay; a try whose function was killed is found by its missing
-- progress and retried. Supabase pg_cron wakes the worker every minute through
-- pg_net, only while there is work.
--
-- Apply before deploying the web code that calls these functions. Independent
-- of migrations 49-53. Rollback: infra/supabase/manual/evaluation_queue_rollback.sql.
-- After applying, point the cron job at the live site once:
--   select vault.create_secret('https://<site>/api/evaluations/queue', 'evaluation_queue_url');
BEGIN;

ALTER TABLE public.evaluation_jobs
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS last_error text,
  ADD COLUMN IF NOT EXISTS comparison_group_id uuid REFERENCES public.comparison_groups(group_id) ON DELETE SET NULL;

COMMENT ON COLUMN public.evaluation_jobs.attempts IS 'Tries the queue has started for this job since it was last queued by a person.';
COMMENT ON COLUMN public.evaluation_jobs.next_attempt_at IS 'A queued job is not started before this time (retry delay).';
COMMENT ON COLUMN public.evaluation_jobs.last_error IS 'Why the latest try failed, kept while the job waits for a retry.';
COMMENT ON COLUMN public.evaluation_jobs.comparison_group_id IS 'Set when a comparison group run queued this job.';

CREATE INDEX IF NOT EXISTS evaluation_jobs_queue_ready_idx
  ON public.evaluation_jobs (next_attempt_at, created_at) WHERE status = 'queued';
CREATE INDEX IF NOT EXISTS evaluation_jobs_running_progress_idx
  ON public.evaluation_jobs (updated_at) WHERE status = 'running';
CREATE INDEX IF NOT EXISTS evaluation_jobs_comparison_group_idx
  ON public.evaluation_jobs (comparison_group_id) WHERE comparison_group_id IS NOT NULL;

-- One-time clean-up: jobs the old request-lifetime runner left queued or
-- running (no progress for an hour) are closed as failed, not re-run, so no
-- old model is called again. Their decks can be retried by a person.
WITH abandoned AS (
  UPDATE public.evaluation_jobs
  SET status = 'failed',
      current_step = 'failed',
      error_message = 'This evaluation stopped before it finished. Retry it to run it again.',
      last_error = 'Left ' || status || ' by the old background runner; closed by migration 54.',
      completed_at = now(),
      updated_at = now()
  WHERE status IN ('queued', 'running') AND updated_at < now() - interval '1 hour'
  RETURNING deck_id
)
UPDATE public.decks d
SET status = 'failed'
WHERE d.status = 'evaluating'
  AND d.deck_id IN (SELECT deck_id FROM abandoned)
  AND NOT EXISTS (
    SELECT 1 FROM public.evaluation_jobs j
    WHERE j.deck_id = d.deck_id AND j.status IN ('queued', 'running')
      AND j.updated_at >= now() - interval '1 hour'
  );

-- Start up to p_limit queued jobs whose time has come, never letting more than
-- p_max_running run at once. Claims are serialised by an advisory lock, so two
-- workers cannot both see a free slot.
CREATE OR REPLACE FUNCTION public.evaluation_queue_claim(p_max_running integer, p_limit integer)
RETURNS TABLE (job_id uuid, attempts integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v_free integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('public.evaluation_queue'));

  SELECT LEAST(GREATEST(p_limit, 0), GREATEST(p_max_running, 0) - count(*)::integer)
  INTO v_free
  FROM public.evaluation_jobs
  WHERE status = 'running';

  IF v_free IS NULL OR v_free <= 0 THEN
    RETURN;
  END IF;

  RETURN QUERY
  WITH next_jobs AS (
    SELECT q.job_id
    FROM public.evaluation_jobs q
    WHERE q.status = 'queued' AND q.next_attempt_at <= now()
    ORDER BY q.next_attempt_at, q.created_at
    LIMIT v_free
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.evaluation_jobs j
  SET status = 'running',
      current_step = 'preparing',
      attempts = j.attempts + 1,
      error_message = NULL,
      started_at = now(),
      completed_at = NULL,
      updated_at = now()
  FROM next_jobs
  WHERE j.job_id = next_jobs.job_id
  RETURNING j.job_id, j.attempts;
END;
$$;

-- A running job with no progress for p_stale_after_seconds was killed (a
-- Vercel function stops after 300 s). Queue it again after p_retry_delay_seconds,
-- or fail it (and its deck) once it has used p_max_attempts tries.
CREATE OR REPLACE FUNCTION public.evaluation_queue_recover(
  p_stale_after_seconds integer,
  p_max_attempts integer,
  p_retry_delay_seconds integer
)
RETURNS TABLE (job_id uuid, status text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
#variable_conflict use_column
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('public.evaluation_queue'));

  RETURN QUERY
  WITH stale AS (
    SELECT s.job_id, s.attempts
    FROM public.evaluation_jobs s
    WHERE s.status = 'running'
      AND s.updated_at < now() - make_interval(secs => GREATEST(p_stale_after_seconds, 60))
    FOR UPDATE SKIP LOCKED
  ),
  changed AS (
    UPDATE public.evaluation_jobs j
    SET status = CASE WHEN stale.attempts < p_max_attempts THEN 'queued' ELSE 'failed' END,
        current_step = CASE WHEN stale.attempts < p_max_attempts THEN 'preparing' ELSE 'failed' END,
        next_attempt_at = now() + make_interval(secs => GREATEST(p_retry_delay_seconds, 0)),
        last_error = 'Try ' || GREATEST(stale.attempts, 1) || ' stopped without finishing',
        error_message = CASE WHEN stale.attempts < p_max_attempts THEN NULL
          ELSE 'This evaluation stopped without finishing. Retry it to run it again.' END,
        completed_at = CASE WHEN stale.attempts < p_max_attempts THEN NULL ELSE now() END,
        updated_at = now()
    FROM stale
    WHERE j.job_id = stale.job_id
    RETURNING j.job_id, j.deck_id, j.status
  ),
  failed_decks AS (
    UPDATE public.decks d
    SET status = 'failed'
    FROM changed c
    WHERE d.deck_id = c.deck_id AND c.status = 'failed' AND d.status = 'evaluating'
    RETURNING d.deck_id
  )
  SELECT c.job_id, c.status FROM changed c;
END;
$$;

-- Close comparison group runs whose queued jobs have all finished.
CREATE OR REPLACE FUNCTION public.evaluation_queue_finish_groups()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_closed integer;
BEGIN
  UPDATE public.comparison_groups g
  SET status = CASE WHEN EXISTS (
        SELECT 1 FROM public.evaluation_jobs j
        WHERE j.comparison_group_id = g.group_id
          AND j.created_at >= COALESCE(g.started_at, '-infinity'::timestamptz)
          AND j.status = 'failed'
      ) THEN 'failed' ELSE 'completed' END,
      completed_at = now(),
      updated_at = now()
  WHERE g.status = 'running'
    AND EXISTS (
      SELECT 1 FROM public.evaluation_jobs j
      WHERE j.comparison_group_id = g.group_id
        AND j.created_at >= COALESCE(g.started_at, '-infinity'::timestamptz)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.evaluation_jobs j
      WHERE j.comparison_group_id = g.group_id AND j.status IN ('queued', 'running')
    );
  GET DIAGNOSTICS v_closed = ROW_COUNT;
  RETURN v_closed;
END;
$$;

-- The worker endpoint accepts a request only with the token kept in Vault.
-- The token never leaves the database except in pg_cron's own request.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'evaluation_queue_token') THEN
    PERFORM vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'evaluation_queue_token',
      'Bearer token pg_cron sends to the Trieval evaluation queue worker'
    );
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.evaluation_queue_token_matches(p_token text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(length(p_token) >= 32 AND EXISTS (
    SELECT 1 FROM vault.decrypted_secrets
    WHERE name = 'evaluation_queue_token' AND decrypted_secret = p_token
  ), false);
$$;

-- Called by pg_cron every minute. Sends one request to the worker only while
-- a queued job is ready or a running job has made no progress for 10 minutes
-- (keep in step with staleAfterMinutes in scoring-config.ts).
CREATE OR REPLACE FUNCTION public.evaluation_queue_wake()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_url text;
  v_token text;
BEGIN
  IF NOT EXISTS (
       SELECT 1 FROM public.evaluation_jobs
       WHERE status = 'queued' AND next_attempt_at <= now()
     )
     AND NOT EXISTS (
       SELECT 1 FROM public.evaluation_jobs
       WHERE status = 'running' AND updated_at < now() - interval '10 minutes'
     ) THEN
    RETURN NULL;
  END IF;

  SELECT decrypted_secret INTO v_url FROM vault.decrypted_secrets WHERE name = 'evaluation_queue_url';
  SELECT decrypted_secret INTO v_token FROM vault.decrypted_secrets WHERE name = 'evaluation_queue_token';
  IF v_url IS NULL OR v_token IS NULL THEN
    RETURN NULL;
  END IF;

  RETURN net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_token),
    timeout_milliseconds := 10000
  );
END;
$$;

REVOKE ALL ON FUNCTION public.evaluation_queue_claim(integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.evaluation_queue_recover(integer, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.evaluation_queue_finish_groups() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.evaluation_queue_token_matches(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.evaluation_queue_wake() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluation_queue_claim(integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.evaluation_queue_recover(integer, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.evaluation_queue_finish_groups() TO service_role;
GRANT EXECUTE ON FUNCTION public.evaluation_queue_token_matches(text) TO service_role;

-- pg_cron and pg_net are free Supabase extensions. Skipped where they are not
-- available (offline test databases).
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron')
     AND EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_net') THEN
    CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
    CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
    PERFORM cron.schedule('trieval-evaluation-queue', '* * * * *', 'SELECT public.evaluation_queue_wake()');
    -- pg_cron keeps a row per run forever; keep a week.
    PERFORM cron.schedule(
      'trieval-cron-history-cleanup',
      '17 3 * * *',
      $cleanup$DELETE FROM cron.job_run_details WHERE end_time < now() - interval '7 days'$cleanup$
    );
  END IF;
END;
$$;

COMMIT;

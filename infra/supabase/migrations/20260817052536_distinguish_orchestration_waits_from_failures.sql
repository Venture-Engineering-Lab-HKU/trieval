-- Count actual orchestration failures, not normal asynchronous waits.
-- Backward-compatible with workers that report HTTP 202 through release.

CREATE OR REPLACE FUNCTION public.defer_evaluation_orchestration_job(
  p_job_id UUID,
  p_worker_name TEXT,
  p_error_message TEXT DEFAULT NULL,
  p_delay_seconds INTEGER DEFAULT 10
)
RETURNS BOOLEAN
LANGUAGE sql
SET search_path TO 'public', 'pg_temp'
AS $$
  UPDATE public.evaluation_orchestration_jobs
  SET status = 'queued',
      lease_owner = NULL,
      lease_expires_at = NULL,
      next_attempt_at = now() + make_interval(secs => greatest(p_delay_seconds, 0)),
      last_error = left(p_error_message, 2000),
      updated_at = now()
  WHERE job_id = p_job_id
    AND status = 'leased'
    AND lease_owner = p_worker_name
  RETURNING true;
$$;

CREATE OR REPLACE FUNCTION public.release_evaluation_orchestration_job(
  p_job_id UUID,
  p_worker_name TEXT,
  p_error_message TEXT DEFAULT NULL,
  p_delay_seconds INTEGER DEFAULT 5
)
RETURNS BOOLEAN
LANGUAGE sql
SET search_path TO 'public', 'pg_temp'
AS $$
  UPDATE public.evaluation_orchestration_jobs
  SET status = 'queued',
      lease_owner = NULL,
      lease_expires_at = NULL,
      next_attempt_at = now() + make_interval(secs => greatest(p_delay_seconds, 0)),
      last_error = left(p_error_message, 2000),
      attempt_count = attempt_count + CASE
        WHEN coalesce(p_error_message, '') ~* 'HTTP[[:space:]]+202' THEN 0
        ELSE 1
      END,
      updated_at = now()
  WHERE job_id = p_job_id
    AND status = 'leased'
    AND lease_owner = p_worker_name
  RETURNING true;
$$;

CREATE OR REPLACE FUNCTION public.claim_evaluation_orchestration_job(
  p_worker_name TEXT,
  p_lease_seconds INTEGER DEFAULT 900
)
RETURNS SETOF public.evaluation_orchestration_jobs
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
DECLARE
  v_exhausted_message CONSTANT TEXT :=
    'Evaluation orchestration exhausted its retry budget before reaching a terminal result.';
BEGIN
  -- A worker disappearing while holding a lease is a real failed attempt.
  UPDATE public.evaluation_orchestration_jobs q
  SET status = 'queued',
      lease_owner = NULL,
      lease_expires_at = NULL,
      attempt_count = q.attempt_count + 1,
      next_attempt_at = now(),
      last_error = 'Evaluation orchestration worker lease expired before finalization.',
      updated_at = now()
  WHERE q.status = 'leased'
    AND q.lease_expires_at < now()
    AND EXISTS (
      SELECT 1 FROM public.evaluation_jobs ej
      WHERE ej.job_id = q.job_id AND ej.status IN ('queued', 'running')
    );

  UPDATE public.evaluation_orchestration_jobs q
  SET status = 'failed',
      lease_owner = NULL,
      lease_expires_at = NULL,
      last_error = v_exhausted_message,
      completed_at = now(),
      updated_at = now()
  WHERE q.attempt_count >= q.max_attempts
    AND q.status = 'queued'
    AND EXISTS (
      SELECT 1 FROM public.evaluation_jobs ej
      WHERE ej.job_id = q.job_id AND ej.status IN ('queued', 'running')
    );

  UPDATE public.evaluation_jobs ej
  SET status = 'failed',
      current_step = 'failed',
      error_message = v_exhausted_message,
      completed_at = now(),
      updated_at = now()
  FROM public.evaluation_orchestration_jobs q
  WHERE q.job_id = ej.job_id
    AND q.status = 'failed'
    AND q.last_error = v_exhausted_message
    AND ej.status IN ('queued', 'running');

  UPDATE public.decks d
  SET status = 'failed'
  WHERE d.status = 'evaluating'
    AND EXISTS (
      SELECT 1
      FROM public.evaluation_jobs ej
      JOIN public.evaluation_orchestration_jobs q ON q.job_id = ej.job_id
      WHERE ej.deck_id = d.deck_id
        AND ej.status = 'failed'
        AND ej.error_message = v_exhausted_message
        AND q.last_error = v_exhausted_message
    );

  INSERT INTO public.evaluation_job_events (job_id, step, status, message)
  SELECT ej.job_id, 'failed', 'failed', v_exhausted_message
  FROM public.evaluation_jobs ej
  JOIN public.evaluation_orchestration_jobs q ON q.job_id = ej.job_id
  WHERE ej.status = 'failed'
    AND ej.error_message = v_exhausted_message
    AND q.last_error = v_exhausted_message
    AND NOT EXISTS (
      SELECT 1 FROM public.evaluation_job_events event
      WHERE event.job_id = ej.job_id
        AND event.step = 'failed'
        AND event.message = v_exhausted_message
    );

  RETURN QUERY
  WITH candidate AS (
    SELECT q.job_id
    FROM public.evaluation_orchestration_jobs q
    JOIN public.evaluation_jobs ej ON ej.job_id = q.job_id
    WHERE ej.status IN ('queued', 'running')
      AND coalesce(ej.model_snapshot->>'execution_engine', '') = 'Codex'
      AND coalesce(ej.document_representation, ej.model_snapshot->>'document_representation', '') <> ''
      AND q.attempt_count < q.max_attempts
      AND q.status = 'queued'
      AND q.next_attempt_at <= now()
    ORDER BY q.next_attempt_at ASC, q.created_at ASC
    FOR UPDATE OF q SKIP LOCKED
    LIMIT 1
  )
  UPDATE public.evaluation_orchestration_jobs q
  SET status = 'leased',
      lease_owner = p_worker_name,
      lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 30)),
      started_at = coalesce(q.started_at, now()),
      updated_at = now()
  FROM candidate
  WHERE q.job_id = candidate.job_id
  RETURNING q.*;
END;
$$;

REVOKE ALL ON FUNCTION public.defer_evaluation_orchestration_job(UUID, TEXT, TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_evaluation_orchestration_job(UUID, TEXT, TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_evaluation_orchestration_job(TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.defer_evaluation_orchestration_job(UUID, TEXT, TEXT, INTEGER)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.release_evaluation_orchestration_job(UUID, TEXT, TEXT, INTEGER)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_evaluation_orchestration_job(TEXT, INTEGER)
  TO service_role;

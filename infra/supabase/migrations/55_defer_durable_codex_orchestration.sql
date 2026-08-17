-- A durable evaluation request can be accepted while its controlled input
-- representation is still being prepared. Requeue that parent without
-- consuming an attempt, since no provider execution has started.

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
      attempt_count = greatest(attempt_count - 1, 0),
      updated_at = now()
  WHERE job_id = p_job_id
    AND status = 'leased'
    AND lease_owner = p_worker_name
  RETURNING true;
$$;

REVOKE ALL ON FUNCTION public.defer_evaluation_orchestration_job(UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.defer_evaluation_orchestration_job(UUID, TEXT, TEXT, INTEGER) TO service_role;

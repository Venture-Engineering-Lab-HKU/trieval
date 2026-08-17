-- Older workers pass the HTTP 202 response payload's human-readable message
-- to the release RPC. Recognize the bounded wait messages emitted by the web
-- orchestrator so they do not consume the failure budget.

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
        WHEN coalesce(p_error_message, '') ~* 'HTTP[[:space:]]+202'
          OR coalesce(p_error_message, '') ~* '^Waiting for '
          OR coalesce(p_error_message, '') = 'Codex reviewer job is queued or running.'
        THEN 0
        ELSE 1
      END,
      updated_at = now()
  WHERE job_id = p_job_id
    AND status = 'leased'
    AND lease_owner = p_worker_name
  RETURNING true;
$$;

REVOKE ALL ON FUNCTION public.release_evaluation_orchestration_job(UUID, TEXT, TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_evaluation_orchestration_job(UUID, TEXT, TEXT, INTEGER)
  TO service_role;

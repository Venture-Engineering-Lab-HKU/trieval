-- Durable parent-evaluation orchestration for hosted Codex runs.
--
-- Provider jobs are already durable. This queue makes the parent evaluation
-- durable as well, so the web request is no longer the owner of a long-lived
-- evaluation process.

CREATE TABLE IF NOT EXISTS public.evaluation_orchestration_jobs (
  job_id UUID PRIMARY KEY REFERENCES public.evaluation_jobs(job_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'leased', 'completed', 'failed')),
  lease_owner TEXT,
  lease_expires_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 20,
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS evaluation_orchestration_jobs_claim_idx
  ON public.evaluation_orchestration_jobs (status, next_attempt_at, lease_expires_at, created_at);

CREATE OR REPLACE FUNCTION public.enqueue_evaluation_orchestration_job()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  -- The worker currently owns controlled Codex document evaluations. Other
  -- engines continue through their existing paths until their workers land.
  IF coalesce(NEW.model_snapshot->>'execution_engine', '') = 'Codex'
     AND coalesce(NEW.document_representation, NEW.model_snapshot->>'document_representation', '') <> '' THEN
    INSERT INTO public.evaluation_orchestration_jobs (job_id)
    VALUES (NEW.job_id)
    ON CONFLICT (job_id) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS evaluation_jobs_enqueue_orchestration ON public.evaluation_jobs;
CREATE TRIGGER evaluation_jobs_enqueue_orchestration
  AFTER INSERT ON public.evaluation_jobs
  FOR EACH ROW
  EXECUTE FUNCTION public.enqueue_evaluation_orchestration_job();

-- Backfill queued/running Codex jobs, including jobs created before this
-- migration. Existing provider idempotency keys make recovery safe.
INSERT INTO public.evaluation_orchestration_jobs (job_id)
SELECT ej.job_id
FROM public.evaluation_jobs ej
WHERE ej.status IN ('queued', 'running')
  AND coalesce(ej.model_snapshot->>'execution_engine', '') = 'Codex'
  AND coalesce(ej.document_representation, ej.model_snapshot->>'document_representation', '') <> ''
ON CONFLICT (job_id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.claim_evaluation_orchestration_job(
  p_worker_name TEXT,
  p_lease_seconds INTEGER DEFAULT 900
)
RETURNS SETOF public.evaluation_orchestration_jobs
LANGUAGE sql
SET search_path TO 'public', 'pg_temp'
AS $$
  WITH candidate AS (
    SELECT q.job_id
    FROM public.evaluation_orchestration_jobs q
    JOIN public.evaluation_jobs ej ON ej.job_id = q.job_id
    WHERE ej.status IN ('queued', 'running')
      AND coalesce(ej.model_snapshot->>'execution_engine', '') = 'Codex'
      AND coalesce(ej.document_representation, ej.model_snapshot->>'document_representation', '') <> ''
      AND q.attempt_count < q.max_attempts
      AND (
        (q.status = 'queued' AND q.next_attempt_at <= now())
        OR (q.status = 'leased' AND q.lease_expires_at < now())
      )
    ORDER BY q.next_attempt_at ASC, q.created_at ASC
    FOR UPDATE OF q SKIP LOCKED
    LIMIT 1
  )
  UPDATE public.evaluation_orchestration_jobs q
  SET status = 'leased',
      lease_owner = p_worker_name,
      lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 30)),
      attempt_count = q.attempt_count + 1,
      started_at = coalesce(q.started_at, now()),
      updated_at = now()
  FROM candidate
  WHERE q.job_id = candidate.job_id
  RETURNING q.*;
$$;

CREATE OR REPLACE FUNCTION public.heartbeat_evaluation_orchestration_job(
  p_job_id UUID,
  p_worker_name TEXT,
  p_lease_seconds INTEGER DEFAULT 900
)
RETURNS BOOLEAN
LANGUAGE sql
SET search_path TO 'public', 'pg_temp'
AS $$
  UPDATE public.evaluation_orchestration_jobs
  SET lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 30)),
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
      updated_at = now()
  WHERE job_id = p_job_id
    AND status = 'leased'
    AND lease_owner = p_worker_name
  RETURNING true;
$$;

CREATE OR REPLACE FUNCTION public.finalize_evaluation_orchestration_job(
  p_job_id UUID,
  p_worker_name TEXT,
  p_status TEXT,
  p_error_message TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_temp'
AS $$
BEGIN
  IF p_status NOT IN ('completed', 'failed') THEN
    RETURN false;
  END IF;

  UPDATE public.evaluation_orchestration_jobs
  SET status = p_status,
      lease_owner = NULL,
      lease_expires_at = NULL,
      last_error = left(p_error_message, 2000),
      completed_at = now(),
      updated_at = now()
  WHERE job_id = p_job_id
    AND status = 'leased'
    AND lease_owner = p_worker_name;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON TABLE public.evaluation_orchestration_jobs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.evaluation_orchestration_jobs TO service_role;
REVOKE ALL ON FUNCTION public.enqueue_evaluation_orchestration_job() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_evaluation_orchestration_job(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.heartbeat_evaluation_orchestration_job(UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.release_evaluation_orchestration_job(UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_evaluation_orchestration_job(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_evaluation_orchestration_job(TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.heartbeat_evaluation_orchestration_job(UUID, TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_evaluation_orchestration_job(UUID, TEXT, TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_evaluation_orchestration_job(UUID, TEXT, TEXT, TEXT) TO service_role;

COMMENT ON TABLE public.evaluation_orchestration_jobs IS
  'Durable parent-evaluation queue for controlled Codex runs; leased and processed by the hosted Linux worker.';

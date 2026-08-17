-- Complete the durable Codex handoff between Vercel and the hosted worker.
--
-- 1. Provider admission is idempotency-first and reserves quota exactly once.
-- 2. Parent orchestration attempts that exhaust their retry budget become an
--    explicit terminal evaluation/deck failure instead of remaining stuck.

CREATE OR REPLACE FUNCTION public.admit_provider_job(
  p_user_id UUID,
  p_provider TEXT,
  p_connection_id UUID,
  p_evaluation_job_id UUID,
  p_model TEXT,
  p_estimated_tokens BIGINT,
  p_idempotency_key TEXT,
  p_input_reference JSONB,
  p_metadata JSONB
)
RETURNS TABLE(provider_job_id UUID, job_status TEXT, error_code TEXT, reset_at TIMESTAMPTZ)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_connection_id UUID;
  v_connection_status TEXT;
  v_connection_enabled BOOLEAN;
  v_kill_switch BOOLEAN;
  v_limit_enabled BOOLEAN := true;
  v_daily_token_limit BIGINT;
  v_monthly_token_limit BIGINT;
  v_daily_request_limit INTEGER;
  v_monthly_request_limit INTEGER;
  v_max_concurrent_jobs INTEGER := 1;
  v_day DATE := (now() AT TIME ZONE 'UTC')::date;
  v_month DATE := date_trunc('month', now() AT TIME ZONE 'UTC')::date;
  v_daily public.usage_period_counters%ROWTYPE;
  v_monthly public.usage_period_counters%ROWTYPE;
  v_existing public.provider_jobs%ROWTYPE;
  v_job_id UUID;
  v_tokens BIGINT := greatest(coalesce(p_estimated_tokens, 0), 0);
BEGIN
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RETURN QUERY SELECT NULL::UUID, 'rejected'::TEXT, 'INVALID_IDEMPOTENCY_KEY'::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  -- Serialize callers using the same key, including the race where the row
  -- does not exist yet. This makes the quota reservation and insert exactly
  -- once without relying on an ON CONFLICT path with side effects.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_idempotency_key, 0));

  SELECT * INTO v_existing
  FROM public.provider_jobs
  WHERE idempotency_key = p_idempotency_key;

  IF FOUND THEN
    IF v_existing.requested_by_user_id IS DISTINCT FROM p_user_id
       OR v_existing.provider IS DISTINCT FROM p_provider
       OR v_existing.evaluation_job_id IS DISTINCT FROM p_evaluation_job_id THEN
      RETURN QUERY SELECT NULL::UUID, 'rejected'::TEXT, 'IDEMPOTENCY_KEY_CONFLICT'::TEXT, NULL::TIMESTAMPTZ;
      RETURN;
    END IF;

    RETURN QUERY SELECT
      v_existing.provider_job_id,
      v_existing.status,
      v_existing.error_code,
      NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  IF p_provider NOT IN ('codex', 'claude_code', 'gemini_cli', 'antigravity') THEN
    RETURN QUERY SELECT NULL::UUID, 'rejected'::TEXT, 'UNSUPPORTED_PROVIDER'::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT global_kill_switch INTO v_kill_switch
  FROM public.provider_runtime_settings
  WHERE settings_id = true;

  IF coalesce(v_kill_switch, false) THEN
    RETURN QUERY SELECT NULL::UUID, 'rejected'::TEXT, 'GLOBAL_KILL_SWITCH'::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT c.connection_id, c.status, c.enabled
  INTO v_connection_id, v_connection_status, v_connection_enabled
  FROM public.provider_connections c
  WHERE c.provider = p_provider
    AND (p_connection_id IS NULL OR c.connection_id = p_connection_id)
  ORDER BY c.updated_at DESC
  LIMIT 1
  FOR UPDATE;

  IF v_connection_id IS NULL OR NOT v_connection_enabled OR v_connection_status <> 'ready' THEN
    RETURN QUERY SELECT NULL::UUID, 'rejected'::TEXT, 'PROVIDER_NOT_READY'::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  SELECT enabled, daily_token_limit, monthly_token_limit, daily_request_limit,
         monthly_request_limit, max_concurrent_jobs
  INTO v_limit_enabled, v_daily_token_limit, v_monthly_token_limit,
       v_daily_request_limit, v_monthly_request_limit, v_max_concurrent_jobs
  FROM public.user_provider_limits
  WHERE user_id = p_user_id AND provider = p_provider
  FOR UPDATE;

  IF NOT coalesce(v_limit_enabled, true) THEN
    RETURN QUERY SELECT NULL::UUID, 'rejected'::TEXT, 'USER_PROVIDER_DISABLED'::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  INSERT INTO public.usage_period_counters (user_id, provider, period_type, period_start)
  VALUES
    (p_user_id, p_provider, 'daily', v_day),
    (p_user_id, p_provider, 'monthly', v_month)
  ON CONFLICT DO NOTHING;

  SELECT * INTO v_daily
  FROM public.usage_period_counters
  WHERE user_id = p_user_id AND provider = p_provider
    AND period_type = 'daily' AND period_start = v_day
  FOR UPDATE;

  SELECT * INTO v_monthly
  FROM public.usage_period_counters
  WHERE user_id = p_user_id AND provider = p_provider
    AND period_type = 'monthly' AND period_start = v_month
  FOR UPDATE;

  IF v_daily_token_limit IS NOT NULL
     AND v_daily.reserved_tokens + v_daily.consumed_tokens + v_tokens > v_daily_token_limit THEN
    RETURN QUERY SELECT NULL::UUID, 'rejected'::TEXT, 'DAILY_TOKEN_LIMIT'::TEXT,
      ((v_day + 1)::timestamp AT TIME ZONE 'UTC');
    RETURN;
  END IF;

  IF v_monthly_token_limit IS NOT NULL
     AND v_monthly.reserved_tokens + v_monthly.consumed_tokens + v_tokens > v_monthly_token_limit THEN
    RETURN QUERY SELECT NULL::UUID, 'rejected'::TEXT, 'MONTHLY_TOKEN_LIMIT'::TEXT,
      (((v_month + interval '1 month')::date)::timestamp AT TIME ZONE 'UTC');
    RETURN;
  END IF;

  IF v_daily_request_limit IS NOT NULL
     AND v_daily.reserved_requests + v_daily.consumed_requests + 1 > v_daily_request_limit THEN
    RETURN QUERY SELECT NULL::UUID, 'rejected'::TEXT, 'DAILY_REQUEST_LIMIT'::TEXT,
      ((v_day + 1)::timestamp AT TIME ZONE 'UTC');
    RETURN;
  END IF;

  IF v_monthly_request_limit IS NOT NULL
     AND v_monthly.reserved_requests + v_monthly.consumed_requests + 1 > v_monthly_request_limit THEN
    RETURN QUERY SELECT NULL::UUID, 'rejected'::TEXT, 'MONTHLY_REQUEST_LIMIT'::TEXT,
      (((v_month + interval '1 month')::date)::timestamp AT TIME ZONE 'UTC');
    RETURN;
  END IF;

  IF v_daily.active_jobs >= coalesce(v_max_concurrent_jobs, 1) THEN
    RETURN QUERY SELECT NULL::UUID, 'rejected'::TEXT, 'CONCURRENCY_LIMIT'::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

  INSERT INTO public.provider_jobs (
    evaluation_job_id, requested_by_user_id, connection_id, provider,
    model_requested, idempotency_key, input_reference, metadata,
    estimated_tokens, quota_day, quota_month
  ) VALUES (
    p_evaluation_job_id, p_user_id, v_connection_id, p_provider,
    p_model, p_idempotency_key, coalesce(p_input_reference, '{}'::jsonb),
    coalesce(p_metadata, '{}'::jsonb), v_tokens, v_day, v_month
  )
  RETURNING public.provider_jobs.provider_job_id INTO v_job_id;

  UPDATE public.usage_period_counters
  SET reserved_tokens = reserved_tokens + v_tokens,
      reserved_requests = reserved_requests + 1,
      active_jobs = active_jobs + 1,
      updated_at = now()
  WHERE user_id = p_user_id AND provider = p_provider
    AND period_type = 'daily' AND period_start = v_day;

  UPDATE public.usage_period_counters
  SET reserved_tokens = reserved_tokens + v_tokens,
      reserved_requests = reserved_requests + 1,
      updated_at = now()
  WHERE user_id = p_user_id AND provider = p_provider
    AND period_type = 'monthly' AND period_start = v_month;

  RETURN QUERY SELECT v_job_id, 'queued'::TEXT, NULL::TEXT, NULL::TIMESTAMPTZ;
END;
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
  UPDATE public.evaluation_orchestration_jobs q
  SET status = 'failed',
      lease_owner = NULL,
      lease_expires_at = NULL,
      last_error = v_exhausted_message,
      completed_at = now(),
      updated_at = now()
  WHERE q.attempt_count >= q.max_attempts
    AND (
      q.status = 'queued'
      OR (q.status = 'leased' AND q.lease_expires_at < now())
    )
    AND EXISTS (
      SELECT 1
      FROM public.evaluation_jobs ej
      WHERE ej.job_id = q.job_id
        AND ej.status IN ('queued', 'running')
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
      SELECT 1
      FROM public.evaluation_job_events event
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
END;
$$;

REVOKE ALL ON FUNCTION public.admit_provider_job(UUID, TEXT, UUID, UUID, TEXT, BIGINT, TEXT, JSONB, JSONB)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_evaluation_orchestration_job(TEXT, INTEGER)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admit_provider_job(UUID, TEXT, UUID, UUID, TEXT, BIGINT, TEXT, JSONB, JSONB)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_evaluation_orchestration_job(TEXT, INTEGER)
  TO service_role;

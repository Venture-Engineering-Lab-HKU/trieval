-- Treat provider_jobs as the source of truth for concurrency. A worker crash
-- or interrupted finalize must not leave a denormalized active_jobs counter
-- blocking all future admissions.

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
  v_actual_active_jobs INTEGER := 0;
BEGIN
  IF p_idempotency_key IS NULL OR btrim(p_idempotency_key) = '' THEN
    RETURN QUERY SELECT NULL::UUID, 'rejected'::TEXT, 'INVALID_IDEMPOTENCY_KEY'::TEXT, NULL::TIMESTAMPTZ;
    RETURN;
  END IF;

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
    RETURN QUERY SELECT v_existing.provider_job_id, v_existing.status,
      v_existing.error_code, NULL::TIMESTAMPTZ;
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

  -- The locked daily counter serializes admissions for this user/provider.
  SELECT count(*)::INTEGER INTO v_actual_active_jobs
  FROM public.provider_jobs
  WHERE requested_by_user_id = p_user_id
    AND provider = p_provider
    AND status IN ('queued', 'leased', 'running', 'cancel_requested');
  IF v_daily.active_jobs IS DISTINCT FROM v_actual_active_jobs THEN
    UPDATE public.usage_period_counters
    SET active_jobs = v_actual_active_jobs,
        updated_at = now()
    WHERE user_id = p_user_id AND provider = p_provider
      AND period_type = 'daily' AND period_start = v_day;
    v_daily.active_jobs := v_actual_active_jobs;
  END IF;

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

REVOKE ALL ON FUNCTION public.admit_provider_job(UUID, TEXT, UUID, UUID, TEXT, BIGINT, TEXT, JSONB, JSONB)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admit_provider_job(UUID, TEXT, UUID, UUID, TEXT, BIGINT, TEXT, JSONB, JSONB)
  TO service_role;

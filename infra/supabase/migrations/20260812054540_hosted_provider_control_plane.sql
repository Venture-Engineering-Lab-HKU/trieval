-- Hosted provider control plane for the Linux worker and admin dashboard.
-- This migration is additive and intentionally does not change existing
-- evaluation tables or their current RLS policies.

CREATE TABLE IF NOT EXISTS public.provider_connections (
  connection_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider TEXT NOT NULL CHECK (provider IN ('codex', 'claude_code', 'gemini_cli', 'antigravity')),
  display_name TEXT NOT NULL,
  auth_mode TEXT NOT NULL DEFAULT 'manual',
  status TEXT NOT NULL DEFAULT 'disconnected'
    CHECK (status IN ('disconnected', 'authenticating', 'ready', 'degraded', 'paused', 'error')),
  account_label TEXT,
  plan_label TEXT,
  default_model TEXT,
  allowed_models JSONB NOT NULL DEFAULT '[]'::jsonb,
  credential_ref TEXT,
  enabled BOOLEAN NOT NULL DEFAULT false,
  last_verified_at TIMESTAMPTZ,
  last_error_code TEXT,
  last_error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider)
);

CREATE TABLE IF NOT EXISTS public.provider_login_sessions (
  login_session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id UUID NOT NULL REFERENCES public.provider_connections(connection_id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('codex', 'claude_code', 'gemini_cli', 'antigravity')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'awaiting_user', 'completed', 'failed', 'expired', 'cancelled')),
  display_url TEXT,
  display_code TEXT,
  expires_at TIMESTAMPTZ,
  created_by_user_id UUID NOT NULL REFERENCES auth.users(id),
  provider_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.provider_workers (
  worker_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  worker_name TEXT NOT NULL UNIQUE,
  hostname TEXT,
  version TEXT,
  status TEXT NOT NULL DEFAULT 'starting'
    CHECK (status IN ('starting', 'healthy', 'draining', 'unhealthy', 'offline')),
  supported_providers JSONB NOT NULL DEFAULT '[]'::jsonb,
  last_heartbeat_at TIMESTAMPTZ,
  active_job_count INTEGER NOT NULL DEFAULT 0,
  last_error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.provider_runtime_settings (
  settings_id BOOLEAN PRIMARY KEY DEFAULT true CHECK (settings_id),
  global_kill_switch BOOLEAN NOT NULL DEFAULT false,
  maintenance_message TEXT,
  updated_by_user_id UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.provider_runtime_settings (settings_id)
VALUES (true)
ON CONFLICT (settings_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.provider_jobs (
  provider_job_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluation_job_id UUID REFERENCES public.evaluation_jobs(job_id) ON DELETE SET NULL,
  requested_by_user_id UUID NOT NULL REFERENCES auth.users(id),
  connection_id UUID NOT NULL REFERENCES public.provider_connections(connection_id),
  provider TEXT NOT NULL CHECK (provider IN ('codex', 'claude_code', 'gemini_cli', 'antigravity')),
  model_requested TEXT,
  model_resolved TEXT,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'leased', 'running', 'succeeded', 'failed', 'cancel_requested', 'cancelled', 'expired')),
  priority INTEGER NOT NULL DEFAULT 100,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 2,
  idempotency_key TEXT NOT NULL UNIQUE,
  lease_owner TEXT,
  lease_expires_at TIMESTAMPTZ,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  last_heartbeat_at TIMESTAMPTZ,
  error_code TEXT,
  redacted_error_message TEXT,
  input_reference JSONB NOT NULL DEFAULT '{}'::jsonb,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  estimated_tokens BIGINT NOT NULL DEFAULT 0,
  estimated_requests INTEGER NOT NULL DEFAULT 1,
  quota_day DATE NOT NULL,
  quota_month DATE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.provider_usage_events (
  usage_event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_job_id UUID NOT NULL UNIQUE REFERENCES public.provider_jobs(provider_job_id) ON DELETE CASCADE,
  evaluation_job_id UUID REFERENCES public.evaluation_jobs(job_id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES auth.users(id),
  provider TEXT NOT NULL,
  model TEXT,
  input_tokens BIGINT,
  output_tokens BIGINT,
  cached_input_tokens BIGINT,
  reasoning_tokens BIGINT,
  total_tokens BIGINT,
  request_units NUMERIC NOT NULL DEFAULT 1,
  duration_ms BIGINT,
  usage_confidence TEXT NOT NULL DEFAULT 'unavailable'
    CHECK (usage_confidence IN ('provider_reported', 'estimated', 'unavailable')),
  raw_usage JSONB NOT NULL DEFAULT '{}'::jsonb,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_provider_limits (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('codex', 'claude_code', 'gemini_cli', 'antigravity')),
  enabled BOOLEAN NOT NULL DEFAULT true,
  daily_token_limit BIGINT,
  monthly_token_limit BIGINT,
  daily_request_limit INTEGER,
  monthly_request_limit INTEGER,
  max_concurrent_jobs INTEGER NOT NULL DEFAULT 1 CHECK (max_concurrent_jobs > 0),
  max_job_duration_seconds INTEGER NOT NULL DEFAULT 900 CHECK (max_job_duration_seconds > 0),
  updated_by_user_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider)
);

CREATE TABLE IF NOT EXISTS public.usage_period_counters (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('codex', 'claude_code', 'gemini_cli', 'antigravity')),
  period_type TEXT NOT NULL CHECK (period_type IN ('daily', 'monthly')),
  period_start DATE NOT NULL,
  reserved_tokens BIGINT NOT NULL DEFAULT 0,
  consumed_tokens BIGINT NOT NULL DEFAULT 0,
  reserved_requests INTEGER NOT NULL DEFAULT 0,
  consumed_requests INTEGER NOT NULL DEFAULT 0,
  active_jobs INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, provider, period_type, period_start)
);

CREATE TABLE IF NOT EXISTS public.provider_audit_events (
  audit_event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES auth.users(id),
  action TEXT NOT NULL,
  provider TEXT,
  target_id UUID,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_provider_jobs_queue
  ON public.provider_jobs (status, priority, created_at);
CREATE INDEX IF NOT EXISTS idx_provider_jobs_user
  ON public.provider_jobs (requested_by_user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_provider_jobs_evaluation
  ON public.provider_jobs (evaluation_job_id);
CREATE INDEX IF NOT EXISTS idx_provider_usage_user
  ON public.provider_usage_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_provider_workers_heartbeat
  ON public.provider_workers (last_heartbeat_at DESC);

CREATE OR REPLACE FUNCTION public.touch_provider_control_plane_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS provider_connections_updated_at ON public.provider_connections;
CREATE TRIGGER provider_connections_updated_at
BEFORE UPDATE ON public.provider_connections
FOR EACH ROW EXECUTE FUNCTION public.touch_provider_control_plane_updated_at();

DROP TRIGGER IF EXISTS provider_login_sessions_updated_at ON public.provider_login_sessions;
CREATE TRIGGER provider_login_sessions_updated_at
BEFORE UPDATE ON public.provider_login_sessions
FOR EACH ROW EXECUTE FUNCTION public.touch_provider_control_plane_updated_at();

DROP TRIGGER IF EXISTS provider_workers_updated_at ON public.provider_workers;
CREATE TRIGGER provider_workers_updated_at
BEFORE UPDATE ON public.provider_workers
FOR EACH ROW EXECUTE FUNCTION public.touch_provider_control_plane_updated_at();

DROP TRIGGER IF EXISTS provider_runtime_settings_updated_at ON public.provider_runtime_settings;
CREATE TRIGGER provider_runtime_settings_updated_at
BEFORE UPDATE ON public.provider_runtime_settings
FOR EACH ROW EXECUTE FUNCTION public.touch_provider_control_plane_updated_at();

DROP TRIGGER IF EXISTS provider_jobs_updated_at ON public.provider_jobs;
CREATE TRIGGER provider_jobs_updated_at
BEFORE UPDATE ON public.provider_jobs
FOR EACH ROW EXECUTE FUNCTION public.touch_provider_control_plane_updated_at();

DROP TRIGGER IF EXISTS user_provider_limits_updated_at ON public.user_provider_limits;
CREATE TRIGGER user_provider_limits_updated_at
BEFORE UPDATE ON public.user_provider_limits
FOR EACH ROW EXECUTE FUNCTION public.touch_provider_control_plane_updated_at();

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
  v_daily usage_period_counters%ROWTYPE;
  v_monthly usage_period_counters%ROWTYPE;
  v_job_id UUID;
  v_tokens BIGINT := greatest(coalesce(p_estimated_tokens, 0), 0);
BEGIN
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
  ON CONFLICT (idempotency_key) DO UPDATE
    SET updated_at = public.provider_jobs.updated_at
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

CREATE OR REPLACE FUNCTION public.claim_provider_job(
  p_worker_name TEXT,
  p_supported_providers TEXT[],
  p_lease_seconds INTEGER DEFAULT 900
)
RETURNS SETOF public.provider_jobs
LANGUAGE sql
SET search_path = public, pg_temp
AS $$
  WITH candidate AS (
    SELECT j.provider_job_id
    FROM public.provider_jobs j
    JOIN public.provider_connections c ON c.connection_id = j.connection_id
    CROSS JOIN public.provider_runtime_settings s
    WHERE j.status = 'queued'
      AND c.enabled
      AND c.status = 'ready'
      AND NOT s.global_kill_switch
      AND j.provider = ANY(p_supported_providers)
    ORDER BY j.priority ASC, j.created_at ASC
    FOR UPDATE SKIP LOCKED
    LIMIT 1
  )
  UPDATE public.provider_jobs j
  SET status = 'leased',
      lease_owner = p_worker_name,
      lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 30)),
      attempt_count = j.attempt_count + 1,
      last_heartbeat_at = now(),
      started_at = coalesce(j.started_at, now()),
      updated_at = now()
  FROM candidate
  WHERE j.provider_job_id = candidate.provider_job_id
  RETURNING j.*;
$$;

CREATE OR REPLACE FUNCTION public.heartbeat_provider_job(
  p_provider_job_id UUID,
  p_worker_name TEXT,
  p_lease_seconds INTEGER DEFAULT 900
)
RETURNS BOOLEAN
LANGUAGE sql
SET search_path = public, pg_temp
AS $$
  WITH updated AS (
    UPDATE public.provider_jobs
    SET status = CASE WHEN status = 'leased' THEN 'running' ELSE status END,
        lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 30)),
        last_heartbeat_at = now(),
        updated_at = now()
    WHERE provider_job_id = p_provider_job_id
      AND lease_owner = p_worker_name
      AND status IN ('leased', 'running')
    RETURNING provider_job_id
  )
  SELECT EXISTS (SELECT 1 FROM updated);
$$;

CREATE OR REPLACE FUNCTION public.finalize_provider_job(
  p_provider_job_id UUID,
  p_worker_name TEXT,
  p_status TEXT,
  p_model_resolved TEXT,
  p_error_code TEXT,
  p_error_message TEXT,
  p_usage JSONB
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_job public.provider_jobs%ROWTYPE;
  v_input_tokens BIGINT;
  v_output_tokens BIGINT;
  v_cached_input_tokens BIGINT;
  v_reasoning_tokens BIGINT;
  v_total_tokens BIGINT;
  v_duration_ms BIGINT;
  v_confidence TEXT;
BEGIN
  IF p_status NOT IN ('succeeded', 'failed', 'cancelled', 'expired') THEN
    RETURN false;
  END IF;

  SELECT * INTO v_job
  FROM public.provider_jobs
  WHERE provider_job_id = p_provider_job_id
    AND lease_owner = p_worker_name
    AND status IN ('leased', 'running', 'cancel_requested')
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN EXISTS (
      SELECT 1 FROM public.provider_jobs
      WHERE provider_job_id = p_provider_job_id
        AND status = p_status
    );
  END IF;

  v_input_tokens := CASE WHEN coalesce(p_usage->>'input_tokens', '') ~ '^[0-9]+$' THEN (p_usage->>'input_tokens')::bigint END;
  v_output_tokens := CASE WHEN coalesce(p_usage->>'output_tokens', '') ~ '^[0-9]+$' THEN (p_usage->>'output_tokens')::bigint END;
  v_cached_input_tokens := CASE WHEN coalesce(p_usage->>'cached_input_tokens', '') ~ '^[0-9]+$' THEN (p_usage->>'cached_input_tokens')::bigint END;
  v_reasoning_tokens := CASE WHEN coalesce(p_usage->>'reasoning_tokens', '') ~ '^[0-9]+$' THEN (p_usage->>'reasoning_tokens')::bigint END;
  v_total_tokens := CASE WHEN coalesce(p_usage->>'total_tokens', '') ~ '^[0-9]+$' THEN (p_usage->>'total_tokens')::bigint END;
  v_duration_ms := CASE WHEN coalesce(p_usage->>'duration_ms', '') ~ '^[0-9]+$' THEN (p_usage->>'duration_ms')::bigint END;
  v_confidence := CASE
    WHEN p_usage->>'usage_confidence' IN ('provider_reported', 'estimated', 'unavailable')
      THEN p_usage->>'usage_confidence'
    ELSE 'unavailable'
  END;

  UPDATE public.provider_jobs
  SET status = p_status,
      model_resolved = coalesce(p_model_resolved, model_resolved),
      error_code = p_error_code,
      redacted_error_message = left(p_error_message, 2000),
      completed_at = now(),
      lease_expires_at = NULL,
      last_heartbeat_at = now(),
      updated_at = now()
  WHERE provider_job_id = p_provider_job_id;

  INSERT INTO public.provider_usage_events (
    provider_job_id, evaluation_job_id, user_id, provider, model,
    input_tokens, output_tokens, cached_input_tokens, reasoning_tokens,
    total_tokens, duration_ms, usage_confidence, raw_usage
  ) VALUES (
    v_job.provider_job_id, v_job.evaluation_job_id, v_job.requested_by_user_id,
    v_job.provider, coalesce(p_model_resolved, v_job.model_requested),
    v_input_tokens, v_output_tokens, v_cached_input_tokens, v_reasoning_tokens,
    v_total_tokens, v_duration_ms, v_confidence, coalesce(p_usage, '{}'::jsonb)
  )
  ON CONFLICT (provider_job_id) DO NOTHING;

  UPDATE public.usage_period_counters
  SET reserved_tokens = greatest(reserved_tokens - v_job.estimated_tokens, 0),
      consumed_tokens = consumed_tokens + coalesce(v_total_tokens, 0),
      reserved_requests = greatest(reserved_requests - v_job.estimated_requests, 0),
      consumed_requests = consumed_requests + 1,
      active_jobs = greatest(active_jobs - 1, 0),
      updated_at = now()
  WHERE user_id = v_job.requested_by_user_id AND provider = v_job.provider
    AND period_type = 'daily' AND period_start = v_job.quota_day;

  UPDATE public.usage_period_counters
  SET reserved_tokens = greatest(reserved_tokens - v_job.estimated_tokens, 0),
      consumed_tokens = consumed_tokens + coalesce(v_total_tokens, 0),
      reserved_requests = greatest(reserved_requests - v_job.estimated_requests, 0),
      consumed_requests = consumed_requests + 1,
      updated_at = now()
  WHERE user_id = v_job.requested_by_user_id AND provider = v_job.provider
    AND period_type = 'monthly' AND period_start = v_job.quota_month;

  RETURN true;
END;
$$;

-- Only the server and worker service role may call queue control functions.
REVOKE ALL ON FUNCTION public.admit_provider_job(UUID, TEXT, UUID, UUID, TEXT, BIGINT, TEXT, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_provider_job(TEXT, TEXT[], INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.heartbeat_provider_job(UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_provider_job(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admit_provider_job(UUID, TEXT, UUID, UUID, TEXT, BIGINT, TEXT, JSONB, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_provider_job(TEXT, TEXT[], INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.heartbeat_provider_job(UUID, TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_provider_job(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO service_role;

ALTER TABLE public.provider_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_login_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_workers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_runtime_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_usage_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_provider_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_period_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_audit_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS provider_connections_super_admin_all ON public.provider_connections;
CREATE POLICY provider_connections_super_admin_all ON public.provider_connections
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS provider_login_sessions_super_admin_all ON public.provider_login_sessions;
CREATE POLICY provider_login_sessions_super_admin_all ON public.provider_login_sessions
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS provider_workers_super_admin_all ON public.provider_workers;
CREATE POLICY provider_workers_super_admin_all ON public.provider_workers
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS provider_runtime_settings_super_admin_all ON public.provider_runtime_settings;
CREATE POLICY provider_runtime_settings_super_admin_all ON public.provider_runtime_settings
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS provider_jobs_super_admin_all ON public.provider_jobs;
CREATE POLICY provider_jobs_super_admin_all ON public.provider_jobs
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS provider_jobs_owner_select ON public.provider_jobs;
CREATE POLICY provider_jobs_owner_select ON public.provider_jobs
  FOR SELECT TO authenticated USING (requested_by_user_id = (select auth.uid()));

DROP POLICY IF EXISTS provider_usage_events_super_admin_all ON public.provider_usage_events;
CREATE POLICY provider_usage_events_super_admin_all ON public.provider_usage_events
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS user_provider_limits_super_admin_all ON public.user_provider_limits;
CREATE POLICY user_provider_limits_super_admin_all ON public.user_provider_limits
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS user_provider_limits_owner_select ON public.user_provider_limits;
CREATE POLICY user_provider_limits_owner_select ON public.user_provider_limits
  FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

DROP POLICY IF EXISTS provider_audit_events_super_admin_all ON public.provider_audit_events;
CREATE POLICY provider_audit_events_super_admin_all ON public.provider_audit_events
  FOR ALL TO authenticated USING (public.is_super_admin()) WITH CHECK (public.is_super_admin());

-- Worker counters and raw usage are service-role-only; no authenticated policy
-- is intentionally created for these tables.

INSERT INTO public.provider_connections (provider, display_name, auth_mode, status, enabled)
VALUES
  ('codex', 'Codex', 'codex_chatgpt', 'disconnected', false),
  ('claude_code', 'Claude Code', 'claude_oauth', 'disconnected', false),
  ('gemini_cli', 'Gemini CLI', 'gemini_vertex_adc', 'disconnected', false),
  ('antigravity', 'Antigravity', 'antigravity_cli_config', 'disconnected', false)
ON CONFLICT (provider) DO NOTHING;

COMMENT ON TABLE public.provider_connections IS 'Redacted provider connection state; secrets remain on the Linux worker.';
COMMENT ON TABLE public.provider_usage_events IS 'Append-only provider usage attribution; raw usage is not user-readable.';
COMMENT ON TABLE public.provider_jobs IS 'Durable provider execution queue owned by the Linux worker.';

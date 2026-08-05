-- Evaluation profile assistant persistence.
-- Drafts stay in agent_artifacts until a user explicitly approves production writes.

CREATE TABLE IF NOT EXISTS public.agent_sessions (
  session_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  team_id UUID NULL REFERENCES public.teams(team_id) ON DELETE SET NULL,
  cohort_id UUID NULL REFERENCES public.cohorts(cohort_id) ON DELETE SET NULL,
  context_type TEXT NOT NULL DEFAULT 'profiles'
    CHECK (context_type IN ('profiles', 'submission', 'team_settings', 'report', 'global_help')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'completed', 'abandoned', 'blocked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_sessions_owner_updated
  ON public.agent_sessions(owner_user_id, updated_at DESC);

DROP TRIGGER IF EXISTS trg_agent_sessions_touch ON public.agent_sessions;
CREATE TRIGGER trg_agent_sessions_touch
BEFORE UPDATE ON public.agent_sessions
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.agent_messages (
  message_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.agent_sessions(session_id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
  content TEXT NOT NULL DEFAULT '',
  tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_messages_session_created
  ON public.agent_messages(session_id, created_at);

CREATE TABLE IF NOT EXISTS public.agent_sources (
  source_id TEXT PRIMARY KEY,
  session_id UUID NOT NULL REFERENCES public.agent_sessions(session_id) ON DELETE CASCADE,
  source_type TEXT NOT NULL CHECK (source_type IN ('pdf', 'image', 'video', 'url', 'example', 'profile', 'team_settings', 'report')),
  title TEXT NOT NULL,
  summary TEXT,
  text_excerpt TEXT,
  storage_path TEXT,
  risk_tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_sources_session
  ON public.agent_sources(session_id, created_at);

CREATE TABLE IF NOT EXISTS public.agent_artifacts (
  artifact_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.agent_sessions(session_id) ON DELETE CASCADE,
  artifact_type TEXT NOT NULL
    CHECK (artifact_type IN ('profile_draft', 'rubric_draft', 'instructions_draft', 'judge_group_draft', 'extraction_draft', 'recommendation')),
  title TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  validation_status TEXT NOT NULL DEFAULT 'unchecked'
    CHECK (validation_status IN ('unchecked', 'valid', 'invalid', 'needs_review')),
  validation_errors JSONB NOT NULL DEFAULT '[]'::jsonb,
  source_refs JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by_agent BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_artifacts_session_created
  ON public.agent_artifacts(session_id, created_at DESC);

DROP TRIGGER IF EXISTS trg_agent_artifacts_touch ON public.agent_artifacts;
CREATE TRIGGER trg_agent_artifacts_touch
BEFORE UPDATE ON public.agent_artifacts
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.agent_tool_calls (
  tool_call_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.agent_sessions(session_id) ON DELETE CASCADE,
  tool_name TEXT NOT NULL,
  arguments_summary TEXT,
  result_status TEXT NOT NULL DEFAULT 'completed'
    CHECK (result_status IN ('pending', 'running', 'completed', 'failed')),
  latency_ms INTEGER,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_tool_calls_session_created
  ON public.agent_tool_calls(session_id, created_at);

CREATE TABLE IF NOT EXISTS public.agent_approvals (
  approval_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.agent_sessions(session_id) ON DELETE CASCADE,
  artifact_id UUID NULL REFERENCES public.agent_artifacts(artifact_id) ON DELETE SET NULL,
  action_type TEXT NOT NULL
    CHECK (action_type IN ('create_profile', 'update_profile', 'assign_team_profile', 'run_evaluation', 'delete_artifact')),
  approval_text TEXT NOT NULL,
  approved_by_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  approved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  result_ref TEXT
);

CREATE INDEX IF NOT EXISTS idx_agent_approvals_session_created
  ON public.agent_approvals(session_id, approved_at DESC);

CREATE TABLE IF NOT EXISTS public.agent_guardrail_events (
  guardrail_event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.agent_sessions(session_id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high')),
  summary TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_guardrail_events_session_created
  ON public.agent_guardrail_events(session_id, created_at);

ALTER TABLE public.agent_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_tool_calls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_guardrail_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_agent_sessions_owner_all ON public.agent_sessions;
CREATE POLICY p_agent_sessions_owner_all
ON public.agent_sessions
FOR ALL
USING (owner_user_id = auth.uid() OR public.is_admin())
WITH CHECK (owner_user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS p_agent_messages_owner_all ON public.agent_messages;
CREATE POLICY p_agent_messages_owner_all
ON public.agent_messages
FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM public.agent_sessions s
    WHERE s.session_id = agent_messages.session_id
      AND (s.owner_user_id = auth.uid() OR public.is_admin())
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.agent_sessions s
    WHERE s.session_id = agent_messages.session_id
      AND (s.owner_user_id = auth.uid() OR public.is_admin())
  )
);

DROP POLICY IF EXISTS p_agent_sources_owner_all ON public.agent_sources;
CREATE POLICY p_agent_sources_owner_all
ON public.agent_sources
FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM public.agent_sessions s
    WHERE s.session_id = agent_sources.session_id
      AND (s.owner_user_id = auth.uid() OR public.is_admin())
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.agent_sessions s
    WHERE s.session_id = agent_sources.session_id
      AND (s.owner_user_id = auth.uid() OR public.is_admin())
  )
);

DROP POLICY IF EXISTS p_agent_artifacts_owner_all ON public.agent_artifacts;
CREATE POLICY p_agent_artifacts_owner_all
ON public.agent_artifacts
FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM public.agent_sessions s
    WHERE s.session_id = agent_artifacts.session_id
      AND (s.owner_user_id = auth.uid() OR public.is_admin())
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.agent_sessions s
    WHERE s.session_id = agent_artifacts.session_id
      AND (s.owner_user_id = auth.uid() OR public.is_admin())
  )
);

DROP POLICY IF EXISTS p_agent_tool_calls_owner_all ON public.agent_tool_calls;
CREATE POLICY p_agent_tool_calls_owner_all
ON public.agent_tool_calls
FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM public.agent_sessions s
    WHERE s.session_id = agent_tool_calls.session_id
      AND (s.owner_user_id = auth.uid() OR public.is_admin())
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.agent_sessions s
    WHERE s.session_id = agent_tool_calls.session_id
      AND (s.owner_user_id = auth.uid() OR public.is_admin())
  )
);

DROP POLICY IF EXISTS p_agent_approvals_owner_all ON public.agent_approvals;
CREATE POLICY p_agent_approvals_owner_all
ON public.agent_approvals
FOR ALL
USING (
  approved_by_user_id = auth.uid()
  OR public.is_admin()
  OR EXISTS (
    SELECT 1 FROM public.agent_sessions s
    WHERE s.session_id = agent_approvals.session_id
      AND s.owner_user_id = auth.uid()
  )
)
WITH CHECK (approved_by_user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS p_agent_guardrail_events_owner_all ON public.agent_guardrail_events;
CREATE POLICY p_agent_guardrail_events_owner_all
ON public.agent_guardrail_events
FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM public.agent_sessions s
    WHERE s.session_id = agent_guardrail_events.session_id
      AND (s.owner_user_id = auth.uid() OR public.is_admin())
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.agent_sessions s
    WHERE s.session_id = agent_guardrail_events.session_id
      AND (s.owner_user_id = auth.uid() OR public.is_admin())
  )
);

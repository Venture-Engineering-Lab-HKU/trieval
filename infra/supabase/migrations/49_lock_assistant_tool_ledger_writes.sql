-- Approval proposals and decision claims must originate from the authenticated
-- API, not browser SDK writes. The API checks active-account/session ownership
-- before using its server-only service-role client. Retain existing audit reads.
BEGIN;

ALTER TABLE public.agent_tool_calls ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_agent_tool_calls_owner_all ON public.agent_tool_calls;
DROP POLICY IF EXISTS p_agent_tool_calls_owner_select ON public.agent_tool_calls;
CREATE POLICY p_agent_tool_calls_owner_select
ON public.agent_tool_calls
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.agent_sessions s
    WHERE s.session_id = agent_tool_calls.session_id
      AND (s.owner_user_id = auth.uid() OR public.is_admin())
  )
);

REVOKE ALL ON TABLE public.agent_tool_calls FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.agent_tool_calls TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.agent_tool_calls TO service_role;

COMMIT;

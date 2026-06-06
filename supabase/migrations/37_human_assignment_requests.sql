-- Migration 37: Human review assignment approval requests
-- Used when a user requests a human reviewer for a team they can access but do not manage.

CREATE TABLE IF NOT EXISTS public.human_assignment_requests (
  request_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  cohort_id UUID REFERENCES public.cohorts(cohort_id) ON DELETE CASCADE,
  evaluator_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  requested_by_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  approved_by_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  assignment_id UUID REFERENCES public.assignments(assignment_id) ON DELETE SET NULL,
  panel_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ,
  decision_note TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_human_assignment_requests_one_pending
  ON public.human_assignment_requests(deck_id, evaluator_user_id, requested_by_user_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_human_assignment_requests_cohort_status
  ON public.human_assignment_requests(cohort_id, status, requested_at DESC);

CREATE INDEX IF NOT EXISTS idx_human_assignment_requests_requester
  ON public.human_assignment_requests(requested_by_user_id, requested_at DESC);

CREATE INDEX IF NOT EXISTS idx_human_assignment_requests_evaluator
  ON public.human_assignment_requests(evaluator_user_id, requested_at DESC);

ALTER TABLE public.human_assignment_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_human_assignment_requests_self_select ON public.human_assignment_requests;
CREATE POLICY p_human_assignment_requests_self_select
  ON public.human_assignment_requests FOR SELECT
  USING (
    requested_by_user_id = auth.uid()
    OR evaluator_user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.cohorts c
      WHERE c.cohort_id = human_assignment_requests.cohort_id
        AND (c.admin_user_id = auth.uid() OR c.created_by = auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM public.cohort_admins ca
      WHERE ca.cohort_id = human_assignment_requests.cohort_id
        AND ca.user_id = auth.uid()
    )
  );

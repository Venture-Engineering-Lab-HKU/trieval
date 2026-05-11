-- Migration 35: Human evaluator draft reviews
-- Supports save-draft before final submission without changing submitted
-- evaluation rows or super-admin behavior.

CREATE TABLE IF NOT EXISTS public.human_evaluation_drafts (
  draft_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assignment_id UUID NOT NULL UNIQUE REFERENCES public.assignments(assignment_id) ON DELETE CASCADE,
  evaluator_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  criterion_scores JSONB NOT NULL DEFAULT '{}'::JSONB,
  feedback_pros TEXT,
  feedback_cons TEXT,
  feedback_recommendations TEXT,
  pass_fail BOOLEAN,
  duration_sec INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_human_evaluation_drafts_evaluator
  ON public.human_evaluation_drafts(evaluator_user_id);

ALTER TABLE public.human_evaluation_drafts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_human_evaluation_drafts_self_all ON public.human_evaluation_drafts;
CREATE POLICY p_human_evaluation_drafts_self_all
  ON public.human_evaluation_drafts FOR ALL
  USING (evaluator_user_id = auth.uid())
  WITH CHECK (evaluator_user_id = auth.uid());

DROP POLICY IF EXISTS p_human_evaluation_drafts_team_admin_select ON public.human_evaluation_drafts;
CREATE POLICY p_human_evaluation_drafts_team_admin_select
  ON public.human_evaluation_drafts FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.assignments a
      WHERE a.assignment_id = human_evaluation_drafts.assignment_id
        AND a.cohort_id IS NOT NULL
        AND public.is_cohort_admin(a.cohort_id)
    )
  );

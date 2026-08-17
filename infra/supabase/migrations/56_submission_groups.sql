-- Durable grouping for web submissions.
-- A group represents one user submission batch (the same shelf/submit action),
-- while teams/decks remain the individual submission and version records.

CREATE TABLE IF NOT EXISTS public.submission_groups (
  submission_group_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  cohort_id UUID REFERENCES public.cohorts(cohort_id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT 'Submission batch',
  submission_method TEXT NOT NULL DEFAULT 'web_shelf'
    CHECK (submission_method IN ('web_shelf', 'legacy', 'imported')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.decks
  ADD COLUMN IF NOT EXISTS submission_group_id UUID
    REFERENCES public.submission_groups(submission_group_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_submission_groups_owner_created
  ON public.submission_groups(owner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_submission_groups_cohort
  ON public.submission_groups(cohort_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_decks_submission_group
  ON public.decks(submission_group_id, created_at ASC);

ALTER TABLE public.submission_groups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS submission_groups_owner_select ON public.submission_groups;
CREATE POLICY submission_groups_owner_select
  ON public.submission_groups FOR SELECT TO authenticated
  USING (owner_user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS submission_groups_owner_insert ON public.submission_groups;
CREATE POLICY submission_groups_owner_insert
  ON public.submission_groups FOR INSERT TO authenticated
  WITH CHECK (owner_user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS submission_groups_owner_update ON public.submission_groups;
CREATE POLICY submission_groups_owner_update
  ON public.submission_groups FOR UPDATE TO authenticated
  USING (owner_user_id = auth.uid() OR public.is_admin())
  WITH CHECK (owner_user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS submission_groups_owner_delete ON public.submission_groups;
CREATE POLICY submission_groups_owner_delete
  ON public.submission_groups FOR DELETE TO authenticated
  USING (owner_user_id = auth.uid() OR public.is_admin());

GRANT SELECT, INSERT, UPDATE, DELETE ON public.submission_groups TO authenticated;
GRANT ALL ON public.submission_groups TO service_role;

COMMENT ON TABLE public.submission_groups IS
  'User-facing submission batches. A batch may contain several teams/decks submitted together.';

-- Migration 32: Add cohort_id to rubric_groups
-- NULL cohort_id = system-level rubric group (super_admin manages, all can read)
-- Non-null cohort_id = cohort-scoped rubric group (team admin manages)

ALTER TABLE public.rubric_groups
  ADD COLUMN IF NOT EXISTS cohort_id UUID REFERENCES public.cohorts(cohort_id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_rubric_groups_cohort_id ON public.rubric_groups(cohort_id);

-- ─────────────────────────────────────────────────────────────
-- Update RLS on rubric_groups
-- ─────────────────────────────────────────────────────────────

-- Drop the old generic admin policy if it exists
DROP POLICY IF EXISTS "admin can view rubric_groups" ON public.rubric_groups;
DROP POLICY IF EXISTS p_rubric_groups_admin_all ON public.rubric_groups;
DROP POLICY IF EXISTS p_rubric_groups_super_admin_all ON public.rubric_groups;
DROP POLICY IF EXISTS p_rubric_groups_admin_cohort_all ON public.rubric_groups;
DROP POLICY IF EXISTS p_rubric_groups_admin_system_select ON public.rubric_groups;

-- Super admin: full access to ALL rubric groups (system and cohort-scoped)
CREATE POLICY p_rubric_groups_super_admin_all
  ON public.rubric_groups FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- Team admin: full CRUD on rubric groups belonging to their own cohort
CREATE POLICY p_rubric_groups_admin_cohort_all
  ON public.rubric_groups FOR ALL
  USING (
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = rubric_groups.cohort_id
        AND admin_user_id = auth.uid()
    )
  )
  WITH CHECK (
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = rubric_groups.cohort_id
        AND admin_user_id = auth.uid()
    )
  );

-- Team admin: READ-ONLY access to system rubric groups (to clone or reference them)
CREATE POLICY p_rubric_groups_admin_system_select
  ON public.rubric_groups FOR SELECT
  USING (
    cohort_id IS NULL AND public.is_team_admin()
  );

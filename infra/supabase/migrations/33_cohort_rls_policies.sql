-- Migration 33: Cohort-scoped RLS policies on existing tables
-- These policies add cohort-aware access for the new 'admin' (program lead) role.
-- Existing super_admin policies are preserved/unaffected.

-- ─────────────────────────────────────────────────────────────
-- DECKS: team admin can only access decks in their cohort
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS p_decks_admin_cohort_select ON public.decks;
CREATE POLICY p_decks_admin_cohort_select
  ON public.decks FOR SELECT
  USING (
    public.is_team_admin() AND
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = decks.cohort_id
        AND admin_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS p_decks_admin_cohort_insert ON public.decks;
CREATE POLICY p_decks_admin_cohort_insert
  ON public.decks FOR INSERT
  WITH CHECK (
    public.is_team_admin() AND
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = decks.cohort_id
        AND admin_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS p_decks_admin_cohort_update ON public.decks;
CREATE POLICY p_decks_admin_cohort_update
  ON public.decks FOR UPDATE
  USING (
    public.is_team_admin() AND
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = decks.cohort_id
        AND admin_user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_team_admin() AND
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = decks.cohort_id
        AND admin_user_id = auth.uid()
    )
  );

-- ─────────────────────────────────────────────────────────────
-- EVALUATION_JOBS: team admin can only access jobs in their cohort
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS p_evaluation_jobs_admin_cohort_select ON public.evaluation_jobs;
CREATE POLICY p_evaluation_jobs_admin_cohort_select
  ON public.evaluation_jobs FOR SELECT
  USING (
    public.is_team_admin() AND
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = evaluation_jobs.cohort_id
        AND admin_user_id = auth.uid()
    )
  );

-- ─────────────────────────────────────────────────────────────
-- COMPARISON_GROUPS: team admin can only access their cohort groups
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS p_comparison_groups_admin_cohort_all ON public.comparison_groups;
CREATE POLICY p_comparison_groups_admin_cohort_all
  ON public.comparison_groups FOR ALL
  USING (
    public.is_team_admin() AND
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = comparison_groups.cohort_id
        AND admin_user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_team_admin() AND
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = comparison_groups.cohort_id
        AND admin_user_id = auth.uid()
    )
  );

-- ─────────────────────────────────────────────────────────────
-- ASSIGNMENTS: evaluator sees assignments in their cohort
-- ─────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS p_assignments_evaluator_cohort_select ON public.assignments;
CREATE POLICY p_assignments_evaluator_cohort_select
  ON public.assignments FOR SELECT
  USING (
    evaluator_user_id = auth.uid()
    OR
    EXISTS (
      SELECT 1 FROM public.cohort_members cm
      WHERE cm.user_id = auth.uid()
        AND cm.cohort_id = assignments.cohort_id
        AND cm.role = 'evaluator'
    )
  );

-- Team admin: can manage assignments for their cohort
DROP POLICY IF EXISTS p_assignments_admin_cohort_all ON public.assignments;
CREATE POLICY p_assignments_admin_cohort_all
  ON public.assignments FOR ALL
  USING (
    public.is_team_admin() AND
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = assignments.cohort_id
        AND admin_user_id = auth.uid()
    )
  )
  WITH CHECK (
    public.is_team_admin() AND
    cohort_id IS NOT NULL AND
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = assignments.cohort_id
        AND admin_user_id = auth.uid()
    )
  );

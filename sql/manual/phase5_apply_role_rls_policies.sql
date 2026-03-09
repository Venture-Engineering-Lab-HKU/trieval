-- Phase 5 apply script (manual)
-- Purpose: enforce role + ownership boundaries at the DB layer using RLS.
-- IMPORTANT: run only AFTER role-based frontend/backend logic is deployed.
-- Safety: no destructive data changes.

BEGIN;

-- 1) Helper functions for policy checks
CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role::text
  FROM public.profiles
  WHERE user_id = auth.uid()
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_app_role() = 'admin', false);
$$;

GRANT EXECUTE ON FUNCTION public.current_app_role() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

-- 2) Enable RLS on role-sensitive tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.visual_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rubrics ENABLE ROW LEVEL SECURITY;

-- 3) Recreate policies idempotently

-- profiles
DROP POLICY IF EXISTS p_profiles_admin_all ON public.profiles;
DROP POLICY IF EXISTS p_profiles_self_select ON public.profiles;
DROP POLICY IF EXISTS p_profiles_self_insert ON public.profiles;
DROP POLICY IF EXISTS p_profiles_self_update ON public.profiles;

CREATE POLICY p_profiles_admin_all
ON public.profiles
FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY p_profiles_self_select
ON public.profiles
FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY p_profiles_self_insert
ON public.profiles
FOR INSERT
WITH CHECK (
  auth.uid() = user_id
  AND role IN ('entrepreneur', 'evaluator')
);

-- NOTE: no self UPDATE policy in MVP.
-- This prevents privilege escalation via profile role updates.

-- teams
DROP POLICY IF EXISTS p_teams_admin_all ON public.teams;
DROP POLICY IF EXISTS p_teams_owner_select ON public.teams;
DROP POLICY IF EXISTS p_teams_owner_insert ON public.teams;
DROP POLICY IF EXISTS p_teams_owner_update ON public.teams;
DROP POLICY IF EXISTS p_teams_evaluator_assigned_select ON public.teams;

CREATE POLICY p_teams_admin_all
ON public.teams
FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY p_teams_owner_select
ON public.teams
FOR SELECT
USING (owner_user_id = auth.uid());

CREATE POLICY p_teams_owner_insert
ON public.teams
FOR INSERT
WITH CHECK (owner_user_id = auth.uid());

CREATE POLICY p_teams_owner_update
ON public.teams
FOR UPDATE
USING (owner_user_id = auth.uid())
WITH CHECK (owner_user_id = auth.uid());

CREATE POLICY p_teams_evaluator_assigned_select
ON public.teams
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM public.decks d
    JOIN public.assignments a ON a.deck_id = d.deck_id
    WHERE d.team_id = teams.team_id
      AND a.evaluator_user_id = auth.uid()
  )
);

-- decks
DROP POLICY IF EXISTS p_decks_admin_all ON public.decks;
DROP POLICY IF EXISTS p_decks_owner_select ON public.decks;
DROP POLICY IF EXISTS p_decks_owner_insert ON public.decks;
DROP POLICY IF EXISTS p_decks_evaluator_assigned_select ON public.decks;

CREATE POLICY p_decks_admin_all
ON public.decks
FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY p_decks_owner_select
ON public.decks
FOR SELECT
USING (submitted_by_user_id = auth.uid());

CREATE POLICY p_decks_owner_insert
ON public.decks
FOR INSERT
WITH CHECK (submitted_by_user_id = auth.uid());

CREATE POLICY p_decks_evaluator_assigned_select
ON public.decks
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM public.assignments a
    WHERE a.deck_id = decks.deck_id
      AND a.evaluator_user_id = auth.uid()
  )
);

-- assignments
DROP POLICY IF EXISTS p_assignments_admin_all ON public.assignments;
DROP POLICY IF EXISTS p_assignments_evaluator_select ON public.assignments;
DROP POLICY IF EXISTS p_assignments_evaluator_update ON public.assignments;
DROP POLICY IF EXISTS p_assignments_owner_select ON public.assignments;

CREATE POLICY p_assignments_admin_all
ON public.assignments
FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY p_assignments_evaluator_select
ON public.assignments
FOR SELECT
USING (evaluator_user_id = auth.uid());

CREATE POLICY p_assignments_evaluator_update
ON public.assignments
FOR UPDATE
USING (evaluator_user_id = auth.uid())
WITH CHECK (evaluator_user_id = auth.uid());

CREATE POLICY p_assignments_owner_select
ON public.assignments
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM public.decks d
    WHERE d.deck_id = assignments.deck_id
      AND d.submitted_by_user_id = auth.uid()
  )
);

-- evaluations
DROP POLICY IF EXISTS p_evaluations_admin_all ON public.evaluations;
DROP POLICY IF EXISTS p_evaluations_evaluator_select ON public.evaluations;
DROP POLICY IF EXISTS p_evaluations_evaluator_insert ON public.evaluations;
DROP POLICY IF EXISTS p_evaluations_evaluator_update ON public.evaluations;
DROP POLICY IF EXISTS p_evaluations_owner_select ON public.evaluations;

CREATE POLICY p_evaluations_admin_all
ON public.evaluations
FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY p_evaluations_evaluator_select
ON public.evaluations
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM public.assignments a
    WHERE a.assignment_id = evaluations.assignment_id
      AND a.evaluator_user_id = auth.uid()
  )
);

CREATE POLICY p_evaluations_evaluator_insert
ON public.evaluations
FOR INSERT
WITH CHECK (
  evaluation_source = 'human'
  AND evaluator_user_id = auth.uid()
  AND EXISTS (
    SELECT 1
    FROM public.assignments a
    WHERE a.assignment_id = evaluations.assignment_id
      AND a.assignment_type = 'human'
      AND a.evaluator_user_id = auth.uid()
  )
);

CREATE POLICY p_evaluations_evaluator_update
ON public.evaluations
FOR UPDATE
USING (evaluation_source = 'human' AND evaluator_user_id = auth.uid())
WITH CHECK (evaluation_source = 'human' AND evaluator_user_id = auth.uid());

CREATE POLICY p_evaluations_owner_select
ON public.evaluations
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM public.assignments a
    JOIN public.decks d ON d.deck_id = a.deck_id
    WHERE a.assignment_id = evaluations.assignment_id
      AND d.submitted_by_user_id = auth.uid()
  )
);

-- user_settings (admin-only in this MVP)
DROP POLICY IF EXISTS p_user_settings_admin_all ON public.user_settings;
DROP POLICY IF EXISTS p_user_settings_evaluator_assigned_select ON public.user_settings;
DROP POLICY IF EXISTS p_user_settings_owner_select ON public.user_settings;

CREATE POLICY p_user_settings_admin_all
ON public.user_settings
FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY p_user_settings_evaluator_assigned_select
ON public.user_settings
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM public.assignments a
    JOIN public.decks d ON d.deck_id = a.deck_id
    WHERE d.team_id = user_settings.team_id
      AND a.assignment_type = 'human'
      AND a.evaluator_user_id = auth.uid()
  )
);

CREATE POLICY p_user_settings_owner_select
ON public.user_settings
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM public.teams t
    WHERE t.team_id = user_settings.team_id
      AND t.owner_user_id = auth.uid()
  )
);

-- judges (admin-only in this MVP)
DROP POLICY IF EXISTS p_judges_admin_all ON public.judges;

CREATE POLICY p_judges_admin_all
ON public.judges
FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- visual_analyses
DROP POLICY IF EXISTS p_visual_analyses_admin_all ON public.visual_analyses;
DROP POLICY IF EXISTS p_visual_analyses_owner_select ON public.visual_analyses;
DROP POLICY IF EXISTS p_visual_analyses_evaluator_select ON public.visual_analyses;

CREATE POLICY p_visual_analyses_admin_all
ON public.visual_analyses
FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE POLICY p_visual_analyses_owner_select
ON public.visual_analyses
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM public.decks d
    WHERE d.deck_id = visual_analyses.deck_id
      AND d.submitted_by_user_id = auth.uid()
  )
);

CREATE POLICY p_visual_analyses_evaluator_select
ON public.visual_analyses
FOR SELECT
USING (
  EXISTS (
    SELECT 1
    FROM public.assignments a
    WHERE a.deck_id = visual_analyses.deck_id
      AND a.evaluator_user_id = auth.uid()
  )
);

-- rubrics (admin-only)
DROP POLICY IF EXISTS p_rubrics_admin_all ON public.rubrics;

CREATE POLICY p_rubrics_admin_all
ON public.rubrics
FOR ALL
USING (public.is_admin())
WITH CHECK (public.is_admin());

COMMIT;

-- 4) Post-apply verification
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN (
    'profiles', 'teams', 'decks', 'assignments',
    'evaluations', 'user_settings', 'judges',
    'visual_analyses', 'rubrics'
  )
ORDER BY tablename;

SELECT schemaname, tablename, policyname, cmd
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'profiles', 'teams', 'decks', 'assignments',
    'evaluations', 'user_settings', 'judges',
    'visual_analyses', 'rubrics'
  )
ORDER BY tablename, policyname;

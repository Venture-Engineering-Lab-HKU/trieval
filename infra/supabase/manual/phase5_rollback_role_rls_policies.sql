-- Phase 5 rollback script (manual, non-destructive)
-- Purpose: remove Phase 5 policies and disable RLS enforcement quickly.
-- Safety: no data deletion.

BEGIN;

-- profiles
DROP POLICY IF EXISTS p_profiles_admin_all ON public.profiles;
DROP POLICY IF EXISTS p_profiles_self_select ON public.profiles;
DROP POLICY IF EXISTS p_profiles_self_insert ON public.profiles;
DROP POLICY IF EXISTS p_profiles_self_update ON public.profiles;

-- teams
DROP POLICY IF EXISTS p_teams_admin_all ON public.teams;
DROP POLICY IF EXISTS p_teams_owner_select ON public.teams;
DROP POLICY IF EXISTS p_teams_owner_insert ON public.teams;
DROP POLICY IF EXISTS p_teams_owner_update ON public.teams;
DROP POLICY IF EXISTS p_teams_evaluator_assigned_select ON public.teams;

-- decks
DROP POLICY IF EXISTS p_decks_admin_all ON public.decks;
DROP POLICY IF EXISTS p_decks_owner_select ON public.decks;
DROP POLICY IF EXISTS p_decks_owner_insert ON public.decks;
DROP POLICY IF EXISTS p_decks_evaluator_assigned_select ON public.decks;

-- assignments
DROP POLICY IF EXISTS p_assignments_admin_all ON public.assignments;
DROP POLICY IF EXISTS p_assignments_evaluator_select ON public.assignments;
DROP POLICY IF EXISTS p_assignments_evaluator_update ON public.assignments;
DROP POLICY IF EXISTS p_assignments_owner_select ON public.assignments;

-- evaluations
DROP POLICY IF EXISTS p_evaluations_admin_all ON public.evaluations;
DROP POLICY IF EXISTS p_evaluations_evaluator_select ON public.evaluations;
DROP POLICY IF EXISTS p_evaluations_evaluator_insert ON public.evaluations;
DROP POLICY IF EXISTS p_evaluations_evaluator_update ON public.evaluations;
DROP POLICY IF EXISTS p_evaluations_owner_select ON public.evaluations;

-- user_settings, judges, visual_analyses, rubrics
DROP POLICY IF EXISTS p_user_settings_admin_all ON public.user_settings;
DROP POLICY IF EXISTS p_user_settings_evaluator_assigned_select ON public.user_settings;
DROP POLICY IF EXISTS p_user_settings_owner_select ON public.user_settings;
DROP POLICY IF EXISTS p_judges_admin_all ON public.judges;
DROP POLICY IF EXISTS p_visual_analyses_admin_all ON public.visual_analyses;
DROP POLICY IF EXISTS p_visual_analyses_owner_select ON public.visual_analyses;
DROP POLICY IF EXISTS p_visual_analyses_evaluator_select ON public.visual_analyses;
DROP POLICY IF EXISTS p_rubrics_admin_all ON public.rubrics;

-- Disable RLS (tables retained)
ALTER TABLE public.profiles DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.decks DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluations DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_settings DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.judges DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.visual_analyses DISABLE ROW LEVEL SECURITY;
ALTER TABLE public.rubrics DISABLE ROW LEVEL SECURITY;

COMMIT;

-- Notes:
-- - Helper functions (current_app_role, is_admin) are intentionally kept for forward re-rollout.
-- - This rollback broadens access; use only as temporary fallback.

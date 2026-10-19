-- Run this ENTIRE file, from BEGIN through COMMIT, in the Supabase SQL editor.
-- Do not run selected function-body fragments: declarations such as v_type
-- are valid only inside their enclosing CREATE FUNCTION / DECLARE block.
-- Apply after the existing workspace/settings schema. Core RLS is installed here.
-- No worker, inference or report changes. See workspace-write deployment notes.
BEGIN;

-- Supply the nullable upload metadata used by current video intake without
-- requiring the unrelated historical transcript-analysis script to be rerun.
ALTER TABLE IF EXISTS public.video_assets
  ADD COLUMN IF NOT EXISTS audio_storage_path text,
  ADD COLUMN IF NOT EXISTS audio_storage_bucket text;
-- Managed submissions have a NULL owner. Record who creates new containers so
-- they can be returned/locked before their first deck exists, without exposing
-- every ownerless container to every team administrator. Existing rows stay NULL.
ALTER TABLE IF EXISTS public.teams
  ADD COLUMN IF NOT EXISTS created_by_user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE IF EXISTS public.teams ALTER COLUMN created_by_user_id SET DEFAULT auth.uid();

-- Historical numbered migrations are not a complete fresh-database bootstrap.
-- Fail before replacing functions/policies if a required extension is absent.
DO $$
DECLARE v_required record; v_missing text[] := ARRAY[]::text[]; v_unsecured text[] := ARRAY[]::text[];
BEGIN
  FOR v_required IN SELECT * FROM (VALUES
    ('profiles', 'roles'), ('profiles', 'role'), ('profiles', 'active_role'),
    ('profiles', 'is_active'), ('teams', 'owner_user_id'), ('teams', 'created_by_user_id'),
    ('user_settings', 'id'), ('user_settings', 'team_id'),
    ('assignments', 'deck_id'), ('assignments', 'evaluator_user_id'),
    ('assignments', 'assignment_type'), ('assignments', 'assigned_by_user_id'),
    ('decks', 'submitted_by_user_id'), ('decks', 'requested_evaluation_mode'),
    ('decks', 'request_notes'), ('decks', 'requested_at'), ('decks', 'branch_name'),
    ('decks', 'branch_notes'), ('decks', 'branch_order'), ('decks', 'branch_created_from_deck_id'),
    ('decks', 'cohort_id'), ('decks', 'comparison_group_id'), ('decks', 'content_type'), ('decks', 'source_type'),
    ('video_assets', 'audio_storage_path'), ('video_assets', 'audio_storage_bucket'),
    ('cohorts', 'created_by'), ('cohorts', 'evaluation_mode_policy'), ('cohorts', 'locked_evaluation_mode'),
    ('cohorts', 'submission_opens_at'), ('cohorts', 'submission_closes_at'),
    ('cohort_admins', 'created_by'), ('team_invitations', 'accepted_by'),
    ('rubric_groups', 'cohort_id'), ('rubric_groups', 'rejection_reasons'),
    ('cohort_evaluation_settings', 'active_rubric_group_id'), ('cohort_evaluation_settings', 'evaluation_profile_id'),
    ('admin_evaluation_settings', 'active_rubric_group_id'), ('admin_evaluation_settings', 'guidance_prompt'),
    ('evaluation_profiles', 'owner_user_id'), ('evaluation_profiles', 'status'),
    ('judges', 'is_default_pool'), ('judges', 'display_order'), ('comparison_groups', 'cohort_id')
  ) AS required(table_name, column_name) LOOP
    IF NOT EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_schema = 'public'
      AND c.table_name = v_required.table_name AND c.column_name = v_required.column_name) THEN
      v_missing := array_append(v_missing, 'public.' || v_required.table_name || '.' || v_required.column_name);
    END IF;
  END LOOP;
  IF cardinality(v_missing) > 0 THEN
    RAISE EXCEPTION 'Migration 51 schema prerequisites are missing'
      USING ERRCODE = '42703', DETAIL = array_to_string(v_missing, ', '),
        HINT = 'Verify the existing workspace schema before retrying. This migration has not changed functions or policies.';
  END IF;
  -- Cohort membership policies are supplied by the existing numbered schema.
  -- This migration repairs profiles/teams/decks/judges, not membership grants.
  FOR v_required IN SELECT unnest(ARRAY['cohorts', 'cohort_members', 'cohort_admins']) AS table_name LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = v_required.table_name AND c.relrowsecurity) THEN
      v_unsecured := array_append(v_unsecured, 'public.' || v_required.table_name);
    END IF;
  END LOOP;
  IF cardinality(v_unsecured) > 0 THEN
    RAISE EXCEPTION 'Migration 51 requires the existing cohort-membership RLS baseline'
      USING ERRCODE = '42501', DETAIL = array_to_string(v_unsecured, ', '),
        HINT = 'The cohort schema migrations must supply membership policies. Profiles, teams, decks and judges are secured by migration 51 itself.';
  END IF;
END;
$$;

-- The legacy team trigger originally used an unqualified `user_settings`
-- reference. Atomic workspace commands intentionally run with an empty
-- search_path, so a new team could fail with 42P01 even though the table
-- exists. Replace the function in place; the existing trigger keeps its OID.
CREATE OR REPLACE FUNCTION public.create_default_user_settings()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = '' AS $$
BEGIN
  INSERT INTO public.user_settings(team_id)
  VALUES (NEW.team_id)
  ON CONFLICT (team_id) DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trigger_create_user_settings ON public.teams;
CREATE TRIGGER trigger_create_user_settings
AFTER INSERT ON public.teams
FOR EACH ROW EXECUTE FUNCTION public.create_default_user_settings();

-- Creating a policy does NOT enable RLS. These previously unprotected tables
-- are explicitly secured by this migration, together with their policies below.
ALTER TABLE public.rubric_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_evaluation_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.video_analyses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cohort_evaluation_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.decks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judges ENABLE ROW LEVEL SECURITY;
-- Reviewer access depends on assignments: an unprotected assignment table
-- would let a caller manufacture access to someone else's deck.
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;

-- These boolean helpers must bypass profile/deck RLS to avoid recursive policy
-- evaluation. They return only caller-scoped permission checks, use auth.uid()
-- rather than caller-supplied identities, and have a fixed empty search_path.
CREATE OR REPLACE FUNCTION public.workspace_account_is_active()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = auth.uid() AND is_active);
$$;

CREATE OR REPLACE FUNCTION public.workspace_can_manage_cohort(p_cohort_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles p
    WHERE p.user_id = auth.uid() AND p.is_active AND (
      p.role::text IN ('super_admin', 'admin') OR 'super_admin' = ANY(p.roles)
      OR EXISTS (SELECT 1 FROM public.cohorts c WHERE c.cohort_id = p_cohort_id
        AND (c.admin_user_id = p.user_id OR c.created_by = p.user_id))
      OR EXISTS (SELECT 1 FROM public.cohort_admins ca
        WHERE ca.cohort_id = p_cohort_id AND ca.user_id = p.user_id)));
$$;

CREATE OR REPLACE FUNCTION public.workspace_can_read_cohort(p_cohort_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT public.workspace_account_is_active() AND (p_cohort_id IS NULL
    OR public.workspace_can_manage_cohort(p_cohort_id)
    OR EXISTS (SELECT 1 FROM public.cohort_members WHERE cohort_id = p_cohort_id AND user_id = auth.uid()));
$$;

CREATE OR REPLACE FUNCTION public.workspace_can_read_deck(p_deck_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.workspace_account_is_active() AND EXISTS (SELECT 1 FROM public.decks d WHERE d.deck_id = p_deck_id
    AND (d.submitted_by_user_id = auth.uid() OR public.workspace_can_manage_cohort(d.cohort_id)
      OR EXISTS (SELECT 1 FROM public.assignments a WHERE a.deck_id = d.deck_id AND a.evaluator_user_id = auth.uid())));
$$;

CREATE OR REPLACE FUNCTION public.workspace_can_manage_deck(p_deck_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT public.workspace_account_is_active() AND EXISTS (SELECT 1 FROM public.decks
    WHERE deck_id = p_deck_id AND (submitted_by_user_id = auth.uid() OR public.workspace_can_manage_cohort(cohort_id)));
$$;

CREATE OR REPLACE FUNCTION public.workspace_can_read_profile(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  -- Inactive accounts can still read their own profile so server auth can
  -- distinguish an inactive account from an unavailable database.
  SELECT p_user_id = auth.uid() OR public.workspace_can_manage_cohort(NULL)
    OR (public.workspace_account_is_active() AND EXISTS (SELECT 1 FROM public.cohorts c
      WHERE public.workspace_can_manage_cohort(c.cohort_id) AND (
        c.admin_user_id = p_user_id OR c.created_by = p_user_id
        OR EXISTS (SELECT 1 FROM public.cohort_members m WHERE m.cohort_id = c.cohort_id AND m.user_id = p_user_id)
        OR EXISTS (SELECT 1 FROM public.cohort_admins a WHERE a.cohort_id = c.cohort_id AND a.user_id = p_user_id))));
$$;

CREATE OR REPLACE FUNCTION public.workspace_team_access(p_team_id uuid, p_owner uuid, p_creator uuid, p_write boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.workspace_account_is_active() AND (p_owner = auth.uid()
    OR public.workspace_can_manage_cohort(NULL)
    OR (p_owner IS NULL AND p_creator = auth.uid() AND (NOT p_write
      OR EXISTS (SELECT 1 FROM public.cohorts c WHERE public.workspace_can_manage_cohort(c.cohort_id))))
    OR EXISTS (SELECT 1 FROM public.decks d WHERE d.team_id = p_team_id
      AND CASE WHEN p_write THEN public.workspace_can_manage_cohort(d.cohort_id)
        ELSE public.workspace_can_read_deck(d.deck_id) END));
$$;

CREATE OR REPLACE FUNCTION public.workspace_deck_row_read(p_deck_id uuid, p_owner uuid, p_cohort_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.workspace_account_is_active() AND (p_owner = auth.uid()
    OR public.workspace_can_manage_cohort(p_cohort_id)
    OR EXISTS (SELECT 1 FROM public.assignments a WHERE a.deck_id = p_deck_id AND a.evaluator_user_id = auth.uid()));
$$;

CREATE OR REPLACE FUNCTION public.workspace_deck_row_write(p_team_id uuid, p_owner uuid, p_cohort_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.workspace_account_is_active() AND (public.workspace_can_manage_cohort(NULL) OR (
    (p_owner = auth.uid() OR public.workspace_can_manage_cohort(p_cohort_id))
    AND (p_cohort_id IS NULL OR public.workspace_can_manage_cohort(p_cohort_id)
      OR EXISTS (SELECT 1 FROM public.cohort_members m WHERE m.cohort_id = p_cohort_id
        AND m.user_id = auth.uid() AND m.role = 'entrepreneur'))
    AND (p_team_id IS NULL OR EXISTS (SELECT 1 FROM public.teams t WHERE t.team_id = p_team_id
      AND t.owner_user_id IS NOT DISTINCT FROM p_owner
      AND public.workspace_team_access(t.team_id, t.owner_user_id, t.created_by_user_id, true)))));
$$;

-- Adding/inviting a not-yet-member requires eligibility, not access to that
-- person's full profile. Return only the three fields used by the scoped APIs.
CREATE OR REPLACE FUNCTION public.workspace_cohort_profile_eligibility(p_cohort_id uuid, p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_result jsonb;
BEGIN
  IF NOT public.workspace_can_manage_cohort(p_cohort_id) THEN
    RAISE EXCEPTION 'Team management permission required' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object('role', role, 'roles', roles, 'is_active', is_active)
    INTO v_result FROM public.profiles WHERE user_id = p_user_id;
  RETURN v_result;
END;
$$;

-- RLS checks rows, not changed columns. Let accounts edit display information
-- without letting them grant roles, reactivate themselves or replace identity.
CREATE OR REPLACE FUNCTION public.workspace_guard_profile_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  -- Keep role gating in a separate statement: SQL planning can check helper
  -- EXECUTE privileges even when another AND operand is false.
  IF current_user IN ('authenticated', 'anon') THEN
    IF NOT public.workspace_can_manage_cohort(NULL)
      AND (to_jsonb(NEW) - ARRAY['full_name', 'organization', 'expertise', 'updated_at'])
        IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['full_name', 'organization', 'expertise', 'updated_at']) THEN
      RAISE EXCEPTION 'Account identity and permissions require a system administrator' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS workspace_profile_identity ON public.profiles;
CREATE TRIGGER workspace_profile_identity BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.workspace_guard_profile_identity();

CREATE OR REPLACE FUNCTION public.workspace_guard_team_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NOT public.workspace_can_manage_cohort(NULL) THEN
      IF TG_OP = 'INSERT' THEN
        IF NEW.created_by_user_id IS DISTINCT FROM auth.uid() THEN
          RAISE EXCEPTION 'Submission creator must match the caller' USING ERRCODE = '42501'; END IF;
      ELSIF NEW.owner_user_id IS DISTINCT FROM OLD.owner_user_id
        OR NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id THEN
        RAISE EXCEPTION 'Submission ownership cannot be reassigned' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS workspace_team_identity ON public.teams;
CREATE TRIGGER workspace_team_identity BEFORE INSERT OR UPDATE ON public.teams
  FOR EACH ROW EXECUTE FUNCTION public.workspace_guard_team_identity();

CREATE OR REPLACE FUNCTION public.workspace_guard_assignment_identity()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user IN ('authenticated', 'anon') THEN
    IF NOT public.workspace_can_manage_cohort(NULL) THEN
      IF TG_OP = 'INSERT' THEN
        IF NEW.assigned_by_user_id IS NOT NULL AND NEW.assigned_by_user_id IS DISTINCT FROM auth.uid() THEN
          RAISE EXCEPTION 'Assignment actor must match the caller' USING ERRCODE = '42501'; END IF;
      ELSIF NOT public.workspace_can_manage_deck(OLD.deck_id)
        AND (to_jsonb(NEW) - ARRAY['status', 'updated_at']) IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['status', 'updated_at']) THEN
        RAISE EXCEPTION 'Reviewers may update status, not assignment identity' USING ERRCODE = '42501';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS workspace_assignment_identity ON public.assignments;
CREATE TRIGGER workspace_assignment_identity BEFORE INSERT OR UPDATE ON public.assignments
  FOR EACH ROW EXECUTE FUNCTION public.workspace_guard_assignment_identity();

-- Retire the known legacy core policies. Their deck->assignment->deck reads
-- recurse when both tables are protected; OR-ing a safe policy cannot repair
-- that recursion. Unrelated/custom policies are retained behind our boundaries.
DO $$
DECLARE v_policy record;
BEGIN
  FOR v_policy IN SELECT * FROM (VALUES
    ('profiles', 'p_profiles_admin_all'), ('profiles', 'p_profiles_self_select'),
    ('profiles', 'p_profiles_self_insert'), ('profiles', 'p_profiles_self_update'),
    ('teams', 'p_teams_admin_all'), ('teams', 'p_teams_owner_select'),
    ('teams', 'p_teams_owner_insert'), ('teams', 'p_teams_owner_update'), ('teams', 'p_teams_evaluator_assigned_select'),
    ('decks', 'p_decks_admin_all'), ('decks', 'p_decks_owner_select'),
    ('decks', 'p_decks_owner_insert'), ('decks', 'p_decks_evaluator_assigned_select'),
    ('decks', 'p_decks_owner_delete'), ('decks', 'p_decks_cohort_admin_delete'),
    ('assignments', 'p_assignments_admin_all'), ('assignments', 'p_assignments_evaluator_select'),
    ('assignments', 'p_assignments_evaluator_update'), ('assignments', 'p_assignments_owner_select'),
    ('judges', 'p_judges_admin_all')
  ) AS legacy(table_name, policy_name) LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_policy.policy_name, v_policy.table_name);
  END LOOP;
END;
$$;

-- Supply both permissive access and restrictive boundaries. Old open policies
-- may remain installed, but cannot override these caller/ownership limits.
DO $$
DECLARE v_table text; v_read text; v_write text; v_delete text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['profiles', 'teams', 'decks', 'judges', 'assignments'] LOOP
    IF v_table = 'profiles' THEN
      v_read := 'public.workspace_can_read_profile(user_id)';
      v_write := 'public.workspace_can_manage_cohort(NULL) OR (public.workspace_account_is_active() AND user_id = auth.uid())';
      v_delete := 'public.workspace_can_manage_cohort(NULL)';
    ELSIF v_table = 'teams' THEN
      v_read := 'public.workspace_team_access(team_id, owner_user_id, created_by_user_id, false)';
      v_write := 'public.workspace_team_access(team_id, owner_user_id, created_by_user_id, true)';
      -- Container deletion is a system operation. Owners delete individual,
      -- non-running versions; do not bypass those limits through an FK cascade.
      v_delete := 'public.workspace_can_manage_cohort(NULL)';
    ELSIF v_table = 'decks' THEN
      v_read := 'public.workspace_deck_row_read(deck_id, submitted_by_user_id, cohort_id)';
      v_write := 'public.workspace_deck_row_write(team_id, submitted_by_user_id, cohort_id)';
      v_delete := v_write || ' AND status IS DISTINCT FROM ''evaluating''';
    ELSIF v_table = 'assignments' THEN
      v_read := 'public.workspace_account_is_active() AND (evaluator_user_id = auth.uid() OR public.workspace_can_manage_deck(deck_id))';
      v_write := 'public.workspace_account_is_active() AND (public.workspace_can_manage_deck(deck_id) OR (assignment_type = ''human'' AND evaluator_user_id = auth.uid() AND public.workspace_can_read_deck(deck_id)))';
      v_delete := 'public.workspace_can_manage_deck(deck_id)';
    ELSE
      v_read := 'public.workspace_account_is_active()';
      v_write := 'public.workspace_can_manage_cohort(NULL)';
      v_delete := v_write;
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS p_workspace_core_read ON public.%I', v_table);
    EXECUTE format('CREATE POLICY p_workspace_core_read ON public.%I FOR SELECT TO authenticated USING (%s)', v_table, v_read);
    EXECUTE format('DROP POLICY IF EXISTS p_workspace_core_write ON public.%I', v_table);
    EXECUTE format('CREATE POLICY p_workspace_core_write ON public.%I FOR ALL TO authenticated USING (%s) WITH CHECK (%s)', v_table, v_write, v_write);
    EXECUTE format('DROP POLICY IF EXISTS p_workspace_core_access_boundary ON public.%I', v_table);
    EXECUTE format('CREATE POLICY p_workspace_core_access_boundary ON public.%I AS RESTRICTIVE FOR ALL TO PUBLIC USING (%s) WITH CHECK (%s)', v_table, v_read, v_write);
    EXECUTE format('DROP POLICY IF EXISTS p_workspace_core_update_boundary ON public.%I', v_table);
    EXECUTE format('CREATE POLICY p_workspace_core_update_boundary ON public.%I AS RESTRICTIVE FOR UPDATE TO PUBLIC USING (%s) WITH CHECK (%s)', v_table, v_write, v_write);
    EXECUTE format('DROP POLICY IF EXISTS p_workspace_core_delete_boundary ON public.%I', v_table);
    EXECUTE format('CREATE POLICY p_workspace_core_delete_boundary ON public.%I AS RESTRICTIVE FOR DELETE TO PUBLIC USING (%s)', v_table, v_delete);
  END LOOP;
END;
$$;

-- Creation and invitation acceptance need narrowly scoped definer rights: the
-- caller cannot insert its own admin membership under the existing RLS. Neither
-- function accepts an actor/email/role override supplied by the caller.
CREATE OR REPLACE FUNCTION public.create_workspace_cohort(p_command jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid(); v_profile public.profiles%ROWTYPE;
  v_admin uuid; v_cohort public.cohorts%ROWTYPE;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE user_id = v_actor AND is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active account required' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_command) IS DISTINCT FROM 'object' OR NULLIF(btrim(p_command->>'name'), '') IS NULL
    THEN RAISE EXCEPTION 'Team name required' USING ERRCODE = '22023'; END IF;
  v_admin := v_actor;
  IF v_profile.role::text IN ('super_admin', 'admin') OR 'super_admin' = ANY(v_profile.roles) THEN
    v_admin := COALESCE(NULLIF(p_command->>'admin_user_id', '')::uuid, v_actor);
  END IF;
  PERFORM 1 FROM public.profiles WHERE user_id = v_admin AND is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team admin account unavailable' USING ERRCODE = '22023'; END IF;
  IF NULLIF(p_command->>'submission_opens_at', '')::timestamptz > NULLIF(p_command->>'submission_closes_at', '')::timestamptz
    THEN RAISE EXCEPTION 'Submission dates are reversed' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.cohorts(name, description, program_type, admin_user_id, created_by, status,
    evaluation_mode_policy, locked_evaluation_mode, submission_opens_at, submission_closes_at)
  VALUES (btrim(p_command->>'name'), NULLIF(btrim(p_command->>'description'), ''),
    NULLIF(p_command->>'program_type', ''), v_admin, v_actor, 'active',
    COALESCE(p_command->>'evaluation_mode_policy', 'entrepreneur_choice'),
    NULLIF(p_command->>'locked_evaluation_mode', ''), NULLIF(p_command->>'submission_opens_at', '')::timestamptz,
    NULLIF(p_command->>'submission_closes_at', '')::timestamptz) RETURNING * INTO v_cohort;
  INSERT INTO public.cohort_admins(cohort_id, user_id, created_by) VALUES (v_cohort.cohort_id, v_admin, v_actor);
  RETURN jsonb_build_object('cohort', to_jsonb(v_cohort));
END;
$$;

CREATE OR REPLACE FUNCTION public.accept_workspace_invitation(p_token uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid(); v_profile public.profiles%ROWTYPE;
  v_email text; v_invite public.team_invitations%ROWTYPE; v_role text; v_exists boolean;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE user_id = v_actor AND is_active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active account required' USING ERRCODE = '42501'; END IF;
  SELECT lower(email) INTO v_email FROM auth.users
    WHERE id = v_actor AND email_confirmed_at IS NOT NULL;
  IF v_email IS NULL THEN RAISE EXCEPTION 'Verify your email before accepting' USING ERRCODE = '42501'; END IF;
  SELECT * INTO v_invite FROM public.team_invitations WHERE invite_token = p_token FOR UPDATE;
  IF NOT FOUND OR lower(v_invite.email) IS DISTINCT FROM v_email THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = 'P0002';
  END IF;
  v_role := CASE WHEN v_invite.invited_role = 'admin' THEN 'team_admin' ELSE v_invite.invited_role END;
  -- Migration 39 separates the unified account role from the invited team role.
  IF v_profile.role::text <> 'user' AND NOT (v_role = v_profile.role::text OR v_role = ANY(v_profile.roles)
    OR (v_role = 'team_admin' AND (v_profile.role::text = 'admin' OR 'admin' = ANY(v_profile.roles)))) THEN
    RAISE EXCEPTION 'Account role does not match invitation' USING ERRCODE = '23505';
  END IF;
  IF v_invite.status = 'accepted' AND v_invite.accepted_by = v_actor THEN
    SELECT CASE WHEN v_role = 'team_admin' THEN EXISTS (SELECT 1 FROM public.cohort_admins
      WHERE cohort_id = v_invite.cohort_id AND user_id = v_actor)
      ELSE EXISTS (SELECT 1 FROM public.cohort_members WHERE cohort_id = v_invite.cohort_id
        AND user_id = v_actor AND role = v_role) END INTO v_exists;
    IF NOT v_exists THEN RAISE EXCEPTION 'Membership has since been removed' USING ERRCODE = '23505'; END IF;
    RETURN jsonb_build_object('success', true, 'role', v_role, 'cohort_id', v_invite.cohort_id);
  END IF;
  IF v_invite.status <> 'pending' OR v_invite.expires_at <= now() THEN
    RAISE EXCEPTION 'Invitation not found or expired' USING ERRCODE = 'P0002';
  END IF;
  IF v_role = 'team_admin' THEN
    INSERT INTO public.cohort_admins(cohort_id, user_id, created_by)
      VALUES (v_invite.cohort_id, v_actor, v_invite.invited_by) ON CONFLICT (cohort_id, user_id) DO NOTHING;
  ELSE
    INSERT INTO public.cohort_members(cohort_id, user_id, role)
      VALUES (v_invite.cohort_id, v_actor, v_role) ON CONFLICT (cohort_id, user_id, role) DO NOTHING;
  END IF;
  UPDATE public.team_invitations SET status = 'accepted', accepted_by = v_actor,
    accepted_at = now(), updated_at = now() WHERE invitation_id = v_invite.invitation_id;
  RETURN jsonb_build_object('success', true, 'role', v_role, 'cohort_id', v_invite.cohort_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.write_workspace_rubric(p_command jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_group public.rubric_groups%ROWTYPE; v_cohort uuid; v_active uuid;
  v_action text := p_command->>'action'; v_activate boolean := COALESCE((p_command->>'activate')::boolean, false);
BEGIN
  IF jsonb_typeof(p_command) IS DISTINCT FROM 'object' OR v_action IS NULL
    OR v_action NOT IN ('create', 'update', 'activate') THEN
    RAISE EXCEPTION 'Invalid rubric command' USING ERRCODE = '22023';
  END IF;
  IF v_action = 'create' THEN
    v_cohort := NULLIF(p_command->>'cohort_id', '')::uuid;
  ELSE
    SELECT * INTO v_group FROM public.rubric_groups WHERE group_id = (p_command->>'group_id')::uuid;
    IF NOT FOUND THEN RAISE EXCEPTION 'Rubric not found' USING ERRCODE = 'P0002'; END IF;
    v_cohort := v_group.cohort_id;
    IF p_command ? 'cohort_id' AND v_cohort IS DISTINCT FROM (p_command->>'cohort_id')::uuid THEN
      RAISE EXCEPTION 'Rubric belongs to another team' USING ERRCODE = '42501';
    END IF;
  END IF;
  IF NOT public.workspace_can_manage_cohort(v_cohort) THEN
    RAISE EXCEPTION 'Team management permission required' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('workspace-settings:' || COALESCE(v_cohort::text, 'system'), 0));
  IF v_action = 'create' THEN
    INSERT INTO public.rubric_groups(name, description, metrics, rejection_reasons, cohort_id, is_active)
      VALUES (btrim(p_command->>'name'), NULLIF(p_command->>'description', ''), COALESCE(p_command->'metrics', '[]'::jsonb),
        COALESCE(p_command->'rejection_reasons', '[]'::jsonb), v_cohort, false) RETURNING * INTO v_group;
  ELSE
    -- Recheck after the lock; ownership can have changed during the preceding read.
    SELECT * INTO v_group FROM public.rubric_groups WHERE group_id = (p_command->>'group_id')::uuid FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Rubric not found' USING ERRCODE = 'P0002'; END IF;
    IF v_group.cohort_id IS DISTINCT FROM v_cohort OR NOT public.workspace_can_manage_cohort(v_group.cohort_id) THEN
      RAISE EXCEPTION 'Rubric ownership changed' USING ERRCODE = '42501';
    END IF;
    IF v_action = 'update' THEN
      UPDATE public.rubric_groups SET
        name = CASE WHEN p_command ? 'name' THEN btrim(p_command->>'name') ELSE name END,
        description = CASE WHEN p_command ? 'description' THEN NULLIF(p_command->>'description', '') ELSE description END,
        metrics = CASE WHEN p_command ? 'metrics' THEN p_command->'metrics' ELSE metrics END,
        rejection_reasons = CASE WHEN p_command ? 'rejection_reasons' THEN p_command->'rejection_reasons' ELSE rejection_reasons END,
        updated_at = now() WHERE group_id = v_group.group_id RETURNING * INTO v_group;
      IF NOT FOUND THEN RAISE EXCEPTION 'Rubric write denied' USING ERRCODE = '42501'; END IF;
    END IF;
  END IF;
  IF NULLIF(btrim(v_group.name), '') IS NULL OR jsonb_typeof(v_group.metrics) IS DISTINCT FROM 'array'
    OR jsonb_typeof(v_group.rejection_reasons) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Invalid rubric fields' USING ERRCODE = '22023';
  END IF;
  IF v_cohort IS NOT NULL THEN
    SELECT active_rubric_group_id INTO v_active FROM public.cohort_evaluation_settings WHERE cohort_id = v_cohort;
  ELSE
    SELECT active_rubric_group_id INTO v_active FROM public.admin_evaluation_settings WHERE settings_key = 'default';
  END IF;
  IF v_action = 'activate' OR v_activate OR (v_active = v_group.group_id AND p_command ? 'metrics') THEN
    IF v_cohort IS NOT NULL THEN
      INSERT INTO public.cohort_evaluation_settings(cohort_id, active_rubric_group_id, evaluation_metrics, updated_at)
        VALUES (v_cohort, v_group.group_id, v_group.metrics, now()) ON CONFLICT (cohort_id) DO UPDATE
        SET active_rubric_group_id = EXCLUDED.active_rubric_group_id, evaluation_metrics = EXCLUDED.evaluation_metrics, updated_at = now();
    ELSE
      INSERT INTO public.admin_evaluation_settings(settings_key, active_rubric_group_id, evaluation_metrics, updated_at)
        VALUES ('default', v_group.group_id, v_group.metrics, now()) ON CONFLICT (settings_key) DO UPDATE
        SET active_rubric_group_id = EXCLUDED.active_rubric_group_id, evaluation_metrics = EXCLUDED.evaluation_metrics, updated_at = now();
    END IF;
    UPDATE public.rubric_groups SET is_active = (group_id = v_group.group_id), updated_at = now()
      WHERE cohort_id IS NOT DISTINCT FROM v_cohort;
    SELECT * INTO v_group FROM public.rubric_groups WHERE group_id = v_group.group_id;
  END IF;
  RETURN jsonb_build_object('group', to_jsonb(v_group), 'activated', v_action = 'activate' OR v_activate);
END;
$$;

CREATE OR REPLACE FUNCTION public.write_workspace_cohort_settings(p_cohort_id uuid, p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_settings public.cohort_evaluation_settings%ROWTYPE; v_group public.rubric_groups%ROWTYPE;
BEGIN
  IF NOT public.workspace_can_manage_cohort(p_cohort_id) THEN
    RAISE EXCEPTION 'Team management permission required' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_patch) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Settings must be an object' USING ERRCODE = '22023'; END IF;
  IF p_patch ? 'default_llm_provider' AND NOT public.workspace_can_manage_cohort(NULL) THEN
    RAISE EXCEPTION 'System administrator required for provider settings' USING ERRCODE = '42501'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('workspace-settings:' || p_cohort_id::text, 0));
  IF NULLIF(p_patch->>'active_rubric_group_id', '') IS NOT NULL THEN
    SELECT * INTO v_group FROM public.rubric_groups WHERE group_id = (p_patch->>'active_rubric_group_id')::uuid
      AND cohort_id = p_cohort_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Team rubric unavailable' USING ERRCODE = 'P0002'; END IF;
  END IF;
  IF NULLIF(p_patch->>'evaluation_profile_id', '') IS NOT NULL THEN
    PERFORM 1 FROM public.evaluation_profiles WHERE profile_id = (p_patch->>'evaluation_profile_id')::uuid
      AND status <> 'archived' AND (owner_user_id = auth.uid() OR public.workspace_can_manage_cohort(NULL));
    IF NOT FOUND THEN RAISE EXCEPTION 'Evaluation profile unavailable' USING ERRCODE = 'P0002'; END IF;
  END IF;
  INSERT INTO public.cohort_evaluation_settings(cohort_id) VALUES (p_cohort_id) ON CONFLICT (cohort_id) DO NOTHING;
  UPDATE public.cohort_evaluation_settings SET
    evaluation_metrics = CASE WHEN p_patch ? 'evaluation_metrics' THEN NULLIF(p_patch->'evaluation_metrics', 'null'::jsonb)
      WHEN v_group.group_id IS NOT NULL THEN v_group.metrics ELSE evaluation_metrics END,
    evaluation_prompt_template = CASE WHEN p_patch ? 'evaluation_prompt_template' THEN p_patch->>'evaluation_prompt_template' ELSE evaluation_prompt_template END,
    visual_analysis_prompt_template = CASE WHEN p_patch ? 'visual_analysis_prompt_template' THEN p_patch->>'visual_analysis_prompt_template' ELSE visual_analysis_prompt_template END,
    default_llm_provider = CASE WHEN p_patch ? 'default_llm_provider' THEN p_patch->>'default_llm_provider' ELSE default_llm_provider END,
    guidance_prompt = CASE WHEN p_patch ? 'guidance_prompt' THEN p_patch->>'guidance_prompt' ELSE guidance_prompt END,
    active_rubric_group_id = CASE WHEN p_patch ? 'active_rubric_group_id' THEN NULLIF(p_patch->>'active_rubric_group_id', '')::uuid ELSE active_rubric_group_id END,
    evaluation_profile_id = CASE WHEN p_patch ? 'evaluation_profile_id' THEN NULLIF(p_patch->>'evaluation_profile_id', '')::uuid ELSE evaluation_profile_id END,
    updated_at = now() WHERE cohort_id = p_cohort_id RETURNING * INTO v_settings;
  IF NOT FOUND THEN RAISE EXCEPTION 'Team settings write denied' USING ERRCODE = '42501'; END IF;
  IF v_settings.active_rubric_group_id IS NOT NULL AND p_patch ? 'evaluation_metrics' AND v_settings.evaluation_metrics IS NOT NULL THEN
    UPDATE public.rubric_groups SET metrics = v_settings.evaluation_metrics, updated_at = now()
      WHERE group_id = v_settings.active_rubric_group_id AND cohort_id = p_cohort_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Active team rubric unavailable' USING ERRCODE = 'P0002'; END IF;
  END IF;
  UPDATE public.rubric_groups SET is_active = COALESCE(group_id = v_settings.active_rubric_group_id, false), updated_at = now()
    WHERE cohort_id = p_cohort_id;
  RETURN jsonb_build_object('settings', to_jsonb(v_settings));
END;
$$;

CREATE OR REPLACE FUNCTION public.write_workspace_system_settings(p_command jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_settings public.admin_evaluation_settings%ROWTYPE; v_judge jsonb;
  v_patch jsonb := p_command->'settings'; v_reset boolean := COALESCE((p_command->>'reset')::boolean, false);
BEGIN
  IF NOT public.workspace_can_manage_cohort(NULL) THEN
    RAISE EXCEPTION 'System administrator required' USING ERRCODE = '42501'; END IF;
  IF jsonb_typeof(p_command) IS DISTINCT FROM 'object' OR jsonb_typeof(v_patch) IS DISTINCT FROM 'object'
    OR (p_command ? 'judges' AND jsonb_typeof(p_command->'judges') IS DISTINCT FROM 'array') THEN
    RAISE EXCEPTION 'Invalid settings command' USING ERRCODE = '22023'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('workspace-settings:system', 0));
  INSERT INTO public.admin_evaluation_settings(settings_key) VALUES ('default') ON CONFLICT (settings_key) DO NOTHING;
  UPDATE public.admin_evaluation_settings SET
    evaluation_metrics = CASE WHEN v_patch ? 'evaluation_metrics' THEN v_patch->'evaluation_metrics' ELSE evaluation_metrics END,
    evaluation_prompt_template = CASE WHEN v_patch ? 'evaluation_prompt_template' THEN v_patch->>'evaluation_prompt_template' ELSE evaluation_prompt_template END,
    visual_analysis_prompt_template = CASE WHEN v_patch ? 'visual_analysis_prompt_template' THEN v_patch->>'visual_analysis_prompt_template' ELSE visual_analysis_prompt_template END,
    default_llm_provider = CASE WHEN v_patch ? 'default_llm_provider' THEN v_patch->>'default_llm_provider' ELSE default_llm_provider END,
    guidance_prompt = CASE WHEN v_patch ? 'guidance_prompt' THEN v_patch->>'guidance_prompt' ELSE guidance_prompt END,
    active_rubric_group_id = CASE WHEN v_reset THEN NULL ELSE active_rubric_group_id END,
    updated_at = now() WHERE settings_key = 'default' RETURNING * INTO v_settings;
  IF NOT FOUND THEN RAISE EXCEPTION 'Settings write denied' USING ERRCODE = '42501'; END IF;
  FOR v_judge IN SELECT value FROM jsonb_array_elements(COALESCE(p_command->'judges', '[]'::jsonb)) LOOP
    UPDATE public.judges SET is_default_pool = (v_judge->>'is_default_pool')::boolean,
      display_order = NULLIF(v_judge->>'display_order', '')::integer, status = v_judge->>'status'
      WHERE judge_id = v_judge->>'judge_id';
    IF NOT FOUND THEN RAISE EXCEPTION 'Judge not found or not writable' USING ERRCODE = 'P0002'; END IF;
  END LOOP;
  IF v_reset THEN
    UPDATE public.rubric_groups SET is_active = false, updated_at = now() WHERE cohort_id IS NULL AND is_active;
  ELSIF v_patch ? 'evaluation_metrics' AND v_settings.active_rubric_group_id IS NOT NULL THEN
    UPDATE public.rubric_groups SET metrics = v_settings.evaluation_metrics, updated_at = now()
      WHERE group_id = v_settings.active_rubric_group_id AND cohort_id IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Active system rubric unavailable' USING ERRCODE = 'P0002'; END IF;
  END IF;
  RETURN jsonb_build_object('settings', to_jsonb(v_settings));
END;
$$;

-- Material creation is a database transaction; Storage uploads happen outside
-- it and are compensated only after an explicit transaction rejection.
CREATE OR REPLACE FUNCTION public.create_workspace_material(p_command jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_actor uuid := auth.uid(); v_owner uuid := auth.uid(); v_team uuid;
  v_source public.decks%ROWTYPE; v_deck public.decks%ROWTYPE;
  v_cohort public.cohorts%ROWTYPE; v_cohort_id uuid := NULLIF(p_command->>'cohort_id', '')::uuid;
  v_kind text := p_command->>'kind'; v_title text := btrim(p_command->>'title');
  v_type text := COALESCE(p_command->>'content_type', 'pdf');
  v_mode text := COALESCE(p_command->>'requested_evaluation_mode', 'ai');
  v_count integer; v_order integer; v_name text; v_parent uuid; v_latest_cohort uuid; v_asset jsonb := p_command->'video_asset';
  v_comparison uuid := NULLIF(p_command->>'comparison_group_id', '')::uuid;
BEGIN
  IF jsonb_typeof(p_command) IS DISTINCT FROM 'object' OR v_kind IS NULL
    OR v_kind NOT IN ('personal', 'managed', 'managed-version') OR v_type NOT IN ('pdf', 'image', 'video')
    OR v_mode NOT IN ('ai', 'human', 'hybrid') OR NULLIF(btrim(p_command->>'file_url'), '') IS NULL THEN
    RAISE EXCEPTION 'Invalid material command' USING ERRCODE = '22023'; END IF;
  PERFORM 1 FROM public.profiles WHERE user_id = v_actor AND is_active;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active account required' USING ERRCODE = '42501'; END IF;
  IF v_type = 'video' AND jsonb_typeof(v_asset) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Video asset required' USING ERRCODE = '22023'; END IF;
  IF v_comparison IS NOT NULL THEN
    IF v_kind <> 'managed' OR v_type <> 'pdf' THEN RAISE EXCEPTION 'Invalid comparison material' USING ERRCODE = '22023'; END IF;
    SELECT cohort_id INTO v_cohort_id FROM public.comparison_groups WHERE group_id = v_comparison;
    IF NOT FOUND THEN RAISE EXCEPTION 'Comparison group unavailable' USING ERRCODE = 'P0002'; END IF;
  END IF;
  IF v_kind = 'managed-version' THEN
    SELECT * INTO v_source FROM public.decks WHERE deck_id = (p_command->>'source_deck_id')::uuid FOR SHARE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Source material unavailable' USING ERRCODE = 'P0002'; END IF;
    IF NOT public.workspace_can_manage_cohort(v_source.cohort_id) THEN
      RAISE EXCEPTION 'Source management permission required' USING ERRCODE = '42501'; END IF;
    v_team := v_source.team_id; v_cohort_id := v_source.cohort_id; v_owner := v_source.submitted_by_user_id;
    v_parent := COALESCE(v_source.branch_created_from_deck_id, v_source.deck_id);
  ELSE
    IF v_kind = 'managed' THEN
      v_owner := NULL;
      IF NOT public.workspace_can_manage_cohort(v_cohort_id) THEN
        RAISE EXCEPTION 'Team management permission required' USING ERRCODE = '42501'; END IF;
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('workspace-material-name:' ||
      COALESCE(v_owner::text, 'managed') || ':' || COALESCE(v_title, p_command->>'team_id'), 0));
    IF NULLIF(p_command->>'team_id', '') IS NOT NULL THEN
      SELECT team_id INTO v_team FROM public.teams WHERE team_id = (p_command->>'team_id')::uuid
        AND owner_user_id IS NOT DISTINCT FROM v_owner FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Submission unavailable' USING ERRCODE = 'P0002'; END IF;
    ELSE
      IF NULLIF(v_title, '') IS NULL THEN RAISE EXCEPTION 'Submission title required' USING ERRCODE = '22023'; END IF;
      SELECT team_id INTO v_team FROM public.teams WHERE team_name = v_title
        AND owner_user_id IS NOT DISTINCT FROM v_owner ORDER BY created_at, team_id LIMIT 1 FOR UPDATE;
      IF NOT FOUND THEN
        INSERT INTO public.teams(team_name, owner_user_id) VALUES (v_title, v_owner) RETURNING team_id INTO v_team;
      END IF;
    END IF;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('workspace-material-team:' || COALESCE(v_team::text, v_parent::text), 0));
  IF v_team IS NOT NULL THEN
    SELECT count(*), COALESCE(max(branch_order), 0) INTO v_count, v_order FROM public.decks
      WHERE team_id = v_team AND (v_kind <> 'personal' OR submitted_by_user_id = v_actor)
        AND (v_kind <> 'managed-version' OR cohort_id IS NOT DISTINCT FROM v_cohort_id);
    SELECT deck_id, cohort_id INTO v_parent, v_latest_cohort FROM public.decks
      WHERE team_id = v_team AND (v_kind <> 'personal' OR submitted_by_user_id = v_actor)
        AND (v_kind <> 'managed-version' OR cohort_id IS NOT DISTINCT FROM v_cohort_id)
      ORDER BY branch_order DESC NULLS LAST, created_at DESC, deck_id DESC LIMIT 1;
    IF NULLIF(p_command->>'team_id', '') IS NOT NULL THEN v_cohort_id := v_latest_cohort; END IF;
  ELSE
    SELECT count(*), COALESCE(max(branch_order), 0) INTO v_count, v_order FROM public.decks
      WHERE deck_id = v_parent OR branch_created_from_deck_id = v_parent;
  END IF;
  v_order := GREATEST(v_count, v_order) + 1;
  -- Comparison entries are separate initial pitches, not revisions of other
  -- entries that happen to use the same startup name.
  IF v_comparison IS NOT NULL THEN v_count := 0; v_order := 1; v_parent := NULL; END IF;
  IF v_cohort_id IS NOT NULL THEN
    SELECT * INTO v_cohort FROM public.cohorts WHERE cohort_id = v_cohort_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Team unavailable' USING ERRCODE = 'P0002'; END IF;
    IF v_kind = 'personal' AND NOT public.workspace_can_manage_cohort(v_cohort_id)
      AND NOT EXISTS (SELECT 1 FROM public.cohort_members WHERE cohort_id = v_cohort_id AND user_id = v_actor AND role = 'entrepreneur') THEN
      RAISE EXCEPTION 'Submission membership required' USING ERRCODE = '42501'; END IF;
    IF v_kind = 'personal' AND ((v_cohort.submission_opens_at IS NOT NULL AND v_cohort.submission_opens_at > now())
      OR (v_cohort.submission_closes_at IS NOT NULL AND v_cohort.submission_closes_at < now())) THEN
      RAISE EXCEPTION 'Submission window is closed' USING ERRCODE = '22023'; END IF;
    IF v_cohort.evaluation_mode_policy = 'locked' AND v_cohort.locked_evaluation_mode IN ('ai', 'human', 'hybrid') THEN
      v_mode := v_cohort.locked_evaluation_mode;
    END IF;
  END IF;
  v_name := NULLIF(btrim(p_command->>'version_name'), '');
  IF v_name IS NULL OR (v_name = 'Initial pitch' AND v_count > 0) THEN
    v_name := CASE WHEN v_count = 0 THEN 'Initial pitch' ELSE 'Version ' || (v_count + 1)::text END;
  END IF;
  INSERT INTO public.decks(team_id, version, file_url, status, submitted_by_user_id, requested_evaluation_mode,
    request_notes, requested_at, branch_name, branch_notes, branch_order, branch_created_from_deck_id,
    content_type, source_type, cohort_id, comparison_group_id)
  VALUES (v_team, CASE WHEN v_count = 0 THEN 'before' ELSE 'after' END, p_command->>'file_url', 'uploaded', v_owner,
    v_mode, NULLIF(p_command->>'notes', ''), now(), v_name, NULLIF(p_command->>'notes', ''), v_order,
    v_parent, v_type, COALESCE(p_command->>'source_type', 'upload'), v_cohort_id, v_comparison) RETURNING * INTO v_deck;
  IF v_type = 'video' THEN
    INSERT INTO public.video_assets(deck_id, source_type, source_url, normalized_source_url, storage_bucket, storage_path,
      audio_storage_path, audio_storage_bucket, original_filename, mime_type, size_bytes, provider)
    VALUES (v_deck.deck_id, v_deck.source_type, v_deck.file_url, COALESCE(v_asset->>'normalized_source_url', v_deck.file_url),
      v_asset->>'storage_bucket', v_asset->>'storage_path', v_asset->>'audio_storage_path', v_asset->>'audio_storage_bucket',
      v_asset->>'original_filename', v_asset->>'mime_type', NULLIF(v_asset->>'size_bytes', '')::bigint, v_asset->>'provider');
  END IF;
  RETURN jsonb_build_object('success', true, 'submission_id', v_team, 'team_id', v_team, 'deck_id', v_deck.deck_id,
    'branch_id', v_deck.deck_id, 'version_id', v_deck.deck_id, 'version_name', v_name);
END;
$$;

-- Existing primary-admin policies do not cover secondary cohort admins. These
-- scoped policies align the invoker commands with the API's management check.
DROP POLICY IF EXISTS p_workspace_rubric_commands ON public.rubric_groups;
CREATE POLICY p_workspace_rubric_commands ON public.rubric_groups FOR ALL TO authenticated
  USING (public.workspace_can_manage_cohort(cohort_id)) WITH CHECK (public.workspace_can_manage_cohort(cohort_id));
DROP POLICY IF EXISTS p_workspace_cohort_settings_commands ON public.cohort_evaluation_settings;
CREATE POLICY p_workspace_cohort_settings_commands ON public.cohort_evaluation_settings FOR ALL TO authenticated
  USING (public.workspace_can_manage_cohort(cohort_id)) WITH CHECK (public.workspace_can_manage_cohort(cohort_id));

DROP POLICY IF EXISTS p_workspace_rubric_read ON public.rubric_groups;
CREATE POLICY p_workspace_rubric_read ON public.rubric_groups FOR SELECT TO authenticated
  USING (public.workspace_can_read_cohort(cohort_id));
DROP POLICY IF EXISTS p_workspace_cohort_settings_read ON public.cohort_evaluation_settings;
CREATE POLICY p_workspace_cohort_settings_read ON public.cohort_evaluation_settings FOR SELECT TO authenticated
  USING (public.workspace_can_read_cohort(cohort_id));

DROP POLICY IF EXISTS p_workspace_system_settings_commands ON public.admin_evaluation_settings;
CREATE POLICY p_workspace_system_settings_commands ON public.admin_evaluation_settings FOR ALL TO authenticated
  USING (public.workspace_can_manage_cohort(NULL)) WITH CHECK (public.workspace_can_manage_cohort(NULL));
DROP POLICY IF EXISTS p_workspace_system_settings_read ON public.admin_evaluation_settings;
CREATE POLICY p_workspace_system_settings_read ON public.admin_evaluation_settings FOR SELECT TO authenticated
  USING (public.workspace_account_is_active() AND settings_key = 'default');

-- Permissive policies combine with OR. Restrictive boundaries prevent an older
-- broad policy from reopening these rows, including mutation by a read-only
-- member/reviewer. Retain existing grants and unrelated policies.
DO $$
DECLARE v_table text; v_read text; v_write text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY['rubric_groups', 'cohort_evaluation_settings', 'admin_evaluation_settings', 'video_assets', 'video_analyses'] LOOP
    IF v_table IN ('rubric_groups', 'cohort_evaluation_settings') THEN
      v_read := 'public.workspace_can_read_cohort(cohort_id)';
      v_write := 'public.workspace_can_manage_cohort(cohort_id)';
    ELSIF v_table = 'admin_evaluation_settings' THEN
      v_read := 'public.workspace_account_is_active() AND (settings_key = ''default'' OR public.workspace_can_manage_cohort(NULL))';
      v_write := 'public.workspace_can_manage_cohort(NULL)';
    ELSE
      v_read := 'public.workspace_can_read_deck(deck_id)';
      v_write := 'public.workspace_can_manage_deck(deck_id)';
      EXECUTE format('DROP POLICY IF EXISTS p_workspace_video_commands ON public.%I', v_table);
      EXECUTE format('CREATE POLICY p_workspace_video_commands ON public.%I FOR ALL TO authenticated USING (%s) WITH CHECK (%s)', v_table, v_write, v_write);
      EXECUTE format('DROP POLICY IF EXISTS p_workspace_video_read ON public.%I', v_table);
      EXECUTE format('CREATE POLICY p_workspace_video_read ON public.%I FOR SELECT TO authenticated USING (%s)', v_table, v_read);
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS p_workspace_access_boundary ON public.%I', v_table);
    EXECUTE format('CREATE POLICY p_workspace_access_boundary ON public.%I AS RESTRICTIVE FOR ALL TO PUBLIC USING (%s) WITH CHECK (%s)', v_table, v_read, v_write);
    EXECUTE format('DROP POLICY IF EXISTS p_workspace_update_boundary ON public.%I', v_table);
    EXECUTE format('CREATE POLICY p_workspace_update_boundary ON public.%I AS RESTRICTIVE FOR UPDATE TO PUBLIC USING (%s) WITH CHECK (%s)', v_table, v_write, v_write);
    EXECUTE format('DROP POLICY IF EXISTS p_workspace_delete_boundary ON public.%I', v_table);
    EXECUTE format('CREATE POLICY p_workspace_delete_boundary ON public.%I AS RESTRICTIVE FOR DELETE TO PUBLIC USING (%s)', v_table, v_write);
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.workspace_account_is_active(), public.workspace_can_read_cohort(uuid),
  public.workspace_can_read_profile(uuid), public.workspace_team_access(uuid, uuid, uuid, boolean),
  public.workspace_deck_row_read(uuid, uuid, uuid), public.workspace_deck_row_write(uuid, uuid, uuid),
  public.workspace_cohort_profile_eligibility(uuid, uuid),
  public.workspace_can_read_deck(uuid), public.workspace_can_manage_deck(uuid), public.workspace_can_manage_cohort(uuid), public.create_workspace_cohort(jsonb),
  public.accept_workspace_invitation(uuid), public.write_workspace_rubric(jsonb),
  public.write_workspace_system_settings(jsonb), public.write_workspace_cohort_settings(uuid, jsonb),
  public.create_workspace_material(jsonb) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.workspace_account_is_active(), public.workspace_can_read_cohort(uuid),
  public.workspace_can_read_profile(uuid), public.workspace_team_access(uuid, uuid, uuid, boolean),
  public.workspace_deck_row_read(uuid, uuid, uuid), public.workspace_deck_row_write(uuid, uuid, uuid),
  public.workspace_cohort_profile_eligibility(uuid, uuid),
  public.workspace_can_read_deck(uuid), public.workspace_can_manage_deck(uuid), public.workspace_can_manage_cohort(uuid), public.create_workspace_cohort(jsonb),
  public.accept_workspace_invitation(uuid), public.write_workspace_rubric(jsonb),
  public.write_workspace_system_settings(jsonb), public.write_workspace_cohort_settings(uuid, jsonb),
  public.create_workspace_material(jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.workspace_guard_profile_identity(), public.workspace_guard_team_identity(), public.workspace_guard_assignment_identity()
  FROM PUBLIC, anon, authenticated, service_role;
-- Make the new caller RPCs visible without depending on dashboard cache timing.
NOTIFY pgrst, 'reload schema';
COMMIT;

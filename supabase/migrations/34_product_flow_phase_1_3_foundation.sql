-- Migration 34: Product flow phase 1-3 foundation
-- Adds multi-role profile support, team invitations, multi-admin teams,
-- team evaluation-mode settings, and submission team context compatibility.

-- ─────────────────────────────────────────────────────────────
-- Profiles: keep legacy role, add multi-role active-role fields.
-- ─────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_enum
      WHERE enumtypid = 'public.app_role'::regtype
        AND enumlabel = 'super_admin'
    ) THEN
      ALTER TYPE public.app_role ADD VALUE 'super_admin' BEFORE 'admin';
    END IF;
  END IF;
END
$$;

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS roles TEXT[] NOT NULL DEFAULT ARRAY['entrepreneur']::TEXT[],
  ADD COLUMN IF NOT EXISTS active_role TEXT NOT NULL DEFAULT 'entrepreneur';

UPDATE public.profiles
SET
  roles = CASE
    WHEN roles IS NULL OR cardinality(roles) = 0 THEN ARRAY[role::TEXT]
    WHEN roles = ARRAY['entrepreneur']::TEXT[] AND role::TEXT <> 'entrepreneur' THEN ARRAY[role::TEXT]
    ELSE roles
  END,
  active_role = CASE
    WHEN active_role IS NULL OR active_role = '' THEN role::TEXT
    WHEN active_role = 'entrepreneur' AND role::TEXT <> 'entrepreneur' THEN role::TEXT
    ELSE active_role
  END
WHERE roles IS NULL
   OR cardinality(roles) = 0
   OR (roles = ARRAY['entrepreneur']::TEXT[] AND role::TEXT <> 'entrepreneur')
   OR active_role IS NULL
   OR active_role = ''
   OR (active_role = 'entrepreneur' AND role::TEXT <> 'entrepreneur');

UPDATE public.profiles
SET roles = ARRAY(
  SELECT DISTINCT normalized_role
  FROM unnest(
    CASE
      WHEN 'admin' = ANY(roles) AND NOT ('team_admin' = ANY(roles))
        THEN roles || ARRAY['team_admin']::TEXT[]
      ELSE roles
    END
  ) AS normalized_role
)
WHERE 'admin' = ANY(roles);

UPDATE public.profiles
SET active_role = 'team_admin'
WHERE active_role = 'admin';

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_roles_allowed,
  DROP CONSTRAINT IF EXISTS profiles_active_role_allowed,
  DROP CONSTRAINT IF EXISTS profiles_active_role_in_roles;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_roles_allowed
    CHECK (
      cardinality(roles) > 0
      AND roles <@ ARRAY['super_admin', 'team_admin', 'admin', 'evaluator', 'entrepreneur']::TEXT[]
    ),
  ADD CONSTRAINT profiles_active_role_allowed
    CHECK (active_role = ANY(ARRAY['super_admin', 'team_admin', 'admin', 'evaluator', 'entrepreneur']::TEXT[])),
  ADD CONSTRAINT profiles_active_role_in_roles
    CHECK (active_role = ANY(roles) OR (active_role = 'team_admin' AND 'admin' = ANY(roles)));

CREATE INDEX IF NOT EXISTS idx_profiles_roles_gin ON public.profiles USING GIN (roles);
CREATE INDEX IF NOT EXISTS idx_profiles_active_role ON public.profiles(active_role);

-- ─────────────────────────────────────────────────────────────
-- Role helpers: active_role is the selected UI view, roles is authorization.
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT p.active_role FROM public.profiles p WHERE p.user_id = auth.uid() AND p.is_active),
    NULL
  );
$$;

CREATE OR REPLACE FUNCTION public.has_app_role(required_role TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.is_active
        AND (
          required_role = ANY(p.roles)
          OR (required_role = 'team_admin' AND 'admin' = ANY(p.roles))
          OR (required_role = 'admin' AND 'team_admin' = ANY(p.roles))
        )
    ),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_app_role('super_admin');
$$;

CREATE OR REPLACE FUNCTION public.is_team_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_app_role('team_admin') OR public.has_app_role('admin');
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin() OR public.is_team_admin();
$$;

GRANT EXECUTE ON FUNCTION public.current_app_role() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_app_role(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_team_admin() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

-- ─────────────────────────────────────────────────────────────
-- Cohorts are the product-facing "Teams".
-- Add multi-admin support and team-level evaluation settings.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.cohort_admins (
  cohort_admin_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id UUID NOT NULL REFERENCES public.cohorts(cohort_id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  created_by UUID REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cohort_id, user_id)
);

INSERT INTO public.cohort_admins (cohort_id, user_id, created_by)
SELECT cohort_id, admin_user_id, created_by
FROM public.cohorts
WHERE admin_user_id IS NOT NULL
ON CONFLICT (cohort_id, user_id) DO NOTHING;

ALTER TABLE public.cohort_admins ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_cohort_admins_super_admin_all ON public.cohort_admins;
CREATE POLICY p_cohort_admins_super_admin_all
  ON public.cohort_admins FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS p_cohort_admins_team_admin_select ON public.cohort_admins;
CREATE POLICY p_cohort_admins_team_admin_select
  ON public.cohort_admins FOR SELECT
  USING (user_id = auth.uid());

ALTER TABLE public.cohorts
  ADD COLUMN IF NOT EXISTS evaluation_mode_policy TEXT NOT NULL DEFAULT 'entrepreneur_choice',
  ADD COLUMN IF NOT EXISTS locked_evaluation_mode TEXT,
  ADD COLUMN IF NOT EXISTS submission_opens_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS submission_closes_at TIMESTAMPTZ;

ALTER TABLE public.cohorts
  DROP CONSTRAINT IF EXISTS cohorts_evaluation_mode_policy_check,
  DROP CONSTRAINT IF EXISTS cohorts_locked_evaluation_mode_check,
  ADD CONSTRAINT cohorts_evaluation_mode_policy_check
    CHECK (evaluation_mode_policy IN ('entrepreneur_choice', 'locked')),
  ADD CONSTRAINT cohorts_locked_evaluation_mode_check
    CHECK (locked_evaluation_mode IS NULL OR locked_evaluation_mode IN ('ai', 'human', 'hybrid'));

-- Allow multiple roles per user in the same product team.
ALTER TABLE public.cohort_members
  DROP CONSTRAINT IF EXISTS cohort_members_cohort_id_user_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_cohort_members_unique_role
  ON public.cohort_members(cohort_id, user_id, role);

-- ─────────────────────────────────────────────────────────────
-- Invitations.
-- ─────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.team_invitations (
  invitation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id UUID NOT NULL REFERENCES public.cohorts(cohort_id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  invited_role TEXT NOT NULL CHECK (invited_role IN ('entrepreneur', 'evaluator', 'team_admin', 'admin')),
  invite_token UUID NOT NULL DEFAULT gen_random_uuid(),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  invited_by UUID NOT NULL REFERENCES public.profiles(user_id) ON DELETE RESTRICT,
  accepted_by UUID REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  accepted_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '14 days'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (invite_token)
);

CREATE INDEX IF NOT EXISTS idx_team_invitations_cohort_id ON public.team_invitations(cohort_id);
CREATE INDEX IF NOT EXISTS idx_team_invitations_email ON public.team_invitations(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_team_invitations_status ON public.team_invitations(status);

ALTER TABLE public.team_invitations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_team_invitations_super_admin_all ON public.team_invitations;
CREATE POLICY p_team_invitations_super_admin_all
  ON public.team_invitations FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

DROP POLICY IF EXISTS p_team_invitations_team_admin_all ON public.team_invitations;
CREATE POLICY p_team_invitations_team_admin_all
  ON public.team_invitations FOR ALL
  USING (
    public.is_team_admin()
    AND EXISTS (
      SELECT 1
      FROM public.cohorts c
      WHERE c.cohort_id = team_invitations.cohort_id
        AND (
          c.admin_user_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.cohort_admins ca
            WHERE ca.cohort_id = c.cohort_id
              AND ca.user_id = auth.uid()
          )
        )
    )
  )
  WITH CHECK (
    public.is_team_admin()
    AND EXISTS (
      SELECT 1
      FROM public.cohorts c
      WHERE c.cohort_id = team_invitations.cohort_id
        AND (
          c.admin_user_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.cohort_admins ca
            WHERE ca.cohort_id = c.cohort_id
              AND ca.user_id = auth.uid()
          )
        )
    )
  );

DROP POLICY IF EXISTS p_team_invitations_invitee_select ON public.team_invitations;
CREATE POLICY p_team_invitations_invitee_select
  ON public.team_invitations FOR SELECT
  USING (
    status = 'pending'
    AND expires_at > NOW()
    AND LOWER(email) = LOWER(COALESCE((auth.jwt() ->> 'email'), ''))
  );

-- ─────────────────────────────────────────────────────────────
-- Signup trigger: supports team_admin self-signup and invite acceptance.
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.handle_new_auth_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  requested_role TEXT;
  legacy_role public.app_role;
  profile_roles TEXT[];
  profile_active_role TEXT;
  invitation public.team_invitations%ROWTYPE;
BEGIN
  requested_role := LOWER(COALESCE(NEW.raw_user_meta_data ->> 'role', 'entrepreneur'));

  IF requested_role = 'team_admin' THEN
    profile_roles := ARRAY['team_admin', 'entrepreneur'];
    profile_active_role := 'team_admin';
    legacy_role := 'admin';
  ELSIF requested_role = 'admin' THEN
    profile_roles := ARRAY['team_admin', 'entrepreneur'];
    profile_active_role := 'team_admin';
    legacy_role := 'admin';
  ELSIF requested_role = 'evaluator' THEN
    profile_roles := ARRAY['evaluator'];
    profile_active_role := 'evaluator';
    legacy_role := 'evaluator';
  ELSE
    profile_roles := ARRAY['entrepreneur'];
    profile_active_role := 'entrepreneur';
    legacy_role := 'entrepreneur';
  END IF;

  IF NULLIF(NEW.raw_user_meta_data ->> 'invitation_token', '') IS NOT NULL THEN
    SELECT *
    INTO invitation
    FROM public.team_invitations
    WHERE invite_token = (NEW.raw_user_meta_data ->> 'invitation_token')::UUID
      AND status = 'pending'
      AND expires_at > NOW()
      AND LOWER(email) = LOWER(COALESCE(NEW.email, ''))
    LIMIT 1;

    IF invitation.invitation_id IS NOT NULL THEN
      IF invitation.invited_role IN ('team_admin', 'admin') THEN
        profile_roles := ARRAY['team_admin', 'entrepreneur'];
        profile_active_role := 'team_admin';
        legacy_role := 'admin';
      ELSE
        profile_roles := ARRAY[invitation.invited_role];
        profile_active_role := invitation.invited_role;
        legacy_role := invitation.invited_role::public.app_role;
      END IF;
    END IF;
  END IF;

  INSERT INTO public.profiles (user_id, role, roles, active_role, full_name)
  VALUES (
    NEW.id,
    legacy_role,
    profile_roles,
    profile_active_role,
    NULLIF(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    roles = EXCLUDED.roles,
    active_role = EXCLUDED.active_role,
    full_name = COALESCE(EXCLUDED.full_name, profiles.full_name),
    updated_at = NOW();

  IF invitation.invitation_id IS NOT NULL THEN
    IF invitation.invited_role IN ('team_admin', 'admin') THEN
      INSERT INTO public.cohort_admins (cohort_id, user_id, created_by)
      VALUES (invitation.cohort_id, NEW.id, invitation.invited_by)
      ON CONFLICT (cohort_id, user_id) DO NOTHING;
    ELSE
      INSERT INTO public.cohort_members (cohort_id, user_id, role)
      VALUES (invitation.cohort_id, NEW.id, invitation.invited_role)
      ON CONFLICT DO NOTHING;
    END IF;

    UPDATE public.team_invitations
    SET status = 'accepted',
        accepted_by = NEW.id,
        accepted_at = NOW(),
        updated_at = NOW()
    WHERE invitation_id = invitation.invitation_id;
  END IF;

  RETURN NEW;
END;
$$;

-- ─────────────────────────────────────────────────────────────
-- Cohort-aware access helpers/policies.
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_cohort_admin(target_cohort_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.is_super_admin()
    OR EXISTS (
      SELECT 1
      FROM public.cohorts c
      WHERE c.cohort_id = target_cohort_id
        AND (
          c.admin_user_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.cohort_admins ca
            WHERE ca.cohort_id = target_cohort_id
              AND ca.user_id = auth.uid()
          )
        )
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_cohort_admin(UUID) TO anon, authenticated, service_role;

DROP POLICY IF EXISTS p_cohorts_admin_select ON public.cohorts;
CREATE POLICY p_cohorts_admin_select
  ON public.cohorts FOR SELECT
  USING (public.is_cohort_admin(cohort_id));

DROP POLICY IF EXISTS p_cohorts_admin_update ON public.cohorts;
CREATE POLICY p_cohorts_admin_update
  ON public.cohorts FOR UPDATE
  USING (public.is_cohort_admin(cohort_id))
  WITH CHECK (public.is_cohort_admin(cohort_id));

DROP POLICY IF EXISTS p_cohort_members_admin_all ON public.cohort_members;
CREATE POLICY p_cohort_members_admin_all
  ON public.cohort_members FOR ALL
  USING (public.is_cohort_admin(cohort_id))
  WITH CHECK (public.is_cohort_admin(cohort_id));

-- Decks already have cohort_id in earlier migrations; this makes the
-- optional team context explicit for independent submissions.
ALTER TABLE public.decks
  ADD COLUMN IF NOT EXISTS cohort_id UUID REFERENCES public.cohorts(cohort_id);

CREATE INDEX IF NOT EXISTS idx_decks_cohort_id ON public.decks(cohort_id);

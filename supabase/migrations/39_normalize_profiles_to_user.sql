-- Migration 39: Collapse legacy profile personas into the unified user role.
-- Team-specific function is preserved in cohort_members/cohort_admins.
-- Platform admins are preserved as super_admin; all normal accounts become user.

ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_roles_allowed,
  DROP CONSTRAINT IF EXISTS profiles_active_role_allowed,
  DROP CONSTRAINT IF EXISTS profiles_active_role_in_roles;

ALTER TABLE public.profiles
  ALTER COLUMN role SET DEFAULT 'user'::public.app_role,
  ALTER COLUMN roles SET DEFAULT ARRAY['user']::TEXT[],
  ALTER COLUMN active_role SET DEFAULT 'user';

UPDATE public.profiles
SET
  role = CASE
    WHEN role::TEXT = 'super_admin' OR 'super_admin' = ANY(COALESCE(roles, ARRAY[]::TEXT[]))
      THEN 'super_admin'::public.app_role
    ELSE 'user'::public.app_role
  END,
  roles = CASE
    WHEN role::TEXT = 'super_admin' OR 'super_admin' = ANY(COALESCE(roles, ARRAY[]::TEXT[]))
      THEN ARRAY['super_admin']::TEXT[]
    ELSE ARRAY['user']::TEXT[]
  END,
  active_role = CASE
    WHEN role::TEXT = 'super_admin' OR 'super_admin' = ANY(COALESCE(roles, ARRAY[]::TEXT[]))
      THEN 'super_admin'
    ELSE 'user'
  END,
  updated_at = NOW();

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_roles_allowed
    CHECK (
      cardinality(roles) > 0
      AND roles <@ ARRAY['super_admin', 'user']::TEXT[]
    ),
  ADD CONSTRAINT profiles_active_role_allowed
    CHECK (active_role = ANY(ARRAY['super_admin', 'user']::TEXT[])),
  ADD CONSTRAINT profiles_active_role_in_roles
    CHECK (active_role = ANY(roles));

CREATE INDEX IF NOT EXISTS idx_profiles_roles_gin ON public.profiles USING GIN (roles);
CREATE INDEX IF NOT EXISTS idx_profiles_active_role ON public.profiles(active_role);

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT CASE
        WHEN p.role::TEXT IN ('super_admin', 'admin') OR 'super_admin' = ANY(p.roles)
          THEN 'super_admin'
        ELSE 'user'
      END
      FROM public.profiles p
      WHERE p.user_id = auth.uid()
        AND p.is_active
    ),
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
          (required_role IN ('super_admin', 'admin') AND (p.role::TEXT IN ('super_admin', 'admin') OR 'super_admin' = ANY(p.roles)))
          OR (required_role = 'user' AND NOT (p.role::TEXT IN ('super_admin', 'admin') OR 'super_admin' = ANY(p.roles)))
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
  SELECT public.has_app_role('super_admin');
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.has_app_role('super_admin');
$$;

GRANT EXECUTE ON FUNCTION public.current_app_role() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.has_app_role(TEXT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_super_admin() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_team_admin() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_admin() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  invitation public.team_invitations%ROWTYPE;
BEGIN
  IF NULLIF(NEW.raw_user_meta_data ->> 'invitation_token', '') IS NOT NULL THEN
    SELECT *
    INTO invitation
    FROM public.team_invitations
    WHERE invite_token = (NEW.raw_user_meta_data ->> 'invitation_token')::UUID
      AND status = 'pending'
      AND expires_at > NOW()
      AND LOWER(email) = LOWER(COALESCE(NEW.email, ''))
    LIMIT 1;
  END IF;

  INSERT INTO public.profiles (user_id, role, roles, active_role, full_name)
  VALUES (
    NEW.id,
    'user'::public.app_role,
    ARRAY['user']::TEXT[],
    'user',
    NULLIF(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (user_id) DO UPDATE
  SET
    role = CASE
      WHEN profiles.role::TEXT IN ('super_admin', 'admin') OR 'super_admin' = ANY(profiles.roles)
        THEN profiles.role
      ELSE 'user'::public.app_role
    END,
    roles = CASE
      WHEN profiles.role::TEXT IN ('super_admin', 'admin') OR 'super_admin' = ANY(profiles.roles)
        THEN ARRAY['super_admin']::TEXT[]
      ELSE ARRAY['user']::TEXT[]
    END,
    active_role = CASE
      WHEN profiles.role::TEXT IN ('super_admin', 'admin') OR 'super_admin' = ANY(profiles.roles)
        THEN 'super_admin'
      ELSE 'user'
    END,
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

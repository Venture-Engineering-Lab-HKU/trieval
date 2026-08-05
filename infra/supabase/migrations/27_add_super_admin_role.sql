-- Migration 27: Add super_admin role and rename existing admin users
-- Run during a low-traffic window — all current 'admin' sessions will
-- need to re-authenticate after this migration.

-- ─────────────────────────────────────────────────────────────
-- Step 1: Add 'super_admin' to the profiles role check constraint
-- ─────────────────────────────────────────────────────────────
-- Drop the existing constraint (name may vary; use IF EXISTS for safety)
ALTER TABLE public.profiles
  DROP CONSTRAINT IF EXISTS profiles_role_check;

-- Re-add with super_admin included
-- NOTE: profiles.role uses a custom type (app_role) defined elsewhere.
-- If app_role is an ENUM type, we need to ALTER TYPE instead.
-- Check which approach applies:

DO $$
BEGIN
  -- Try adding super_admin to the app_role enum if it exists
  IF EXISTS (
    SELECT 1 FROM pg_type WHERE typname = 'app_role'
  ) THEN
    -- Only add if not already present
    IF NOT EXISTS (
      SELECT 1 FROM pg_enum
      WHERE enumtypid = 'public.app_role'::regtype
        AND enumlabel = 'super_admin'
    ) THEN
      ALTER TYPE public.app_role ADD VALUE 'super_admin' BEFORE 'admin';
    END IF;
  ELSE
    -- Fall back to a CHECK constraint approach
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check
      CHECK (role IN ('super_admin', 'admin', 'evaluator', 'entrepreneur'));
  END IF;
END
$$;

-- ─────────────────────────────────────────────────────────────
-- Step 2: Migrate all existing 'admin' users to 'super_admin'
-- ─────────────────────────────────────────────────────────────
UPDATE public.profiles
SET role = 'super_admin'
WHERE role = 'admin';

-- ─────────────────────────────────────────────────────────────
-- Step 3: Update is_admin() to recognise both admin tiers
-- This ensures all existing RLS policies that call is_admin()
-- continue to work for super_admin users without any other changes.
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    public.current_app_role() IN ('admin', 'super_admin'),
    false
  );
$$;

-- ─────────────────────────────────────────────────────────────
-- Step 4: Add helper functions for fine-grained role checks
-- ─────────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_app_role() = 'super_admin', false);
$$;

CREATE OR REPLACE FUNCTION public.is_team_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(public.current_app_role() = 'admin', false);
$$;

GRANT EXECUTE ON FUNCTION public.is_super_admin() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_team_admin() TO anon, authenticated, service_role;

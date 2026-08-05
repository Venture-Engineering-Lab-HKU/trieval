-- Phase 3 apply script (manual)
-- Purpose: introduce authentication role model and ownership metadata for role-based app flows.
-- Safety: additive schema only; no destructive changes to existing business records.

BEGIN;

-- 1) Role enum for application-level authorization
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_type t
    JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typname = 'app_role'
      AND n.nspname = 'public'
  ) THEN
    CREATE TYPE public.app_role AS ENUM ('admin', 'evaluator', 'entrepreneur');
  END IF;
END $$;

-- 2) Profiles table (maps auth user -> app role and profile metadata)
CREATE TABLE IF NOT EXISTS public.profiles (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL DEFAULT 'entrepreneur',
  full_name TEXT,
  organization TEXT,
  expertise TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Ensure expected columns exist if table already existed in a different shape
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS role public.app_role,
  ADD COLUMN IF NOT EXISTS full_name TEXT,
  ADD COLUMN IF NOT EXISTS organization TEXT,
  ADD COLUMN IF NOT EXISTS expertise TEXT,
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;

UPDATE public.profiles
SET
  role = COALESCE(role, 'entrepreneur'::public.app_role),
  is_active = COALESCE(is_active, true),
  created_at = COALESCE(created_at, NOW()),
  updated_at = COALESCE(updated_at, NOW())
WHERE role IS NULL
   OR is_active IS NULL
   OR created_at IS NULL
   OR updated_at IS NULL;

ALTER TABLE public.profiles
  ALTER COLUMN role SET DEFAULT 'entrepreneur',
  ALTER COLUMN role SET NOT NULL,
  ALTER COLUMN is_active SET DEFAULT true,
  ALTER COLUMN is_active SET NOT NULL,
  ALTER COLUMN created_at SET DEFAULT NOW(),
  ALTER COLUMN created_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT NOW(),
  ALTER COLUMN updated_at SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles(role);
CREATE INDEX IF NOT EXISTS idx_profiles_is_active_role ON public.profiles(is_active, role);

-- 3) Shared updated_at trigger function + trigger on profiles
CREATE OR REPLACE FUNCTION public.tg_set_timestamp_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger
    WHERE tgname = 'trg_profiles_set_updated_at'
  ) THEN
    CREATE TRIGGER trg_profiles_set_updated_at
    BEFORE UPDATE ON public.profiles
    FOR EACH ROW
    EXECUTE FUNCTION public.tg_set_timestamp_updated_at();
  END IF;
END $$;

-- 4) Backfill profiles for existing auth users
INSERT INTO public.profiles (user_id, role)
SELECT
  u.id,
  CASE
    WHEN LOWER(COALESCE(u.raw_user_meta_data ->> 'role', '')) IN ('admin', 'evaluator', 'entrepreneur')
      THEN (LOWER(u.raw_user_meta_data ->> 'role'))::public.app_role
    ELSE 'entrepreneur'::public.app_role
  END
FROM auth.users u
ON CONFLICT (user_id) DO NOTHING;

-- 5) Auto-create profile on signup
CREATE OR REPLACE FUNCTION public.handle_new_auth_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  requested_role TEXT;
  safe_role public.app_role;
BEGIN
  requested_role := LOWER(COALESCE(NEW.raw_user_meta_data ->> 'role', 'entrepreneur'));

  IF requested_role = 'evaluator' THEN
    safe_role := 'evaluator';
  ELSIF requested_role = 'entrepreneur' THEN
    safe_role := 'entrepreneur';
  ELSE
    -- Admin should be set explicitly by an existing admin after account creation.
    safe_role := 'entrepreneur';
  END IF;

  INSERT INTO public.profiles (user_id, role, full_name)
  VALUES (
    NEW.id,
    safe_role,
    NULLIF(NEW.raw_user_meta_data ->> 'full_name', '')
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE t.tgname = 'on_auth_user_created_create_profile_vcdeck'
      AND n.nspname = 'auth'
      AND c.relname = 'users'
  ) THEN
    CREATE TRIGGER on_auth_user_created_create_profile_vcdeck
    AFTER INSERT ON auth.users
    FOR EACH ROW
    EXECUTE FUNCTION public.handle_new_auth_user_profile();
  END IF;
END $$;

-- 6) Ownership/request metadata for role-specific access and dashboarding
ALTER TABLE public.teams
  ADD COLUMN IF NOT EXISTS owner_user_id UUID REFERENCES auth.users(id);

ALTER TABLE public.decks
  ADD COLUMN IF NOT EXISTS submitted_by_user_id UUID REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS requested_evaluation_mode VARCHAR(10),
  ADD COLUMN IF NOT EXISTS request_notes TEXT,
  ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ;

UPDATE public.decks
SET
  requested_evaluation_mode = COALESCE(requested_evaluation_mode, 'ai'),
  requested_at = COALESCE(requested_at, created_at::timestamptz)
WHERE requested_evaluation_mode IS NULL
   OR requested_at IS NULL;

ALTER TABLE public.decks
  ALTER COLUMN requested_evaluation_mode SET DEFAULT 'ai',
  ALTER COLUMN requested_at SET DEFAULT NOW();

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_decks_requested_evaluation_mode'
  ) THEN
    ALTER TABLE public.decks
      ADD CONSTRAINT chk_decks_requested_evaluation_mode
      CHECK (requested_evaluation_mode IN ('ai', 'human', 'hybrid'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_teams_owner_user_id ON public.teams(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_decks_submitted_by_user_id ON public.decks(submitted_by_user_id);
CREATE INDEX IF NOT EXISTS idx_decks_requested_evaluation_mode ON public.decks(requested_evaluation_mode);
CREATE INDEX IF NOT EXISTS idx_decks_requested_at ON public.decks(requested_at DESC);

COMMIT;

-- 7) Post-apply verification
-- Confirm profile and ownership columns exist
SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'profiles'
ORDER BY ordinal_position;

SELECT column_name, data_type
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'decks'
  AND column_name IN ('submitted_by_user_id', 'requested_evaluation_mode', 'request_notes', 'requested_at')
ORDER BY column_name;

-- Optional bootstrap: promote your first admin user manually
-- UPDATE public.profiles SET role = 'admin' WHERE user_id = '<AUTH_USER_UUID>'::uuid;

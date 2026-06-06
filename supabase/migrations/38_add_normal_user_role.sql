-- Migration 38: Add the unified normal user profile role.
-- Kept separate from the data migration because PostgreSQL enum values should
-- be committed before they are used in updates/defaults.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_type
    WHERE typname = 'app_role'
      AND typnamespace = 'public'::regnamespace
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_enum
      WHERE enumtypid = 'public.app_role'::regtype
        AND enumlabel = 'user'
    ) THEN
      ALTER TYPE public.app_role ADD VALUE 'user';
    END IF;
  ELSE
    ALTER TABLE public.profiles
      DROP CONSTRAINT IF EXISTS profiles_role_check;

    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_role_check
      CHECK (role::TEXT IN ('super_admin', 'admin', 'user', 'team_admin', 'evaluator', 'entrepreneur'));
  END IF;
END
$$;

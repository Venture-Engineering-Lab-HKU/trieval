-- Phase 3 rollback script (manual, non-destructive)
-- Purpose: disable Phase 3 behavior without deleting data.
-- Safety: keeps added tables/columns and all records intact.

BEGIN;

-- 1) Stop auto profile creation for new auth users
DROP TRIGGER IF EXISTS on_auth_user_created_create_profile_vcdeck ON auth.users;

-- 2) Remove Phase 3 indexes and constraints (data remains)
DROP INDEX IF EXISTS public.idx_profiles_role;
DROP INDEX IF EXISTS public.idx_profiles_is_active_role;
DROP INDEX IF EXISTS public.idx_teams_owner_user_id;
DROP INDEX IF EXISTS public.idx_decks_submitted_by_user_id;
DROP INDEX IF EXISTS public.idx_decks_requested_evaluation_mode;
DROP INDEX IF EXISTS public.idx_decks_requested_at;

ALTER TABLE public.decks
  DROP CONSTRAINT IF EXISTS chk_decks_requested_evaluation_mode;

-- 3) Drop defaults introduced in Phase 3 (columns retained)
ALTER TABLE public.decks
  ALTER COLUMN requested_evaluation_mode DROP DEFAULT,
  ALTER COLUMN requested_at DROP DEFAULT;

COMMIT;

-- Notes:
-- - This rollback intentionally does NOT drop:
--   * public.app_role enum
--   * public.profiles table
--   * ownership/request columns on teams/decks
-- - Keeping data avoids accidental loss and supports safe forward re-rollout.

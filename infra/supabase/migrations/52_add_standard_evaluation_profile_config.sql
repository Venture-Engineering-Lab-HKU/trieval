-- Store the self-contained desktop-compatible fields that do not belong to
-- the normalized rubric, prompt, or judge version tables.
ALTER TABLE public.evaluation_profiles
  ADD COLUMN IF NOT EXISTS profile_config JSONB NOT NULL DEFAULT '{}'::jsonb;

COMMENT ON COLUMN public.evaluation_profiles.profile_config IS
  'Portable desktop-compatible evaluation profile metadata and defaults.';

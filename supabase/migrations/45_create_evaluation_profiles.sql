-- Evaluation profiles are reusable review setups.
-- A profile = rubric + instructions + judge group.

CREATE TABLE IF NOT EXISTS public.evaluation_profiles (
  profile_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  purpose TEXT,
  rubric_version_id UUID REFERENCES public.evaluation_rubric_versions(rubric_version_id) ON DELETE SET NULL,
  prompt_version_id UUID REFERENCES public.evaluation_prompt_versions(prompt_version_id) ON DELETE SET NULL,
  judge_selection TEXT NOT NULL DEFAULT 'random' CHECK (judge_selection IN ('random', 'manual')),
  default_system_judge_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  default_custom_judge_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'archived')),
  is_default BOOLEAN NOT NULL DEFAULT false,
  source_profile_id UUID REFERENCES public.evaluation_profiles(profile_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_evaluation_profiles_owner
  ON public.evaluation_profiles(owner_user_id, status, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_evaluation_profiles_one_default
  ON public.evaluation_profiles(owner_user_id)
  WHERE is_default = true AND status <> 'archived';

DROP TRIGGER IF EXISTS trg_evaluation_profiles_touch ON public.evaluation_profiles;
CREATE TRIGGER trg_evaluation_profiles_touch
BEFORE UPDATE ON public.evaluation_profiles
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.evaluation_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_evaluation_profiles_owner_all ON public.evaluation_profiles;
CREATE POLICY p_evaluation_profiles_owner_all
ON public.evaluation_profiles
FOR ALL
USING (owner_user_id = auth.uid() OR public.is_admin())
WITH CHECK (owner_user_id = auth.uid() OR public.is_admin());

ALTER TABLE public.cohort_evaluation_settings
  ADD COLUMN IF NOT EXISTS evaluation_profile_id UUID REFERENCES public.evaluation_profiles(profile_id) ON DELETE SET NULL;

ALTER TABLE public.evaluation_jobs
  ADD COLUMN IF NOT EXISTS evaluation_profile_id UUID REFERENCES public.evaluation_profiles(profile_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS evaluation_profile_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb;

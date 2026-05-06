-- Entrepreneur-owned evaluation configuration.
-- These tables keep user customization separate from admin defaults and preserve
-- version history so reports remain reproducible after settings change.

CREATE TABLE IF NOT EXISTS public.evaluation_rubric_versions (
  rubric_version_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  team_id UUID REFERENCES public.teams(team_id) ON DELETE CASCADE,
  source_type TEXT NOT NULL DEFAULT 'custom' CHECK (source_type IN ('system', 'clone', 'custom')),
  source_rubric_group_id UUID REFERENCES public.rubric_groups(group_id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  metrics JSONB NOT NULL DEFAULT '[]'::jsonb,
  rejection_reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.evaluation_prompt_versions (
  prompt_version_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  team_id UUID REFERENCES public.teams(team_id) ON DELETE CASCADE,
  source_type TEXT NOT NULL DEFAULT 'custom' CHECK (source_type IN ('system', 'clone', 'custom')),
  name TEXT NOT NULL,
  description TEXT,
  prompt_template TEXT NOT NULL,
  visual_prompt_template TEXT,
  guidance_prompt TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'archived')),
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.custom_judges (
  custom_judge_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  team_id UUID REFERENCES public.teams(team_id) ON DELETE CASCADE,
  source_judge_id VARCHAR(10) REFERENCES public.judges(judge_id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  title TEXT,
  firm TEXT,
  expertise TEXT,
  personality TEXT,
  investment_strategy TEXT,
  years_in_vc INTEGER,
  traits JSONB NOT NULL DEFAULT '{}'::jsonb,
  authoring_mode TEXT NOT NULL DEFAULT 'form' CHECK (authoring_mode IN ('form', 'prompt')),
  prompt_override TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('draft', 'active', 'archived')),
  is_default_pool BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.team_evaluation_preferences (
  preference_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID REFERENCES public.teams(team_id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  default_rubric_version_id UUID REFERENCES public.evaluation_rubric_versions(rubric_version_id) ON DELETE SET NULL,
  default_prompt_version_id UUID REFERENCES public.evaluation_prompt_versions(prompt_version_id) ON DELETE SET NULL,
  advanced_research_default BOOLEAN NOT NULL DEFAULT false,
  reviewer_selection_default TEXT NOT NULL DEFAULT 'random' CHECK (reviewer_selection_default IN ('random', 'manual')),
  default_system_judge_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  default_custom_judge_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  avoid_previous_judges_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_evaluation_rubric_versions_owner
  ON public.evaluation_rubric_versions(owner_user_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_evaluation_prompt_versions_owner
  ON public.evaluation_prompt_versions(owner_user_id, status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_custom_judges_owner
  ON public.custom_judges(owner_user_id, status, updated_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_team_evaluation_preferences_owner_scope
  ON public.team_evaluation_preferences(owner_user_id, COALESCE(team_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE UNIQUE INDEX IF NOT EXISTS idx_evaluation_rubric_versions_one_default
  ON public.evaluation_rubric_versions(owner_user_id, COALESCE(team_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE is_default = true AND status <> 'archived';

CREATE UNIQUE INDEX IF NOT EXISTS idx_evaluation_prompt_versions_one_default
  ON public.evaluation_prompt_versions(owner_user_id, COALESCE(team_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE is_default = true AND status <> 'archived';

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_evaluation_rubric_versions_touch ON public.evaluation_rubric_versions;
CREATE TRIGGER trg_evaluation_rubric_versions_touch
BEFORE UPDATE ON public.evaluation_rubric_versions
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_evaluation_prompt_versions_touch ON public.evaluation_prompt_versions;
CREATE TRIGGER trg_evaluation_prompt_versions_touch
BEFORE UPDATE ON public.evaluation_prompt_versions
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_custom_judges_touch ON public.custom_judges;
CREATE TRIGGER trg_custom_judges_touch
BEFORE UPDATE ON public.custom_judges
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_team_evaluation_preferences_touch ON public.team_evaluation_preferences;
CREATE TRIGGER trg_team_evaluation_preferences_touch
BEFORE UPDATE ON public.team_evaluation_preferences
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

ALTER TABLE public.evaluation_rubric_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluation_prompt_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_judges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_evaluation_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_evaluation_rubric_versions_owner_all ON public.evaluation_rubric_versions;
CREATE POLICY p_evaluation_rubric_versions_owner_all
ON public.evaluation_rubric_versions
FOR ALL
USING (owner_user_id = auth.uid() OR public.is_admin())
WITH CHECK (owner_user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS p_evaluation_prompt_versions_owner_all ON public.evaluation_prompt_versions;
CREATE POLICY p_evaluation_prompt_versions_owner_all
ON public.evaluation_prompt_versions
FOR ALL
USING (owner_user_id = auth.uid() OR public.is_admin())
WITH CHECK (owner_user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS p_custom_judges_owner_all ON public.custom_judges;
CREATE POLICY p_custom_judges_owner_all
ON public.custom_judges
FOR ALL
USING (owner_user_id = auth.uid() OR public.is_admin())
WITH CHECK (owner_user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS p_team_evaluation_preferences_owner_all ON public.team_evaluation_preferences;
CREATE POLICY p_team_evaluation_preferences_owner_all
ON public.team_evaluation_preferences
FOR ALL
USING (owner_user_id = auth.uid() OR public.is_admin())
WITH CHECK (owner_user_id = auth.uid() OR public.is_admin());

ALTER TABLE IF EXISTS public.reviewer_evaluations
  ALTER COLUMN judge_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS custom_judge_id UUID REFERENCES public.custom_judges(custom_judge_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS judge_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb;

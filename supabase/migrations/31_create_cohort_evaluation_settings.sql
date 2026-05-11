-- Migration 31: Create cohort_evaluation_settings table
-- Per-cohort evaluation settings that override system defaults.
-- NULL fields = "inherit from system admin_evaluation_settings".
-- Settings chain: user_settings → cohort_evaluation_settings → admin_evaluation_settings

CREATE TABLE IF NOT EXISTS public.cohort_evaluation_settings (
  settings_id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id                      UUID        NOT NULL UNIQUE REFERENCES public.cohorts(cohort_id) ON DELETE CASCADE,
  evaluation_metrics             JSONB,      -- null = use system default
  evaluation_prompt_template     TEXT,       -- null = use system default
  visual_analysis_prompt_template TEXT,      -- null = use system default
  default_llm_provider           VARCHAR(50),-- null = use system default
  guidance_prompt                TEXT,       -- null = use system default
  active_rubric_group_id         UUID REFERENCES public.rubric_groups(group_id) ON DELETE SET NULL,
  updated_at                     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Auto-update updated_at
DROP TRIGGER IF EXISTS trg_cohort_eval_settings_touch ON public.cohort_evaluation_settings;
CREATE TRIGGER trg_cohort_eval_settings_touch
  BEFORE UPDATE ON public.cohort_evaluation_settings
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ─────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.cohort_evaluation_settings ENABLE ROW LEVEL SECURITY;

-- Super admin: full access
DROP POLICY IF EXISTS p_cohort_eval_settings_super_admin_all ON public.cohort_evaluation_settings;
CREATE POLICY p_cohort_eval_settings_super_admin_all
  ON public.cohort_evaluation_settings FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- Team admin: full access to their own cohort's settings
DROP POLICY IF EXISTS p_cohort_eval_settings_admin_all ON public.cohort_evaluation_settings;
CREATE POLICY p_cohort_eval_settings_admin_all
  ON public.cohort_evaluation_settings FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = cohort_evaluation_settings.cohort_id
        AND admin_user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = cohort_evaluation_settings.cohort_id
        AND admin_user_id = auth.uid()
    )
  );

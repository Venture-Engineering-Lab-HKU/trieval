-- Migration 28: Create cohorts table
-- A cohort is an organisational unit (e.g. "Spring 2026 AI Track") created
-- by a super_admin and led by an admin (program lead / instructor).
-- NOTE: The existing 'teams' table stores startup entities and is unrelated.
-- UI label: "Team" | DB/code name: cohort

CREATE TABLE IF NOT EXISTS public.cohorts (
  cohort_id     UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT        NOT NULL,
  description   TEXT,
  program_type  TEXT        CHECK (program_type IN ('incubator', 'course', 'accelerator', 'competition', 'other')),
  created_by    UUID        NOT NULL REFERENCES public.profiles(user_id) ON DELETE RESTRICT,
  admin_user_id UUID        REFERENCES public.profiles(user_id) ON DELETE SET NULL,
  status        TEXT        NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ─────────────────────────────────────────────────────────────
-- Indexes
-- ─────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_cohorts_admin_user_id ON public.cohorts(admin_user_id);
CREATE INDEX IF NOT EXISTS idx_cohorts_status        ON public.cohorts(status);

-- ─────────────────────────────────────────────────────────────
-- Auto-update updated_at
-- ─────────────────────────────────────────────────────────────
DROP TRIGGER IF EXISTS trg_cohorts_touch ON public.cohorts;
CREATE TRIGGER trg_cohorts_touch
  BEFORE UPDATE ON public.cohorts
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- ─────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.cohorts ENABLE ROW LEVEL SECURITY;

-- Super admin: full access to all cohorts
DROP POLICY IF EXISTS p_cohorts_super_admin_all ON public.cohorts;
CREATE POLICY p_cohorts_super_admin_all
  ON public.cohorts FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- Team admin: can view their own cohort
DROP POLICY IF EXISTS p_cohorts_admin_select ON public.cohorts;
CREATE POLICY p_cohorts_admin_select
  ON public.cohorts FOR SELECT
  USING (admin_user_id = auth.uid());

-- Team admin: can update their own cohort
DROP POLICY IF EXISTS p_cohorts_admin_update ON public.cohorts;
CREATE POLICY p_cohorts_admin_update
  ON public.cohorts FOR UPDATE
  USING (admin_user_id = auth.uid())
  WITH CHECK (admin_user_id = auth.uid());

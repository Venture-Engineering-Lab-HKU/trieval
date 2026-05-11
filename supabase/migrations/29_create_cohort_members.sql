-- Migration 29: Create cohort_members table
-- Tracks which users belong to which cohort and in what capacity.
-- A user can only appear once per cohort (unique constraint).

CREATE TABLE IF NOT EXISTS public.cohort_members (
  cohort_member_id  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id         UUID        NOT NULL REFERENCES public.cohorts(cohort_id) ON DELETE CASCADE,
  user_id           UUID        NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  role              TEXT        NOT NULL CHECK (role IN ('entrepreneur', 'evaluator')),
  joined_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  UNIQUE (cohort_id, user_id)   -- one membership per user per cohort
);

-- ─────────────────────────────────────────────────────────────
-- Indexes for fast lookups
-- ─────────────────────────────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_cohort_members_cohort_id ON public.cohort_members(cohort_id);
CREATE INDEX IF NOT EXISTS idx_cohort_members_user_id   ON public.cohort_members(user_id);

-- ─────────────────────────────────────────────────────────────
-- Row Level Security
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.cohort_members ENABLE ROW LEVEL SECURITY;

-- Super admin: full access to all memberships
DROP POLICY IF EXISTS p_cohort_members_super_admin_all ON public.cohort_members;
CREATE POLICY p_cohort_members_super_admin_all
  ON public.cohort_members FOR ALL
  USING (public.is_super_admin())
  WITH CHECK (public.is_super_admin());

-- Team admin: full access to memberships in their own cohort
DROP POLICY IF EXISTS p_cohort_members_admin_all ON public.cohort_members;
CREATE POLICY p_cohort_members_admin_all
  ON public.cohort_members FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = cohort_members.cohort_id
        AND admin_user_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.cohorts
      WHERE cohort_id = cohort_members.cohort_id
        AND admin_user_id = auth.uid()
    )
  );

-- Members: can read their own membership record
DROP POLICY IF EXISTS p_cohort_members_self_select ON public.cohort_members;
CREATE POLICY p_cohort_members_self_select
  ON public.cohort_members FOR SELECT
  USING (user_id = auth.uid());

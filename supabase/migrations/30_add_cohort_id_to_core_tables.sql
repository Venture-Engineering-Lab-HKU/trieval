-- Migration 30: Add cohort_id to core tables
-- All columns are NULLABLE — existing rows simply have cohort_id = NULL.
-- super_admin can see all rows (including null-cohort rows).
-- admin (program lead) can only see rows where cohort_id = their cohort.

-- ─────────────────────────────────────────────────────────────
-- decks
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.decks
  ADD COLUMN IF NOT EXISTS cohort_id UUID REFERENCES public.cohorts(cohort_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_decks_cohort_id ON public.decks(cohort_id);

-- ─────────────────────────────────────────────────────────────
-- evaluation_jobs
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.evaluation_jobs
  ADD COLUMN IF NOT EXISTS cohort_id UUID REFERENCES public.cohorts(cohort_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_evaluation_jobs_cohort_id ON public.evaluation_jobs(cohort_id);

-- ─────────────────────────────────────────────────────────────
-- comparison_groups
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.comparison_groups
  ADD COLUMN IF NOT EXISTS cohort_id UUID REFERENCES public.cohorts(cohort_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_comparison_groups_cohort_id ON public.comparison_groups(cohort_id);

-- ─────────────────────────────────────────────────────────────
-- assignments
-- ─────────────────────────────────────────────────────────────
ALTER TABLE public.assignments
  ADD COLUMN IF NOT EXISTS cohort_id UUID REFERENCES public.cohorts(cohort_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_assignments_cohort_id ON public.assignments(cohort_id);

-- Purpose: persist Gemini-direct judge x rubric rows as first-class report data.
-- The legacy reviewer_evaluations table remains the judge-level summary.

CREATE TABLE IF NOT EXISTS public.reviewer_rubric_evaluations (
  reviewer_rubric_evaluation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id UUID NOT NULL REFERENCES public.evaluation_reports(report_id) ON DELETE CASCADE,
  reviewer_evaluation_id UUID NOT NULL REFERENCES public.reviewer_evaluations(reviewer_evaluation_id) ON DELETE CASCADE,
  job_id UUID NOT NULL REFERENCES public.evaluation_jobs(job_id) ON DELETE CASCADE,
  judge_id VARCHAR(10) REFERENCES public.judges(judge_id) ON DELETE SET NULL,
  custom_judge_id UUID REFERENCES public.custom_judges(custom_judge_id) ON DELETE SET NULL,
  judge_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  rubric_id TEXT NOT NULL,
  rubric_name TEXT NOT NULL,
  run_mode TEXT NOT NULL DEFAULT 'fast',
  overall_score NUMERIC,
  recommendation TEXT,
  strengths JSONB NOT NULL DEFAULT '[]'::jsonb,
  concerns JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
  judge_specific_take TEXT,
  visual_grounding TEXT,
  criterion_scores JSONB NOT NULL DEFAULT '{}'::jsonb,
  criterion_reasoning JSONB NOT NULL DEFAULT '{}'::jsonb,
  slide_references JSONB NOT NULL DEFAULT '[]'::jsonb,
  repaired_json BOOLEAN NOT NULL DEFAULT false,
  error TEXT,
  raw_response JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_reviewer_rubric_evaluations_run_mode'
  ) THEN
    ALTER TABLE public.reviewer_rubric_evaluations
      ADD CONSTRAINT chk_reviewer_rubric_evaluations_run_mode
      CHECK (run_mode IN ('fast', 'detailed', 'full'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_reviewer_rubric_eval_unique_cell
  ON public.reviewer_rubric_evaluations(reviewer_evaluation_id, rubric_id);

CREATE INDEX IF NOT EXISTS idx_reviewer_rubric_eval_report
  ON public.reviewer_rubric_evaluations(report_id, judge_id, custom_judge_id, rubric_id);

CREATE INDEX IF NOT EXISTS idx_reviewer_rubric_eval_job
  ON public.reviewer_rubric_evaluations(job_id);

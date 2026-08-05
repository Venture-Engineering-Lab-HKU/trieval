-- Add comments and rejection_reasons columns to evaluations table
ALTER TABLE public.evaluations
  ADD COLUMN IF NOT EXISTS comments TEXT,
  ADD COLUMN IF NOT EXISTS rejection_reasons JSONB NOT NULL DEFAULT '[]'::jsonb;

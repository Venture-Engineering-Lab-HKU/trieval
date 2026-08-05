-- Store OCR processing jobs and page-level OCR output for pitch decks.
-- DeepSeek-OCR via Modal is the primary provider, but the schema keeps provider
-- names explicit so future fallback providers can be stored without rewriting
-- evaluation history.

CREATE TABLE IF NOT EXISTS public.deck_parse_jobs (
  job_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  provider VARCHAR(80) NOT NULL DEFAULT 'modal-deepseek-ocr',
  provider_job_id TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  page_count INTEGER,
  combined_markdown TEXT,
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.deck_ocr_pages (
  page_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id UUID NOT NULL REFERENCES public.deck_parse_jobs(job_id) ON DELETE CASCADE,
  deck_id UUID NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL CHECK (page_number >= 1),
  ocr_markdown TEXT NOT NULL DEFAULT '',
  raw_output JSONB NOT NULL DEFAULT '{}'::jsonb,
  confidence NUMERIC,
  image_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (job_id, page_number)
);

CREATE INDEX IF NOT EXISTS idx_deck_parse_jobs_deck_created
  ON public.deck_parse_jobs(deck_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_deck_parse_jobs_status
  ON public.deck_parse_jobs(status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_deck_ocr_pages_deck_page
  ON public.deck_ocr_pages(deck_id, page_number ASC);

CREATE INDEX IF NOT EXISTS idx_deck_ocr_pages_job_page
  ON public.deck_ocr_pages(job_id, page_number ASC);

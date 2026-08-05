-- Add first-class video submission support without disturbing existing PDF flows.

ALTER TABLE public.decks
  ADD COLUMN IF NOT EXISTS content_type VARCHAR(10) NOT NULL DEFAULT 'pdf',
  ADD COLUMN IF NOT EXISTS source_type VARCHAR(20) NOT NULL DEFAULT 'upload';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_decks_content_type'
  ) THEN
    ALTER TABLE public.decks
      ADD CONSTRAINT chk_decks_content_type
      CHECK (content_type IN ('pdf', 'video'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'chk_decks_source_type'
  ) THEN
    ALTER TABLE public.decks
      ADD CONSTRAINT chk_decks_source_type
      CHECK (source_type IN ('upload', 'external_url'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_decks_content_type_created_at
  ON public.decks(content_type, created_at DESC);

CREATE TABLE IF NOT EXISTS public.video_assets (
  video_asset_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID NOT NULL UNIQUE REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  source_type VARCHAR(20) NOT NULL CHECK (source_type IN ('upload', 'external_url')),
  source_url TEXT NOT NULL,
  normalized_source_url TEXT NOT NULL,
  storage_bucket VARCHAR(100),
  storage_path TEXT,
  original_filename TEXT,
  mime_type VARCHAR(255),
  size_bytes BIGINT,
  provider VARCHAR(50),
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_video_assets_provider_created_at
  ON public.video_assets(provider, created_at DESC);

CREATE TABLE IF NOT EXISTS public.video_analyses (
  video_analysis_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID NOT NULL UNIQUE REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  provider VARCHAR(50) NOT NULL DEFAULT 'gemini',
  model_used VARCHAR(100) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'processing', 'completed', 'failed')),
  prompt_used TEXT,
  raw_response JSONB,
  normalized_output JSONB,
  evidence_text TEXT,
  summary TEXT,
  gemini_file_name VARCHAR(255),
  gemini_file_uri TEXT,
  error_message TEXT,
  created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW(),
  completed_at TIMESTAMP WITHOUT TIME ZONE
);

CREATE INDEX IF NOT EXISTS idx_video_analyses_status_updated_at
  ON public.video_analyses(status, updated_at DESC);

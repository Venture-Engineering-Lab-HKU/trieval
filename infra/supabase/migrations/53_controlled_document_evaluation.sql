-- Controlled document representations and immutable evaluation inputs.
-- Provider-native PDF remains readable in historical snapshots, but is not a
-- valid value for new representation-preparation or evaluation jobs.

CREATE TABLE IF NOT EXISTS public.deck_representation_artifacts (
  artifact_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  representation_id TEXT NOT NULL CHECK (representation_id IN (
    'text_linear',
    'page_images',
    'hybrid_text_plus_images',
    'ocr_text_plus_images'
  )),
  representation_version TEXT NOT NULL DEFAULT '1',
  source_sha256 TEXT NOT NULL,
  artifact_sha256 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'completed'
    CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  storage_prefix TEXT,
  manifest_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  extractor_version TEXT,
  renderer_version TEXT,
  ocr_provider TEXT,
  generation_parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
  page_count INTEGER NOT NULL DEFAULT 0 CHECK (page_count >= 0),
  character_count INTEGER NOT NULL DEFAULT 0 CHECK (character_count >= 0),
  truncation_status TEXT NOT NULL DEFAULT 'not_truncated'
    CHECK (truncation_status IN ('not_truncated', 'truncated')),
  error_message TEXT,
  created_by_user_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (deck_id, representation_id, representation_version, source_sha256)
);

CREATE TABLE IF NOT EXISTS public.deck_representation_pages (
  page_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  artifact_id UUID NOT NULL REFERENCES public.deck_representation_artifacts(artifact_id) ON DELETE CASCADE,
  deck_id UUID NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  page_number INTEGER NOT NULL CHECK (page_number >= 1),
  text TEXT NOT NULL DEFAULT '',
  text_sha256 TEXT,
  image_storage_path TEXT,
  image_sha256 TEXT,
  image_width INTEGER,
  image_height INTEGER,
  ocr_raw_output JSONB,
  ocr_raw_storage_path TEXT,
  ocr_markdown TEXT,
  ocr_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (artifact_id, page_number)
);

CREATE TABLE IF NOT EXISTS public.deck_representation_jobs (
  preparation_job_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id UUID NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  requested_by_user_id UUID NOT NULL REFERENCES auth.users(id),
  representation_id TEXT NOT NULL CHECK (representation_id IN (
    'text_linear',
    'page_images',
    'hybrid_text_plus_images',
    'ocr_text_plus_images'
  )),
  representation_version TEXT NOT NULL DEFAULT '1',
  source_sha256 TEXT,
  status TEXT NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'leased', 'running', 'completed', 'failed', 'cancelled')),
  idempotency_key TEXT NOT NULL UNIQUE,
  lease_owner TEXT,
  lease_expires_at TIMESTAMPTZ,
  attempt_count INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 2,
  input_reference JSONB NOT NULL DEFAULT '{}'::jsonb,
  artifact_id UUID REFERENCES public.deck_representation_artifacts(artifact_id) ON DELETE SET NULL,
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  last_heartbeat_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.evaluation_input_bundles (
  input_bundle_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  evaluation_job_id UUID REFERENCES public.evaluation_jobs(job_id) ON DELETE CASCADE,
  deck_id UUID NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  artifact_id UUID NOT NULL REFERENCES public.deck_representation_artifacts(artifact_id),
  representation_id TEXT NOT NULL CHECK (representation_id IN (
    'text_linear',
    'page_images',
    'hybrid_text_plus_images',
    'ocr_text_plus_images'
  )),
  representation_version TEXT NOT NULL,
  source_sha256 TEXT NOT NULL,
  artifact_sha256 TEXT NOT NULL,
  prompt_sha256 TEXT,
  output_schema_sha256 TEXT,
  profile_snapshot_sha256 TEXT,
  provider TEXT,
  model TEXT,
  reasoning_effort TEXT NOT NULL DEFAULT 'medium',
  temperature NUMERIC,
  generation_settings JSONB NOT NULL DEFAULT '{}'::jsonb,
  prompt_storage_path TEXT,
  schema_storage_path TEXT,
  manifest_storage_path TEXT,
  retention_until TIMESTAMPTZ,
  created_by_user_id UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (evaluation_job_id, artifact_id, prompt_sha256, output_schema_sha256)
);

ALTER TABLE public.evaluation_jobs
  ADD COLUMN IF NOT EXISTS document_representation TEXT,
  ADD COLUMN IF NOT EXISTS document_representation_version TEXT,
  ADD COLUMN IF NOT EXISTS input_bundle_id UUID;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'evaluation_jobs_input_bundle_id_fkey'
  ) THEN
    ALTER TABLE public.evaluation_jobs
      ADD CONSTRAINT evaluation_jobs_input_bundle_id_fkey
      FOREIGN KEY (input_bundle_id)
      REFERENCES public.evaluation_input_bundles(input_bundle_id)
      ON DELETE SET NULL;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_deck_representation_artifacts_deck
  ON public.deck_representation_artifacts(deck_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deck_representation_pages_artifact
  ON public.deck_representation_pages(artifact_id, page_number ASC);
CREATE INDEX IF NOT EXISTS idx_deck_representation_jobs_queue
  ON public.deck_representation_jobs(status, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_evaluation_input_bundles_job
  ON public.evaluation_input_bundles(evaluation_job_id, created_at DESC);

DROP TRIGGER IF EXISTS deck_representation_artifacts_updated_at ON public.deck_representation_artifacts;
CREATE TRIGGER deck_representation_artifacts_updated_at
BEFORE UPDATE ON public.deck_representation_artifacts
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS deck_representation_jobs_updated_at ON public.deck_representation_jobs;
CREATE TRIGGER deck_representation_jobs_updated_at
BEFORE UPDATE ON public.deck_representation_jobs
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.claim_deck_representation_job(
  p_worker_name TEXT,
  p_lease_seconds INTEGER DEFAULT 900
)
RETURNS SETOF public.deck_representation_jobs
LANGUAGE sql
SET search_path = public, pg_temp
AS $$
  WITH candidate AS (
    SELECT preparation_job_id
    FROM public.deck_representation_jobs
    WHERE status = 'queued'
      AND attempt_count < max_attempts
    ORDER BY created_at ASC
    FOR UPDATE SKIP LOCKED
    LIMIT 1
  )
  UPDATE public.deck_representation_jobs j
  SET status = 'leased',
      lease_owner = p_worker_name,
      lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 30)),
      attempt_count = j.attempt_count + 1,
      started_at = coalesce(j.started_at, now()),
      last_heartbeat_at = now(),
      updated_at = now()
  FROM candidate
  WHERE j.preparation_job_id = candidate.preparation_job_id
  RETURNING j.*;
$$;

CREATE OR REPLACE FUNCTION public.heartbeat_deck_representation_job(
  p_preparation_job_id UUID,
  p_worker_name TEXT,
  p_lease_seconds INTEGER DEFAULT 900
)
RETURNS BOOLEAN
LANGUAGE sql
SET search_path = public, pg_temp
AS $$
  WITH updated AS (
    UPDATE public.deck_representation_jobs
    SET status = CASE WHEN status = 'leased' THEN 'running' ELSE status END,
        lease_expires_at = now() + make_interval(secs => greatest(p_lease_seconds, 30)),
        last_heartbeat_at = now(),
        updated_at = now()
    WHERE preparation_job_id = p_preparation_job_id
      AND lease_owner = p_worker_name
      AND status IN ('leased', 'running')
    RETURNING preparation_job_id
  )
  SELECT EXISTS (SELECT 1 FROM updated);
$$;

CREATE OR REPLACE FUNCTION public.finalize_deck_representation_job(
  p_preparation_job_id UUID,
  p_worker_name TEXT,
  p_status TEXT,
  p_artifact_id UUID,
  p_error_message TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
SET search_path = public, pg_temp
AS $$
  WITH updated AS (
    UPDATE public.deck_representation_jobs
    SET status = p_status,
        artifact_id = p_artifact_id,
        error_message = left(p_error_message, 2000),
        completed_at = now(),
        lease_expires_at = NULL,
        last_heartbeat_at = now(),
        updated_at = now()
    WHERE preparation_job_id = p_preparation_job_id
      AND lease_owner = p_worker_name
      AND status IN ('leased', 'running')
    RETURNING preparation_job_id
  )
  SELECT EXISTS (SELECT 1 FROM updated);
$$;

REVOKE ALL ON FUNCTION public.claim_deck_representation_job(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.heartbeat_deck_representation_job(UUID, TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_deck_representation_job(UUID, TEXT, TEXT, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_deck_representation_job(TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.heartbeat_deck_representation_job(UUID, TEXT, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_deck_representation_job(UUID, TEXT, TEXT, UUID, TEXT) TO service_role;

ALTER TABLE public.deck_representation_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deck_representation_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deck_representation_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluation_input_bundles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS deck_representation_artifacts_read ON public.deck_representation_artifacts;
CREATE POLICY deck_representation_artifacts_read ON public.deck_representation_artifacts
  FOR SELECT TO authenticated
  USING (public.can_read_deck_ocr(deck_id));

DROP POLICY IF EXISTS deck_representation_pages_read ON public.deck_representation_pages;
CREATE POLICY deck_representation_pages_read ON public.deck_representation_pages
  FOR SELECT TO authenticated
  USING (public.can_read_deck_ocr(deck_id));

DROP POLICY IF EXISTS deck_representation_jobs_owner_read ON public.deck_representation_jobs;
CREATE POLICY deck_representation_jobs_owner_read ON public.deck_representation_jobs
  FOR SELECT TO authenticated
  USING (public.owns_deck(deck_id) OR public.is_admin());

DROP POLICY IF EXISTS evaluation_input_bundles_read ON public.evaluation_input_bundles;
CREATE POLICY evaluation_input_bundles_read ON public.evaluation_input_bundles
  FOR SELECT TO authenticated
  USING (public.can_read_deck_ocr(deck_id));

COMMENT ON TABLE public.deck_representation_artifacts IS 'Immutable controlled text/image/OCR inputs for evaluation; provider-native PDF is excluded from new artifacts.';
COMMENT ON TABLE public.evaluation_input_bundles IS 'Exact representation, prompt, schema, and model metadata used by an evaluation.';

INSERT INTO storage.buckets (id, name, public)
VALUES ('evaluation-inputs', 'evaluation-inputs', false)
ON CONFLICT (id) DO UPDATE SET public = false;

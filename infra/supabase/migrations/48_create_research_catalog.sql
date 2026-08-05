-- Publish the repository research catalog as a read-only, queryable admin surface.
-- Git remains canonical; browser clients receive SELECT-only access through RLS.

CREATE TABLE IF NOT EXISTS public.research_publications (
  publication_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_commit_sha TEXT NOT NULL,
  catalog_sha256 TEXT NOT NULL,
  inventory_sha256 TEXT NOT NULL,
  source_generated_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'running'
    CHECK (status IN ('running', 'complete', 'failed')),
  experiment_count INTEGER NOT NULL DEFAULT 0 CHECK (experiment_count >= 0),
  artifact_count INTEGER NOT NULL DEFAULT 0 CHECK (artifact_count >= 0),
  linked_artifact_count INTEGER NOT NULL DEFAULT 0 CHECK (linked_artifact_count >= 0),
  inferred_run_count INTEGER NOT NULL DEFAULT 0 CHECK (inferred_run_count >= 0),
  uploaded_artifact_count INTEGER NOT NULL DEFAULT 0 CHECK (uploaded_artifact_count >= 0),
  summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_research_publications_created_at
  ON public.research_publications(created_at DESC);

CREATE TABLE IF NOT EXISTS public.research_experiments (
  experiment_id TEXT PRIMARY KEY,
  occurred_on DATE NOT NULL,
  era TEXT NOT NULL,
  study_slug TEXT NOT NULL,
  activity_type TEXT NOT NULL,
  name TEXT NOT NULL,
  question TEXT NOT NULL,
  design TEXT NOT NULL,
  model_summary TEXT NOT NULL,
  sample_summary TEXT NOT NULL,
  planned_units INTEGER NOT NULL CHECK (planned_units >= 0),
  completed_units INTEGER NOT NULL CHECK (completed_units >= 0),
  status TEXT NOT NULL
    CHECK (status IN ('planned', 'complete', 'complete_with_caveats', 'partial', 'blocked', 'invalidated')),
  key_result TEXT NOT NULL,
  limitations TEXT NOT NULL,
  pipeline_repo_path TEXT NOT NULL,
  evidence_repo_path TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  catalog_record JSONB NOT NULL,
  publication_id UUID REFERENCES public.research_publications(publication_id) ON DELETE SET NULL,
  source_commit_sha TEXT NOT NULL,
  catalog_sha256 TEXT NOT NULL,
  is_current BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_research_experiments_current_date
  ON public.research_experiments(is_current, occurred_on DESC, experiment_id);
CREATE INDEX IF NOT EXISTS idx_research_experiments_status
  ON public.research_experiments(status, occurred_on DESC);
CREATE INDEX IF NOT EXISTS idx_research_experiments_study
  ON public.research_experiments(study_slug, occurred_on DESC);
CREATE INDEX IF NOT EXISTS idx_research_experiments_activity_type
  ON public.research_experiments(activity_type);
CREATE INDEX IF NOT EXISTS idx_research_experiments_tags
  ON public.research_experiments USING GIN(tags);
CREATE INDEX IF NOT EXISTS idx_research_experiments_search
  ON public.research_experiments USING GIN(
    to_tsvector(
      'english',
      coalesce(experiment_id, '') || ' ' ||
      coalesce(name, '') || ' ' ||
      coalesce(question, '') || ' ' ||
      coalesce(key_result, '') || ' ' ||
      coalesce(model_summary, '')
    )
  );

DROP TRIGGER IF EXISTS trg_research_experiments_touch ON public.research_experiments;
CREATE TRIGGER trg_research_experiments_touch
BEFORE UPDATE ON public.research_experiments
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.research_experiment_runs (
  run_id TEXT PRIMARY KEY,
  experiment_id TEXT NOT NULL REFERENCES public.research_experiments(experiment_id) ON DELETE CASCADE,
  source_run_key TEXT NOT NULL,
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'complete'
    CHECK (status IN ('planned', 'running', 'complete', 'partial', 'failed', 'invalidated')),
  provider TEXT,
  model TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  planned_units INTEGER CHECK (planned_units IS NULL OR planned_units >= 0),
  completed_units INTEGER CHECK (completed_units IS NULL OR completed_units >= 0),
  failed_units INTEGER CHECK (failed_units IS NULL OR failed_units >= 0),
  parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  usage JSONB NOT NULL DEFAULT '{}'::jsonb,
  cost_usd NUMERIC,
  runtime_ms BIGINT,
  error_summary TEXT,
  source_plan_repo_path TEXT,
  source_summary_repo_path TEXT,
  publication_id UUID REFERENCES public.research_publications(publication_id) ON DELETE SET NULL,
  is_current BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (experiment_id, source_run_key)
);

CREATE INDEX IF NOT EXISTS idx_research_runs_experiment
  ON public.research_experiment_runs(experiment_id, is_current, completed_at DESC NULLS LAST);
CREATE INDEX IF NOT EXISTS idx_research_runs_provider_model
  ON public.research_experiment_runs(provider, model);

DROP TRIGGER IF EXISTS trg_research_experiment_runs_touch ON public.research_experiment_runs;
CREATE TRIGGER trg_research_experiment_runs_touch
BEFORE UPDATE ON public.research_experiment_runs
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.research_artifacts (
  artifact_id TEXT PRIMARY KEY,
  repo_path TEXT NOT NULL UNIQUE,
  collection_slug TEXT NOT NULL,
  classification TEXT NOT NULL,
  filename TEXT NOT NULL,
  extension TEXT,
  mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  preview_kind TEXT NOT NULL DEFAULT 'download'
    CHECK (preview_kind IN ('pdf', 'html', 'json', 'table', 'markdown', 'text', 'image', 'download', 'unavailable')),
  size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0),
  sha256 TEXT NOT NULL,
  storage_bucket TEXT,
  storage_path TEXT,
  is_sensitive BOOLEAN NOT NULL DEFAULT false,
  is_current BOOLEAN NOT NULL DEFAULT true,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  publication_id UUID REFERENCES public.research_publications(publication_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_research_artifacts_sha256 ON public.research_artifacts(sha256);
CREATE INDEX IF NOT EXISTS idx_research_artifacts_collection
  ON public.research_artifacts(collection_slug, classification);
CREATE INDEX IF NOT EXISTS idx_research_artifacts_current_path
  ON public.research_artifacts(is_current, repo_path);

DROP TRIGGER IF EXISTS trg_research_artifacts_touch ON public.research_artifacts;
CREATE TRIGGER trg_research_artifacts_touch
BEFORE UPDATE ON public.research_artifacts
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE IF NOT EXISTS public.research_experiment_artifacts (
  experiment_id TEXT NOT NULL REFERENCES public.research_experiments(experiment_id) ON DELETE CASCADE,
  artifact_id TEXT NOT NULL REFERENCES public.research_artifacts(artifact_id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('pipeline', 'evidence', 'report', 'dataset', 'protocol', 'other')),
  run_id TEXT REFERENCES public.research_experiment_runs(run_id) ON DELETE SET NULL,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_current BOOLEAN NOT NULL DEFAULT true,
  publication_id UUID REFERENCES public.research_publications(publication_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (experiment_id, artifact_id, role)
);

CREATE INDEX IF NOT EXISTS idx_research_experiment_artifacts_lookup
  ON public.research_experiment_artifacts(experiment_id, is_current, display_order, role);

DROP TRIGGER IF EXISTS trg_research_experiment_artifacts_touch ON public.research_experiment_artifacts;
CREATE TRIGGER trg_research_experiment_artifacts_touch
BEFORE UPDATE ON public.research_experiment_artifacts
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- This bucket is intentionally separate from the public pitch-decks bucket.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('research-artifacts', 'research-artifacts', false, 104857600)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit;

ALTER TABLE public.research_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_experiments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_experiment_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.research_experiment_artifacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p_research_publications_super_admin_select ON public.research_publications;
CREATE POLICY p_research_publications_super_admin_select
  ON public.research_publications FOR SELECT
  USING (public.is_super_admin());

DROP POLICY IF EXISTS p_research_experiments_super_admin_select ON public.research_experiments;
CREATE POLICY p_research_experiments_super_admin_select
  ON public.research_experiments FOR SELECT
  USING (public.is_super_admin());

DROP POLICY IF EXISTS p_research_runs_super_admin_select ON public.research_experiment_runs;
CREATE POLICY p_research_runs_super_admin_select
  ON public.research_experiment_runs FOR SELECT
  USING (public.is_super_admin());

DROP POLICY IF EXISTS p_research_artifacts_super_admin_select ON public.research_artifacts;
CREATE POLICY p_research_artifacts_super_admin_select
  ON public.research_artifacts FOR SELECT
  USING (public.is_super_admin());

DROP POLICY IF EXISTS p_research_experiment_artifacts_super_admin_select ON public.research_experiment_artifacts;
CREATE POLICY p_research_experiment_artifacts_super_admin_select
  ON public.research_experiment_artifacts FOR SELECT
  USING (public.is_super_admin());

DROP POLICY IF EXISTS p_research_storage_objects_super_admin_select ON storage.objects;
CREATE POLICY p_research_storage_objects_super_admin_select
  ON storage.objects FOR SELECT
  USING (bucket_id = 'research-artifacts' AND public.is_super_admin());

DROP POLICY IF EXISTS p_research_storage_bucket_super_admin_select ON storage.buckets;
CREATE POLICY p_research_storage_bucket_super_admin_select
  ON storage.buckets FOR SELECT
  USING (id = 'research-artifacts' AND public.is_super_admin());

GRANT SELECT ON public.research_publications TO authenticated;
GRANT SELECT ON public.research_experiments TO authenticated;
GRANT SELECT ON public.research_experiment_runs TO authenticated;
GRANT SELECT ON public.research_artifacts TO authenticated;
GRANT SELECT ON public.research_experiment_artifacts TO authenticated;

GRANT ALL ON public.research_publications TO service_role;
GRANT ALL ON public.research_experiments TO service_role;
GRANT ALL ON public.research_experiment_runs TO service_role;
GRANT ALL ON public.research_artifacts TO service_role;
GRANT ALL ON public.research_experiment_artifacts TO service_role;

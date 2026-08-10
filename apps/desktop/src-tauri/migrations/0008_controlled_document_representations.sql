ALTER TABLE experiments ADD COLUMN document_representation_version TEXT NOT NULL DEFAULT 'legacy';

CREATE TABLE IF NOT EXISTS representation_artifacts (
    artifact_id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL REFERENCES experiment_documents(document_id) ON DELETE CASCADE,
    representation_id TEXT NOT NULL,
    representation_version TEXT NOT NULL,
    source_sha256 TEXT NOT NULL,
    artifact_sha256 TEXT NOT NULL,
    component_hashes_json TEXT NOT NULL,
    page_count INTEGER NOT NULL CHECK (page_count >= 0),
    character_count INTEGER NOT NULL CHECK (character_count >= 0),
    render_settings_json TEXT,
    truncation_status TEXT NOT NULL,
    generation_parameters_json TEXT NOT NULL,
    artifact_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (document_id, representation_id, representation_version, artifact_sha256)
);

ALTER TABLE evaluation_tasks ADD COLUMN representation_id TEXT NOT NULL DEFAULT 'legacy_uncontrolled';
ALTER TABLE evaluation_tasks ADD COLUMN representation_version TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE evaluation_tasks ADD COLUMN representation_hash TEXT;
ALTER TABLE evaluation_tasks ADD COLUMN source_sha256 TEXT;
ALTER TABLE evaluation_tasks ADD COLUMN prompt_version TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE evaluation_tasks ADD COLUMN rubric_version TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE evaluation_tasks ADD COLUMN judge_version TEXT NOT NULL DEFAULT 'legacy';
ALTER TABLE evaluation_tasks ADD COLUMN latency_ms INTEGER;

UPDATE experiments
SET document_representation = 'legacy_uncontrolled',
    document_representation_version = 'legacy'
WHERE document_representation NOT IN (
    'text_linear',
    'page_images',
    'hybrid_text_plus_images',
    'provider_native_pdf'
);

PRAGMA user_version = 8;

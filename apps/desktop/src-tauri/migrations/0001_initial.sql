PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA synchronous = NORMAL;

CREATE TABLE IF NOT EXISTS profiles (
    profile_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    purpose TEXT NOT NULL,
    is_system INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS profile_versions (
    profile_version_id TEXT PRIMARY KEY,
    profile_id TEXT NOT NULL REFERENCES profiles(profile_id) ON DELETE CASCADE,
    version INTEGER NOT NULL CHECK (version > 0),
    dimension_count INTEGER NOT NULL DEFAULT 0,
    judge_count INTEGER NOT NULL DEFAULT 0,
    snapshot_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (profile_id, version)
);

CREATE TABLE IF NOT EXISTS experiments (
    experiment_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    profile_version_id TEXT NOT NULL REFERENCES profile_versions(profile_version_id),
    status TEXT NOT NULL CHECK (status IN ('draft', 'queued', 'running', 'paused', 'completed', 'failed', 'cancelled')),
    execution_engine TEXT,
    evaluation_mode TEXT NOT NULL DEFAULT 'efficient' CHECK (evaluation_mode IN ('efficient', 'detailed')),
    draft_source_type TEXT CHECK (
        draft_source_type IS NULL OR
        draft_source_type IN ('local-files', 'folder', 'url', 'drive')
    ),
    planned_exports_json TEXT NOT NULL DEFAULT '[]',
    is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0, 1)),
    total_tasks INTEGER NOT NULL DEFAULT 0 CHECK (total_tasks >= 0),
    completed_tasks INTEGER NOT NULL DEFAULT 0 CHECK (completed_tasks >= 0),
    failed_tasks INTEGER NOT NULL DEFAULT 0 CHECK (failed_tasks >= 0),
    created_at TEXT NOT NULL,
    started_at TEXT,
    completed_at TEXT,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS experiment_documents (
    document_id TEXT PRIMARY KEY,
    experiment_id TEXT NOT NULL REFERENCES experiments(experiment_id) ON DELETE CASCADE,
    source_type TEXT NOT NULL,
    source_locator TEXT NOT NULL,
    display_name TEXT NOT NULL,
    content_hash TEXT,
    mime_type TEXT NOT NULL DEFAULT 'application/pdf',
    file_size INTEGER,
    page_count INTEGER,
    local_cache_path TEXT,
    validation_status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS evaluation_tasks (
    task_id TEXT PRIMARY KEY,
    experiment_id TEXT NOT NULL REFERENCES experiments(experiment_id) ON DELETE CASCADE,
    document_id TEXT REFERENCES experiment_documents(document_id) ON DELETE CASCADE,
    judge_id TEXT NOT NULL,
    dimension_ids_json TEXT NOT NULL,
    repetition INTEGER NOT NULL DEFAULT 1 CHECK (repetition > 0),
    status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed', 'cancelled')),
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    started_at TEXT,
    completed_at TEXT,
    error_json TEXT
);

CREATE TABLE IF NOT EXISTS evaluation_results (
    result_id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL UNIQUE REFERENCES evaluation_tasks(task_id) ON DELETE CASCADE,
    result_json TEXT NOT NULL,
    validation_status TEXT NOT NULL,
    engine_metadata_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS exports (
    export_id TEXT PRIMARY KEY,
    experiment_id TEXT NOT NULL REFERENCES experiments(experiment_id) ON DELETE CASCADE,
    format TEXT NOT NULL CHECK (format IN ('xlsx', 'csv', 'json', 'pdf')),
    file_path TEXT NOT NULL,
    fields_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS connection_metadata (
    connection_id TEXT PRIMARY KEY,
    provider TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL,
    authentication_category TEXT,
    account_label TEXT,
    last_checked_at TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS idx_experiments_status_updated
    ON experiments(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_documents_experiment
    ON experiment_documents(experiment_id);
CREATE INDEX IF NOT EXISTS idx_tasks_experiment_status
    ON evaluation_tasks(experiment_id, status);

PRAGMA user_version = 1;

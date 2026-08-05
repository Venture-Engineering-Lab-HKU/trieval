CREATE UNIQUE INDEX IF NOT EXISTS idx_documents_experiment_hash
    ON experiment_documents(experiment_id, content_hash)
    WHERE content_hash IS NOT NULL;

PRAGMA user_version = 2;

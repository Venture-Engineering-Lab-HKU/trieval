ALTER TABLE experiments ADD COLUMN protocol_kind TEXT NOT NULL DEFAULT 'standard'
    CHECK (protocol_kind IN ('standard', 'blind-a5-a8'));
ALTER TABLE experiments ADD COLUMN protocol_manifest_json TEXT NOT NULL DEFAULT '{}';

ALTER TABLE experiment_documents ADD COLUMN pair_id TEXT;
ALTER TABLE experiment_documents ADD COLUMN blind_slot TEXT
    CHECK (blind_slot IS NULL OR blind_slot IN ('X', 'Y'));

ALTER TABLE evaluation_tasks ADD COLUMN task_kind TEXT NOT NULL DEFAULT 'rubric'
    CHECK (task_kind IN ('rubric', 'classification'));
ALTER TABLE evaluation_tasks ADD COLUMN phase INTEGER NOT NULL DEFAULT 1
    CHECK (phase IN (1, 2));
ALTER TABLE evaluation_tasks ADD COLUMN pair_id TEXT;
ALTER TABLE evaluation_tasks ADD COLUMN blind_slot TEXT
    CHECK (blind_slot IS NULL OR blind_slot IN ('X', 'Y'));
ALTER TABLE evaluation_tasks ADD COLUMN secondary_document_id TEXT
    REFERENCES experiment_documents(document_id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_tasks_experiment_phase_status
    ON evaluation_tasks(experiment_id, phase, status);
CREATE INDEX IF NOT EXISTS idx_tasks_experiment_pair_kind
    ON evaluation_tasks(experiment_id, pair_id, task_kind);
CREATE INDEX IF NOT EXISTS idx_documents_experiment_pair
    ON experiment_documents(experiment_id, pair_id, blind_slot);

PRAGMA user_version = 7;

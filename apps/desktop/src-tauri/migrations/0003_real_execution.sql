ALTER TABLE experiments ADD COLUMN profile_snapshot_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE experiments ADD COLUMN selected_dimension_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE experiments ADD COLUMN selected_judge_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE experiments ADD COLUMN repetitions INTEGER NOT NULL DEFAULT 1 CHECK (repetitions > 0);
ALTER TABLE experiments ADD COLUMN requested_output_fields_json TEXT NOT NULL DEFAULT '["score"]';
ALTER TABLE experiments ADD COLUMN custom_output_instruction TEXT;
ALTER TABLE experiments ADD COLUMN concurrency INTEGER NOT NULL DEFAULT 1 CHECK (concurrency > 0);
ALTER TABLE experiments ADD COLUMN document_representation TEXT NOT NULL DEFAULT 'extracted-text';
ALTER TABLE experiments ADD COLUMN engine_model TEXT;
ALTER TABLE experiments ADD COLUMN error_message TEXT;

ALTER TABLE evaluation_tasks ADD COLUMN progress_message TEXT;
ALTER TABLE evaluation_tasks ADD COLUMN engine_model TEXT;

DELETE FROM experiments WHERE is_demo = 1;

UPDATE connection_metadata
SET status = 'not-checked',
    account_label = NULL,
    last_checked_at = NULL,
    metadata_json = '{}'
WHERE provider = 'Codex';

PRAGMA user_version = 3;

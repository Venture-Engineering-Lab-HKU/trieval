CREATE TABLE IF NOT EXISTS profile_source_packs (
    source_pack_id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    goal TEXT NOT NULL,
    status TEXT NOT NULL CHECK (
        status IN ('processing', 'draft-ready', 'failed', 'saved')
    ),
    error_message TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS profile_sources (
    source_id TEXT PRIMARY KEY,
    source_pack_id TEXT NOT NULL
        REFERENCES profile_source_packs(source_pack_id) ON DELETE CASCADE,
    source_type TEXT NOT NULL,
    source_locator TEXT NOT NULL,
    display_name TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    file_size INTEGER NOT NULL,
    managed_path TEXT NOT NULL,
    extraction_status TEXT NOT NULL,
    extracted_text TEXT NOT NULL DEFAULT '',
    metadata_json TEXT NOT NULL DEFAULT '{}',
    warning TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS profile_drafts (
    draft_id TEXT PRIMARY KEY,
    source_pack_id TEXT NOT NULL
        REFERENCES profile_source_packs(source_pack_id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('editable', 'saved', 'discarded')),
    draft_json TEXT NOT NULL,
    validation_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

ALTER TABLE profiles ADD COLUMN source_pack_id TEXT
    REFERENCES profile_source_packs(source_pack_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profile_sources_pack
    ON profile_sources(source_pack_id);
CREATE INDEX IF NOT EXISTS idx_profile_drafts_pack
    ON profile_drafts(source_pack_id, updated_at DESC);

PRAGMA user_version = 4;

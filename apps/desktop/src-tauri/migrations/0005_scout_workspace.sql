CREATE TABLE IF NOT EXISTS scout_sessions (
    session_id TEXT PRIMARY KEY,
    profile_id TEXT,
    status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'abandoned')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scout_sessions_profile
ON scout_sessions(profile_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS scout_messages (
    message_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES scout_sessions(session_id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system', 'tool')),
    content TEXT NOT NULL,
    attachments_json TEXT NOT NULL DEFAULT '[]',
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scout_messages_session
ON scout_messages(session_id, created_at);

CREATE TABLE IF NOT EXISTS scout_sources (
    source_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES scout_sessions(session_id) ON DELETE CASCADE,
    message_id TEXT NOT NULL REFERENCES scout_messages(message_id) ON DELETE CASCADE,
    source_type TEXT NOT NULL,
    source_locator TEXT NOT NULL,
    display_name TEXT NOT NULL,
    content_hash TEXT NOT NULL,
    managed_path TEXT NOT NULL,
    extraction_status TEXT NOT NULL,
    summary TEXT NOT NULL,
    extracted_text TEXT NOT NULL,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    risk_tags_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_scout_sources_session
ON scout_sources(session_id, created_at);

CREATE TABLE IF NOT EXISTS scout_tool_calls (
    tool_call_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES scout_sessions(session_id) ON DELETE CASCADE,
    message_id TEXT REFERENCES scout_messages(message_id) ON DELETE SET NULL,
    tool_name TEXT NOT NULL,
    arguments_json TEXT NOT NULL,
    result_status TEXT NOT NULL CHECK (
        result_status IN ('pending', 'running', 'completed', 'failed', 'interrupted')
    ),
    latency_ms INTEGER,
    error_message TEXT,
    created_at TEXT NOT NULL,
    completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_scout_tool_calls_session
ON scout_tool_calls(session_id, created_at);

CREATE TABLE IF NOT EXISTS scout_approvals (
    approval_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES scout_sessions(session_id) ON DELETE CASCADE,
    tool_call_id TEXT NOT NULL REFERENCES scout_tool_calls(tool_call_id) ON DELETE CASCADE,
    status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    proposed_profile_json TEXT NOT NULL,
    created_at TEXT NOT NULL,
    decided_at TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_scout_one_pending_approval
ON scout_approvals(session_id)
WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS scout_artifacts (
    artifact_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES scout_sessions(session_id) ON DELETE CASCADE,
    artifact_type TEXT NOT NULL,
    title TEXT NOT NULL,
    payload_json TEXT NOT NULL,
    validation_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL,
    source_refs_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scout_guardrail_events (
    event_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES scout_sessions(session_id) ON DELETE CASCADE,
    message_id TEXT REFERENCES scout_messages(message_id) ON DELETE SET NULL,
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL,
    details_json TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS scout_trace_events (
    trace_event_id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES scout_sessions(session_id) ON DELETE CASCADE,
    trace_id TEXT NOT NULL,
    parent_span_id TEXT,
    event_name TEXT NOT NULL,
    event_type TEXT NOT NULL,
    status TEXT NOT NULL,
    input_json TEXT NOT NULL DEFAULT '{}',
    output_json TEXT NOT NULL DEFAULT '{}',
    metadata_json TEXT NOT NULL DEFAULT '{}',
    started_at TEXT NOT NULL,
    ended_at TEXT,
    remote_status TEXT NOT NULL DEFAULT 'local'
);

CREATE INDEX IF NOT EXISTS idx_scout_trace_session
ON scout_trace_events(session_id, started_at);

PRAGMA user_version = 5;

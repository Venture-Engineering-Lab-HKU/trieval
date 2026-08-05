UPDATE connection_metadata
SET status = 'not-checked',
    authentication_category = NULL,
    account_label = NULL,
    last_checked_at = NULL,
    metadata_json = '{}'
WHERE provider = 'Claude';

PRAGMA user_version = 6;

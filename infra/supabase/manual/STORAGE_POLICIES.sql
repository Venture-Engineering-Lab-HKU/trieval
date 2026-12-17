-- Historical "anyone can upload/update/delete" setup is retired.
-- Do not disable Storage RLS or install anonymous mutation policies.
-- Apply migrations/52_workspace_security_boundaries.sql in full after 51.
-- It installs caller-owned uploads and cleanup, denies overwrite, and prevents
-- removal of objects still referenced by submissions.
-- Migration 55 makes pitch-decks (and the unused pitch-deck) private: every
-- reader signs a short-lived link. Emergency switch back:
-- manual/55_rollback_private_deck_storage.sql.
SELECT id, public FROM storage.buckets WHERE id IN ('pitch-decks','pitch-deck');

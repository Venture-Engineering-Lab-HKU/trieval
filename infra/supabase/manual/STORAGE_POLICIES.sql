-- Historical "anyone can upload/update/delete" setup is retired.
-- Do not disable Storage RLS or install anonymous mutation policies.
-- Apply migrations/52_workspace_security_boundaries.sql in full after 51.
-- It installs caller-owned uploads and cleanup, denies overwrite, and prevents
-- removal of objects still referenced by submissions.
-- Existing public downloads remain public until the private-media reader cutover.
SELECT id, public FROM storage.buckets WHERE id='pitch-decks';

-- Emergency switch back for migration 55's bucket change only.
-- Makes saved deck links open publicly again (anyone with a link can download).
-- Signed links keep working either way, so the app needs no change to run this.
-- The clean-up columns/functions and advisor fixes from 55 can stay in place.
BEGIN;
UPDATE storage.buckets SET public=true WHERE id IN ('pitch-decks','pitch-deck');
COMMIT;
SELECT id, public FROM storage.buckets WHERE id IN ('pitch-decks','pitch-deck');

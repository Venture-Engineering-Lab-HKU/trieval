-- Rollback of migration 56 (founder submit link). Deletes founders' names and
-- emails; decks and reports they submitted stay.
BEGIN;
DROP FUNCTION IF EXISTS public.competition_save_entry(uuid, uuid, text, text, text, text, text, text, text, integer);
DROP TABLE IF EXISTS public.competition_entries;
ALTER TABLE public.cohorts DROP COLUMN IF EXISTS submit_token, DROP COLUMN IF EXISTS tracks;
COMMIT;

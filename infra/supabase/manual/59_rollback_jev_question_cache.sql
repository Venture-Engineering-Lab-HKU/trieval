-- Rollback of 59_jev_question_cache.sql. Jobs keep their own question sets,
-- so finished reports are unaffected; new template jobs write questions again.
BEGIN;
DROP TABLE IF EXISTS public.jev_question_cache;
COMMIT;

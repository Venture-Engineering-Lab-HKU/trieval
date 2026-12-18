-- Rollback for migration 57 (blind rubric study). Deletes every saved rubric
-- run and imported benchmark score.
BEGIN;
DROP TABLE IF EXISTS public.blind_rubric_runs;
DROP TABLE IF EXISTS public.blind_rubric_decks;
DROP TABLE IF EXISTS public.benchmark_scores;
COMMIT;

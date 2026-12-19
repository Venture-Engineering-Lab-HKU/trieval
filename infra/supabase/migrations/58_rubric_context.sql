-- 58: Programme context per team for the blind rubric study.
--
-- The rubric prompt tells the model what kind of programme each deck was
-- pitched to. Until now that was one fixed line (a Hong Kong university
-- programme in 2026), which is wrong for teams from other programmes, such as
-- the Thai accelerator decks or a Chinese university competition.
-- cohorts.rubric_context holds the team's own line (empty = the default in
-- lib/evaluation-agent/blind-rubric/config.ts), and blind_rubric_runs.context
-- keeps the line each scoring call actually used.
--
-- Nullable additions only; independent of the app code. Apply before
-- deploying the web code that reads these columns.
-- Rollback: infra/supabase/manual/58_rollback_rubric_context.sql.
BEGIN;

ALTER TABLE public.cohorts
  ADD COLUMN IF NOT EXISTS rubric_context text
  CHECK (rubric_context IS NULL OR char_length(rubric_context) BETWEEN 1 AND 400);

ALTER TABLE public.blind_rubric_runs
  ADD COLUMN IF NOT EXISTS context text
  CHECK (context IS NULL OR char_length(context) <= 400);

COMMIT;

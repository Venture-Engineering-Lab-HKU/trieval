-- 57: Blind rubric study and human benchmark scores.
--
-- A team manager can score a team's decks on a fixed research rubric with one
-- AI model, with the venture's names hidden (lib/evaluation-agent/blind-rubric).
-- blind_rubric_decks keeps the exact hidden-name text each deck was scored on;
-- blind_rubric_runs keeps every scoring call (criterion order, run number,
-- scores, reasons, raw reply). benchmark_scores holds human scores imported for
-- the same decks (for example a programme judge's sheet), so the team's Rubric
-- tab can compare the two.
--
-- Only the server (service role) reads or writes these tables; the web app
-- checks team access first. Independent of 55 and 56. Apply before deploying
-- the web code that reads these tables.
-- Rollback: infra/supabase/manual/57_rollback_blind_rubric_study.sql.
BEGIN;

CREATE TABLE IF NOT EXISTS public.blind_rubric_decks (
  deck_id          uuid        NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  rubric_version   text        NOT NULL CHECK (char_length(rubric_version) BETWEEN 1 AND 80),
  cohort_id        uuid        REFERENCES public.cohorts(cohort_id) ON DELETE CASCADE,
  hidden_text      text        NOT NULL,
  hidden_counts    jsonb       NOT NULL DEFAULT '{}'::jsonb,
  leftover_names   text[]      NOT NULL DEFAULT '{}',
  pages_from_images integer[]  NOT NULL DEFAULT '{}',
  usage            jsonb,
  created_at       timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deck_id, rubric_version)
);

CREATE TABLE IF NOT EXISTS public.blind_rubric_runs (
  run_id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id         uuid        NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  cohort_id       uuid        REFERENCES public.cohorts(cohort_id) ON DELETE CASCADE,
  rubric_version  text        NOT NULL CHECK (char_length(rubric_version) BETWEEN 1 AND 80),
  order_key       text        NOT NULL CHECK (char_length(order_key) BETWEEN 1 AND 20),
  run_number      integer     NOT NULL CHECK (run_number BETWEEN 1 AND 100),
  status          text        NOT NULL CHECK (status IN ('ok', 'repaired', 'failed')),
  model           text,
  temperature     numeric,
  scores          jsonb,
  reasons         jsonb,
  raw_reply       text,
  error           text,
  usage           jsonb,
  created_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (deck_id, rubric_version, order_key, run_number)
);

CREATE INDEX IF NOT EXISTS blind_rubric_runs_cohort_idx ON public.blind_rubric_runs (cohort_id, rubric_version);

CREATE TABLE IF NOT EXISTS public.benchmark_scores (
  benchmark_id    uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  deck_id         uuid        NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  cohort_id       uuid        REFERENCES public.cohorts(cohort_id) ON DELETE CASCADE,
  source          text        NOT NULL CHECK (char_length(source) BETWEEN 1 AND 120),
  scale           text        CHECK (scale IS NULL OR char_length(scale) <= 120),
  scores          jsonb       NOT NULL DEFAULT '{}'::jsonb,
  recommended     boolean,
  comment         text        CHECK (comment IS NULL OR char_length(comment) <= 4000),
  imported_by     uuid,
  imported_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (deck_id, source)
);

CREATE INDEX IF NOT EXISTS benchmark_scores_cohort_idx ON public.benchmark_scores (cohort_id);

ALTER TABLE public.blind_rubric_decks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blind_rubric_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.benchmark_scores ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.blind_rubric_decks FROM anon, authenticated;
REVOKE ALL ON public.blind_rubric_runs FROM anon, authenticated;
REVOKE ALL ON public.benchmark_scores FROM anon, authenticated;
GRANT ALL ON public.blind_rubric_decks TO service_role;
GRANT ALL ON public.blind_rubric_runs TO service_role;
GRANT ALL ON public.benchmark_scores TO service_role;

COMMIT;

-- 59: Questions DeepSeek wrote for templates, cached by content.
--
-- A template other than the default Pitch Deck one is scored on Jev questions
-- that DeepSeek writes once from the template's criteria and each judge
-- (apps/web/src/lib/evaluation-agent/question-panel/template-bank.ts). The
-- key is a hash of everything the questions depend on (prompt version,
-- purpose, criteria, judge), so an unchanged template never asks again, and
-- every deck of a batch scores on the same questions. Each job also keeps the
-- whole question set it used in evaluation_profile_snapshot.question_set.
--
-- Only the server (service role) reads and writes it: RLS is on with no
-- policies. A new table; independent of the app code. Apply before deploying
-- the web code that uses it (without it, questions are written per job).
-- Rollback: infra/supabase/manual/59_rollback_jev_question_cache.sql.
BEGIN;

CREATE TABLE IF NOT EXISTS public.jev_question_cache (
  cache_key text PRIMARY KEY CHECK (char_length(cache_key) BETWEEN 8 AND 200),
  kind text NOT NULL CHECK (kind IN ('criteria', 'judge')),
  payload jsonb NOT NULL,
  model text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.jev_question_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.jev_question_cache FROM anon, authenticated;

COMMIT;

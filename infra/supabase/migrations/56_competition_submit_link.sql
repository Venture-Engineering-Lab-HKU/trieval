-- 56: Founder submit link for a team run as a competition.
--
-- A team manager turns on a public submit link (cohorts.submit_token). Founders
-- open it without an account, upload one PDF and get a private link to replace
-- it until the deadline (cohorts.submission_closes_at); the latest deck counts.
-- Each startup that entered through the link has one competition_entries row:
-- the founder's name and email and the hash of their private replace link.
--
-- Only the server (service role) reads or writes entries; the web app checks
-- team access first. Independent of 55 (private decks). Apply before deploying
-- the web code that reads these columns.
-- Rollback: infra/supabase/manual/56_rollback_competition_submit_link.sql.
BEGIN;

ALTER TABLE public.cohorts
  ADD COLUMN IF NOT EXISTS submit_token text UNIQUE
    CHECK (submit_token IS NULL OR submit_token ~ '^[A-Za-z0-9_-]{20,64}$'),
  ADD COLUMN IF NOT EXISTS tracks text[] NOT NULL DEFAULT '{}';

COMMENT ON COLUMN public.cohorts.submit_token IS 'Public founder submit link (/submit/<token>); null when the link is off.';
COMMENT ON COLUMN public.cohorts.tracks IS 'Tracks a founder can pick on the submit page; empty for none.';

CREATE TABLE IF NOT EXISTS public.competition_entries (
  entry_id        uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  cohort_id       uuid        NOT NULL REFERENCES public.cohorts(cohort_id) ON DELETE CASCADE,
  team_id         uuid        NOT NULL UNIQUE REFERENCES public.teams(team_id) ON DELETE CASCADE,
  founder_name    text        NOT NULL CHECK (char_length(founder_name) BETWEEN 1 AND 120),
  founder_email   text        NOT NULL CHECK (char_length(founder_email) BETWEEN 3 AND 254),
  edit_token_hash text        NOT NULL UNIQUE,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS competition_entries_cohort_idx ON public.competition_entries (cohort_id);

DROP TRIGGER IF EXISTS trg_competition_entries_touch ON public.competition_entries;
CREATE TRIGGER trg_competition_entries_touch
  BEFORE UPDATE ON public.competition_entries
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- Server only: RLS on with no policies, and no table rights for API roles.
ALTER TABLE public.competition_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.competition_entries FROM anon, authenticated;

COMMIT;

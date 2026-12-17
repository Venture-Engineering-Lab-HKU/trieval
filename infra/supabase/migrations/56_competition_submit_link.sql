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

-- Saves one founder submission atomically: a new startup with its entry, or
-- (with the hash of the founder's replace token) the next version of their
-- own startup, plus the deck in the team. The server checks the link, the
-- deadline and the uploaded file first, then queues scoring for the deck.
CREATE OR REPLACE FUNCTION public.competition_save_entry(
  p_cohort_id uuid,
  p_owner_id uuid,
  p_edit_token_hash text,
  p_new_token_hash text,
  p_startup_name text,
  p_track text,
  p_founder_name text,
  p_founder_email text,
  p_file_url text,
  p_max_entries integer
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_entry uuid;
  v_team uuid;
  v_count integer;
  v_order integer;
  v_deck uuid;
BEGIN
  IF p_edit_token_hash IS NOT NULL THEN
    SELECT entry_id, team_id INTO v_entry, v_team
    FROM public.competition_entries
    WHERE cohort_id = p_cohort_id AND edit_token_hash = p_edit_token_hash
    FOR UPDATE;
    IF v_team IS NULL THEN RETURN jsonb_build_object('error', 'invalid-entry'); END IF;
    UPDATE public.teams SET team_name = p_startup_name, track = p_track WHERE team_id = v_team;
    UPDATE public.competition_entries
    SET founder_name = p_founder_name, founder_email = COALESCE(NULLIF(p_founder_email, ''), founder_email)
    WHERE entry_id = v_entry;
  ELSE
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('competition-entries:' || p_cohort_id::text, 0));
    SELECT count(*) INTO v_count FROM public.competition_entries WHERE cohort_id = p_cohort_id;
    IF v_count >= p_max_entries THEN RETURN jsonb_build_object('error', 'full'); END IF;
    INSERT INTO public.teams(team_name, track, owner_user_id, created_by_user_id)
    VALUES (p_startup_name, p_track, p_owner_id, p_owner_id)
    RETURNING team_id INTO v_team;
    INSERT INTO public.competition_entries(cohort_id, team_id, founder_name, founder_email, edit_token_hash)
    VALUES (p_cohort_id, v_team, p_founder_name, p_founder_email, p_new_token_hash);
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('workspace-material-team:' || v_team::text, 0));
  SELECT COALESCE(max(branch_order), 0) + 1 INTO v_order FROM public.decks WHERE team_id = v_team;
  INSERT INTO public.decks(team_id, version, file_url, status, submitted_by_user_id, requested_evaluation_mode,
    requested_at, branch_name, branch_order, content_type, source_type, cohort_id)
  VALUES (v_team, CASE WHEN v_order = 1 THEN 'before' ELSE 'after' END, p_file_url, 'uploaded', p_owner_id, 'ai',
    now(), CASE WHEN v_order = 1 THEN 'Initial pitch' ELSE 'Version ' || v_order END, v_order, 'pdf', 'upload', p_cohort_id)
  RETURNING deck_id INTO v_deck;

  RETURN jsonb_build_object('team_id', v_team, 'deck_id', v_deck, 'version', v_order);
END;
$$;

REVOKE ALL ON FUNCTION public.competition_save_entry(uuid, uuid, text, text, text, text, text, text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.competition_save_entry(uuid, uuid, text, text, text, text, text, text, text, integer) TO service_role;

COMMIT;

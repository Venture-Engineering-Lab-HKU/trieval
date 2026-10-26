-- Prepare after 51/52; apply separately from source delivery. No agent/worker changes.
BEGIN;
DO $$ BEGIN
  IF to_regprocedure('public.workspace_security_deck(uuid,boolean)') IS NULL THEN
    RAISE EXCEPTION 'Apply migration 52 before migration 53' USING ERRCODE='42704';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.submission_growth_sections (
  deck_id uuid NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  section text NOT NULL CHECK (section IN ('actions','competitors','opportunities')),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object' AND octet_length(data::text)<=180000),
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (deck_id,section)
);
CREATE TABLE IF NOT EXISTS public.submission_competitor_searches (
  request_id uuid PRIMARY KEY,
  deck_id uuid NOT NULL REFERENCES public.decks(deck_id) ON DELETE CASCADE,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  context jsonb NOT NULL CHECK (jsonb_typeof(context)='object' AND octet_length(context::text)<=16000),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('running','completed','failed')),
  result jsonb CHECK (result IS NULL OR (jsonb_typeof(result)='object' AND octet_length(result::text)<=100000)),
  error text CHECK (length(error)<=500),
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CHECK ((status='running' AND finished_at IS NULL AND result IS NULL) OR
    (status='completed' AND finished_at IS NOT NULL AND result IS NOT NULL) OR
    (status='failed' AND finished_at IS NOT NULL AND result IS NULL))
);
CREATE INDEX IF NOT EXISTS submission_competitor_searches_deck_time ON public.submission_competitor_searches(deck_id,started_at DESC);
CREATE INDEX IF NOT EXISTS submission_competitor_searches_actor_time ON public.submission_competitor_searches(actor_id,started_at DESC);
ALTER TABLE public.submission_growth_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submission_competitor_searches ENABLE ROW LEVEL SECURITY;
-- Growth notes belong to submitters and existing scoped managers, not assigned reviewers.
DROP POLICY IF EXISTS growth_read ON public.submission_growth_sections;
CREATE POLICY growth_read ON public.submission_growth_sections FOR SELECT TO authenticated USING (public.workspace_security_deck(deck_id,true));
DROP POLICY IF EXISTS growth_read ON public.submission_competitor_searches;
CREATE POLICY growth_read ON public.submission_competitor_searches FOR SELECT TO authenticated USING (public.workspace_security_deck(deck_id,true));
REVOKE ALL ON public.submission_growth_sections,public.submission_competitor_searches FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.submission_growth_sections,public.submission_competitor_searches TO authenticated;

CREATE OR REPLACE FUNCTION public.save_submission_growth_section(p_deck uuid,p_section text,p_revision integer,p_data jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_row public.submission_growth_sections;
BEGIN
  IF NOT public.workspace_security_deck(p_deck,true) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  IF p_section IS NULL OR p_section NOT IN ('actions','competitors','opportunities') OR p_revision IS NULL OR p_revision<0
    OR p_data IS NULL OR jsonb_typeof(p_data)<>'object' OR octet_length(p_data::text)>180000 THEN
    RAISE EXCEPTION 'Invalid growth document' USING ERRCODE='22023';
  END IF;
  -- Lock the canonical parent, including first inserts, so concurrent clients cannot lose changes.
  PERFORM 1 FROM public.decks WHERE deck_id=p_deck FOR UPDATE;
  SELECT * INTO v_row FROM public.submission_growth_sections WHERE deck_id=p_deck AND section=p_section;
  IF COALESCE(v_row.revision,0)<>p_revision THEN RAISE EXCEPTION 'Growth document changed; reload before retrying' USING ERRCODE='23505'; END IF;
  INSERT INTO public.submission_growth_sections(deck_id,section,data,revision,updated_by)
    VALUES(p_deck,p_section,p_data,p_revision+1,auth.uid())
    ON CONFLICT(deck_id,section) DO UPDATE SET data=EXCLUDED.data,revision=EXCLUDED.revision,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp()
    RETURNING * INTO v_row;
  RETURN to_jsonb(v_row)||jsonb_build_object('write_committed',true);
END $$;

CREATE OR REPLACE FUNCTION public.start_submission_competitor_search(p_deck uuid,p_request uuid,p_context jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_row public.submission_competitor_searches;
BEGIN
  IF NOT public.workspace_security_deck(p_deck,true) THEN RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501'; END IF;
  IF p_request IS NULL OR p_context IS NULL OR jsonb_typeof(p_context)<>'object' OR octet_length(p_context::text)>16000 THEN
    RAISE EXCEPTION 'Invalid research request' USING ERRCODE='22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text,53));
  PERFORM 1 FROM public.decks WHERE deck_id=p_deck FOR UPDATE;
  SELECT * INTO v_row FROM public.submission_competitor_searches WHERE request_id=p_request;
  IF FOUND THEN
    IF v_row.deck_id<>p_deck OR v_row.actor_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Request identity conflict' USING ERRCODE='23505'; END IF;
    RETURN jsonb_build_object('claimed',false,'search',to_jsonb(v_row));
  END IF;
  IF EXISTS(SELECT 1 FROM public.submission_competitor_searches WHERE deck_id=p_deck AND started_at>clock_timestamp()-interval '5 minutes') THEN
    RAISE EXCEPTION 'Wait five minutes between research runs for this version' USING ERRCODE='P0001';
  END IF;
  IF (SELECT count(*) FROM public.submission_competitor_searches WHERE actor_id=auth.uid() AND started_at>clock_timestamp()-interval '24 hours')>=10 THEN
    RAISE EXCEPTION 'Daily research limit reached; try tomorrow' USING ERRCODE='P0001';
  END IF;
  UPDATE public.submission_competitor_searches SET status='failed',finished_at=clock_timestamp(),error='Research timed out. Saved comparisons were retained.'
    WHERE deck_id=p_deck AND status='running' AND started_at<=clock_timestamp()-interval '3 minutes';
  INSERT INTO public.submission_competitor_searches(request_id,deck_id,actor_id,context)
    VALUES(p_request,p_deck,auth.uid(),p_context) RETURNING * INTO v_row;
  RETURN jsonb_build_object('claimed',true,'search',to_jsonb(v_row));
END $$;

CREATE OR REPLACE FUNCTION public.finish_submission_competitor_search(p_request uuid,p_result jsonb,p_error text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE v_row public.submission_competitor_searches;
BEGIN
  SELECT * INTO v_row FROM public.submission_competitor_searches WHERE request_id=p_request FOR UPDATE;
  IF NOT FOUND OR v_row.actor_id IS DISTINCT FROM auth.uid() OR NOT public.workspace_security_deck(v_row.deck_id,true) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE='42501';
  END IF;
  IF v_row.status<>'running' THEN RETURN to_jsonb(v_row); END IF;
  IF v_row.started_at<=clock_timestamp()-interval '3 minutes' THEN
    p_result:=NULL; p_error:='Research timed out. Saved comparisons were retained.';
  END IF;
  IF (p_result IS NULL)=(p_error IS NULL) OR (p_result IS NOT NULL AND (jsonb_typeof(p_result)<>'object' OR octet_length(p_result::text)>100000))
    OR length(p_error)>500 THEN RAISE EXCEPTION 'Invalid research result' USING ERRCODE='22023'; END IF;
  UPDATE public.submission_competitor_searches SET status=CASE WHEN p_result IS NULL THEN 'failed' ELSE 'completed' END,
    result=p_result,error=p_error,finished_at=clock_timestamp() WHERE request_id=p_request RETURNING * INTO v_row;
  RETURN to_jsonb(v_row)||jsonb_build_object('write_committed',true);
END $$;
REVOKE ALL ON FUNCTION public.save_submission_growth_section(uuid,text,integer,jsonb),public.start_submission_competitor_search(uuid,uuid,jsonb),
  public.finish_submission_competitor_search(uuid,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_submission_growth_section(uuid,text,integer,jsonb),public.start_submission_competitor_search(uuid,uuid,jsonb),
  public.finish_submission_competitor_search(uuid,jsonb,text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;

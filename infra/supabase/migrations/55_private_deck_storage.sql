-- 55: Private deck storage, deck clean-up after a competition, advisor fixes.
--
-- Release order: deploy the signed-link application code first (it also works
-- while the buckets are still public), then apply this migration. It runs as
-- one transaction. To make the buckets public again in an emergency, run
-- manual/55_rollback_private_deck_storage.sql; nothing else here needs undoing.
BEGIN;
DO $$ BEGIN
  IF to_regprocedure('public.workspace_security_storage_read(text)') IS NULL THEN
    RAISE EXCEPTION 'Apply migration 52 before migration 55' USING ERRCODE='42704';
  END IF;
END $$;

-- 1. Deck files are private. Every reader signs a short-lived link. Saved
-- decks.file_url values keep the canonical /object/public/ address as the
-- object's identifier, which migration 52's Storage helpers already match.
UPDATE storage.buckets SET public=false WHERE id IN ('pitch-decks','pitch-deck');

-- The pre-52 open policies are contained by 52's restrictive boundaries. Drop
-- them so no access depends on that containment.
DROP POLICY IF EXISTS "Anyone can view files" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload files" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can update files" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can delete files" ON storage.objects;

-- 2. Delete decks after a competition. An organiser sets decks_delete_after on
-- the competition (cohort). On or after that time the clean-up job removes the
-- deck, video and audio files and the full-text copies of each deck. Scores,
-- reports and rankings stay. Nothing is deleted while the column is NULL.
ALTER TABLE public.cohorts ADD COLUMN IF NOT EXISTS decks_delete_after timestamptz;
COMMENT ON COLUMN public.cohorts.decks_delete_after IS
  'When set, this competition''s deck files and deck text are deleted on or after this time. Scores and reports stay.';
ALTER TABLE public.decks ADD COLUMN IF NOT EXISTS material_deleted_at timestamptz;
COMMENT ON COLUMN public.decks.material_deleted_at IS
  'When the competition clean-up deleted this deck''s files and text.';
CREATE INDEX IF NOT EXISTS cohorts_decks_delete_after_idx
  ON public.cohorts(decks_delete_after) WHERE decks_delete_after IS NOT NULL;

-- Objects a batch of due decks may delete. A deck with nothing to delete (a
-- YouTube link, or a file another live deck still uses) returns one row with
-- NULL bucket and name so it is still marked. Object names follow migration
-- 52's convention: the raw path after the bucket in file_url.
CREATE OR REPLACE FUNCTION public.due_competition_material(p_limit integer DEFAULT 200)
RETURNS TABLE(deck_id uuid, bucket_id text, object_name text)
LANGUAGE sql STABLE SET search_path='' AS $$
  WITH due AS (
    SELECT d.deck_id
    FROM public.decks d
    JOIN public.cohorts c ON c.cohort_id=d.cohort_id
    WHERE c.decks_delete_after<=now() AND d.material_deleted_at IS NULL
    ORDER BY c.decks_delete_after, d.deck_id
    LIMIT greatest(1, least(coalesce(p_limit,200),1000))
  ), refs AS (
    SELECT d.deck_id, m[1] AS bucket_id, m[2] AS object_name
    FROM public.decks d
    CROSS JOIN LATERAL regexp_match(d.file_url,
      '^https?://[^/]+/storage/v1/object/(?:public|sign|authenticated)/(pitch-decks?)/([^?#]+)') AS m
    WHERE m IS NOT NULL
    UNION ALL
    SELECT v.deck_id, v.storage_bucket::text, v.storage_path FROM public.video_assets v
    WHERE v.storage_bucket IN ('pitch-decks','pitch-deck') AND v.storage_path IS NOT NULL
    UNION ALL
    SELECT v.deck_id, v.audio_storage_bucket::text, v.audio_storage_path FROM public.video_assets v
    WHERE v.audio_storage_bucket IN ('pitch-decks','pitch-deck') AND v.audio_storage_path IS NOT NULL
  ), kept AS (
    -- Still used by a deck whose competition is not being cleaned up.
    SELECT DISTINCT r.bucket_id, r.object_name
    FROM refs r JOIN public.decks d ON d.deck_id=r.deck_id
    WHERE d.material_deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM public.cohorts c
        WHERE c.cohort_id=d.cohort_id AND c.decks_delete_after<=now())
  )
  SELECT DISTINCT due.deck_id, r.bucket_id, r.object_name
  FROM due
  LEFT JOIN refs r ON r.deck_id=due.deck_id
    AND NOT EXISTS (SELECT 1 FROM kept k WHERE k.bucket_id=r.bucket_id AND k.object_name=r.object_name);
$$;

-- Called after the files are gone: clear the deck's full-text copies and mark
-- it. Only decks whose competition is past its delete date are touched.
CREATE OR REPLACE FUNCTION public.finish_competition_material_deletion(p_deck_ids uuid[])
RETURNS integer LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_ids uuid[];
BEGIN
  WITH marked AS (
    UPDATE public.decks d SET material_deleted_at=now(), extracted_text=NULL
    WHERE d.deck_id=ANY(coalesce(p_deck_ids,'{}'::uuid[])) AND d.material_deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM public.cohorts c WHERE c.cohort_id=d.cohort_id AND c.decks_delete_after<=now())
    RETURNING d.deck_id
  ) SELECT coalesce(array_agg(marked.deck_id),'{}'::uuid[]) INTO v_ids FROM marked;
  IF cardinality(v_ids)=0 THEN RETURN 0; END IF;
  IF to_regclass('public.deck_ocr_pages') IS NOT NULL THEN
    DELETE FROM public.deck_ocr_pages WHERE deck_id=ANY(v_ids);
  END IF;
  IF to_regclass('public.deck_parse_jobs') IS NOT NULL THEN
    UPDATE public.deck_parse_jobs SET combined_markdown=NULL WHERE deck_id=ANY(v_ids);
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public'
      AND table_name='video_analyses' AND column_name='transcript_text') THEN
    UPDATE public.video_analyses SET transcript_text=NULL, evidence_text=NULL WHERE deck_id=ANY(v_ids);
  END IF;
  RETURN cardinality(v_ids);
END $$;

REVOKE ALL ON FUNCTION public.due_competition_material(integer),
  public.finish_competition_material_deletion(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.due_competition_material(integer),
  public.finish_competition_material_deletion(uuid[]) TO service_role;

-- 3. Supabase security advisor.
-- function_search_path_mutable: both trigger helpers only call now().
DO $$ BEGIN
  IF to_regprocedure('public.tg_set_timestamp_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.tg_set_timestamp_updated_at() SET search_path='';
  END IF;
  IF to_regprocedure('public.touch_updated_at()') IS NOT NULL THEN
    ALTER FUNCTION public.touch_updated_at() SET search_path='';
  END IF;
END $$;

-- anon_security_definer_function_executable: signed-out callers need none of
-- the definer helpers; every table they guard requires sign-in. Signed-in and
-- server roles keep an explicit grant first, so dropping PUBLIC cannot remove
-- their access. Trigger functions run without EXECUTE, so the sign-up trigger
-- loses its signed-in grant as well.
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig, p.prorettype='pg_catalog.trigger'::regtype AS is_trigger,
      has_function_privilege('authenticated',p.oid,'EXECUTE') AS signed_in,
      has_function_privilege('service_role',p.oid,'EXECUTE') AS server
    FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.prosecdef AND has_function_privilege('anon',p.oid,'EXECUTE')
  LOOP
    IF f.signed_in AND NOT f.is_trigger THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',f.sig); END IF;
    IF f.server THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f.sig); END IF;
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon',f.sig);
    IF f.is_trigger THEN EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated',f.sig); END IF;
  END LOOP;
END $$;

-- rls_enabled_no_policy: usage_period_counters is server-only. State it.
DO $$ BEGIN
  IF to_regclass('public.usage_period_counters') IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname='public' AND tablename='usage_period_counters') THEN
    CREATE POLICY usage_period_counters_server_only ON public.usage_period_counters
      AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
  END IF;
END $$;

-- rls_disabled_in_public: evaluation_orchestration_jobs is left over from an
-- August 2026 experiment (no repo code reads it) and has RLS turned off. Keep
-- it server-only: RLS on, no browser-role grants, an explicit deny policy.
DO $$ BEGIN
  IF to_regclass('public.evaluation_orchestration_jobs') IS NOT NULL THEN
    ALTER TABLE public.evaluation_orchestration_jobs ENABLE ROW LEVEL SECURITY;
    REVOKE ALL ON TABLE public.evaluation_orchestration_jobs FROM PUBLIC, anon, authenticated;
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_policies WHERE schemaname='public'
        AND tablename='evaluation_orchestration_jobs') THEN
      CREATE POLICY evaluation_orchestration_jobs_server_only ON public.evaluation_orchestration_jobs
        AS RESTRICTIVE FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
    END IF;
  END IF;
END $$;

-- Left as intended: authenticated_security_definer_function_executable. Those
-- functions are the row-level-security checks themselves (RLS runs them as the
-- signed-in caller) and caller-checked workspace RPCs. Clearing the notice
-- means moving them out of the API schema, a separate change.
NOTIFY pgrst,'reload schema';
COMMIT;

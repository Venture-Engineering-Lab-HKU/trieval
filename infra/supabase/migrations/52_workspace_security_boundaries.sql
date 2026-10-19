-- Run the entire transaction after migration 51. No data is deleted/backfilled.
-- This is access-control hardening, not an agent/checkpointer implementation.
-- Public media URLs are NOT made private here: current readers require them.
BEGIN;

DO $$
DECLARE v_missing text[] := ARRAY[]::text[]; v_item record;
BEGIN
  IF to_regprocedure('public.workspace_account_is_active()') IS NULL
    OR to_regprocedure('public.workspace_can_manage_cohort(uuid)') IS NULL
    OR to_regprocedure('public.workspace_can_read_deck(uuid)') IS NULL THEN
    RAISE EXCEPTION 'Apply migration 51 before migration 52' USING ERRCODE='42704';
  END IF;
  FOR v_item IN SELECT unnest(ARRAY['profiles','decks','assignments']) AS table_name LOOP
    IF NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relname=v_item.table_name AND c.relrowsecurity) THEN
      RAISE EXCEPTION 'Migration 51 core RLS is required' USING ERRCODE='42501',DETAIL=v_item.table_name;
    END IF;
  END LOOP;
  FOR v_item IN SELECT * FROM (VALUES
    ('comparison_groups','cohort_id'),('comparison_group_judges','group_id'),
    ('evaluation_jobs','deck_id'),('evaluation_jobs','team_id'),('evaluation_jobs','cohort_id'),('evaluation_jobs','created_by_user_id'),
    ('evaluation_reports','job_id'),('evaluation_reports','deck_id'),('evaluation_reports','team_id'),
    ('reviewer_evaluations','report_id'),('reviewer_evaluations','job_id'),
    ('evaluations','assignment_id'),('evaluations','evaluation_source'),('evaluations','evaluator_user_id')
  ) AS r(table_name,column_name) LOOP
    IF NOT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public'
      AND table_name=v_item.table_name AND column_name=v_item.column_name) THEN
      v_missing := array_append(v_missing, 'public.'||v_item.table_name||'.'||v_item.column_name);
    END IF;
  END LOOP;
  IF cardinality(v_missing)>0 THEN
    RAISE EXCEPTION 'Migration 52 schema prerequisites are missing' USING ERRCODE='42703', DETAIL=array_to_string(v_missing,', ');
  END IF;
END;
$$;

-- Definer permission checks avoid deck/assignment/report policy recursion.
-- Each helper returns only a caller-scoped boolean, never arbitrary row data.
CREATE OR REPLACE FUNCTION public.workspace_security_deck(p_deck uuid,p_write boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT public.workspace_account_is_active() AND EXISTS(SELECT 1 FROM public.decks d WHERE d.deck_id=p_deck
    AND CASE WHEN p_write THEN d.submitted_by_user_id=auth.uid() OR public.workspace_can_manage_cohort(d.cohort_id)
      ELSE public.workspace_can_read_deck(d.deck_id) END);
$$;
CREATE OR REPLACE FUNCTION public.workspace_security_group(p_group uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.comparison_groups g WHERE g.group_id=p_group
    AND public.workspace_can_manage_cohort(g.cohort_id));
$$;
CREATE OR REPLACE FUNCTION public.workspace_security_job(p_job uuid,p_deck uuid,p_write boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.evaluation_jobs j WHERE j.job_id=p_job
    AND (p_deck IS NULL OR j.deck_id=p_deck) AND public.workspace_security_deck(j.deck_id,p_write));
$$;
CREATE OR REPLACE FUNCTION public.workspace_security_report(p_report uuid,p_job uuid,p_write boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.evaluation_reports r WHERE r.report_id=p_report
    AND (p_job IS NULL OR r.job_id=p_job) AND public.workspace_security_job(r.job_id,r.deck_id,p_write));
$$;
CREATE OR REPLACE FUNCTION public.workspace_security_reviewer(p_reviewer uuid,p_report uuid,p_job uuid,p_write boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.reviewer_evaluations r WHERE r.reviewer_evaluation_id=p_reviewer
    AND r.report_id=p_report AND r.job_id=p_job AND public.workspace_security_report(r.report_id,r.job_id,p_write));
$$;
CREATE OR REPLACE FUNCTION public.workspace_security_assignment(p_assignment uuid,p_write boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT public.workspace_account_is_active() AND EXISTS(SELECT 1 FROM public.assignments a WHERE a.assignment_id=p_assignment
    AND (public.workspace_security_deck(a.deck_id,p_write)
      OR (p_write AND a.assignment_type='human' AND a.evaluator_user_id=auth.uid())));
$$;
CREATE OR REPLACE FUNCTION public.workspace_security_team(p_team uuid,p_write boolean)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT public.workspace_account_is_active() AND (public.workspace_can_manage_cohort(NULL)
    OR EXISTS(SELECT 1 FROM public.teams t WHERE t.team_id=p_team
      AND public.workspace_team_access(t.team_id,t.owner_user_id,t.created_by_user_id,p_write))
    OR EXISTS(SELECT 1 FROM public.decks d WHERE d.team_id=p_team AND public.workspace_security_deck(d.deck_id,p_write)));
$$;

-- Prevent identity reparenting through an UPDATE whose old and new rows are
-- independently permitted. Trusted database/service-role writers are unchanged.
CREATE OR REPLACE FUNCTION public.workspace_security_identity_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
DECLARE v_field text;
BEGIN
  IF current_user <> 'authenticated' THEN RETURN NEW; END IF;
  IF TG_OP='INSERT' AND TG_TABLE_NAME='evaluation_jobs' AND to_jsonb(NEW)->>'created_by_user_id' IS DISTINCT FROM auth.uid()::text
    AND NOT public.workspace_can_manage_cohort(NULL) THEN
    RAISE EXCEPTION 'Job actor must match the caller' USING ERRCODE='42501';
  END IF;
  IF TG_OP='UPDATE' THEN
    FOREACH v_field IN ARRAY TG_ARGV LOOP
      IF to_jsonb(NEW)->v_field IS DISTINCT FROM to_jsonb(OLD)->v_field THEN
        RAISE EXCEPTION 'Workspace identity is immutable' USING ERRCODE='42501';
      END IF;
    END LOOP;
  END IF;
  RETURN NEW;
END;
$$;

DO $$
DECLARE v_table record; v_read text; v_write text;
BEGIN
  -- Optional historical tables are secured if present. A present table with
  -- incompatible columns fails the transaction; it is never silently skipped.
  FOR v_table IN SELECT * FROM (VALUES
    ('comparison_groups','public.workspace_can_manage_cohort(cohort_id)','public.workspace_can_manage_cohort(cohort_id)'),
    ('comparison_group_judges','public.workspace_security_group(group_id)','public.workspace_security_group(group_id)'),
    ('evaluation_jobs','public.workspace_security_deck(deck_id,false)',
      'public.workspace_security_deck(deck_id,true) AND EXISTS(SELECT 1 FROM public.decks d WHERE d.deck_id=evaluation_jobs.deck_id AND d.team_id=evaluation_jobs.team_id AND (evaluation_jobs.cohort_id IS NULL OR evaluation_jobs.cohort_id IS NOT DISTINCT FROM d.cohort_id))'),
    ('evaluation_reports','public.workspace_security_job(job_id,deck_id,false)',
      'public.workspace_security_job(job_id,deck_id,true) AND EXISTS(SELECT 1 FROM public.decks d WHERE d.deck_id=evaluation_reports.deck_id AND d.team_id=evaluation_reports.team_id)'),
    ('reviewer_evaluations','public.workspace_security_report(report_id,job_id,false)','public.workspace_security_report(report_id,job_id,true)'),
    ('reviewer_rubric_evaluations','public.workspace_security_reviewer(reviewer_evaluation_id,report_id,job_id,false)','public.workspace_security_reviewer(reviewer_evaluation_id,report_id,job_id,true)'),
    ('evaluation_evidence','public.workspace_security_job(job_id,deck_id,false)','public.workspace_security_job(job_id,deck_id,true)'),
    ('evaluation_job_events','public.workspace_security_job(job_id,NULL,false)','public.workspace_security_job(job_id,NULL,true)'),
    ('evaluations','public.workspace_security_assignment(assignment_id,false)',
      'public.workspace_security_assignment(assignment_id,true) AND (public.workspace_can_manage_cohort(NULL) OR EXISTS(SELECT 1 FROM public.assignments a WHERE a.assignment_id=evaluations.assignment_id AND (public.workspace_security_deck(a.deck_id,true) OR (a.assignment_type=''human'' AND a.evaluator_user_id=auth.uid() AND evaluations.evaluation_source=''human'' AND evaluations.evaluator_user_id=auth.uid()))))'),
    ('visual_analyses','public.workspace_security_deck(deck_id,false)','public.workspace_security_deck(deck_id,true)'),
    ('deck_parse_jobs','public.workspace_security_deck(deck_id,false)','public.workspace_security_deck(deck_id,true)'),
    ('deck_ocr_pages','public.workspace_security_deck(deck_id,false)',
      'public.workspace_security_deck(deck_id,true) AND EXISTS(SELECT 1 FROM public.deck_parse_jobs j WHERE j.job_id=deck_ocr_pages.job_id AND j.deck_id=deck_ocr_pages.deck_id)'),
    ('user_settings','(team_id IS NULL AND public.workspace_account_is_active()) OR public.workspace_security_team(team_id,false)','public.workspace_security_team(team_id,true)'),
    ('rubrics','public.workspace_account_is_active()','public.workspace_can_manage_cohort(NULL)'),
    ('user_settings_backup_phase1_20260308','public.workspace_can_manage_cohort(NULL)','public.workspace_can_manage_cohort(NULL)'),
    ('user_settings_defaults_backup_phase1_20260308','public.workspace_can_manage_cohort(NULL)','public.workspace_can_manage_cohort(NULL)')
  ) AS t(table_name,read_expression,write_expression) LOOP
    IF to_regclass('public.'||v_table.table_name) IS NULL THEN CONTINUE; END IF;
    v_read := '('||v_table.read_expression||')'; v_write := '('||v_table.write_expression||')';
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',v_table.table_name);
    EXECUTE format('DROP POLICY IF EXISTS workspace_security_read ON public.%I',v_table.table_name);
    EXECUTE format('DROP POLICY IF EXISTS workspace_security_write ON public.%I',v_table.table_name);
    EXECUTE format('DROP POLICY IF EXISTS workspace_security_boundary ON public.%I',v_table.table_name);
    EXECUTE format('DROP POLICY IF EXISTS workspace_security_update_boundary ON public.%I',v_table.table_name);
    EXECUTE format('DROP POLICY IF EXISTS workspace_security_delete_boundary ON public.%I',v_table.table_name);
    EXECUTE format('CREATE POLICY workspace_security_read ON public.%I FOR SELECT TO authenticated USING (%s)',v_table.table_name,v_read);
    EXECUTE format('CREATE POLICY workspace_security_write ON public.%I FOR ALL TO authenticated USING (%s) WITH CHECK (%s)',v_table.table_name,v_write,v_write);
    -- Restrictive policies contain any preexisting permissive policy, including
    -- PUBLIC policies. UPDATE needs its own USING guard as well as WITH CHECK.
    EXECUTE format('CREATE POLICY workspace_security_boundary ON public.%I AS RESTRICTIVE FOR ALL TO PUBLIC USING (%s) WITH CHECK (%s)',v_table.table_name,v_read,v_write);
    EXECUTE format('CREATE POLICY workspace_security_update_boundary ON public.%I AS RESTRICTIVE FOR UPDATE TO PUBLIC USING (%s) WITH CHECK (%s)',v_table.table_name,v_write,v_write);
    EXECUTE format('CREATE POLICY workspace_security_delete_boundary ON public.%I AS RESTRICTIVE FOR DELETE TO PUBLIC USING (%s)',v_table.table_name,v_write);
  END LOOP;
  FOR v_table IN SELECT * FROM (VALUES
    ('evaluation_jobs',ARRAY['job_id','deck_id','team_id','cohort_id','created_by_user_id']),
    ('evaluation_reports',ARRAY['report_id','job_id','deck_id','team_id']),
    ('reviewer_evaluations',ARRAY['reviewer_evaluation_id','report_id','job_id']),
    ('reviewer_rubric_evaluations',ARRAY['reviewer_rubric_evaluation_id','reviewer_evaluation_id','report_id','job_id']),
    ('evaluation_evidence',ARRAY['evidence_id','job_id','deck_id']),
    ('evaluation_job_events',ARRAY['event_id','job_id']),
    ('evaluations',ARRAY['evaluation_id','assignment_id','evaluation_source','evaluator_user_id']),
    ('comparison_groups',ARRAY['group_id','cohort_id','created_by_user_id']),
    ('comparison_group_judges',ARRAY['comparison_group_judge_id','group_id']),
    ('user_settings',ARRAY['id','team_id'])
  ) AS t(table_name,fields) LOOP
    IF to_regclass('public.'||v_table.table_name) IS NULL THEN CONTINUE; END IF;
    EXECUTE format('DROP TRIGGER IF EXISTS workspace_security_identity ON public.%I',v_table.table_name);
    EXECUTE format('CREATE TRIGGER workspace_security_identity BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.workspace_security_identity_guard(%s)',
      v_table.table_name,(SELECT string_agg(quote_literal(f),',') FROM unnest(v_table.fields) f));
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.workspace_security_storage_linked(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.decks d WHERE split_part(d.file_url,'/storage/v1/object/public/pitch-decks/',2)=p_name)
    OR EXISTS(SELECT 1 FROM public.video_assets v WHERE (v.storage_bucket='pitch-decks' AND v.storage_path=p_name)
      OR (v.audio_storage_bucket='pitch-decks' AND v.audio_storage_path=p_name));
$$;
CREATE OR REPLACE FUNCTION public.workspace_security_storage_read(p_name text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT public.workspace_account_is_active() AND (EXISTS(SELECT 1 FROM public.decks d
    WHERE split_part(d.file_url,'/storage/v1/object/public/pitch-decks/',2)=p_name AND public.workspace_security_deck(d.deck_id,false))
    OR EXISTS(SELECT 1 FROM public.video_assets v WHERE public.workspace_security_deck(v.deck_id,false)
      AND ((v.storage_bucket='pitch-decks' AND v.storage_path=p_name)
        OR (v.audio_storage_bucket='pitch-decks' AND v.audio_storage_path=p_name))));
$$;

-- Lock mutation/listing permissions on the existing intake bucket without
-- pretending its public download URLs are protected by storage.objects RLS.
DO $$
DECLARE v_owner text;
BEGIN
  IF to_regclass('storage.objects') IS NULL THEN RETURN; END IF;
  IF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='storage' AND table_name='objects' AND column_name='owner_id') THEN
    v_owner := 'owner_id=auth.uid()::text';
  ELSIF EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='storage' AND table_name='objects' AND column_name='owner') THEN
    v_owner := 'owner=auth.uid()';
  ELSE
    RAISE EXCEPTION 'Storage object ownership column is missing' USING ERRCODE='42703';
  END IF;
  -- Supabase owns this managed table. Its policy-management grant permits
  -- policy DDL, not ALTER TABLE (including ENABLE RLS). Verify the managed
  -- baseline instead of trying to change table ownership or privileges.
  IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class
    WHERE oid=to_regclass('storage.objects') AND relrowsecurity) THEN
    RAISE EXCEPTION 'Migration 52 requires existing Storage object RLS'
      USING ERRCODE='42501',
        HINT='Restore the managed Storage RLS baseline before applying workspace policies.';
  END IF;
  DROP POLICY IF EXISTS workspace_storage_insert ON storage.objects;
  DROP POLICY IF EXISTS workspace_storage_select ON storage.objects;
  DROP POLICY IF EXISTS workspace_storage_delete ON storage.objects;
  DROP POLICY IF EXISTS workspace_storage_read_boundary ON storage.objects;
  DROP POLICY IF EXISTS workspace_storage_insert_boundary ON storage.objects;
  DROP POLICY IF EXISTS workspace_storage_update_boundary ON storage.objects;
  DROP POLICY IF EXISTS workspace_storage_delete_boundary ON storage.objects;
  EXECUTE format('CREATE POLICY workspace_storage_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id=''pitch-decks'' AND public.workspace_account_is_active() AND (%s))',v_owner);
  EXECUTE format('CREATE POLICY workspace_storage_select ON storage.objects FOR SELECT TO authenticated USING (bucket_id=''pitch-decks'' AND public.workspace_account_is_active() AND ((%s) OR public.workspace_can_manage_cohort(NULL) OR public.workspace_security_storage_read(name)))',v_owner);
  EXECUTE format('CREATE POLICY workspace_storage_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id=''pitch-decks'' AND public.workspace_account_is_active() AND (%s) AND NOT public.workspace_security_storage_linked(name))',v_owner);
  EXECUTE format('CREATE POLICY workspace_storage_read_boundary ON storage.objects AS RESTRICTIVE FOR SELECT TO PUBLIC USING (bucket_id<>''pitch-decks'' OR (public.workspace_account_is_active() AND ((%s) OR public.workspace_can_manage_cohort(NULL) OR public.workspace_security_storage_read(name))))',v_owner);
  EXECUTE format('CREATE POLICY workspace_storage_insert_boundary ON storage.objects AS RESTRICTIVE FOR INSERT TO PUBLIC WITH CHECK (bucket_id<>''pitch-decks'' OR (public.workspace_account_is_active() AND (%s)))',v_owner);
  CREATE POLICY workspace_storage_update_boundary ON storage.objects AS RESTRICTIVE FOR UPDATE TO PUBLIC
    USING (bucket_id<>'pitch-decks') WITH CHECK (bucket_id<>'pitch-decks');
  EXECUTE format('CREATE POLICY workspace_storage_delete_boundary ON storage.objects AS RESTRICTIVE FOR DELETE TO PUBLIC USING (bucket_id<>''pitch-decks'' OR (public.workspace_account_is_active() AND (%s) AND NOT public.workspace_security_storage_linked(name)))',v_owner);
END;
$$;

REVOKE ALL ON FUNCTION public.workspace_security_deck(uuid,boolean), public.workspace_security_group(uuid),
  public.workspace_security_job(uuid,uuid,boolean),public.workspace_security_report(uuid,uuid,boolean),
  public.workspace_security_reviewer(uuid,uuid,uuid,boolean),public.workspace_security_assignment(uuid,boolean),
  public.workspace_security_team(uuid,boolean),public.workspace_security_storage_read(text),
  public.workspace_security_storage_linked(text),public.workspace_security_identity_guard() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.workspace_security_deck(uuid,boolean),public.workspace_security_group(uuid),
  public.workspace_security_job(uuid,uuid,boolean),public.workspace_security_report(uuid,uuid,boolean),
  public.workspace_security_reviewer(uuid,uuid,uuid,boolean),public.workspace_security_assignment(uuid,boolean),
  public.workspace_security_team(uuid,boolean),public.workspace_security_storage_read(text),public.workspace_security_storage_linked(text) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;

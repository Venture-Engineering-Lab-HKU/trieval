import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { before, beforeEach, after, test } from 'node:test'

const { PGlite } = await import(process.env.PROFILE_SQL_TEST_MODULE || '@electric-sql/pglite')
const sql = name => readFileSync(new URL('../../../infra/supabase/migrations/' + name, import.meta.url), 'utf8')
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12,'0')}`
const A=id(1), B=id(2), R=id(3), N=id(4), I=id(5), S=id(6), C=id(10), D=id(11), TA=id(20), TB=id(21), DA=id(30), DB=id(31), JA=id(40), JB=id(41), RA=id(50), RB=id(51), VA=id(60), VB=id(61), AA=id(70), AB=id(71)
const definitions = {
  comparison_groups:'group_id uuid PRIMARY KEY,cohort_id uuid,created_by_user_id uuid,name text',
  comparison_group_judges:'comparison_group_judge_id uuid PRIMARY KEY,group_id uuid,judge_id text',
  evaluation_jobs:'job_id uuid PRIMARY KEY,deck_id uuid,team_id uuid,cohort_id uuid,created_by_user_id uuid,status text',
  evaluation_reports:'report_id uuid PRIMARY KEY,job_id uuid,deck_id uuid,team_id uuid,average_score numeric',
  reviewer_evaluations:'reviewer_evaluation_id uuid PRIMARY KEY,report_id uuid,job_id uuid,overall_score numeric',
  reviewer_rubric_evaluations:'reviewer_rubric_evaluation_id uuid PRIMARY KEY,reviewer_evaluation_id uuid,report_id uuid,job_id uuid',
  evaluation_evidence:'evidence_id uuid PRIMARY KEY,job_id uuid,deck_id uuid',
  evaluation_job_events:'event_id uuid PRIMARY KEY,job_id uuid',
  evaluations:'evaluation_id uuid PRIMARY KEY,assignment_id uuid,evaluation_source text,evaluator_user_id uuid,overall_score numeric',
  visual_analyses:'analysis_id uuid PRIMARY KEY,deck_id uuid',
  deck_parse_jobs:'job_id uuid PRIMARY KEY,deck_id uuid',
  deck_ocr_pages:'page_id uuid PRIMARY KEY,job_id uuid,deck_id uuid',
  user_settings:'id uuid PRIMARY KEY,team_id uuid',
  rubrics:'rubric_id uuid PRIMARY KEY',
  user_settings_backup_phase1_20260308:'backup_id integer PRIMARY KEY',
  user_settings_defaults_backup_phase1_20260308:'backup_id integer PRIMARY KEY',
}
let db
before(async () => {
  db=new PGlite()
  await db.exec(`CREATE SCHEMA auth;CREATE SCHEMA storage;
    CREATE ROLE authenticated;CREATE ROLE anon;CREATE ROLE service_role BYPASSRLS;
    CREATE ROLE fixture_storage_owner;CREATE ROLE fixture_policy_denied;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT NULLIF(current_setting(''request.jwt.claim.sub'',true),'''')::uuid';
    CREATE TABLE public.profiles(user_id uuid PRIMARY KEY,is_active boolean,role text,roles text[]);
    CREATE TABLE public.cohorts(cohort_id uuid PRIMARY KEY,admin_user_id uuid,created_by uuid);
    CREATE TABLE public.cohort_admins(cohort_id uuid,user_id uuid);
    CREATE TABLE public.cohort_members(cohort_id uuid,user_id uuid,role text);
    CREATE TABLE public.teams(team_id uuid PRIMARY KEY,owner_user_id uuid,created_by_user_id uuid);
    CREATE TABLE public.decks(deck_id uuid PRIMARY KEY,submitted_by_user_id uuid,team_id uuid,cohort_id uuid,file_url text);
    CREATE TABLE public.assignments(assignment_id uuid PRIMARY KEY,deck_id uuid,evaluator_user_id uuid,assignment_type text);
    CREATE TABLE public.video_assets(deck_id uuid,storage_bucket text,storage_path text,audio_storage_bucket text,audio_storage_path text);
    CREATE TABLE storage.objects(id uuid PRIMARY KEY,name text,bucket_id text,owner_id text);
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    ALTER TABLE storage.objects OWNER TO fixture_storage_owner;
    CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean);
    INSERT INTO storage.buckets VALUES ('pitch-decks',true);
    GRANT USAGE ON SCHEMA public,auth,storage TO authenticated,anon,service_role;
    GRANT USAGE ON SCHEMA storage TO fixture_policy_denied;
    -- PGlite lacks Supabase's supautils policy-management extension. Keep the
    -- policy execution role privileged, but reject managed-table ALTER DDL so
    -- successful local execution cannot hide the production ownership defect.
    CREATE FUNCTION public.fixture_reject_storage_alter() RETURNS event_trigger LANGUAGE plpgsql AS $$
    DECLARE command record;
    BEGIN
      FOR command IN SELECT * FROM pg_event_trigger_ddl_commands() LOOP
        IF command.object_identity='storage.objects' THEN
          RAISE EXCEPTION 'must be owner of table objects' USING ERRCODE='42501';
        END IF;
      END LOOP;
    END;
    $$;
    CREATE EVENT TRIGGER fixture_storage_ddl_guard ON ddl_command_end
      WHEN TAG IN ('ALTER TABLE') EXECUTE FUNCTION public.fixture_reject_storage_alter();`)
  for (const [name,fields] of Object.entries(definitions)) await db.exec(`CREATE TABLE public.${name}(${fields});CREATE POLICY legacy_open ON public.${name} FOR ALL TO PUBLIC USING(true) WITH CHECK(true);`)
  const baseline=sql('51_atomic_workspace_commands.sql')
  // Execute the actual migration-51 permission helpers, not mock booleans.
  await db.exec(baseline.slice(baseline.indexOf('CREATE OR REPLACE FUNCTION public.workspace_account_is_active()'),baseline.indexOf('-- Adding/inviting a not-yet-member')))
  await db.exec('GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA public,storage TO authenticated,anon,service_role;CREATE POLICY legacy_open ON storage.objects FOR ALL TO PUBLIC USING(true) WITH CHECK(true);ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;ALTER TABLE public.decks ENABLE ROW LEVEL SECURITY;ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;CREATE POLICY fixture_baseline ON public.profiles USING(true) WITH CHECK(true);CREATE POLICY fixture_baseline ON public.decks USING(true) WITH CHECK(true);CREATE POLICY fixture_baseline ON public.assignments USING(true) WITH CHECK(true)')
  const flags=(await db.query("SELECT relrowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relname=ANY($1::text[])",[Object.keys(definitions)])).rows
  assert.equal(flags.length,16);assert.ok(flags.every(row=>!row.relrowsecurity))
  await db.exec(sql('52_workspace_security_boundaries.sql'));await db.exec(sql('52_workspace_security_boundaries.sql'))
  // Migration 55 fixture: live-schema columns it clears, the old open Storage
  // policies it drops, a definer sign-up trigger, a mutable-search-path helper,
  // a definer RLS helper and the server-only counters table.
  await db.exec(`ALTER TABLE public.decks ADD COLUMN extracted_text text;
    ALTER TABLE public.deck_parse_jobs ADD COLUMN combined_markdown text;
    CREATE TABLE public.video_analyses(deck_id uuid,transcript_text text,evidence_text text,summary text);
    CREATE TABLE public.usage_period_counters(counter_id integer PRIMARY KEY);
    ALTER TABLE public.usage_period_counters ENABLE ROW LEVEL SECURITY;
    CREATE TABLE public.evaluation_orchestration_jobs(job_id integer PRIMARY KEY,state text);
    INSERT INTO public.evaluation_orchestration_jobs VALUES (1,'done');
    GRANT SELECT,INSERT,UPDATE,DELETE ON public.video_analyses,public.usage_period_counters,public.evaluation_orchestration_jobs TO authenticated,anon,service_role;
    INSERT INTO storage.buckets VALUES ('pitch-deck',true);
    CREATE POLICY "Anyone can view files" ON storage.objects FOR SELECT TO PUBLIC USING (bucket_id='pitch-decks');
    CREATE POLICY "Anyone can upload files" ON storage.objects FOR INSERT TO PUBLIC WITH CHECK (bucket_id='pitch-decks');
    CREATE POLICY "Anyone can update files" ON storage.objects FOR UPDATE TO PUBLIC USING (bucket_id='pitch-decks') WITH CHECK (bucket_id='pitch-decks');
    CREATE POLICY "Anyone can delete files" ON storage.objects FOR DELETE TO PUBLIC USING (bucket_id='pitch-decks');
    CREATE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NEW; END$$;
    CREATE FUNCTION public.fixture_definer_flag() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS 'SELECT true';
    CREATE FUNCTION public.fixture_signup_stamp() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$BEGIN NEW.roles:=coalesce(NEW.roles,ARRAY['user']); RETURN NEW; END$$;
    CREATE TRIGGER fixture_signup_stamp BEFORE INSERT ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.fixture_signup_stamp();`)
  await db.exec(sql('55_private_deck_storage.sql'));await db.exec(sql('55_private_deck_storage.sql'))
})
after(async()=>{await db?.close()})
beforeEach(async()=>{
  await db.exec(`RESET ROLE;SELECT set_config('request.jwt.claim.sub','',false);
    TRUNCATE ${Object.keys(definitions).map(t=>'public.'+t).join(',')},public.profiles,public.cohorts,public.cohort_admins,public.cohort_members,public.teams,public.decks,public.assignments,public.video_assets,storage.objects;
    INSERT INTO public.profiles VALUES ('${A}',true,'user',ARRAY['user']),('${B}',true,'user',ARRAY['user']),('${R}',true,'user',ARRAY['user']),('${N}',true,'user',ARRAY['user']),('${I}',false,'user',ARRAY['user']),('${S}',true,'super_admin',ARRAY['super_admin']);
    INSERT INTO public.cohorts VALUES ('${C}','${A}','${A}'),('${D}','${B}','${B}');
    INSERT INTO public.teams VALUES ('${TA}','${A}','${A}'),('${TB}','${B}','${B}');
    INSERT INTO public.decks VALUES ('${DA}','${A}','${TA}','${C}','https://example.invalid/storage/v1/object/public/pitch-decks/a.pdf'),('${DB}','${B}','${TB}','${D}','https://example.invalid/storage/v1/object/public/pitch-decks/b.pdf');
    INSERT INTO public.assignments VALUES ('${AA}','${DA}','${R}','human'),('${AB}','${DB}','${B}','human');
    INSERT INTO public.comparison_groups VALUES ('${id(80)}','${C}','${A}','A'),('${id(81)}','${D}','${B}','B');
    INSERT INTO public.comparison_group_judges VALUES ('${id(82)}','${id(80)}','J1'),('${id(83)}','${id(81)}','J1');
    INSERT INTO public.evaluation_jobs VALUES ('${JA}','${DA}','${TA}','${C}','${A}','completed'),('${JB}','${DB}','${TB}','${D}','${B}','completed');
    INSERT INTO public.evaluation_reports VALUES ('${RA}','${JA}','${DA}','${TA}',80),('${RB}','${JB}','${DB}','${TB}',20);
    INSERT INTO public.reviewer_evaluations VALUES ('${VA}','${RA}','${JA}',80),('${VB}','${RB}','${JB}',20);
    INSERT INTO public.reviewer_rubric_evaluations VALUES ('${id(90)}','${VA}','${RA}','${JA}'),('${id(91)}','${VB}','${RB}','${JB}');
    INSERT INTO public.evaluation_evidence VALUES ('${id(92)}','${JA}','${DA}'),('${id(93)}','${JB}','${DB}');
    INSERT INTO public.evaluation_job_events VALUES ('${id(94)}','${JA}'),('${id(95)}','${JB}');
    INSERT INTO public.evaluations VALUES ('${id(96)}','${AA}','human','${R}',5),('${id(97)}','${AB}','human','${B}',5);
    INSERT INTO public.visual_analyses VALUES ('${id(98)}','${DA}'),('${id(99)}','${DB}');
    INSERT INTO public.deck_parse_jobs VALUES ('${id(100)}','${DA}'),('${id(101)}','${DB}');
    INSERT INTO public.deck_ocr_pages VALUES ('${id(102)}','${id(100)}','${DA}'),('${id(103)}','${id(101)}','${DB}');
    INSERT INTO public.user_settings VALUES ('${id(104)}','${TA}'),('${id(105)}','${TB}');
    INSERT INTO public.rubrics VALUES ('${id(106)}');INSERT INTO public.user_settings_backup_phase1_20260308 VALUES(1);INSERT INTO public.user_settings_defaults_backup_phase1_20260308 VALUES(1);
    INSERT INTO storage.objects VALUES ('${id(110)}','a.pdf','pitch-decks','${A}'),('${id(111)}','b.pdf','pitch-decks','${B}'),('${id(112)}','fresh.pdf','pitch-decks','${A}');`)
})
async function actor(uid,run,role='authenticated') {
  await db.exec(`SET ROLE ${role}`);await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[uid??''])
  try{return await run()}finally{await db.exec('RESET ROLE')}
}
const scoped=Object.keys(definitions).filter(t=>t!=='rubrics'&&!t.includes('backup'))
for(const table of scoped) test('tenant isolation contains legacy PUBLIC policies: '+table,async()=>{
  assert.equal((await actor(A,()=>db.query(`SELECT * FROM public.${table}`))).rows.length,1)
  assert.equal((await actor(N,()=>db.query(`SELECT * FROM public.${table}`))).rows.length,0)
  assert.equal((await actor(I,()=>db.query(`SELECT * FROM public.${table}`))).rows.length,0)
  try { assert.equal((await actor(null,()=>db.query(`SELECT * FROM public.${table}`),'anon')).rows.length,0) }
  catch(error) { assert.equal(error.code,'42501') }
})
test('every new public table enables RLS and managed Storage retains existing RLS',async()=>{
  const flags=(await db.query("SELECT relrowsecurity FROM pg_class WHERE relname=ANY($1::text[])",[[...Object.keys(definitions),'objects']])).rows
  assert.equal(flags.length,17);assert.ok(flags.every(row=>row.relrowsecurity))
})
test('managed Storage ALTER is denied while migration policy DDL preserves table ownership',async()=>{
  await assert.rejects(db.exec('ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY'),e=>e.code==='42501'&&e.message.includes('must be owner'))
  await db.exec(sql('52_workspace_security_boundaries.sql'))
  const table=(await db.query("SELECT pg_get_userbyid(relowner) AS owner,relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass")).rows[0]
  assert.equal(table.owner,'fixture_storage_owner');assert.equal(table.relrowsecurity,true)
  const policies=(await db.query("SELECT polpermissive FROM pg_policy WHERE polrelid='storage.objects'::regclass AND polname LIKE 'workspace_storage_%'")).rows
  assert.equal(policies.length,7);assert.equal(policies.filter(row=>!row.polpermissive).length,4)
})
test('ordinary non-owner credentials cannot manage Storage policies without a hosted policy grant',async()=>{
  await assert.rejects(actor(null,()=>db.exec('CREATE POLICY fixture_forbidden ON storage.objects USING(true)'),'fixture_policy_denied'),e=>e.code==='42501')
  assert.equal((await db.query("SELECT count(*)::int AS count FROM pg_policy WHERE polrelid='storage.objects'::regclass AND polname='fixture_forbidden'")).rows[0].count,0)
})
test('missing managed Storage RLS fails closed and rolls back preceding public-table changes',async()=>{
  await db.exec(`ALTER EVENT TRIGGER fixture_storage_ddl_guard DISABLE;
    ALTER TABLE storage.objects DISABLE ROW LEVEL SECURITY;
    ALTER EVENT TRIGGER fixture_storage_ddl_guard ENABLE;
    ALTER TABLE public.user_settings DISABLE ROW LEVEL SECURITY;
    DROP POLICY workspace_security_read ON public.user_settings;`)
  try {
    await assert.rejects(db.exec(sql('52_workspace_security_boundaries.sql')),e=>e.code==='42501'&&e.message.includes('existing Storage object RLS'))
    await db.exec('ROLLBACK')
    assert.equal((await db.query("SELECT relrowsecurity FROM pg_class WHERE oid='public.user_settings'::regclass")).rows[0].relrowsecurity,false)
    assert.equal((await db.query("SELECT count(*)::int AS count FROM pg_policy WHERE polrelid='public.user_settings'::regclass AND polname='workspace_security_read'")).rows[0].count,0)
    assert.equal((await db.query("SELECT relrowsecurity FROM pg_class WHERE oid='storage.objects'::regclass")).rows[0].relrowsecurity,false)
  } finally {
    await db.exec(`ROLLBACK;ALTER EVENT TRIGGER fixture_storage_ddl_guard DISABLE;
      ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
      ALTER EVENT TRIGGER fixture_storage_ddl_guard ENABLE;`)
    await db.exec(sql('52_workspace_security_boundaries.sql'))
  }
})
for(const table of ['evaluation_jobs','evaluation_reports','reviewer_evaluations','reviewer_rubric_evaluations','evaluation_evidence','evaluation_job_events','visual_analyses','deck_parse_jobs','deck_ocr_pages']) test('assigned reviewer has scoped reads but not management: '+table,async()=>{
  assert.equal((await actor(R,()=>db.query(`SELECT * FROM public.${table}`))).rows.length,1)
  assert.equal((await actor(R,()=>db.query(`DELETE FROM public.${table} RETURNING *`))).rows.length,0)
})
test('secondary cohort admin retains read/write management',async()=>{
  await db.query('INSERT INTO public.cohort_admins VALUES($1,$2)',[C,N])
  assert.equal((await actor(N,()=>db.query('UPDATE public.evaluation_reports SET average_score=81 WHERE report_id=$1 RETURNING *',[RA]))).rows.length,1)
})
test('human reviewer can change own human result, not its assignment or source',async()=>{
  assert.equal((await actor(R,()=>db.query('UPDATE public.evaluations SET overall_score=6 RETURNING *'))).rows.length,1)
  await assert.rejects(actor(R,()=>db.query("UPDATE public.evaluations SET evaluation_source='ai' WHERE assignment_id=$1",[AA])),e=>e.code==='42501')
})
test('foreign job/report/reviewer parent references and actor spoofing fail closed',async()=>{
  for(const [statement,args] of [
    ['INSERT INTO public.evaluation_jobs VALUES($1,$2,$3,$4,$5,$6)',[id(120),DA,TB,C,A,'queued']],
    ['INSERT INTO public.evaluation_jobs VALUES($1,$2,$3,$4,$5,$6)',[id(120),DA,TA,C,B,'queued']],
    ['INSERT INTO public.evaluation_reports VALUES($1,$2,$3,$4,$5)',[id(120),JB,DA,TA,80]],
    ['INSERT INTO public.reviewer_evaluations VALUES($1,$2,$3,$4)',[id(120),RA,JB,80]],
    ['INSERT INTO public.reviewer_rubric_evaluations VALUES($1,$2,$3,$4)',[id(120),VB,RA,JA]],
  ]) await assert.rejects(actor(A,()=>db.query(statement,args)),e=>e.code==='42501')
})
test('even permitted management cannot reparent existing report identity',async()=>{
  await assert.rejects(actor(S,()=>db.query('UPDATE public.evaluation_reports SET job_id=$1,deck_id=$2,team_id=$3 WHERE report_id=$4',[JB,DB,TB,RA])),e=>e.code==='42501')
})
test('trusted service-role table writes remain available without helper execution grants',async()=>{
  assert.equal((await actor(null,()=>db.query('UPDATE public.evaluation_reports SET average_score=82 RETURNING *'),'service_role')).rows.length,2)
  await assert.rejects(actor(null,()=>db.query('SELECT public.workspace_security_deck($1,true)',[DA]),'service_role'),e=>e.code==='42501')
})
test('backups are system-only, rubrics remain readable to active accounts',async()=>{
  for(const table of Object.keys(definitions).filter(t=>t.includes('backup'))){
    assert.equal((await actor(A,()=>db.query(`SELECT * FROM public.${table}`))).rows.length,0)
    assert.equal((await actor(S,()=>db.query(`SELECT * FROM public.${table}`))).rows.length,1)
  }
  assert.equal((await actor(N,()=>db.query('SELECT * FROM public.rubrics'))).rows.length,1)
  assert.equal((await actor(N,()=>db.query('DELETE FROM public.rubrics RETURNING *'))).rows.length,0)
})
test('Storage supports fresh-owner cleanup and reviewer audio reads, denies anonymous/foreign uploads and overwrite',async()=>{
  await assert.rejects(actor(null,()=>db.query('INSERT INTO storage.objects VALUES($1,$2,$3,$4)',[id(120),'x.pdf','pitch-decks',A]),'anon'),e=>e.code==='42501')
  await assert.rejects(actor(B,()=>db.query('INSERT INTO storage.objects VALUES($1,$2,$3,$4)',[id(120),'x.pdf','pitch-decks',A])),e=>e.code==='42501')
  assert.equal((await actor(A,()=>db.query('INSERT INTO storage.objects VALUES($1,$2,$3,$4) RETURNING *',[id(120),'new.pdf','pitch-decks',A]))).rows.length,1)
  assert.equal((await actor(A,()=>db.query("UPDATE storage.objects SET name='overwrite.pdf' RETURNING *"))).rows.length,0)
  assert.equal((await actor(A,()=>db.query("DELETE FROM storage.objects WHERE name='a.pdf' RETURNING *"))).rows.length,0)
  assert.equal((await actor(A,()=>db.query("DELETE FROM storage.objects WHERE name='fresh.pdf' RETURNING *"))).rows.length,1)
  assert.deepEqual((await actor(R,()=>db.query('SELECT name FROM storage.objects ORDER BY name'))).rows.map(r=>r.name),['a.pdf'])
  await db.query('INSERT INTO public.video_assets VALUES($1,$2,$3,$4,$5)',[DA,'pitch-decks','video.mp4','pitch-decks','audio.mp3'])
  await db.query('INSERT INTO storage.objects VALUES($1,$2,$3,$4)',[id(121),'audio.mp3','pitch-decks',A])
  assert.equal((await actor(R,()=>db.query("SELECT * FROM storage.objects WHERE name='audio.mp3'"))).rows.length,1)
  assert.deepEqual((await db.query("SELECT id,public FROM storage.buckets WHERE id LIKE 'pitch-deck%' ORDER BY id")).rows,
    [{id:'pitch-deck',public:false},{id:'pitch-decks',public:false}],'Migration 55 makes deck downloads private')
})
test('migration 55 drops the pre-52 open Storage policies and keeps the scoped ones',async()=>{
  const names=(await db.query("SELECT polname FROM pg_policy WHERE polrelid='storage.objects'::regclass ORDER BY polname")).rows.map(r=>r.polname)
  assert.ok(!names.some(name=>name.startsWith('Anyone can')),names.join(','))
  assert.equal(names.filter(name=>name.startsWith('workspace_storage_')).length,7)
})
test('signed-out callers lose definer helpers while signed-in RLS, RPCs and triggers keep working',async()=>{
  await assert.rejects(actor(null,()=>db.query('SELECT public.fixture_definer_flag()'),'anon'),e=>e.code==='42501')
  assert.equal((await actor(A,()=>db.query('SELECT public.fixture_definer_flag() AS ok'))).rows[0].ok,true)
  assert.equal((await actor(A,()=>db.query('SELECT public.workspace_security_deck($1,false) AS ok',[DA]))).rows[0].ok,true)
  assert.equal((await actor(A,()=>db.query('SELECT * FROM public.evaluation_jobs'))).rows.length,1)
  assert.deepEqual((await actor(R,()=>db.query("SELECT name FROM storage.objects WHERE bucket_id='pitch-decks' ORDER BY name"))).rows.map(r=>r.name),['a.pdf'])
  // Trigger functions fire without EXECUTE: sign-up still stamps the profile.
  await actor(S,()=>db.query("INSERT INTO public.profiles(user_id,is_active,role) VALUES($1,true,'user')",[id(130)]))
  assert.deepEqual((await db.query('SELECT roles FROM public.profiles WHERE user_id=$1',[id(130)])).rows[0].roles,['user'])
  assert.equal((await db.query("SELECT has_function_privilege('authenticated','public.fixture_signup_stamp()','EXECUTE') AS ok")).rows[0].ok,false)
  const config=(await db.query("SELECT proconfig FROM pg_proc WHERE oid='public.touch_updated_at()'::regprocedure")).rows[0].proconfig
  assert.deepEqual(config,['search_path=""'])
  assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_policies WHERE tablename='usage_period_counters'")).rows[0].n,1)
})
test('the leftover orchestration table is server-only',async()=>{
  const row=(await db.query("SELECT relrowsecurity FROM pg_class WHERE oid='public.evaluation_orchestration_jobs'::regclass")).rows[0]
  assert.equal(row.relrowsecurity,true)
  for (const role of ['anon','authenticated']) {
    await assert.rejects(actor(role==='anon'?null:A,()=>db.query('SELECT * FROM public.evaluation_orchestration_jobs'),role),e=>e.code==='42501')
  }
  assert.equal((await actor(null,()=>db.query('SELECT * FROM public.evaluation_orchestration_jobs'),'service_role')).rows.length,1)
  assert.equal((await db.query("SELECT count(*)::int AS n FROM pg_policies WHERE tablename='evaluation_orchestration_jobs'")).rows[0].n,1)
})
test('competition clean-up deletes only due decks and never a file a live deck still uses',async()=>{
  const X=id(140),Y=id(141),Z=id(142),W=id(143)
  const url=name=>`https://example.invalid/storage/v1/object/public/pitch-decks/${name}`
  assert.equal((await actor(null,()=>db.query('SELECT * FROM public.due_competition_material(10)'),'service_role')).rows.length,0,'nothing is due without a delete date')
  await db.query(`UPDATE public.cohorts SET decks_delete_after=now()-interval '1 hour' WHERE cohort_id=$1`,[C])
  await db.query(`UPDATE public.decks SET extracted_text='deck text' WHERE deck_id IN ($1,$2)`,[DA,DB])
  await db.query(`INSERT INTO public.decks(deck_id,submitted_by_user_id,team_id,cohort_id,file_url,material_deleted_at) VALUES
    ($1,$5,$6,$7,$8,NULL),($2,$5,$6,$7,'https://www.youtube.com/watch?v=abc',NULL),($3,$5,$6,$7,$9,NULL),($4,$5,$6,$7,$10,now())`,
    [X,Y,Z,W,A,TA,C,url('b.pdf'),url('v.mp4'),url('old.pdf')])
  await db.query(`INSERT INTO public.video_assets VALUES ($1,'pitch-decks','v.mp4','pitch-decks','v.mp3')`,[Z])
  await db.query(`UPDATE public.deck_parse_jobs SET combined_markdown='ocr'`)
  await db.query(`INSERT INTO public.video_analyses VALUES ($1,'transcript','evidence','summary')`,[Z])
  await assert.rejects(actor(A,()=>db.query('SELECT * FROM public.due_competition_material(10)')),e=>e.code==='42501')
  await assert.rejects(actor(A,()=>db.query('SELECT public.finish_competition_material_deletion($1)',[[DA]])),e=>e.code==='42501')
  const due=(await actor(null,()=>db.query('SELECT deck_id,bucket_id,object_name FROM public.due_competition_material(10) ORDER BY deck_id,object_name'),'service_role')).rows
  assert.deepEqual(due,[
    {deck_id:DA,bucket_id:'pitch-decks',object_name:'a.pdf'},
    {deck_id:X,bucket_id:null,object_name:null},
    {deck_id:Y,bucket_id:null,object_name:null},
    {deck_id:Z,bucket_id:'pitch-decks',object_name:'v.mp3'},
    {deck_id:Z,bucket_id:'pitch-decks',object_name:'v.mp4'},
  ],'b.pdf stays for the live deck in another competition; marked decks are skipped')
  assert.equal(new Set((await actor(null,()=>db.query('SELECT deck_id FROM public.due_competition_material(1)'),'service_role')).rows.map(r=>r.deck_id)).size,1)
  const marked=(await actor(null,()=>db.query('SELECT public.finish_competition_material_deletion($1) AS n',[[DA,X,Y,Z,DB]]),'service_role')).rows[0].n
  assert.equal(marked,4,'the deck in a competition without a delete date is never marked')
  const decks=(await db.query('SELECT deck_id,extracted_text,material_deleted_at IS NOT NULL AS gone FROM public.decks WHERE deck_id IN ($1,$2)',[DA,DB])).rows
  assert.deepEqual(Object.fromEntries(decks.map(r=>[r.deck_id,[r.extracted_text,r.gone]])),{[DA]:[null,true],[DB]:['deck text',false]})
  assert.deepEqual((await db.query('SELECT deck_id FROM public.deck_ocr_pages')).rows.map(r=>r.deck_id),[DB])
  assert.deepEqual((await db.query('SELECT deck_id,combined_markdown FROM public.deck_parse_jobs ORDER BY deck_id')).rows.map(r=>r.combined_markdown),[null,'ocr'])
  assert.deepEqual((await db.query('SELECT transcript_text,evidence_text,summary FROM public.video_analyses WHERE deck_id=$1',[Z])).rows[0],{transcript_text:null,evidence_text:null,summary:'summary'})
  assert.equal((await actor(null,()=>db.query('SELECT * FROM public.due_competition_material(10)'),'service_role')).rows.length,0)
  await db.query('DELETE FROM public.video_analyses')
})
test('missing prerequisites roll back without replacing working security functions',async()=>{
  const previous=(await db.query("SELECT pg_get_functiondef('public.workspace_security_deck(uuid,boolean)'::regprocedure) AS definition")).rows[0].definition
  await db.exec('ALTER TABLE public.evaluations RENAME COLUMN evaluator_user_id TO missing_actor')
  await assert.rejects(db.exec(sql('52_workspace_security_boundaries.sql')),e=>e.code==='42703'&&e.detail.includes('evaluations.evaluator_user_id'))
  await db.exec('ROLLBACK;ALTER TABLE public.evaluations RENAME COLUMN missing_actor TO evaluator_user_id')
  assert.equal((await db.query("SELECT pg_get_functiondef('public.workspace_security_deck(uuid,boolean)'::regprocedure) AS definition")).rows[0].definition,previous)
})

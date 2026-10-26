import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { before, beforeEach, after, test } from 'node:test'
import { loadWebSource } from './test-support/load-web-source.mjs'

const { PGlite } = await import(process.env.PROFILE_SQL_TEST_MODULE || '@electric-sql/pglite')
const migration = name => readFileSync(new URL('../../../infra/supabase/migrations/' + name, import.meta.url), 'utf8')
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222'
const S = '33333333-3333-4333-8333-333333333333', C = '44444444-4444-4444-8444-444444444444'
const D = '55555555-5555-4555-8555-555555555555', TOKEN = '66666666-6666-4666-8666-666666666666'
const metrics = [{ id: 'proof', name: 'Proof', weight: 100, order: 1 }]
let db
before(async () => {
  db = new PGlite()
  await db.exec(`CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth; CREATE TABLE auth.users(id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz, raw_user_meta_data jsonb DEFAULT '{}');
    CREATE TYPE public.app_role AS ENUM ('user', 'super_admin', 'admin', 'entrepreneur', 'evaluator', 'team_admin');
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      'SELECT NULLIF(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS 'SELECT ''{}''::jsonb';
    CREATE TABLE public.profiles(user_id uuid PRIMARY KEY REFERENCES auth.users(id), role public.app_role, roles text[],
      active_role text DEFAULT 'user', is_active boolean DEFAULT true, full_name text, organization text, expertise text,
      created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
    CREATE FUNCTION public.is_super_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS
      'SELECT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = auth.uid() AND is_active AND role = ''super_admin'')';
    CREATE FUNCTION public.is_team_admin() RETURNS boolean LANGUAGE sql STABLE AS 'SELECT false';
    CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER AS 'SELECT public.is_super_admin()';
    CREATE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN NEW.updated_at := now(); RETURN NEW; END';
    CREATE TABLE public.user_settings(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), evaluation_metrics jsonb,
      evaluation_prompt_template text, visual_analysis_prompt_template text, created_at timestamptz, updated_at timestamptz);`)
  for (const name of ['01_create_teams.sql', '02_create_decks.sql', '16_add_video_pitch_support.sql', '18_add_admin_evaluation_settings.sql', '19_add_rubric_groups.sql', '28_create_cohorts.sql', '29_create_cohort_members.sql', '31_create_cohort_evaluation_settings.sql', '32_add_cohort_to_rubric_groups.sql']) await db.exec(migration(name))
  await db.exec(`ALTER TABLE public.user_settings ADD team_id uuid REFERENCES public.teams(team_id) ON DELETE CASCADE;
    CREATE UNIQUE INDEX idx_user_settings_team ON public.user_settings(team_id)`)
  // Auth and manual-schema extensions are fixtures, not live JWT/RLS proof.
  await db.exec(`ALTER TABLE public.teams ADD owner_user_id uuid REFERENCES auth.users(id);
    CREATE TABLE public.comparison_groups(group_id uuid PRIMARY KEY, cohort_id uuid REFERENCES public.cohorts(cohort_id));
    ALTER TABLE public.decks ADD submitted_by_user_id uuid REFERENCES auth.users(id), ADD cohort_id uuid REFERENCES public.cohorts(cohort_id),
      ADD comparison_group_id uuid REFERENCES public.comparison_groups(group_id),
      ADD requested_evaluation_mode text DEFAULT 'ai', ADD request_notes text, ADD requested_at timestamptz,
      ADD branch_name text, ADD branch_notes text, ADD branch_order integer, ADD branch_created_from_deck_id uuid REFERENCES public.decks(deck_id);
    ALTER TABLE public.decks DROP CONSTRAINT chk_decks_content_type;
    ALTER TABLE public.decks ADD CONSTRAINT chk_decks_content_type CHECK (content_type IN ('pdf','image','video'));
    ALTER TABLE public.video_assets ADD audio_storage_path text, ADD audio_storage_bucket text;
    CREATE TABLE public.evaluation_profiles(profile_id uuid PRIMARY KEY, owner_user_id uuid, status text);
    ALTER TABLE public.cohort_evaluation_settings ADD evaluation_profile_id uuid REFERENCES public.evaluation_profiles(profile_id);
    CREATE TABLE public.judges(judge_id text PRIMARY KEY, is_default_pool boolean, display_order integer, status text);`)
  const foundation = migration('34_product_flow_phase_1_3_foundation.sql')
  await db.exec(foundation.slice(foundation.indexOf('CREATE TABLE IF NOT EXISTS public.cohort_admins'), foundation.indexOf('-- Signup trigger:')))
  await db.exec(foundation.slice(foundation.indexOf('CREATE OR REPLACE FUNCTION public.is_cohort_admin')))
  await db.exec(migration('36_cohort_member_select_policy.sql'))
  const normalizedAuth = migration('39_normalize_profiles_to_user.sql')
  await db.exec(normalizedAuth.slice(normalizedAuth.indexOf('CREATE OR REPLACE FUNCTION public.handle_new_auth_user_profile()')))
  await db.exec('CREATE TRIGGER workspace_test_signup AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user_profile()')
  await db.exec(`
    -- Migration 51 itself must enable and secure the previously disabled core
    -- tables. Do not hide the deployed prerequisite failure in this fixture.
    CREATE TABLE public.assignments(assignment_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), deck_id uuid REFERENCES public.decks(deck_id) ON DELETE CASCADE,
      evaluator_user_id uuid REFERENCES auth.users(id), assignment_type text DEFAULT 'human', assigned_by_user_id uuid REFERENCES auth.users(id),
      judge_id text REFERENCES public.judges(judge_id), status text DEFAULT 'pending',
      CHECK ((assignment_type='human' AND evaluator_user_id IS NOT NULL AND judge_id IS NULL)
        OR (assignment_type='ai' AND evaluator_user_id IS NULL AND judge_id IS NOT NULL)));
    GRANT USAGE ON SCHEMA auth, public TO authenticated, anon, service_role;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
    GRANT SELECT ON public.cohorts, public.cohort_admins, public.cohort_members TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.assignments TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.rubric_groups, public.cohort_evaluation_settings, public.admin_evaluation_settings,
      public.judges, public.teams, public.decks, public.video_assets, public.video_analyses, public.evaluation_profiles,
      public.comparison_groups, public.user_settings TO authenticated;
    CREATE FUNCTION public.inject_workspace_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
      IF current_setting('workspace_test.failure', true) = TG_TABLE_NAME THEN RAISE EXCEPTION 'Injected failure' USING ERRCODE = 'P0001'; END IF;
      RETURN NEW; END $$;
    CREATE TRIGGER workspace_fail BEFORE INSERT OR UPDATE ON public.cohort_admins FOR EACH ROW EXECUTE FUNCTION public.inject_workspace_failure();
    CREATE TRIGGER workspace_fail BEFORE INSERT OR UPDATE ON public.cohort_members FOR EACH ROW EXECUTE FUNCTION public.inject_workspace_failure();
    CREATE TRIGGER workspace_fail BEFORE UPDATE ON public.team_invitations FOR EACH ROW EXECUTE FUNCTION public.inject_workspace_failure();
    CREATE TRIGGER workspace_fail BEFORE INSERT OR UPDATE ON public.cohort_evaluation_settings FOR EACH ROW EXECUTE FUNCTION public.inject_workspace_failure();
    CREATE TRIGGER workspace_fail BEFORE INSERT OR UPDATE ON public.rubric_groups FOR EACH ROW EXECUTE FUNCTION public.inject_workspace_failure();
    CREATE TRIGGER workspace_fail BEFORE INSERT OR UPDATE ON public.judges FOR EACH ROW EXECUTE FUNCTION public.inject_workspace_failure();
    CREATE TRIGGER workspace_fail BEFORE INSERT ON public.decks FOR EACH ROW EXECUTE FUNCTION public.inject_workspace_failure();
    CREATE TRIGGER workspace_fail BEFORE INSERT ON public.video_assets FOR EACH ROW EXECUTE FUNCTION public.inject_workspace_failure();`)
  const unsecured = (await db.query("SELECT relname, relrowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relname = ANY($1::text[]) ORDER BY relname", [['profiles', 'teams', 'decks', 'judges', 'assignments', 'rubric_groups', 'admin_evaluation_settings', 'video_assets', 'video_analyses']])).rows
  assert.equal(unsecured.length, 9)
  assert.ok(unsecured.every(row => row.relrowsecurity === false), 'The test fixture must not pre-enable migration 51 RLS')
  // Install the real legacy core policies without their RLS-enabling setup.
  // Migration 51 must retire their cyclic deck/assignment policy dependencies.
  const legacy = readFileSync(new URL('../../../infra/supabase/manual/phase5_apply_role_rls_policies.sql', import.meta.url), 'utf8')
  await db.exec(legacy.slice(legacy.indexOf('-- profiles\n'), legacy.indexOf('-- evaluations\n')))
  await db.exec(legacy.slice(legacy.indexOf('-- judges (admin-only'), legacy.indexOf('-- visual_analyses\n')))
  // An inherited broad policy must not override migration 51's boundaries.
  for (const table of ['profiles', 'teams', 'decks', 'judges', 'assignments', 'rubric_groups', 'admin_evaluation_settings', 'video_assets', 'video_analyses']) {
    await db.exec(`CREATE POLICY workspace_test_legacy_open ON public.${table} FOR ALL TO PUBLIC USING(true) WITH CHECK(true);
      GRANT SELECT, INSERT, UPDATE, DELETE ON public.${table} TO anon;`)
  }
  await db.exec(`INSERT INTO public.teams(team_id,team_name) VALUES ('${TOKEN}','Preexisting ownerless container')`)
  await db.exec(migration('51_atomic_workspace_commands.sql'))
  assert.equal((await db.query('SELECT created_by_user_id FROM public.teams WHERE team_id=$1', [TOKEN])).rows[0].created_by_user_id, null, 'Do not fabricate creators for historical rows')
  await db.exec(migration('51_atomic_workspace_commands.sql')) // rerunnable definition/policy/grant migration
  // Execute the new boundary migration alongside the real command baseline:
  // the existing 116 SQL cases must still work under migration 52's RLS.
  await db.exec(`CREATE TABLE public.comparison_group_judges(comparison_group_judge_id uuid PRIMARY KEY,group_id uuid REFERENCES public.comparison_groups(group_id));
    CREATE TABLE public.evaluation_jobs(job_id uuid PRIMARY KEY,deck_id uuid REFERENCES public.decks(deck_id) ON DELETE CASCADE,team_id uuid,cohort_id uuid,created_by_user_id uuid);
    CREATE TABLE public.evaluation_reports(report_id uuid PRIMARY KEY,job_id uuid REFERENCES public.evaluation_jobs(job_id) ON DELETE CASCADE,deck_id uuid,team_id uuid);
    CREATE TABLE public.reviewer_evaluations(reviewer_evaluation_id uuid PRIMARY KEY,report_id uuid REFERENCES public.evaluation_reports(report_id) ON DELETE CASCADE,job_id uuid);
    CREATE TABLE public.evaluation_evidence(evidence_id uuid PRIMARY KEY,job_id uuid REFERENCES public.evaluation_jobs(job_id) ON DELETE CASCADE,deck_id uuid);
    CREATE TABLE public.evaluation_job_events(event_id uuid PRIMARY KEY,job_id uuid REFERENCES public.evaluation_jobs(job_id) ON DELETE CASCADE);
    CREATE TABLE public.evaluations(evaluation_id uuid PRIMARY KEY,assignment_id uuid REFERENCES public.assignments(assignment_id) ON DELETE CASCADE,evaluation_source text,evaluator_user_id uuid);
    GRANT SELECT,INSERT,UPDATE,DELETE ON public.comparison_group_judges,public.evaluation_jobs,public.evaluation_reports,public.reviewer_evaluations,public.evaluation_evidence,public.evaluation_job_events,public.evaluations TO authenticated;`)
  await db.exec(migration('52_workspace_security_boundaries.sql'))
  await db.exec(migration('53_submission_growth_workspaces.sql'))
  await db.exec(migration('53_submission_growth_workspaces.sql'))
  await db.exec('GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles, public.teams, public.decks, public.judges, public.assignments, public.video_assets, public.video_analyses, public.rubric_groups, public.cohort_evaluation_settings, public.admin_evaluation_settings, public.user_settings TO service_role')
})
after(async () => { await db?.close() })
beforeEach(async () => {
  await db.exec(`RESET ROLE; SELECT set_config('workspace_test.failure', '', false); SELECT set_config('request.jwt.claim.sub', '', false);
    TRUNCATE public.teams, public.profiles, auth.users, public.rubric_groups, public.judges, public.evaluation_profiles CASCADE;
    DELETE FROM public.admin_evaluation_settings;
    INSERT INTO auth.users(id,email,email_confirmed_at) VALUES ('${A}', 'a@example.invalid', now()), ('${B}', 'b@example.invalid', now()), ('${S}', 's@example.invalid', now());
    UPDATE public.profiles SET role='super_admin', roles=ARRAY['super_admin'], active_role='super_admin' WHERE user_id='${S}';
    INSERT INTO public.cohorts(cohort_id,name,created_by,admin_user_id) VALUES ('${C}','Team A','${A}','${A}'),('${D}','Team B','${B}','${B}');
    INSERT INTO public.judges VALUES ('J101',true,1,'active'),('J102',true,2,'active');
    INSERT INTO public.admin_evaluation_settings(settings_key) VALUES ('default');`)
})
async function asActor(uid, operation, role = 'authenticated') {
  await db.exec(`SET ROLE ${role}`); await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [uid || ''])
  try { return await operation() } finally { await db.exec('RESET ROLE') }
}
async function command(uid, name, body) {
  return asActor(uid, async () => (await db.query(`SELECT public.${name}($1::jsonb) AS result`, [JSON.stringify(body)])).rows[0].result)
}
async function accept(uid = B) { return asActor(uid, async () => (await db.query('SELECT public.accept_workspace_invitation($1::uuid) AS result', [TOKEN])).rows[0].result) }
const rubric = (uid = A, extra = {}) => command(uid, 'write_workspace_rubric', { action: 'create', cohort_id: C, name: 'New rubric', metrics, rejection_reasons: [], activate: true, ...extra })
async function snapshot() {
  const tables = ['profiles','cohorts','cohort_admins','cohort_members','team_invitations','rubric_groups','cohort_evaluation_settings','admin_evaluation_settings','judges','teams','decks','assignments','video_assets','video_analyses']
  return Object.fromEntries(await Promise.all(tables.map(async table => [table, (await db.query(`SELECT to_jsonb(t) AS row FROM public.${table} t ORDER BY to_jsonb(t)::text`)).rows.map(r => r.row)])))
}
async function fault(table) { await db.query("SELECT set_config('workspace_test.failure', $1, false)", [table]) }
async function invite(role = 'evaluator', extra = {}) {
  await db.query('INSERT INTO public.team_invitations(cohort_id,email,invited_role,invited_by,invite_token,status,expires_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [C, extra.email ?? 'b@example.invalid', role, A, TOKEN, extra.status ?? 'pending', extra.expires_at ?? '2099-01-01T00:00:00Z'])
}
test('team creation atomically installs the initial admin, ignores normal-user owner overrides', async () => {
  const result = await command(A,'create_workspace_cohort',{ name:'  New team ', admin_user_id:B })
  assert.equal(result.cohort.admin_user_id,A); assert.equal(result.cohort.name,'New team')
  assert.equal((await db.query('SELECT user_id FROM public.cohort_admins WHERE cohort_id=$1',[result.cohort.cohort_id])).rows[0].user_id,A)
})
test('late admin-membership failure rolls back a newly created team', async () => {
  const before = await snapshot(); await fault('cohort_admins')
  await assert.rejects(command(A,'create_workspace_cohort',{name:'New team'})); assert.deepEqual(await snapshot(),before)
})
test('super admin can assign an active different initial admin', async () => {
  assert.equal((await command(S,'create_workspace_cohort',{name:'Delegated',admin_user_id:B})).cohort.admin_user_id,B)
})
for (const role of ['entrepreneur','evaluator','team_admin','admin']) test('unified user accepts team role and safely repeats acceptance: '+role, async () => {
  await invite(role); const first = await accept(), second = await accept(); assert.deepEqual(first,second)
  assert.equal(first.role,role === 'admin' ? 'team_admin' : role)
  const table = first.role === 'team_admin' ? 'cohort_admins' : 'cohort_members'
  assert.equal((await db.query(`SELECT count(*)::integer AS n FROM public.${table} WHERE cohort_id=$1 AND user_id=$2`,[C,B])).rows[0].n,1)
})
for (const table of ['cohort_members','cohort_admins','team_invitations']) test('invitation failure is atomic: '+table, async () => {
  await invite(table === 'cohort_admins' ? 'team_admin' : 'evaluator'); const before = await snapshot(); await fault(table)
  await assert.rejects(accept()); assert.deepEqual(await snapshot(),before)
})
for (const kind of ['wrong-email','expired','revoked','inactive','unverified']) test('invitation rejects invalid identity/state without any writes: '+kind, async () => {
  await invite('evaluator',{email:kind === 'wrong-email'?'a@example.invalid':undefined,status:kind==='revoked'?'revoked':undefined,expires_at:kind==='expired'?'2000-01-01T00:00:00Z':undefined})
  if(kind==='inactive') await db.query('UPDATE public.profiles SET is_active=false WHERE user_id=$1',[B])
  if(kind==='unverified') await db.query('UPDATE auth.users SET email_confirmed_at=NULL WHERE id=$1',[B])
  const before = await snapshot(); await assert.rejects(accept()); assert.deepEqual(await snapshot(),before)
})
test('an accepted invitation never regrants a subsequently removed membership', async () => {
  await invite(); await accept(); await db.query('DELETE FROM public.cohort_members WHERE user_id=$1',[B]); const before=await snapshot()
  await assert.rejects(accept()); assert.deepEqual(await snapshot(),before)
})
test('rubric create/activate commits group, metrics, pointer and flags together', async () => {
  const result=await rubric(); assert.equal(result.group.is_active,true)
  const row=(await db.query('SELECT * FROM public.cohort_evaluation_settings WHERE cohort_id=$1',[C])).rows[0]
  assert.equal(row.active_rubric_group_id,result.group.group_id); assert.deepEqual(row.evaluation_metrics,metrics)
})
for(const action of ['create','update','activate']) test('late rubric/settings failure rolls back the full command: '+action,async()=>{
  const existing=await rubric(); const before=await snapshot(); await fault('cohort_evaluation_settings')
  const body=action==='create'?{name:'Second'}:{group_id:existing.group.group_id}
  await assert.rejects(rubric(A,{...body,action,metrics:[{...metrics[0],name:'Changed'}]})); assert.deepEqual(await snapshot(),before)
})
test('secondary team admins use scoped settings/RLS and cannot change another team',async()=>{
  await db.query('INSERT INTO public.cohort_admins(cohort_id,user_id) VALUES ($1,$2)',[C,B]); assert.equal((await rubric(B)).group.cohort_id,C)
  await assert.rejects(rubric(A,{cohort_id:D,name:'Foreign'})); await assert.rejects(rubric(A,{cohort_id:null,name:'System'}))
})
test('active pointer, not stale group flags, determines synchronization',async()=>{
  const first=await rubric(); await db.query('UPDATE public.rubric_groups SET is_active=false WHERE group_id=$1',[first.group.group_id])
  await rubric(A,{action:'update',group_id:first.group.group_id,metrics:[{...metrics[0],name:'Synced'}],activate:false})
  const row=(await db.query('SELECT evaluation_metrics FROM public.cohort_evaluation_settings WHERE cohort_id=$1',[C])).rows[0]
  assert.equal(row.evaluation_metrics[0].name,'Synced')
})
async function cohortSettings(uid,patch){return asActor(uid,async()=>(await db.query('SELECT public.write_workspace_cohort_settings($1::uuid,$2::jsonb) AS result',[C,JSON.stringify(patch)])).rows[0].result)}
test('team override reset clears flags without touching system or other-team groups',async()=>{
  await rubric(); const other=await rubric(B,{cohort_id:D,name:'Other'}); await cohortSettings(A,{evaluation_metrics:null,active_rubric_group_id:null})
  const groups=(await db.query('SELECT group_id,is_active FROM public.rubric_groups')).rows
  assert.equal(groups.find(g=>g.group_id===other.group.group_id).is_active,true); assert.equal(groups.filter(g=>g.is_active).length,1)
})
test('team metrics and group stay unchanged if flag update fails late',async()=>{
  await rubric(); const before=await snapshot(); await fault('rubric_groups')
  await assert.rejects(cohortSettings(A,{evaluation_metrics:[{...metrics[0],name:'Changed'}]})); assert.deepEqual(await snapshot(),before)
})
test('team admins cannot change global provider or assign foreign profile references',async()=>{
  await db.query('INSERT INTO public.evaluation_profiles VALUES ($1,$2,$3)',[TOKEN,B,'active'])
  await assert.rejects(cohortSettings(A,{default_llm_provider:'openai-gpt4'})); await assert.rejects(cohortSettings(A,{evaluation_profile_id:TOKEN}))
})
test('system settings commit judge pool and active rubric metrics together',async()=>{
  const group=await rubric(S,{cohort_id:null,name:'System'})
  await command(S,'write_workspace_system_settings',{settings:{evaluation_metrics:metrics,guidance_prompt:'Manual text'},judges:[{judge_id:'J101',status:'archived',is_default_pool:false,display_order:null}]})
  assert.equal((await db.query("SELECT status FROM public.judges WHERE judge_id='J101'")).rows[0].status,'archived')
  assert.deepEqual((await db.query('SELECT metrics FROM public.rubric_groups WHERE group_id=$1',[group.group.group_id])).rows[0].metrics,metrics)
})
for(const table of ['judges','rubric_groups']) test('late system settings failure rolls back settings and judge updates: '+table,async()=>{
  await rubric(S,{cohort_id:null,name:'System'}); const before=await snapshot(); await fault(table)
  await assert.rejects(command(S,'write_workspace_system_settings',{settings:{evaluation_metrics:metrics,guidance_prompt:'Changed'},judges:[{judge_id:'J101',status:'archived',is_default_pool:false,display_order:2}]})); assert.deepEqual(await snapshot(),before)
})
test('system reset leaves cohort rubric flags alone and removes only the system pointer',async()=>{
  const team=await rubric(); await rubric(S,{cohort_id:null,name:'System'})
  await command(S,'write_workspace_system_settings',{settings:{evaluation_metrics:metrics},reset:true})
  assert.equal((await db.query('SELECT is_active FROM public.rubric_groups WHERE group_id=$1',[team.group.group_id])).rows[0].is_active,true)
  assert.equal((await db.query('SELECT active_rubric_group_id FROM public.admin_evaluation_settings')).rows[0].active_rubric_group_id,null)
})
const material=(uid=A,patch={})=>command(uid,'create_workspace_material',{kind:'personal',title:'Pitch',file_url:'https://files.example.invalid/pitch.pdf',content_type:'pdf',...patch})
test('material creation owns team/deck, supports images, and serializes max-based version ordering',async()=>{
  const first=await material(); await db.query('UPDATE public.decks SET branch_order=8 WHERE deck_id=$1',[first.deck_id])
  const second=await material(A,{team_id:first.team_id,content_type:'image'})
  const deck=(await db.query('SELECT * FROM public.decks WHERE deck_id=$1',[second.deck_id])).rows[0]
  assert.equal(deck.branch_order,9); assert.equal(deck.submitted_by_user_id,A); assert.equal(deck.branch_created_from_deck_id,first.deck_id); assert.equal(deck.content_type,'image')
  assert.equal((await db.query('SELECT count(*)::integer AS count FROM public.user_settings WHERE team_id=$1',[first.team_id])).rows[0].count,1)
  const triggerDefinition=(await db.query("SELECT pg_get_functiondef('public.create_default_user_settings()'::regprocedure) AS definition")).rows[0].definition
  assert.match(triggerDefinition,/INSERT INTO public\.user_settings/); assert.match(triggerDefinition,/SET search_path TO ''/)
})
for(const stage of ['decks','video_assets']) test('material failure rolls back a new team, deck and video asset: '+stage,async()=>{
  const before=await snapshot(); await fault(stage)
  await assert.rejects(material(A,{content_type:'video',video_asset:{provider:'youtube'},source_type:'external_url'})); assert.deepEqual(await snapshot(),before)
})
test('personal cohort versions retain locked mode and enforce the submission window',async()=>{
  await db.query('INSERT INTO public.cohort_members(cohort_id,user_id,role) VALUES ($1,$2,$3)',[C,B,'entrepreneur'])
  await db.query("UPDATE public.cohorts SET evaluation_mode_policy='locked',locked_evaluation_mode='human' WHERE cohort_id=$1",[C])
  const first=await material(B,{cohort_id:C}); const second=await material(B,{team_id:first.team_id})
  assert.equal((await db.query('SELECT requested_evaluation_mode FROM public.decks WHERE deck_id=$1',[second.deck_id])).rows[0].requested_evaluation_mode,'human')
  await db.query("UPDATE public.cohorts SET submission_closes_at='2000-01-01' WHERE cohort_id=$1",[C]); const before=await snapshot()
  await assert.rejects(material(B,{team_id:first.team_id})); assert.deepEqual(await snapshot(),before)
})
test('foreign personal teams, unowned managed contexts and missing video assets fail without writes',async()=>{
  const first=await material(); const before=await snapshot()
  await assert.rejects(material(B,{team_id:first.team_id})); await assert.rejects(material(B,{kind:'managed',cohort_id:C})); await assert.rejects(material(A,{content_type:'video'})); assert.deepEqual(await snapshot(),before)
})
test('managed video creation commits its asset and managed versions retain the original submitter',async()=>{
  const video=await material(S,{kind:'managed',content_type:'video',source_type:'external_url',video_asset:{provider:'youtube'}})
  assert.equal((await db.query('SELECT provider FROM public.video_assets WHERE deck_id=$1',[video.deck_id])).rows[0].provider,'youtube')
  const pitch=await material(B,{cohort_id:D})
  const revision=await material(S,{kind:'managed-version',source_deck_id:pitch.deck_id,title:undefined})
  const deck=(await db.query('SELECT * FROM public.decks WHERE deck_id=$1',[revision.deck_id])).rows[0]
  assert.equal(deck.submitted_by_user_id,B);assert.equal(deck.cohort_id,D);assert.equal(deck.branch_order,2)
})
test('comparison material inherits its group scope and remains an independent initial pitch',async()=>{
  await db.query('INSERT INTO public.comparison_groups VALUES ($1,$2)',[TOKEN,C])
  const first=await material(S,{kind:'managed',comparison_group_id:TOKEN}),second=await material(S,{kind:'managed',comparison_group_id:TOKEN})
  for(const id of [first.deck_id,second.deck_id]){
    const deck=(await db.query('SELECT * FROM public.decks WHERE deck_id=$1',[id])).rows[0]
    assert.equal(deck.comparison_group_id,TOKEN);assert.equal(deck.cohort_id,C);assert.equal(deck.version,'before');assert.equal(deck.branch_order,1);assert.equal(deck.branch_created_from_deck_id,null)
  }
})
for(const name of ['create_workspace_cohort','write_workspace_rubric','write_workspace_system_settings','create_workspace_material']) test('inactive accounts cannot call '+name,async()=>{
  await db.query('UPDATE public.profiles SET is_active=false WHERE user_id=$1',[A]); const before=await snapshot()
  await assert.rejects(command(A,name,{action:'create',name:'Denied',settings:{},kind:'personal',title:'Denied',file_url:'https://example.invalid/x'})); assert.deepEqual(await snapshot(),before)
})
test('anonymous and service-role calls have no execute privilege, even with a spoofed subject',async()=>{
  for(const role of ['anon','service_role']) await assert.rejects(asActor(S,()=>db.query("SELECT public.create_workspace_cohort('{\"name\":\"Denied\"}')"),role),/permission denied/)
})

const protectedTables = ['rubric_groups', 'cohort_evaluation_settings', 'admin_evaluation_settings', 'video_assets', 'video_analyses']
async function protectedRows() {
  const group = await rubric()
  const video = await material(A, { cohort_id: C, content_type: 'video', source_type: 'external_url', video_asset: { provider: 'manual-fixture' } })
  await asActor(A, () => db.query("INSERT INTO public.video_analyses(deck_id,model_used) VALUES ($1,'offline-fixture')", [video.deck_id]))
  return { group: group.group.group_id, deck: video.deck_id }
}
test('actual migration enables every settings/video table and installs restrictive boundaries', async () => {
  const flags = (await db.query("SELECT relname, relrowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relname = ANY($1::text[])", [protectedTables])).rows
  assert.equal(flags.length, 5); assert.ok(flags.every(row => row.relrowsecurity))
  const boundaries = (await db.query("SELECT tablename, policyname, permissive FROM pg_policies WHERE schemaname='public' AND tablename = ANY($1::text[]) AND policyname = ANY($2::text[])", [protectedTables, ['p_workspace_access_boundary', 'p_workspace_update_boundary', 'p_workspace_delete_boundary']])).rows
  assert.equal(boundaries.length, 15); assert.ok(boundaries.every(row => row.permissive === 'RESTRICTIVE'))
})
for (const table of protectedTables) for (const actorKind of ['inactive', 'anonymous']) test('direct SDK-style reads cannot use an inherited open policy: ' + table + '/' + actorKind, async () => {
  await protectedRows()
  if (actorKind === 'inactive') await db.query('UPDATE public.profiles SET is_active=false WHERE user_id=$1', [A])
  await asActor(actorKind === 'inactive' ? A : S, async () => {
    try { assert.deepEqual((await db.query(`SELECT * FROM public.${table}`)).rows, []) }
    catch (error) { assert.equal(error.code, '42501', 'Only an actual permission denial is an acceptable rejected read') }
  }, actorKind === 'inactive' ? 'authenticated' : 'anon')
})
for (const table of protectedTables.filter(table => table !== 'admin_evaluation_settings')) test('unrelated accounts cannot read another team’s rows despite an inherited open policy: ' + table, async () => {
  await protectedRows()
  assert.deepEqual(await asActor(B, async () => (await db.query(`SELECT * FROM public.${table}`)).rows), [])
})
test('active accounts retain inherited system defaults but cannot read unrelated settings keys', async () => {
  await asActor(S, () => db.query("INSERT INTO public.admin_evaluation_settings(settings_key) VALUES ('private-test-key')"))
  const rows = await asActor(B, async () => (await db.query('SELECT settings_key FROM public.admin_evaluation_settings')).rows)
  assert.deepEqual(rows, [{ settings_key: 'default' }])
})
for (const table of protectedTables) test('non-owner direct updates and deletes cannot bypass command authorization: ' + table, async () => {
  await protectedRows(); const before = await snapshot()
  const column = { rubric_groups: 'name', cohort_evaluation_settings: 'guidance_prompt', admin_evaluation_settings: 'guidance_prompt', video_assets: 'provider', video_analyses: 'summary' }[table]
  await asActor(B, async () => {
    assert.deepEqual((await db.query(`UPDATE public.${table} SET ${column}='unauthorized' RETURNING *`)).rows, [])
    assert.deepEqual((await db.query(`DELETE FROM public.${table} RETURNING *`)).rows, [])
  })
  assert.deepEqual(await snapshot(), before)
})
test('team members can read scoped settings/rubrics but cannot mutate or reparent them', async () => {
  const rows = await protectedRows()
  await db.query("INSERT INTO public.cohort_members(cohort_id,user_id,role) VALUES ($1,$2,'evaluator')", [C, B])
  await asActor(B, async () => {
    assert.equal((await db.query('SELECT group_id FROM public.rubric_groups WHERE group_id=$1', [rows.group])).rows.length, 1)
    assert.equal((await db.query('SELECT cohort_id FROM public.cohort_evaluation_settings WHERE cohort_id=$1', [C])).rows.length, 1)
    assert.deepEqual((await db.query("UPDATE public.rubric_groups SET name='unauthorized' WHERE group_id=$1 RETURNING *", [rows.group])).rows, [])
    assert.deepEqual((await db.query('DELETE FROM public.rubric_groups WHERE group_id=$1 RETURNING *', [rows.group])).rows, [])
    await assert.rejects(db.query("INSERT INTO public.rubric_groups(name,cohort_id) VALUES ('unauthorized',$1)", [C]), error => error.code === '42501')
  })
  const own = await rubric(B, { cohort_id: D, name: 'Owned by B' })
  await assert.rejects(asActor(B, () => db.query('UPDATE public.rubric_groups SET cohort_id=$1 WHERE group_id=$2', [C, own.group.group_id])), error => error.code === '42501')
})
for (const table of ['video_assets', 'video_analyses']) test('assigned video reviewers retain read access without write/delete permission: ' + table, async () => {
  const rows = await protectedRows()
  await db.query('INSERT INTO public.assignments(deck_id,evaluator_user_id) VALUES ($1,$2)', [rows.deck, B])
  const before = await snapshot()
  await asActor(B, async () => {
    assert.equal((await db.query(`SELECT * FROM public.${table} WHERE deck_id=$1`, [rows.deck])).rows.length, 1)
    const column = table === 'video_assets' ? 'provider' : 'summary'
    assert.deepEqual((await db.query(`UPDATE public.${table} SET ${column}='unauthorized' WHERE deck_id=$1 RETURNING *`, [rows.deck])).rows, [])
    assert.deepEqual((await db.query(`DELETE FROM public.${table} WHERE deck_id=$1 RETURNING *`, [rows.deck])).rows, [])
  })
  assert.deepEqual(await snapshot(), before)
})
test('owners and secondary team admins retain video creation/update access', async () => {
  const rows = await protectedRows()
  assert.equal((await asActor(A, () => db.query("UPDATE public.video_analyses SET summary='owner' WHERE deck_id=$1 RETURNING *", [rows.deck]))).rows.length, 1)
  await db.query('INSERT INTO public.cohort_admins(cohort_id,user_id) VALUES ($1,$2)', [C, B])
  assert.equal((await asActor(B, () => db.query("UPDATE public.video_assets SET provider='manager' WHERE deck_id=$1 RETURNING *", [rows.deck]))).rows.length, 1)
  const next = await material(B, { kind: 'managed-version', source_deck_id: rows.deck, content_type: 'video', source_type: 'external_url', video_asset: { provider: 'manual-fixture' } })
  assert.equal((await db.query('SELECT submitted_by_user_id FROM public.decks WHERE deck_id=$1', [next.deck_id])).rows[0].submitted_by_user_id, A)
})
for (const [table, sql] of [
  ['admin_evaluation_settings', "INSERT INTO public.admin_evaluation_settings(settings_key) VALUES ('unauthorized')"],
  ['cohort_evaluation_settings', `INSERT INTO public.cohort_evaluation_settings(cohort_id) VALUES ('${C}')`],
  ['video_assets', `INSERT INTO public.video_assets(deck_id,source_type,source_url,normalized_source_url) SELECT deck_id,'upload','fixture','fixture' FROM public.decks LIMIT 1`],
  ['video_analyses', "INSERT INTO public.video_analyses(deck_id,model_used) SELECT deck_id,'fixture' FROM public.decks LIMIT 1"],
]) test('direct unauthorized inserts fail closed even with a read-only source deck: ' + table, async () => {
  const rows = await protectedRows()
  await db.query('INSERT INTO public.assignments(deck_id,evaluator_user_id) VALUES ($1,$2)', [rows.deck, B])
  const before = await snapshot()
  await assert.rejects(asActor(B, () => db.query(sql)), error => error.code === '42501')
  assert.deepEqual(await snapshot(), before)
})

const coreTables = ['profiles', 'teams', 'decks', 'judges', 'assignments']
test('the exact disabled core-table deployment state is repaired without changing existing rows', async () => {
  await protectedRows()
  const before = await snapshot()
  for (const table of coreTables) await db.exec(`ALTER TABLE public.${table} DISABLE ROW LEVEL SECURITY`)
  await db.exec(migration('51_atomic_workspace_commands.sql'))
  await db.exec(migration('51_atomic_workspace_commands.sql'))
  const flags = (await db.query("SELECT relname, relrowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relname=ANY($1::text[])", [coreTables])).rows
  assert.equal(flags.length, 5); assert.ok(flags.every(row => row.relrowsecurity))
  assert.deepEqual(await snapshot(), before)
  const policies = (await db.query("SELECT tablename, permissive FROM pg_policies WHERE schemaname='public' AND tablename=ANY($1::text[]) AND policyname LIKE 'p_workspace_core_%boundary'", [coreTables])).rows
  assert.equal(policies.length, 15); assert.ok(policies.every(row => row.permissive === 'RESTRICTIVE'))
  assert.deepEqual((await db.query("SELECT policyname FROM pg_policies WHERE policyname IN ('p_decks_evaluator_assigned_select','p_assignments_owner_select','p_teams_evaluator_assigned_select')")).rows, [])
})
for (const table of ['profiles', 'teams', 'decks', 'assignments']) test('unrelated accounts cannot read, update or delete another owner’s core rows: ' + table, async () => {
  const own = await material(A, { cohort_id: C })
  const assignment = (await db.query('INSERT INTO public.assignments(deck_id,evaluator_user_id) VALUES ($1,$2) RETURNING assignment_id', [own.deck_id, A])).rows[0].assignment_id
  const [key, value, column] = { profiles: ['user_id', A, 'full_name'], teams: ['team_id', own.team_id, 'team_name'], decks: ['deck_id', own.deck_id, 'status'], assignments: ['assignment_id', assignment, 'status'] }[table]
  const before = await snapshot()
  await asActor(B, async () => {
    assert.deepEqual((await db.query(`SELECT * FROM public.${table} WHERE ${key}=$1`, [value])).rows, [])
    assert.deepEqual((await db.query(`UPDATE public.${table} SET ${column}='denied' WHERE ${key}=$1 RETURNING *`, [value])).rows, [])
    assert.deepEqual((await db.query(`DELETE FROM public.${table} WHERE ${key}=$1 RETURNING *`, [value])).rows, [])
  })
  assert.deepEqual(await snapshot(), before)
})
for (const table of coreTables) test('anonymous spoofing cannot read protected core rows despite inherited open policies: ' + table, async () => {
  await protectedRows()
  await asActor(S, async () => {
    try { assert.deepEqual((await db.query(`SELECT * FROM public.${table}`)).rows, []) }
    catch (error) { assert.equal(error.code, '42501') }
  }, 'anon')
})
for (const table of coreTables.filter(table => table !== 'profiles')) test('inactive accounts cannot read protected core rows: ' + table, async () => {
  await protectedRows(); await db.query('UPDATE public.profiles SET is_active=false WHERE user_id=$1', [A])
  assert.deepEqual(await asActor(A, async () => (await db.query(`SELECT * FROM public.${table}`)).rows), [])
})
test('inactive accounts can inspect only their own profile and cannot edit it', async () => {
  await db.query('UPDATE public.profiles SET is_active=false WHERE user_id=$1', [A])
  await asActor(A, async () => {
    assert.deepEqual((await db.query('SELECT user_id, is_active FROM public.profiles')).rows, [{ user_id: A, is_active: false }])
    assert.deepEqual((await db.query("UPDATE public.profiles SET full_name='denied' RETURNING user_id")).rows, [])
  })
})
test('accounts retain profile display edits without role, activity, identity or timestamp escalation', async () => {
  const updated = await asActor(A, () => db.query("UPDATE public.profiles SET full_name='Owner',organization='Research',expertise='Design' WHERE user_id=$1 RETURNING full_name,organization,expertise", [A]))
  assert.deepEqual(updated.rows, [{ full_name: 'Owner', organization: 'Research', expertise: 'Design' }])
  const before = await snapshot()
  for (const sql of ["role='super_admin'", "roles=ARRAY['super_admin']", "active_role='super_admin'", 'is_active=false', `user_id='${B}'`, "created_at='2000-01-01'"])
    await assert.rejects(asActor(A, () => db.query(`UPDATE public.profiles SET ${sql} WHERE user_id=$1`, [A])), error => error.code === '42501')
  assert.deepEqual(await snapshot(), before)
  assert.deepEqual((await asActor(A, () => db.query('DELETE FROM public.profiles WHERE user_id=$1 RETURNING user_id', [A]))).rows, [])
})
test('system administrators retain profile/role management and ordinary Auth signup still creates a user', async () => {
  assert.equal((await asActor(S, () => db.query("UPDATE public.profiles SET role='super_admin',roles=ARRAY['super_admin'],active_role='super_admin' WHERE user_id=$1 RETURNING user_id", [B]))).rows.length, 1)
  await db.query("INSERT INTO auth.users(id,email,email_confirmed_at,raw_user_meta_data) VALUES ($1,'signup@example.invalid',now(),$2::jsonb)", [TOKEN, JSON.stringify({ full_name: 'New researcher', role: 'super_admin', roles: ['super_admin'] })])
  assert.deepEqual((await db.query('SELECT role,roles,active_role,full_name FROM public.profiles WHERE user_id=$1', [TOKEN])).rows, [{ role: 'user', roles: ['user'], active_role: 'user', full_name: 'New researcher' }])
})
test('cohort managers see member profiles, not unrelated private accounts', async () => {
  assert.deepEqual((await asActor(A, () => db.query('SELECT user_id FROM public.profiles WHERE user_id=$1', [B]))).rows, [])
  await db.query("INSERT INTO public.cohort_members(cohort_id,user_id,role) VALUES ($1,$2,'evaluator')", [C, B])
  assert.deepEqual((await asActor(A, () => db.query('SELECT user_id FROM public.profiles WHERE user_id=$1', [B]))).rows, [{ user_id: B }])
  assert.deepEqual((await asActor(A, () => db.query('SELECT user_id FROM public.profiles WHERE user_id=$1', [S]))).rows, [])
  assert.deepEqual((await asActor(B, () => db.query('SELECT user_id FROM public.profiles WHERE user_id=$1', [A]))).rows, [])
})
test('scoped eligibility checks reveal only role eligibility before membership, not private profile fields', async () => {
  await db.query("UPDATE public.profiles SET full_name='Private candidate',organization='Private organization' WHERE user_id=$1", [B])
  assert.deepEqual((await asActor(A, () => db.query('SELECT * FROM public.profiles WHERE user_id=$1', [B]))).rows, [])
  const result = (await asActor(A, () => db.query('SELECT public.workspace_cohort_profile_eligibility($1,$2) AS result', [C, B]))).rows[0].result
  assert.deepEqual(result, { role: 'user', roles: ['user'], is_active: true })
  await assert.rejects(asActor(B, () => db.query('SELECT public.workspace_cohort_profile_eligibility($1,$2)', [C, A])), error => error.code === '42501')
  for (const role of ['anon', 'service_role']) await assert.rejects(asActor(S, () => db.query('SELECT public.workspace_cohort_profile_eligibility($1,$2)', [C, B]), role), error => error.code === '42501')
})
test('owned submission containers cannot be reassigned or created with a spoofed creator', async () => {
  const own = await material(A); const before = await snapshot()
  await assert.rejects(asActor(A, () => db.query('UPDATE public.teams SET owner_user_id=$1 WHERE team_id=$2', [B, own.team_id])), error => error.code === '42501')
  await assert.rejects(asActor(A, () => db.query('UPDATE public.teams SET created_by_user_id=$1 WHERE team_id=$2', [B, own.team_id])), error => error.code === '42501')
  await assert.rejects(asActor(A, () => db.query("INSERT INTO public.teams(team_name,owner_user_id,created_by_user_id) VALUES ('spoofed',$1,$2)", [A, B])), error => error.code === '42501')
  assert.deepEqual(await snapshot(), before)
})
test('managed containers are scoped before and after their first deck; read-only reviewers can see their label', async () => {
  const own = await material(A, { kind: 'managed', cohort_id: C })
  assert.deepEqual((await db.query('SELECT owner_user_id,created_by_user_id FROM public.teams WHERE team_id=$1', [own.team_id])).rows, [{ owner_user_id: null, created_by_user_id: A }])
  assert.deepEqual((await asActor(B, () => db.query('SELECT team_id FROM public.teams WHERE team_id=$1', [own.team_id]))).rows, [])
  await db.query('UPDATE public.teams SET created_by_user_id=NULL WHERE team_id=$1', [own.team_id])
  assert.equal((await asActor(A, () => db.query('SELECT team_id FROM public.teams WHERE team_id=$1', [own.team_id]))).rows.length, 1)
  await db.query('INSERT INTO public.assignments(deck_id,evaluator_user_id) VALUES ($1,$2)', [own.deck_id, B])
  assert.equal((await asActor(B, () => db.query('SELECT team_id FROM public.teams WHERE team_id=$1', [own.team_id]))).rows.length, 1)
  assert.deepEqual((await asActor(B, () => db.query("UPDATE public.teams SET team_name='denied' WHERE team_id=$1 RETURNING team_id", [own.team_id]))).rows, [])
})
test('deck inserts and updates cannot hijack foreign containers or foreign cohort scope', async () => {
  const own = await material(A, { cohort_id: C }), foreign = await material(B, { cohort_id: D })
  const before = await snapshot()
  for (const [team, cohort] of [[foreign.team_id, C], [own.team_id, D]])
    await assert.rejects(asActor(A, () => db.query("INSERT INTO public.decks(team_id,version,file_url,submitted_by_user_id,cohort_id) VALUES ($1,'after','fixture',$2,$3)", [team, A, cohort])), error => error.code === '42501')
  await assert.rejects(asActor(A, () => db.query('UPDATE public.decks SET cohort_id=$1 WHERE deck_id=$2', [D, own.deck_id])), error => error.code === '42501')
  await assert.rejects(asActor(A, () => db.query('UPDATE public.decks SET submitted_by_user_id=$1,team_id=$2,cohort_id=$3 WHERE deck_id=$4', [B, foreign.team_id, D, own.deck_id])), error => error.code === '42501')
  assert.deepEqual(await snapshot(), before)
})
test('assigned reviewers can read decks but cannot mutate or delete them', async () => {
  const own = await material(A, { cohort_id: C })
  await db.query('INSERT INTO public.assignments(deck_id,evaluator_user_id) VALUES ($1,$2)', [own.deck_id, B])
  await asActor(B, async () => {
    assert.equal((await db.query('SELECT deck_id FROM public.decks WHERE deck_id=$1', [own.deck_id])).rows.length, 1)
    assert.deepEqual((await db.query("UPDATE public.decks SET status='completed' WHERE deck_id=$1 RETURNING deck_id", [own.deck_id])).rows, [])
    assert.deepEqual((await db.query('DELETE FROM public.decks WHERE deck_id=$1 RETURNING deck_id', [own.deck_id])).rows, [])
  })
})
test('owners retain deletion of non-running versions but cannot cascade-delete a running submission', async () => {
  const own = await material(A, { cohort_id: C })
  await asActor(A, () => db.query("UPDATE public.decks SET status='evaluating' WHERE deck_id=$1", [own.deck_id]))
  assert.deepEqual((await asActor(A, () => db.query('DELETE FROM public.decks WHERE deck_id=$1 RETURNING deck_id', [own.deck_id]))).rows, [])
  assert.deepEqual((await asActor(A, () => db.query('DELETE FROM public.teams WHERE team_id=$1 RETURNING team_id', [own.team_id]))).rows, [])
  await asActor(A, () => db.query("UPDATE public.decks SET status='uploaded' WHERE deck_id=$1", [own.deck_id]))
  assert.equal((await asActor(A, () => db.query('DELETE FROM public.decks WHERE deck_id=$1 RETURNING deck_id', [own.deck_id]))).rows.length, 1)
})
test('judge pool reads work for active accounts, while only system administrators may change it', async () => {
  assert.equal((await asActor(A, () => db.query('SELECT judge_id FROM public.judges'))).rows.length, 2)
  assert.deepEqual((await asActor(A, () => db.query("UPDATE public.judges SET status='archived' RETURNING judge_id"))).rows, [])
  await assert.rejects(asActor(A, () => db.query("INSERT INTO public.judges(judge_id,status) VALUES ('unauthorized','active')")), error => error.code === '42501')
  assert.equal((await asActor(S, () => db.query("UPDATE public.judges SET status='archived' WHERE judge_id='J101' RETURNING judge_id"))).rows.length, 1)
})
test('an unrelated account cannot manufacture deck access by inserting a reviewer assignment', async () => {
  const own = await material(A, { cohort_id: C }), before = await snapshot()
  await assert.rejects(asActor(B, () => db.query("INSERT INTO public.assignments(deck_id,evaluator_user_id,assignment_type,assigned_by_user_id) VALUES ($1,$2,'human',$2)", [own.deck_id, B])), error => error.code === '42501')
  assert.deepEqual((await asActor(B, () => db.query('SELECT deck_id FROM public.decks WHERE deck_id=$1', [own.deck_id]))).rows, [])
  assert.deepEqual(await snapshot(), before)
})
test('reviewer status updates work without letting them change assignment identity or delete it', async () => {
  const own = await material(A, { cohort_id: C })
  const assignment = (await db.query('INSERT INTO public.assignments(deck_id,evaluator_user_id) VALUES ($1,$2) RETURNING assignment_id', [own.deck_id, B])).rows[0].assignment_id
  await db.query('INSERT INTO public.assignments(deck_id,evaluator_user_id) VALUES ($1,$2)', [own.deck_id, A])
  assert.deepEqual((await asActor(B, () => db.query('SELECT assignment_id FROM public.assignments WHERE deck_id=$1', [own.deck_id]))).rows, [{ assignment_id: assignment }])
  assert.equal((await asActor(B, () => db.query("UPDATE public.assignments SET status='evaluating' WHERE assignment_id=$1 RETURNING assignment_id", [assignment]))).rows.length, 1)
  const before = await snapshot()
  await assert.rejects(asActor(B, () => db.query('UPDATE public.assignments SET evaluator_user_id=$1 WHERE assignment_id=$2', [A, assignment])), error => error.code === '42501')
  await assert.rejects(asActor(B, () => db.query("UPDATE public.assignments SET assignment_type='ai' WHERE assignment_id=$1", [assignment])), error => error.code === '42501')
  assert.deepEqual((await asActor(B, () => db.query('DELETE FROM public.assignments WHERE assignment_id=$1 RETURNING assignment_id', [assignment]))).rows, [])
  assert.deepEqual(await snapshot(), before)
})
test('owners and scoped administrators can create assignments but cannot spoof another assigning actor', async () => {
  const own = await material(A, { cohort_id: C })
  assert.equal((await asActor(A, () => db.query('INSERT INTO public.assignments(deck_id,evaluator_user_id,assigned_by_user_id) VALUES ($1,$2,$3) RETURNING assignment_id', [own.deck_id, B, A]))).rows.length, 1)
  await assert.rejects(asActor(A, () => db.query('INSERT INTO public.assignments(deck_id,evaluator_user_id,assigned_by_user_id) VALUES ($1,$2,$3)', [own.deck_id, B, B])), error => error.code === '42501')
  await db.query('INSERT INTO public.cohort_admins(cohort_id,user_id) VALUES ($1,$2)', [C, B])
  assert.equal((await asActor(B, () => db.query('INSERT INTO public.assignments(deck_id,evaluator_user_id,assigned_by_user_id) VALUES ($1,$2,$2) RETURNING assignment_id', [own.deck_id, B]))).rows.length, 1)
})
test('existing server service-role table writes retain bypass behavior without gaining command execution', async () => {
  assert.equal((await asActor(null, () => db.query("UPDATE public.profiles SET is_active=false WHERE user_id=$1 RETURNING user_id", [B]), 'service_role')).rows.length, 1)
  assert.equal((await asActor(null, () => db.query("UPDATE public.judges SET status='archived' RETURNING judge_id"), 'service_role')).rows.length, 2)
  const team = (await asActor(null, () => db.query("INSERT INTO public.teams(team_name) VALUES ('Server fixture') RETURNING team_id"), 'service_role')).rows[0].team_id
  const deck = (await asActor(null, () => db.query("INSERT INTO public.decks(team_id,version,file_url) VALUES ($1,'before','fixture') RETURNING deck_id", [team]), 'service_role')).rows[0].deck_id
  assert.equal((await asActor(null, () => db.query("INSERT INTO public.assignments(deck_id,assignment_type,judge_id) VALUES ($1,'ai','J101') RETURNING assignment_id", [deck]), 'service_role')).rows.length, 1)
  await assert.rejects(asActor(null, () => db.query('SELECT public.workspace_cohort_profile_eligibility($1,$2)', [C, B]), 'service_role'), error => error.code === '42501')
})

const writes=loadWebSource('lib/workspace/write-command.ts')
for(const [code,status,committed] of [['PGRST202',503,false],['42501',403,false],['P0002',404,false],['23505',409,false],['22023',400,false],['P0001',503,false],['08006',503,'unknown'],[undefined,503,'unknown']]) test('RPC failure mapping never invents rollback: '+code,async()=>{
  const fake={rpc:async()=>({error:{code,message:'PRIVATE'},data:null})}
  await assert.rejects(writes.workspaceCommand(fake,'write_workspace_rubric',{},'group'),error=>{assert.equal(error.status,status);assert.equal(error.committed,committed);assert.doesNotMatch(error.message,/PRIVATE/);return true})
})
for(const data of [null,{},[],{group:null}]) test('malformed save acknowledgement is unknown, not evidence for cleanup: '+JSON.stringify(data),async()=>{
  await assert.rejects(writes.workspaceCommand({rpc:async()=>({data,error:null})},'command',{},'group'),e=>e.committed==='unknown')
})
test('a standalone v_type declaration reproduces the reported 42601, unlike the complete migration', async () => {
  await assert.rejects(db.exec("v_type text := COALESCE(p_command->>'content_type', 'pdf');"),
    error => error.code === '42601' && /syntax error at or near "v_type"/.test(error.message))
  assert.equal((await db.query("SELECT count(*)::integer AS count FROM pg_proc WHERE oid='public.create_workspace_material(jsonb)'::regprocedure")).rows[0].count, 1)
})
test('migration reports all missing schema prerequisites and leaves prior commands unchanged', async () => {
  const before = (await db.query("SELECT pg_get_functiondef('public.create_workspace_material(jsonb)'::regprocedure) AS definition")).rows[0].definition
  await db.exec('ALTER TABLE public.cohort_evaluation_settings DROP COLUMN evaluation_profile_id; ALTER TABLE public.admin_evaluation_settings DROP COLUMN guidance_prompt')
  try {
    await assert.rejects(db.exec(migration('51_atomic_workspace_commands.sql')), error => error.code === '42703' && error.detail.includes('public.cohort_evaluation_settings.evaluation_profile_id') && error.detail.includes('public.admin_evaluation_settings.guidance_prompt'))
    await db.exec('ROLLBACK')
    assert.equal((await db.query("SELECT pg_get_functiondef('public.create_workspace_material(jsonb)'::regprocedure) AS definition")).rows[0].definition, before)
  } finally {
    await db.exec("ROLLBACK; ALTER TABLE public.cohort_evaluation_settings ADD evaluation_profile_id uuid REFERENCES public.evaluation_profiles(profile_id); ALTER TABLE public.admin_evaluation_settings ADD guidance_prompt text NOT NULL DEFAULT ''")
  }
})
test('migration supplies missing nullable audio metadata and can be reapplied', async () => {
  await db.exec('ALTER TABLE public.video_assets DROP COLUMN audio_storage_path, DROP COLUMN audio_storage_bucket')
  await db.exec(migration('51_atomic_workspace_commands.sql'))
  const columns = (await db.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='video_assets' AND column_name IN ('audio_storage_path','audio_storage_bucket')")).rows
  assert.equal(columns.length, 2)
  await db.exec(migration('51_atomic_workspace_commands.sql'))
})
test('missing cohort-membership RLS fails closed and rolls back additive changes', async () => {
  await db.exec('ALTER TABLE public.cohorts DISABLE ROW LEVEL SECURITY; ALTER TABLE public.video_assets DROP COLUMN audio_storage_path')
  try {
    await assert.rejects(db.exec(migration('51_atomic_workspace_commands.sql')), error => error.code === '42501' && error.detail.includes('public.cohorts'))
    await db.exec('ROLLBACK')
    assert.equal((await db.query("SELECT count(*)::integer AS count FROM information_schema.columns WHERE table_schema='public' AND table_name='video_assets' AND column_name='audio_storage_path'")).rows[0].count, 0)
  } finally {
    await db.exec('ROLLBACK; ALTER TABLE public.cohorts ENABLE ROW LEVEL SECURITY; ALTER TABLE public.video_assets ADD audio_storage_path text')
  }
})
test('thrown transport and invalid request body have distinct commit knowledge',async()=>{
  await assert.rejects(writes.workspaceCommand({rpc:async()=>{throw Error('Lost response')}},'command',{},'group'),e=>e.committed==='unknown')
  await assert.rejects(writes.workspaceRequestBody(new Request('https://example.invalid',{method:'POST',body:'null'})),e=>e.status===400&&e.committed===false)
})

async function growthSave(uid, deck, section, revision, data) {
  return asActor(uid, async () => (await db.query('SELECT public.save_submission_growth_section($1,$2,$3,$4::jsonb) AS result', [deck, section, revision, JSON.stringify(data)])).rows[0].result)
}
async function growthStart(uid, deck, request = TOKEN) {
  return asActor(uid, async () => (await db.query('SELECT public.start_submission_competitor_search($1,$2,$3::jsonb) AS result', [deck, request, '{"description":"Offline public business summary"}'])).rows[0].result)
}
async function growthFinish(uid, request, result, error = null) {
  return asActor(uid, async () => (await db.query('SELECT public.finish_submission_competitor_search($1,$2::jsonb,$3) AS result', [request, result === null ? null : JSON.stringify(result), error])).rows[0].result)
}
test('growth migration requires 52 and rolls back without creating tables', async () => {
  const isolated = new PGlite()
  try {
    await assert.rejects(isolated.exec(migration('53_submission_growth_workspaces.sql')), /Apply migration 52/)
    await isolated.exec('ROLLBACK')
    assert.equal((await isolated.query("SELECT to_regclass('public.submission_growth_sections') AS table_name")).rows[0].table_name, null)
  } finally { await isolated.close() }
})
test('growth saves return acknowledged revisions, reject stale first inserts and preserve saved data', async () => {
  const own = await material()
  const first = await growthSave(A, own.deck_id, 'actions', 0, { items: [] })
  assert.equal(first.revision, 1); assert.equal(first.write_committed, true); assert.equal(first.updated_by, A)
  await assert.rejects(growthSave(A, own.deck_id, 'actions', 0, { items: ['stale'] }), e => e.code === '23505')
  const second = await growthSave(A, own.deck_id, 'actions', 1, { items: [{ title: 'Saved work' }] })
  assert.equal(second.revision, 2)
  assert.deepEqual(second.data, { items: [{ title: 'Saved work' }] })
})
test('growth sections isolate versions and cannot be read or written by another submitter', async () => {
  const own = await material(), other = await material(B)
  await growthSave(A, own.deck_id, 'actions', 0, { items: [] })
  await assert.rejects(growthSave(B, own.deck_id, 'actions', 1, {}), e => e.code === '42501')
  assert.equal((await asActor(B, () => db.query('SELECT * FROM public.submission_growth_sections WHERE deck_id=$1', [own.deck_id]))).rows.length, 0)
  assert.equal((await asActor(A, () => db.query('SELECT * FROM public.submission_growth_sections WHERE deck_id=$1', [other.deck_id]))).rows.length, 0)
})
test('growth notes are shared with scoped managers but never merely assigned reviewers', async () => {
  const own = await material(A, { cohort_id: C })
  await growthSave(A, own.deck_id, 'actions', 0, { items: [] })
  await asActor(A, () => db.query('INSERT INTO public.assignments(deck_id,evaluator_user_id,assigned_by_user_id) VALUES ($1,$2,$3)', [own.deck_id, B, A]))
  assert.equal((await asActor(B, () => db.query('SELECT * FROM public.submission_growth_sections'))).rows.length, 0)
  await assert.rejects(growthSave(B, own.deck_id, 'actions', 1, {}), e => e.code === '42501')
  await db.query('INSERT INTO public.cohort_admins(cohort_id,user_id) VALUES ($1,$2)', [C, B])
  assert.equal((await growthSave(B, own.deck_id, 'actions', 1, { items: [] })).revision, 2)
  assert.equal((await growthSave(S, own.deck_id, 'actions', 2, { items: [] })).revision, 3)
})
test('direct growth DML cannot bypass revisions or reparent records', async () => {
  const own = await material(), other = await material()
  await growthSave(A, own.deck_id, 'actions', 0, { items: [] })
  for (const statement of ["UPDATE public.submission_growth_sections SET data='{}'", `UPDATE public.submission_growth_sections SET deck_id='${other.deck_id}'`, 'DELETE FROM public.submission_growth_sections']) {
    await assert.rejects(asActor(A, () => db.exec(statement)), e => e.code === '42501')
  }
  await assert.rejects(asActor(A, () => db.exec(`INSERT INTO public.submission_growth_sections(deck_id,section,data) VALUES ('${other.deck_id}','actions','{}')`)), e => e.code === '42501')
})
test('growth commands reject inactive and anonymous accounts and malformed/oversized documents', async () => {
  const own = await material()
  for (const [section, revision, data] of [['unknown', 0, {}], ['actions', -1, {}], ['actions', 0, []], ['actions', 0, { text: 'x'.repeat(180001) }]]) {
    await assert.rejects(growthSave(A, own.deck_id, section, revision, data), e => e.code === '22023')
  }
  await db.query('UPDATE public.profiles SET is_active=false WHERE user_id=$1', [A])
  await assert.rejects(growthSave(A, own.deck_id, 'actions', 0, {}), e => e.code === '42501')
  await assert.rejects(asActor(A, () => db.exec("SELECT public.save_submission_growth_section(NULL,'actions',0,'{}')"), 'anon'), e => e.code === '42501')
})
test('research claims are idempotent and concurrent refreshes are rate-limited before provider calls', async () => {
  const own = await material()
  const first = await growthStart(A, own.deck_id)
  assert.equal(first.claimed, true); assert.equal(first.search.status, 'running')
  assert.equal((await growthStart(A, own.deck_id)).claimed, false)
  await assert.rejects(growthStart(A, own.deck_id, D), e => e.code === 'P0001')
  assert.equal((await db.query('SELECT count(*)::integer AS n FROM public.submission_competitor_searches')).rows[0].n, 1)
})
test('research completion is scoped to its initiating actor and never overwrites edited comparisons', async () => {
  const own = await material(A, { cohort_id: C })
  await growthSave(A, own.deck_id, 'competitors', 0, { entries: [{ companyName: 'Manually edited' }] })
  await growthStart(A, own.deck_id)
  await db.query('INSERT INTO public.cohort_admins(cohort_id,user_id) VALUES ($1,$2)', [C, B])
  await assert.rejects(growthFinish(B, TOKEN, { candidates: [] }), e => e.code === '42501')
  const completed = await growthFinish(A, TOKEN, { candidates: [] })
  assert.equal(completed.status, 'completed'); assert.equal(completed.write_committed, true)
  assert.equal((await growthFinish(A, TOKEN, null, 'Late failure')).status, 'completed')
  assert.equal((await db.query('SELECT data FROM public.submission_growth_sections WHERE deck_id=$1', [own.deck_id])).rows[0].data.entries[0].companyName, 'Manually edited')
})
test('research leases expire and a late provider response cannot replace a timed-out run', async () => {
  const own = await material()
  await growthStart(A, own.deck_id)
  await db.exec("UPDATE public.submission_competitor_searches SET started_at=clock_timestamp()-interval '4 minutes'")
  const finished = await growthFinish(A, TOKEN, { candidates: [] })
  assert.equal(finished.status, 'failed'); assert.equal(finished.result, null); assert.match(finished.error, /timed out/)
})
test('research actor quota applies across versions and expired claims allow a later explicit refresh', async () => {
  const own = await material()
  await growthStart(A, own.deck_id)
  await db.exec("UPDATE public.submission_competitor_searches SET started_at=clock_timestamp()-interval '6 minutes'")
  assert.equal((await growthStart(A, own.deck_id, D)).claimed, true)
  assert.equal((await db.query('SELECT status FROM public.submission_competitor_searches WHERE request_id=$1', [TOKEN])).rows[0].status, 'failed')
  await db.exec("UPDATE public.submission_competitor_searches SET started_at=clock_timestamp()-interval '6 minutes'")
  for (let index=0; index<8; index++) await db.query("INSERT INTO public.submission_competitor_searches(request_id,deck_id,actor_id,context,status,error,started_at,finished_at) VALUES (gen_random_uuid(),$1,$2,'{}','failed','fixture',clock_timestamp()-interval '10 minutes',clock_timestamp())", [own.deck_id, A])
  await assert.rejects(growthStart(A, (await material()).deck_id, S), e => e.code === 'P0001' && /Daily/.test(e.message))
})
test('growth history follows canonical version deletion without touching other versions', async () => {
  const own = await material(), retained = await material(B)
  await growthSave(A, own.deck_id, 'actions', 0, { items: [] }); await growthSave(B, retained.deck_id, 'actions', 0, { items: [] })
  await growthStart(A, own.deck_id)
  await asActor(A, () => db.query('DELETE FROM public.decks WHERE deck_id=$1', [own.deck_id]))
  assert.equal((await db.query('SELECT count(*)::integer AS n FROM public.submission_competitor_searches')).rows[0].n, 0)
  assert.equal((await db.query('SELECT deck_id FROM public.submission_growth_sections')).rows[0].deck_id, retained.deck_id)
})

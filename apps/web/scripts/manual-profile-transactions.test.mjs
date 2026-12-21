import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { before, beforeEach, after, test } from 'node:test'
import { createRequire } from 'node:module'
import { loadWebSource } from './test-support/load-web-source.mjs'

const nextServer = createRequire(import.meta.url)('next/server')
const afterTasks = []

// Execute real PostgreSQL SQL/PLpgSQL with PGlite, entirely in memory. Auth and
// unrelated prerequisite tables are fixtures; this is not a deployed RLS/JWT or
// multiprocess concurrency test. No app server or AI/provider call is involved.
const { PGlite } = await import(process.env.PROFILE_SQL_TEST_MODULE || '@electric-sql/pglite')
const migration = readFileSync(new URL('../../../infra/supabase/migrations/50_atomic_manual_profile_writes.sql', import.meta.url), 'utf8')
const migrationText = number => readFileSync(new URL(`../../../infra/supabase/migrations/${number}`, import.meta.url), 'utf8')
const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
const UNKNOWN = '44444444-4444-4444-8444-444444444444'
const constants = {
  SYSTEM_EVALUATION_PROFILE_ID: 'venture-pitch-review',
  SYSTEM_RUBRIC_ID: 'system-default-rubric', SYSTEM_PROMPT_ID: 'system-default-prompt',
}
const manual = loadWebSource('lib/profiles/manual-profile-write.ts', {
  './evaluation-profiles': constants, './user-evaluation-config': constants,
})
const prompt = loadWebSource('lib/evaluation/prompt-template.ts').DEFAULT_EVALUATOR_PROMPT_TEMPLATE
const body = () => ({
  name: 'Manual research profile', description: 'Description', purpose: 'Research', is_default: true,
  rubric: { name: 'Rubric', metrics: [{ id: 'proof', name: 'Proof', description: 'Evidence', weight: 100, order: 1 }], rejection_reasons: ['Missing evidence'] },
  prompt: { name: 'Instructions', prompt_template: prompt, guidance_prompt: 'Preserve the research baseline.' },
  judge_group: [1, 2, 3].map(i => ({ name: `Judge ${i}`, authoring_mode: 'form', strictness: 3, expertise: 'Research' })),
})
let db

before(async () => {
  db = new PGlite()
  await db.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (id uuid PRIMARY KEY);
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
      'SELECT NULLIF(current_setting(''request.jwt.claim.sub'', true), '''')::uuid';
    CREATE TABLE public.profiles (user_id uuid PRIMARY KEY REFERENCES auth.users(id), role text NOT NULL,
      roles text[], is_active boolean NOT NULL DEFAULT true);
    CREATE FUNCTION public.is_admin() RETURNS boolean LANGUAGE sql STABLE AS
      'SELECT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = auth.uid() AND role IN (''admin'', ''super_admin''))';
    CREATE TABLE public.teams (team_id uuid PRIMARY KEY);
    CREATE TABLE public.rubric_groups (group_id uuid PRIMARY KEY);
    CREATE TABLE public.judges (judge_id varchar(10) PRIMARY KEY, name text NOT NULL);
    CREATE TABLE public.evaluation_jobs (job_id uuid PRIMARY KEY DEFAULT gen_random_uuid());
    CREATE TABLE public.cohort_evaluation_settings (cohort_id uuid PRIMARY KEY);
  `)
  await db.exec(migrationText('26_add_entrepreneur_evaluation_configuration.sql'))
  await db.exec(migrationText('42_judge_identity_default_pool.sql').split('DO $$')[0])
  await db.exec(migrationText('45_create_evaluation_profiles.sql'))
  await db.exec(migrationText('46_profile_judge_groups_and_archive_legacy_judges.sql'))
  await db.exec(`
    CREATE TABLE public.manual_profile_test_references
      (profile_id uuid REFERENCES public.evaluation_profiles(profile_id) ON DELETE NO ACTION);
    GRANT USAGE ON SCHEMA public, auth TO authenticated, anon, service_role;
    GRANT SELECT ON public.profiles TO authenticated;
    GRANT SELECT ON public.judges TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON public.evaluation_profiles,
      public.evaluation_rubric_versions, public.evaluation_prompt_versions, public.custom_judges TO authenticated;
    CREATE FUNCTION public.inject_manual_write_failure() RETURNS trigger LANGUAGE plpgsql AS $$
    DECLARE phase text := current_setting('profile_test.failure', true);
    BEGIN
      IF phase = TG_TABLE_NAME AND (TG_TABLE_NAME <> 'custom_judges' OR NEW.name = 'Judge 2') THEN
        RAISE EXCEPTION 'Injected write failure' USING ERRCODE = 'P0001';
      END IF;
      IF phase = 'default' AND TG_TABLE_NAME = 'evaluation_profiles' AND TG_OP = 'UPDATE' THEN
        IF NEW.is_default THEN RAISE EXCEPTION 'Injected default failure' USING ERRCODE = 'P0001'; END IF;
      END IF;
      IF phase = 'archive' AND TG_TABLE_NAME = 'custom_judges' AND NEW.status = 'archived' THEN
        RAISE EXCEPTION 'Injected archive failure' USING ERRCODE = 'P0001';
      END IF;
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER profile_test_failure BEFORE INSERT OR UPDATE ON public.evaluation_profiles
      FOR EACH ROW EXECUTE FUNCTION public.inject_manual_write_failure();
    CREATE TRIGGER rubric_test_failure BEFORE INSERT OR UPDATE ON public.evaluation_rubric_versions
      FOR EACH ROW EXECUTE FUNCTION public.inject_manual_write_failure();
    CREATE TRIGGER prompt_test_failure BEFORE INSERT OR UPDATE ON public.evaluation_prompt_versions
      FOR EACH ROW EXECUTE FUNCTION public.inject_manual_write_failure();
    CREATE TRIGGER judge_test_failure BEFORE INSERT OR UPDATE ON public.custom_judges
      FOR EACH ROW EXECUTE FUNCTION public.inject_manual_write_failure();
  `)
  await db.exec(migration)
})
after(async () => { await db?.close() })
beforeEach(async () => {
  await db.exec(`RESET ROLE; SELECT set_config('profile_test.failure', '', false);
    TRUNCATE public.evaluation_jobs, public.cohort_evaluation_settings, public.custom_judges,
      public.evaluation_profiles, public.evaluation_rubric_versions, public.evaluation_prompt_versions,
      public.profiles, auth.users, public.judges CASCADE;
    INSERT INTO auth.users(id) VALUES ('${A}'), ('${B}'), ('${C}');
    INSERT INTO public.profiles(user_id, role, roles) VALUES
      ('${A}', 'user', ARRAY['user']), ('${B}', 'user', ARRAY['user']), ('${C}', 'evaluator', ARRAY['evaluator']);
    INSERT INTO public.judges(judge_id, name, status) VALUES ('J101', 'Official 1', 'active'), ('J102', 'Official 2', 'active'), ('J103', 'Official 3', 'active');`)
})

async function actor(uid, operation, role = 'authenticated') {
  assert.ok(['authenticated', 'anon', 'service_role'].includes(role))
  await db.exec(`SET ROLE ${role}`)
  await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [uid || ''])
  try { return await operation() } finally { await db.exec('RESET ROLE') }
}
async function sqlCommand(uid, command) {
  return actor(uid, async () => (await db.query('SELECT public.write_manual_evaluation_profile($1::jsonb) AS result', [JSON.stringify(command)])).rows[0].result)
}
const save = (uid = A, draft = body()) => sqlCommand(uid, manual.manualProfileCommand(draft))
async function snapshot() {
  const result = {}
  for (const [table, key] of [['evaluation_profiles', 'profile_id'], ['evaluation_rubric_versions', 'rubric_version_id'], ['evaluation_prompt_versions', 'prompt_version_id'], ['custom_judges', 'custom_judge_id']]) {
    result[table] = (await db.query(`SELECT to_jsonb(t) AS row FROM public.${table} t ORDER BY ${key}`)).rows.map(item => item.row)
  }
  return result
}
async function edited(profile) {
  const draft = body()
  draft.profile_id = profile.profile_id
  draft.name = 'Edited'
  draft.rubric.id = profile.rubric_version_id
  draft.rubric.name = 'Edited rubric'
  draft.prompt.id = profile.prompt_version_id
  draft.prompt.name = 'Edited instructions'
  const ids = profile.default_custom_judge_ids
  draft.judge_group.forEach((judge, i) => { judge.custom_judge_id = ids[i] })
  return draft
}

test('a successful manual save commits the profile, rubric, instructions, judge identities and default together', async () => {
  const { profile } = await save()
  const state = await snapshot()
  assert.equal(profile.owner_user_id, A)
  assert.equal(profile.is_default, true)
  assert.equal(profile.judge_selection, 'manual')
  assert.equal(profile.default_custom_judge_ids.length, 3)
  assert.equal(state.evaluation_rubric_versions.length, 1)
  assert.equal(state.evaluation_prompt_versions.length, 1)
  assert.equal(state.custom_judges.length, 3)
  for (const judge of state.custom_judges) {
    assert.equal(judge.owner_user_id, A)
    assert.equal(judge.evaluation_profile_id, profile.profile_id)
    assert.equal(judge.traits.evaluation_profile_id, profile.profile_id)
    assert.equal(judge.is_default_pool, false)
  }
})
for (const phase of ['evaluation_rubric_versions', 'evaluation_prompt_versions', 'evaluation_profiles', 'custom_judges', 'default']) {
  for (const editing of [false, true]) test(`actual PostgreSQL rollback preserves ALL existing rows/defaults after ${phase} failure during ${editing ? 'edit' : 'create'}`, async () => {
    const { profile } = await save()
    const draft = editing ? await edited(profile) : body()
    const beforeState = await snapshot()
    await db.query("SELECT set_config('profile_test.failure', $1, false)", [phase])
    await assert.rejects(save(A, draft), error => error.code === 'P0001')
    assert.deepEqual(await snapshot(), beforeState)
  })
}
test('editing retains profile/rubric/prompt and existing judge IDs, archives only removed judges, and commits the replacement group', async () => {
  const { profile } = await save()
  const draft = await edited(profile)
  const removedId = draft.judge_group[2].custom_judge_id
  draft.judge_group[2] = { name: 'Replacement', authoring_mode: 'form' }
  const { profile: next } = await save(A, draft)
  assert.equal(next.profile_id, profile.profile_id)
  assert.equal(next.rubric_version_id, profile.rubric_version_id)
  assert.equal(next.prompt_version_id, profile.prompt_version_id)
  assert.deepEqual(next.default_custom_judge_ids.slice(0, 2), profile.default_custom_judge_ids.slice(0, 2))
  const state = await snapshot()
  assert.equal(state.custom_judges.find(j => j.custom_judge_id === removedId).status, 'archived')
  assert.equal(state.evaluation_profiles.length, 1)
  assert.equal(state.evaluation_rubric_versions.length, 1)
  assert.equal(state.evaluation_prompt_versions.length, 1)
})
test('more than three saved judges preserve the random-selection group contract', async () => {
  const draft = body(); draft.judge_group.push({ name: 'Judge 4' })
  const { profile } = await save(A, draft)
  assert.equal(profile.default_custom_judge_ids.length, 4)
  assert.equal(profile.judge_selection, 'random')
})
test('legacy selection without a judge draft group preserves owned selected IDs and reuses existing versions', async () => {
  const { profile } = await save()
  const draft = { name: 'Legacy selection', rubric_version_id: profile.rubric_version_id, prompt_version_id: profile.prompt_version_id,
    judge_selection: 'manual', default_system_judge_ids: ['J101'], default_custom_judge_ids: profile.default_custom_judge_ids.map(id => `custom:${id}`) }
  const { profile: next } = await save(A, draft)
  assert.deepEqual(next.default_custom_judge_ids, profile.default_custom_judge_ids)
  assert.deepEqual(next.default_system_judge_ids, ['J101'])
  assert.equal(next.rubric_version_id, profile.rubric_version_id)
  assert.equal((await snapshot()).custom_judges.length, 3)
})
test('default changes affect only this owner and leave exactly one active default', async () => {
  await save(B)
  await save()
  const { profile } = await save()
  const state = await snapshot()
  assert.deepEqual(state.evaluation_profiles.filter(p => p.owner_user_id === A && p.is_default).map(p => p.profile_id), [profile.profile_id])
  assert.equal(state.evaluation_profiles.filter(p => p.owner_user_id === B && p.is_default).length, 1)
  assert.match(migration, /pg_advisory_xact_lock\(hashtextextended\('trieval:manual-profile:'/)
})
test('successful archive includes the profile default and its judges in the same statement', async () => {
  const { profile } = await save()
  assert.deepEqual(await sqlCommand(A, { action: 'archive', profile_id: profile.profile_id }), { ok: true })
  const state = await snapshot()
  assert.equal(state.evaluation_profiles[0].status, 'archived')
  assert.equal(state.evaluation_profiles[0].is_default, false)
  assert.ok(state.custom_judges.every(j => j.status === 'archived'))
})
test('a judge archive failure rolls back the earlier profile archive/default change', async () => {
  const { profile } = await save(); const beforeState = await snapshot()
  await db.query("SELECT set_config('profile_test.failure', 'archive', false)")
  await assert.rejects(sqlCommand(A, { action: 'archive', profile_id: profile.profile_id }), error => error.code === 'P0001')
  assert.deepEqual(await snapshot(), beforeState)
})
test('a parent delete blocked by a real foreign key restores the earlier judge deletes', async () => {
  const { profile } = await save(); const beforeState = await snapshot()
  await db.query('INSERT INTO public.manual_profile_test_references(profile_id) VALUES ($1)', [profile.profile_id])
  await assert.rejects(sqlCommand(A, { action: 'delete', profile_id: profile.profile_id }), error => error.code === '23503')
  assert.deepEqual(await snapshot(), beforeState)
})
test('successful delete removes only the selected profile and its group, retaining reusable version history', async () => {
  const { profile } = await save(); await save(B)
  assert.deepEqual(await sqlCommand(A, { action: 'delete', profile_id: profile.profile_id }), { ok: true })
  const state = await snapshot()
  assert.ok(state.evaluation_profiles.every(p => p.owner_user_id === B))
  assert.ok(state.custom_judges.every(j => j.owner_user_id === B))
  assert.equal(state.evaluation_rubric_versions.length, 2)
  assert.equal(state.evaluation_prompt_versions.length, 2)
})
for (const action of ['save', 'archive', 'delete']) test(`missing/foreign ${action} targets fail rather than acknowledging a no-op`, async () => {
  const { profile } = await save(B); const beforeState = await snapshot()
  for (const profileId of [profile.profile_id, UNKNOWN]) {
    const command = action === 'save' ? manual.manualProfileCommand({ ...body(), profile_id: profileId }) : { action, profile_id: profileId }
    await assert.rejects(sqlCommand(A, command), error => error.code === 'P0002')
  }
  assert.deepEqual(await snapshot(), beforeState)
})
for (const field of ['rubric_version_id', 'prompt_version_id', 'source_profile_id']) test(`foreign ${field} references fail inside the transaction before any committed mutation`, async () => {
  const { profile } = await save(B); const beforeState = await snapshot()
  const draft = body(); delete draft.rubric; delete draft.prompt
  draft[field] = field === 'source_profile_id' ? profile.profile_id : profile[field]
  await assert.rejects(save(A, draft), error => error.code === 'P0002')
  assert.deepEqual(await snapshot(), beforeState)
})
test('foreign default custom-judge selections cannot create cross-account configuration references', async () => {
  const { profile } = await save(B); const beforeState = await snapshot()
  const draft = body(); delete draft.judge_group
  draft.default_custom_judge_ids = profile.default_custom_judge_ids.map(id => `custom:${id}`)
  await assert.rejects(save(A, draft), error => error.code === 'P0002')
  assert.deepEqual(await snapshot(), beforeState)
})
test('copying supplied judge drafts creates new identities rather than modifying another profile group', async () => {
  const { profile } = await save(B)
  const original = (await snapshot()).custom_judges
  const draft = body(); draft.judge_group.forEach((judge, i) => { judge.custom_judge_id = profile.default_custom_judge_ids[i] })
  const { profile: copy } = await save(A, draft)
  assert.ok(copy.default_custom_judge_ids.every(id => !profile.default_custom_judge_ids.includes(id)))
  assert.deepEqual((await snapshot()).custom_judges.filter(j => j.owner_user_id === B), original)
})
test('an admin with broad existing RLS still cannot edit another owner through this RPC', async () => {
  const { profile } = await save(B); const beforeState = await snapshot()
  await db.query("UPDATE public.profiles SET role = 'admin', roles = ARRAY['admin'] WHERE user_id = $1", [A])
  await assert.rejects(save(A, { ...body(), profile_id: profile.profile_id }), error => error.code === 'P0002')
  assert.deepEqual(await snapshot(), beforeState)
})
for (const account of ['inactive', 'evaluator', 'absent']) test(`${account} accounts cannot write even by calling the RPC directly`, async () => {
  if (account === 'inactive') await db.query('UPDATE public.profiles SET is_active = false WHERE user_id = $1', [A])
  const beforeState = await snapshot()
  await assert.rejects(save(account === 'evaluator' ? C : account === 'absent' ? UNKNOWN : A), error => error.code === '42501')
  assert.deepEqual(await snapshot(), beforeState)
})
test('anonymous/service execution is denied and the RPC uses invoker RLS rather than privileged writes', async () => {
  for (const role of ['anon', 'service_role']) await assert.rejects(actor(A, () => db.query('SELECT public.write_manual_evaluation_profile($1::jsonb)', [JSON.stringify(manual.manualProfileCommand(body()))]), role), error => error.code === '42501')
  const row = (await db.query("SELECT prosecdef, proconfig FROM pg_proc WHERE oid = 'public.write_manual_evaluation_profile(jsonb)'::regprocedure")).rows[0]
  assert.equal(row.prosecdef, false)
  assert.ok(row.proconfig.includes('search_path=pg_catalog, public'))
  assert.ok(row.proconfig.includes('lock_timeout=5s'))
})
test('the SQL ignores supplied owner fields and derives every stored owner from the caller', async () => {
  const command = manual.manualProfileCommand(body()); command.owner_user_id = B; command.profile.owner_user_id = B
  const { profile } = await sqlCommand(A, command)
  assert.equal(profile.owner_user_id, A)
  for (const rows of Object.values(await snapshot())) assert.ok(rows.every(row => row.owner_user_id === A))
})
test('a reference deleted after API preflight is rejected by the transactional recheck', async () => {
  const { profile } = await save()
  await db.query('DELETE FROM public.evaluation_prompt_versions WHERE prompt_version_id = $1', [profile.prompt_version_id])
  const beforeState = await snapshot()
  await assert.rejects(save(A, await edited(profile)), error => error.code === 'P0002')
  assert.deepEqual(await snapshot(), beforeState)
})
test('the migration is repeatable without changing existing profile data or privileges', async () => {
  await save(); const beforeState = await snapshot()
  await db.exec(migration)
  assert.deepEqual(await snapshot(), beforeState)
  assert.equal((await db.query("SELECT has_function_privilege('anon', 'public.write_manual_evaluation_profile(jsonb)', 'EXECUTE') AS allowed")).rows[0].allowed, false)
})
for (const patch of [{ action: 'unknown' }, { profile: null }, { judges: null }, { judges: [{}] }, { profile: { name: 5 } }, { judges: [{ name: 'One', traits: {}, authoring_mode: 'form' }] }]) test(`malformed direct SQL command rolls back rather than bypassing shape guards: ${JSON.stringify(patch)}`, async () => {
  const command = { ...manual.manualProfileCommand(body()), ...patch }
  const beforeState = await snapshot()
  await assert.rejects(sqlCommand(A, command), error => error.code === '22023')
  assert.deepEqual(await snapshot(), beforeState)
})

function sdk(uid, resultOverride) {
  const calls = []
  const client = {
    from(table) {
      const columns = { evaluation_profiles: 'profile_id', evaluation_rubric_versions: 'rubric_version_id', evaluation_prompt_versions: 'prompt_version_id' }
      assert.ok(Object.hasOwn(columns, table)); let selected; const filters = {}
      const query = { select(field) { selected = field; assert.equal(field, columns[table]); return query }, eq(field, value) { filters[field] = value; return query },
        async maybeSingle() {
          assert.equal(filters.owner_user_id, uid)
          const result = await actor(uid, () => db.query(`SELECT ${selected} FROM public.${table} WHERE ${selected} = $1 AND owner_user_id = $2`, [filters[selected], uid]))
          return { data: result.rows[0] || null, error: null }
        } }
      return query
    },
    async rpc(name, args) {
      assert.equal(name, 'write_manual_evaluation_profile'); calls.push(args)
      if (resultOverride) return resultOverride(args)
      try { return { data: await sqlCommand(uid, args.p_command), error: null } } catch (error) { return { data: null, error: { code: error.code, message: error.message } } }
    },
  }
  return { client, calls }
}
function route(client, authResponse) {
  const settings = loadWebSource('lib/profiles/settings-manager.ts', { '@supabase/supabase-js': { createClient: () => ({}) } })
  const preflight = loadWebSource('lib/profiles/profile-write-preflight.ts', { './settings-manager': settings })
  return loadWebSource('app/api/user/evaluation-profiles/route.ts', {
    '@/lib/server-auth': { requireRole: async () => authResponse || ({ user: { id: A }, supabase: client }), createServiceRoleClient: () => null },
    // Writing the template's questions after the reply is covered in jev-question-panel.test.mjs.
    '@/lib/evaluation-agent/question-panel/template-job': { prepareTemplateQuestions: async () => 'skipped' },
    'next/server': { ...nextServer, after: (task) => { afterTasks.push(task) } },
    '@/lib/profiles/manual-profile-write': manual,
    '@/lib/profiles/profile-write-preflight': preflight,
    '@/lib/profiles/evaluation-profiles': constants,
    '@/lib/profiles/user-evaluation-config': constants,
  })
}
const request = value => new Request('https://app.invalid/api/user/evaluation-profiles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: typeof value === 'string' ? value : JSON.stringify(value) })
test('the actual API commits the complete editor payload through exactly one transactional write call', async () => {
  const f = sdk(A); afterTasks.length = 0; const response = await route(f.client).POST(request(body()))
  assert.equal(response.status, 200); assert.equal(f.calls.length, 1)
  // A save also writes the template's questions, after the reply.
  assert.equal(afterTasks.length, 1)
  const { profile } = await response.json()
  assert.equal(profile.owner_user_id, A); assert.equal((await snapshot()).custom_judges.length, 3)
})
for (const action of ['archive', 'delete']) test(`the actual API ${action} uses one transaction and retains its ok envelope`, async () => {
  const { profile } = await save(); const f = sdk(A)
  const response = await route(f.client).POST(request({ action, profile_id: profile.profile_id }))
  assert.equal(response.status, 200); assert.deepEqual(await response.json(), { ok: true }); assert.equal(f.calls.length, 1)
})
test('API failure after an early write reports failure and the actual SQL leaves no partial records', async () => {
  await save(); const beforeState = await snapshot(); const f = sdk(A)
  await db.query("SELECT set_config('profile_test.failure', 'custom_judges', false)")
  const response = await route(f.client).POST(request(body()))
  assert.equal(response.status, 500); assert.match((await response.json()).error, /no changes/)
  assert.deepEqual(await snapshot(), beforeState)
})
test('missing deployed RPC fails closed: no default clearing, partial writes or legacy fallback', async () => {
  await save(); const beforeState = await snapshot()
  const f = sdk(A, () => ({ data: null, error: { code: 'PGRST202' } }))
  const response = await route(f.client).POST(request(body()))
  assert.equal(response.status, 503); assert.match((await response.json()).error, /migration 50/)
  assert.equal(f.calls.length, 1); assert.deepEqual(await snapshot(), beforeState)
})
for (const value of ['{broken', null, [], { profile_id: 'not-a-uuid' }, { rubric_version_id: 'bad' }, { prompt_version_id: 'bad' }, { source_profile_id: 'bad' }, { action: 'archive' }, { action: 'delete', profile_id: 'venture-pitch-review' }]) test(`malformed manual command cannot become an accidental create: ${JSON.stringify(value)}`, async () => {
  const f = sdk(A); const response = await route(f.client).POST(request(value))
  assert.equal(response.status, 400); assert.equal(f.calls.length, 0); assert.equal((await snapshot()).evaluation_profiles.length, 0)
})
for (const data of [null, {}, { profile: {} }, { profile: { profile_id: UNKNOWN, owner_user_id: B } }]) test(`malformed or foreign successful save acknowledgement is never accepted: ${JSON.stringify(data)}`, async () => {
  const f = sdk(A, () => ({ data, error: null }))
  await assert.rejects(manual.writeManualProfile(f.client, A, manual.manualProfileCommand(body())), error => error.status === 503 && /Reload/.test(error.message))
})
for (const [code, status] of [['42501', 403], ['P0002', 404], ['22023', 400], ['22P02', 400], ['23514', 400], ['23503', 409], ['23505', 409], ['55P03', 503], ['57014', 503], ['P0001', 500], ['', 503]]) test(`SQL/transport failure ${code || 'unknown'} maps to ${status} without exposing private details`, async () => {
  const f = sdk(A, () => ({ data: null, error: { code, message: 'PRIVATE_SECRET_AND_SQL_DETAIL' } }))
  const response = await route(f.client).POST(request(body()))
  assert.equal(response.status, status); assert.doesNotMatch((await response.json()).error, /PRIVATE_SECRET/)
})
test('a thrown transport error has an uncertain outcome and requires reload, not a false rollback guarantee', async () => {
  const f = sdk(A, () => { throw new Error('Transport disconnected') })
  const response = await route(f.client).POST(request(body()))
  assert.equal(response.status, 503); const result = await response.json()
  assert.match(result.error, /Reload/); assert.doesNotMatch(result.error, /no changes/)
})
test('a connection lost after an actual commit is not misreported as rollback', async () => {
  const f = sdk(A, async args => {
    await sqlCommand(A, args.p_command)
    throw new Error('Response lost after commit')
  })
  const response = await route(f.client).POST(request(body()))
  assert.equal(response.status, 503)
  const result = await response.json()
  assert.match(result.error, /Reload/); assert.doesNotMatch(result.error, /no changes/)
  assert.equal((await snapshot()).evaluation_profiles.length, 1)
})
test('a successful response for the wrong existing profile is not acknowledged', async () => {
  const { profile } = await save()
  const f = sdk(A, () => ({ data: { profile: { ...profile, profile_id: UNKNOWN } }, error: null }))
  const command = manual.manualProfileCommand(await edited(profile))
  await assert.rejects(manual.writeManualProfile(f.client, A, command), error => error.status === 503)
})
for (const action of ['archive', 'delete']) test(`a malformed ${action} acknowledgement is not accepted`, async () => {
  const f = sdk(A, () => ({ data: {}, error: null }))
  await assert.rejects(manual.writeManualProfile(f.client, A, { action, profile_id: UNKNOWN }), error => error.status === 503)
})
test('auth failure is returned before any configuration read or RPC call', async () => {
  const f = sdk(A); const denied = Response.json({ error: 'Forbidden' }, { status: 403 })
  assert.equal(await route(f.client, { response: denied }).POST(request(body())), denied)
  assert.equal(f.calls.length, 0)
})
test('duplicate judge identities are rejected before dispatching a transaction', async () => {
  const draft = body(); draft.judge_group[0].custom_judge_id = UNKNOWN; draft.judge_group[1].custom_judge_id = UNKNOWN
  const f = sdk(A); assert.equal((await route(f.client).POST(request(draft))).status, 400); assert.equal(f.calls.length, 0)
})
test('the editor/system-copy defaults and normalized judge authoring fields are retained without owner injection', () => {
  const draft = body(); draft.profile_id = constants.SYSTEM_EVALUATION_PROFILE_ID
  draft.rubric.id = constants.SYSTEM_RUBRIC_ID; draft.prompt.id = constants.SYSTEM_PROMPT_ID
  draft.owner_user_id = B; draft.judge_group[0] = { name: 'Advanced', authoring_mode: 'prompt', prompt_override: '  Instructions  ', strictness: 99, risk_tolerance: -2, experience_level: 'bad', expertise: 'AI, Design' }
  const command = manual.manualProfileCommand(draft)
  assert.equal(command.profile_id, null); assert.equal(command.rubric_version_id, null); assert.equal(command.prompt_version_id, null)
  assert.ok(!('owner_user_id' in command)); assert.ok(!('owner_user_id' in command.profile))
  assert.equal(command.judges[0].prompt_override, 'Instructions')
  assert.equal(command.judges[0].traits.strictness, 5); assert.equal(command.judges[0].traits.risk_tolerance, 1)
  assert.equal(command.judges[0].traits.experience_level, 3); assert.deepEqual(command.judges[0].traits.industry_focus, ['AI', 'Design'])
})

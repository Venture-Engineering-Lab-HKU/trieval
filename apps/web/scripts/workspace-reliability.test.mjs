import assert from 'node:assert/strict'
import test from 'node:test'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { scriptedDatabase } from './test-support/scripted-database.mjs'

const uploads = loadWebSource('lib/workspace/uploads.ts')
const membership = loadWebSource('lib/workspace/membership.ts')
function storageFixture({ uploadError = null, removeError = null, throwUpload = false, throwRemove = false } = {}) {
  const calls=[]; let sequence=0
  const storage={
    async upload(path,file,options){calls.push(['upload',path,file,options]);if(throwUpload)throw Error('Lost upload');return {error:uploadError}},
    async remove(paths){calls.push(['remove',paths]);if(throwRemove)throw Error('Lost removal');return {error:removeError}},
  }
  return {calls,storage,attempt:uploads.createUploadAttempt(storage,()=>`nonce-${++sequence}`)}
}
const file=new File(['owned bytes'],'Pitch.pdf',{type:'application/pdf'})
test('fresh upload names preserve namespace/extension but cannot overwrite an older same-named object',async()=>{
  const f=storageFixture(); assert.equal(await f.attempt.upload('folder/Pitch.pdf',file),'folder/Pitch-nonce-1.pdf')
  assert.equal(await f.attempt.upload('folder/Pitch.pdf',file),'folder/Pitch-nonce-2.pdf')
  assert.deepEqual(f.calls[0],['upload','folder/Pitch-nonce-1.pdf',file,{upsert:false}])
})
test('SQL rejection removes only this attempt’s acknowledged fresh uploads',async()=>{
  const f=storageFixture();const first=await f.attempt.upload('video.mp4',file),second=await f.attempt.upload('audio.mp3',file)
  await assert.rejects(f.attempt.persist(async()=>Response.json({error:'Rejected',write_committed:false},{status:503}),'deck_id','Failure'),/Rejected/)
  assert.deepEqual(f.calls.at(-1),['remove',[first,second]])
  await assert.rejects(f.attempt.fail(Error('Original')),/Original/); assert.equal(f.calls.filter(c=>c[0]==='remove').length,1)
})
for(const result of ['lost','invalid-json','empty-success','bad-id','unknown-failure','committed-refresh-failure'])test('ambiguous/committed outcome retains uploads: '+result,async()=>{
  const f=storageFixture();await f.attempt.upload('Pitch.pdf',file)
  const request=async()=>{
    if(result==='lost')throw Error('Lost response')
    if(result==='invalid-json')return new Response('not JSON',{status:502})
    if(result==='empty-success')return Response.json({})
    if(result==='bad-id')return Response.json({deck_id:7})
    return Response.json({error:'Unavailable',write_committed:result==='committed-refresh-failure'?true:'unknown'},{status:503})
  }
  await assert.rejects(f.attempt.persist(request,'deck_id','Failure'),/files were retained/)
  await assert.rejects(f.attempt.fail(Error('Retained')),/Retained/)
  assert.equal(f.calls.filter(c=>c[0]==='remove').length,0)
})
test('confirmed saved uploads are never removed even if later UI/navigation work throws',async()=>{
  const f=storageFixture();await f.attempt.upload('Pitch.pdf',file)
  assert.deepEqual(await f.attempt.persist(async()=>Response.json({deck_id:'saved'}),'deck_id','Failure'),{deck_id:'saved'})
  await assert.rejects(f.attempt.fail(Error('Navigation failed')),/Navigation/)
  assert.equal(f.calls.filter(c=>c[0]==='remove').length,0)
  await assert.rejects(f.attempt.upload('later.pdf',file),/already submitted/)
})
for(const kind of ['error','throw'])test('cleanup failure is surfaced instead of claiming orphan removal: '+kind,async()=>{
  const f=storageFixture({removeError:kind==='error'?{message:'Denied'}:null,throwRemove:kind==='throw'});await f.attempt.upload('Pitch.pdf',file)
  await assert.rejects(f.attempt.persist(async()=>Response.json({write_committed:false},{status:400}),'deck_id','Failure'),/cleanup failed/)
})
test('failed optional audio upload does not compensate the previously uploaded video',async()=>{
  const f=storageFixture();const path=await f.attempt.upload('video.mp4',file)
  f.storage.upload=async()=>({error:{message:'Audio failed'}})
  await assert.rejects(f.attempt.upload('audio.mp3',file,{contentType:'audio/mpeg'},false),/Audio failed/)
  assert.equal(f.calls.filter(c=>c[0]==='remove').length,0)
  await assert.rejects(f.attempt.fail(Error('Cancelled')),/Cancelled/);assert.deepEqual(f.calls.at(-1),['remove',[path]])
})
test('failure before persistence cleans acknowledged files but not an upload with a lost acknowledgement',async()=>{
  const f=storageFixture();const path=await f.attempt.upload('Pitch.pdf',file)
  f.storage.upload=async()=>{throw Error('Lost response')}
  await assert.rejects(f.attempt.upload('other.pdf',file),/last file may have been stored/)
  assert.deepEqual(f.calls.at(-1),['remove',[path]])
})
for(const role of ['entrepreneur','evaluator','team_admin'])test('unified account role permits separately assigned team role: '+role,()=>{
  assert.equal(membership.profileCanJoinWorkspaceAs({role:'user',roles:['user'],is_active:true},role),true)
  assert.equal(membership.profileCanJoinWorkspaceAs({role:'user',is_active:false},role),false)
})
test('legacy membership eligibility retains explicit role and admin-alias checks',()=>{
  assert.equal(membership.profileCanJoinWorkspaceAs({role:'entrepreneur'},'evaluator'),false)
  assert.equal(membership.profileCanJoinWorkspaceAs({role:'admin'},'team_admin'),true)
  assert.equal(membership.profileCanJoinWorkspaceAs({role:'entrepreneur',roles:['evaluator']},'evaluator'),true)
})
test('Auth directory reads a full page then the next instead of declaring a later account new',async()=>{
  const calls=[],rows=Array.from({length:100},(_,i)=>({id:`u${i}`,email:`u${i}@example.invalid`}))
  const directory=await membership.readWorkspaceEmailDirectory(async(page,perPage)=>{calls.push([page,perPage]);return {data:{users:page===1?rows:[{id:'late',email:' LATE@example.invalid '}]},error:null}})
  assert.deepEqual(calls,[[1,100],[2,100]]);assert.equal(directory.get('late@example.invalid'),'late')
})
for(const kind of ['failed','missing','overlapping','oversized'])test('Auth directory fails closed: '+kind,async()=>{
  const rows=Array.from({length:100},(_,i)=>({id:`u${i}`}))
  await assert.rejects(membership.readWorkspaceEmailDirectory(async(page)=>({error:kind==='failed'?{}:null,data:kind==='missing'?null:{users:kind==='oversized'?[...rows,{id:'extra'}]:page===1?rows:[rows[0]]}})))
})
test('Auth directory stops at its explicit maximum rather than returning a partial lookup',async()=>{
  let calls=0
  await assert.rejects(membership.readWorkspaceEmailDirectory(async page=>{calls++;return {data:{users:Array.from({length:100},(_,i)=>({id:`${page}-${i}`}))},error:null}}),/supported range/)
  assert.equal(calls,100)
})

const saved={success:true,submission_id:'team',team_id:'team',deck_id:'deck',branch_id:'deck',version_id:'deck',version_name:'Version 2'}
const post=(body)=>new Request('https://app.example.invalid/api/test',{method:'POST',body:JSON.stringify(body)})
const params={params:Promise.resolve({id:'target'})}
const routes=[
  ['app/api/user/submissions/route.ts',{team_name:'  Pitch  ',file_url:'https://files.example.invalid/p.pdf',branch_name:'Initial pitch'},'personal'],
  ['app/api/user/submissions/[id]/branches/route.ts',{file_url:'https://files.example.invalid/p.pdf',branch_name:'  Revision  '},'personal'],
  ['app/api/user/submissions/[id]/versions/route.ts',{file_url:'https://files.example.invalid/p.png',content_type:'image'},'personal'],
  ['app/api/user/team-submissions/[id]/versions/route.ts',{file_url:'https://files.example.invalid/p.pdf'},'managed-version'],
  ['app/api/user/submissions/video/route.ts',{team_name:'Pitch',source:'url',video_url:'https://www.youtube.com/watch?v=ABCDEFGHIJK'},'personal'],
  ['app/api/decks/video/route.ts',{submission_name:'Pitch',source:'url',video_url:'https://www.youtube.com/watch?v=ABCDEFGHIJK'},'managed'],
]
function materialApi(path,rpc,denied=false){
  const f=scriptedDatabase([],[],rpc? [rpc]:[])
  const auth=async()=>denied?{response:Response.json({error:'Denied'},{status:401})}:{user:{id:'actor'},role:'super_admin',supabase:f.db}
  return {...f,api:loadWebSource(path,{'@/lib/server-auth':{requireAuth:auth,requireRole:auth,adminRoles:()=>['super_admin']}})}
}
for(const [path,body,kind]of routes){
  test('material route preserves the envelope and has only one write: '+path,async()=>{
    const f=materialApi(path,{name:'create_workspace_material',data:saved});const response=await f.api.POST(post(body),params)
    assert.ok(response.ok);const result=await response.json();assert.equal(result.version_id??result.deck_id??result.branch_id,'deck')
    assert.equal(f.rpcCalls.length,1);assert.equal(f.rpcCalls[0].args.p_command.kind,kind);assert.deepEqual(f.queries,[])
    if(path.includes('/[id]/versions')&&kind==='personal')assert.equal(f.rpcCalls[0].args.p_command.team_id,'target')
    if(kind==='managed-version')assert.equal(f.rpcCalls[0].args.p_command.source_deck_id,'target')
    f.done()
  })
  test('material route fails closed on missing migration without separate-write fallback: '+path,async()=>{
    const f=materialApi(path,{error:{code:'PGRST202'}});const response=await f.api.POST(post(body),params)
    assert.equal(response.status,503);assert.equal((await response.json()).write_committed,false);assert.deepEqual(f.queries,[]);f.done()
  })
  test('material route authenticates before reading body or writing: '+path,async()=>{
    const f=materialApi(path,null,true);assert.equal((await f.api.POST(post(null),params)).status,401);f.done()
  })
  test('material route rejects a malformed JSON body before a write: '+path,async()=>{
    const f=materialApi(path);assert.equal((await f.api.POST(post(null),params)).status,400);f.done()
  })
}
test('direct SDK intake carries real rollback knowledge through upload compensation',async()=>{
  const f=storageFixture();await f.attempt.upload('Pitch.pdf',file)
  const db=scriptedDatabase([],[],[{error:{code:'23514'}}])
  await assert.rejects(uploads.persistUploadedMaterial(db.db,f.attempt,{kind:'managed',title:'Pitch'}),/no changes were saved/)
  assert.equal(f.calls.filter(c=>c[0]==='remove').length,1);db.done()
})
test('direct SDK intake retains files after a lost database response',async()=>{
  const f=storageFixture();await f.attempt.upload('Pitch.pdf',file)
  const db=scriptedDatabase([],[],[{reject:Error('Lost')}])
  await assert.rejects(uploads.persistUploadedMaterial(db.db,f.attempt,{kind:'managed',title:'Pitch'}),/files were retained/)
  assert.equal(f.calls.filter(c=>c[0]==='remove').length,0);db.done()
})
test('invitation acceptance uses the caller RPC, not a service-role sequence',async()=>{
  const f=scriptedDatabase([],[],[{data:{success:true,role:'evaluator',cohort_id:'cohort'}}])
  const api=loadWebSource('app/api/invitations/[token]/route.ts',{'@/lib/server-auth':{requireAuth:async()=>({user:{id:'actor'},supabase:f.db})}})
  const response=await api.PATCH(post({}),{params:Promise.resolve({token:'11111111-1111-4111-8111-111111111111'})})
  assert.equal(response.status,200);assert.equal(f.rpcCalls[0].name,'accept_workspace_invitation');assert.deepEqual(f.queries,[]);f.done()
})

// These route tests use explicit refresh/directory doubles, not live accounts,
// database grants, provider execution or the agent engine.
function settingsApi({ rpc, refreshError = false, poolError = false, reset = false } = {}) {
  const f = scriptedDatabase(reset || refreshError || !rpc?.data ? [] : [{ table: 'judges', data: [], error: poolError ? { message: 'private refresh error' } : null }], [], rpc ? [rpc] : [])
  const settings = {
    getEffectiveEvaluationSettings: async () => { if (refreshError) throw Error('private refresh error'); return { evaluation_metrics: [] } },
    getAdminEvaluationSettings: async () => ({}), getDefaultSettings: () => ({ evaluation_metrics: [] }),
    normalizeEvaluationMetrics: value => value,
    validateMetrics: () => ({ valid: true, errors: [] }),
    validatePromptTemplate: () => ({ valid: true, errors: [] }),
    validateVisualPromptTemplate: () => ({ valid: true, errors: [] }),
  }
  return { ...f, api: loadWebSource('app/api/settings/evaluation/' + (reset ? 'reset/' : '') + 'route.ts', {
    '@/lib/server-auth': { requireRole: async () => ({ supabase: f.db }), superAdminOnly: () => ['super_admin'] },
    '@/lib/profiles/settings-manager': settings,
    '@/lib/evaluation-agent/reviewer-engine': { resolveProductionReviewerEngine: () => 'unchanged-engine' },
  }) }
}
for (const source of ['settings', 'pool', 'reset']) test('an acknowledged settings write followed by refresh failure remains explicitly committed: ' + source, async () => {
  const f = settingsApi({ rpc: { name: 'write_workspace_system_settings', data: { settings: {} } }, refreshError: source !== 'pool', poolError: source === 'pool', reset: source === 'reset' })
  const response = await (source === 'reset' ? f.api.POST : f.api.PUT)(post({ guidancePrompt: 'Manual guidance' }))
  const body = await response.json()
  assert.equal(response.status, 503); assert.equal(body.write_committed, true)
  assert.match(body.error, /saved|reset/); assert.match(body.error, /Reload settings/)
  assert.doesNotMatch(body.error, /private/); assert.equal(f.rpcCalls.length, 1); f.done()
})
test('system settings rollback is false and performs no refresh or legacy writes', async () => {
  const f = settingsApi({ rpc: { error: { code: '23514' } } })
  const response = await f.api.PUT(post({ guidancePrompt: 'Manual guidance' }))
  assert.equal(response.status, 400); assert.equal((await response.json()).write_committed, false)
  assert.equal(f.rpcCalls.length, 1); assert.deepEqual(f.queries, []); f.done()
})
for (const body of [null, { judgePool: [{ judge_id: 'same' }, { judge_id: 'same' }] }, { guidancePrompt: 7 }]) test('system settings invalid body fails before writing: ' + JSON.stringify(body), async () => {
  const f = settingsApi()
  const response = await f.api.PUT(post(body))
  assert.equal(response.status, 400); assert.deepEqual(f.rpcCalls, []); assert.deepEqual(f.queries, []); f.done()
})

function invitationApi(t, steps, directory = { data: { users: [{ id: 'target-user', email: 'member@example.invalid' }] }, error: null }) {
  const savedEnv = Object.fromEntries(['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'].map(name => [name, process.env[name]]))
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://offline.example.invalid'
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'offline-directory-double-not-a-credential'
  t.after(() => { for (const [name, value] of Object.entries(savedEnv)) { if (value === undefined) delete process.env[name]; else process.env[name] = value } })
  const profileStep = steps.find(step => step.table === 'profiles')
  const f = scriptedDatabase(steps.filter(step => step.table !== 'profiles'), [], profileStep ? [{ ...profileStep, name: 'workspace_cohort_profile_eligibility' }] : []), pages = []
  return { ...f, pages, api: loadWebSource('app/api/cohorts/[id]/invitations/route.ts', {
    '@/lib/server-auth': { requireRole: async () => ({ role: 'super_admin', user: { id: 'actor' }, supabase: f.db }), adminRoles: () => ['super_admin'] },
    '@/lib/workspace/cohort-utils': { assertCohortOwnership: async () => true },
    '@supabase/supabase-js': { createClient: () => ({ auth: { admin: { listUsers: async ({ page, perPage }) => { pages.push([page, perPage]); return directory } } } }) },
  }) }
}
for (const role of ['evaluator', 'team_admin']) for (const outcome of ['joined', 'error', 'missing']) test('existing unified account invitation acknowledges only a confirmed membership: ' + role + '/' + outcome, async t => {
  const f = invitationApi(t, [
    { table: 'profiles', data: { role: 'user', roles: ['user'], is_active: true } },
    { table: role === 'team_admin' ? 'cohort_admins' : 'cohort_members', data: outcome === 'joined' ? { cohort_id: 'target', user_id: 'target-user' } : null, error: outcome === 'error' ? { message: 'private write error' } : null },
  ])
  const response = await f.api.POST(post({ email: 'member@example.invalid', role }), params)
  const { results } = await response.json()
  assert.equal(results[0].status, outcome === 'joined' ? 'joined' : 'failed')
  assert.doesNotMatch(JSON.stringify(results), /private write error/)
  assert.deepEqual(f.rpcCalls[0], { name: 'workspace_cohort_profile_eligibility', args: { p_cohort_id: 'target', p_user_id: 'target-user' } })
  assert.ok(f.queries.every(query => query.table !== 'profiles'))
  assert.deepEqual(f.pages, [[1, 100]]); f.done()
})
test('directory failure creates neither invitations nor memberships', async t => {
  const f = invitationApi(t, [], { error: { message: 'private directory error' }, data: null })
  const response = await f.api.POST(post({ email: 'member@example.invalid', role: 'evaluator' }), params)
  assert.equal(response.status, 503); assert.doesNotMatch(JSON.stringify(await response.json()), /private/); f.done()
})
test('an inactive unified account does not receive direct membership from an invitation', async t => {
  const f = invitationApi(t, [{ table: 'profiles', data: { role: 'user', is_active: false } }])
  const response = await f.api.POST(post({ email: 'member@example.invalid', role: 'evaluator' }), params)
  assert.equal((await response.json()).results[0].status, 'failed'); f.done()
})
for (const outcome of ['joined', 'missing', 'inactive', 'profile-error']) test('direct membership cannot report an unacknowledged or inactive join: ' + outcome, async () => {
  const steps = [{ table: 'profiles', data: { role: 'user', is_active: outcome !== 'inactive' }, error: outcome === 'profile-error' ? { message: 'private' } : null }]
  if (!['inactive', 'profile-error'].includes(outcome)) steps.push({ table: 'cohorts', data: { cohort_id: 'target' } }, { table: 'cohort_members', data: outcome === 'joined' ? { cohort_id: 'target', user_id: 'target-user', role: 'evaluator' } : null })
  const profileStep = steps.shift()
  const f = scriptedDatabase(steps, [], [{ ...profileStep, name: 'workspace_cohort_profile_eligibility' }])
  const api = loadWebSource('app/api/cohorts/[id]/members/route.ts', {
    '@/lib/server-auth': { requireRole: async () => ({ role: 'super_admin', user: { id: 'actor' }, supabase: f.db }), adminRoles: () => ['super_admin'] },
    '@/lib/workspace/cohort-utils': { assertCohortOwnership: async () => true },
  })
  const response = await api.POST(post({ user_id: 'target-user', role: 'evaluator' }), params)
  assert.equal(response.status, outcome === 'joined' ? 201 : outcome === 'inactive' ? 409 : 503)
  assert.deepEqual(f.rpcCalls[0], { name: 'workspace_cohort_profile_eligibility', args: { p_cohort_id: 'target', p_user_id: 'target-user' } })
  assert.ok(f.queries.every(query => query.table !== 'profiles'))
  if (outcome === 'joined') assert.ok(!Object.hasOwn(f.queries.at(-1).steps.find(op => op[0] === 'upsert')[1], 'joined_at'))
  f.done()
})

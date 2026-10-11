import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { loadWebSource } from './test-support/load-web-source.mjs'
import { scriptedDatabase } from './test-support/scripted-database.mjs'

// Canonical ledger/owner/conditional-write contracts only. These doubles do not
// prove deployed RLS, SQL atomicity, provider safety, or human browser interaction.
const sessionId = '10000000-0000-4000-8000-000000000001'
const requestId = 'approval_10000000-0000-4000-8000-000000000002'
const request = { id: requestId, title: 'Review rubric', summary: 'One proposal', status: 'pending', createdAt: '2026-10-10T00:00:00Z',
  toolCall: { id: 'tool-1', name: 'update_rubric', arguments: { metrics: [{ id: 'proof', name: 'Proof', weight: 100 }] } } }
const context = { surface: 'profile-editor', mode: 'edit_profile', entityId: 'profile-1', visibleState: { metrics: [{ id: 'old', weight: 100 }], rubricName: 'Rubric', rubricDescription: '', rejectionReasons: '' } }
const decision = { requestId, request, decision: 'approve' }
const helpers = () => loadWebSource('lib/assistant/approvals/persistence.ts')
async function storedProposal(ctx = context, proposal = request) {
  const f = scriptedDatabase([{ table: 'agent_tool_calls' }])
  await helpers().persistPendingApprovals(f.db, sessionId, ctx, [proposal]); f.done()
  const row = f.queries[0].steps.find(step => step[0] === 'insert')[1][0]
  assert.equal(row.tool_call_id, requestId.slice(9)); assert.equal(row.session_id, sessionId); assert.equal(row.result_status, 'pending')
  return row
}
for (const [label, step, status] of [
  ['another actor', { data: { owner_user_id: 'other', status: 'active' } }, 403],
  ['blocked session', { data: { owner_user_id: 'actor', status: 'blocked' } }, 409],
  ['session read failure', { error: { message: 'Denied' } }, 503], ['absent session for approval', { data: null }, 404],
]) test('approval session rejects ' + label + ' before any write', async () => {
  const f = scriptedDatabase([{ table: 'agent_sessions', ...step }])
  await assert.rejects(helpers().ensureOwnedAssistantSession(f.db, 'actor', sessionId, false), error => error.status === status); f.done()
})
test('new conversation inserts a fresh owned session rather than upserting ownership over an existing session', async () => {
  const f = scriptedDatabase([{ table: 'agent_sessions' }, { table: 'agent_sessions' }])
  await helpers().ensureOwnedAssistantSession(f.db, 'actor', sessionId)
  assert.equal(f.queries[1].steps[0][0], 'insert'); assert.equal(f.queries[1].steps[0][1].owner_user_id, 'actor'); f.done()
})
test('failed session creation fails closed before the assistant can produce a saveable approval', async () => {
  const f = scriptedDatabase([{ table: 'agent_sessions' }, { table: 'agent_sessions', error: { message: 'Conflict' } }])
  await assert.rejects(helpers().ensureOwnedAssistantSession(f.db, 'actor', sessionId), error => error.status === 503); f.done()
})
for (const invalid of [null, {}, { ...decision, decision: 'delete' }, { ...decision, requestId: 'not-an-id' }, { ...decision, request: { ...request, id: 'other' } }]) test('malformed decisions do not read or write the ledger: ' + JSON.stringify(invalid), async () => {
  const f = scriptedDatabase(); await assert.rejects(helpers().claimApprovalDecision(f.db, sessionId, context, invalid), error => error.status === 400); f.done()
})
test('canonical proposal survives JSON key reordering and is claimed before execution', async () => {
  const row = await storedProposal()
  const f = scriptedDatabase([{ table: 'agent_tool_calls', data: row }, { table: 'agent_tool_calls', data: { tool_call_id: row.tool_call_id } }])
  const accepted = await helpers().claimApprovalDecision(f.db, sessionId, { ...context, visibleState: { rejectionReasons: '', rubricDescription: '', rubricName: 'Rubric', metrics: [{ weight: 100, id: 'old' }] } }, decision)
  assert.deepEqual(accepted, decision)
  assert.ok(f.queries[1].steps.some(step => step[0] === 'eq' && step[1] === 'result_status' && step[2] === 'pending'))
  assert.equal(f.queries[1].steps.find(step => step[0] === 'update')[1].result_status, 'running'); f.done()
})
for (const changed of [
  { ...decision, request: { ...request, toolCall: { ...request.toolCall, name: 'update_judges' } } },
  { ...decision, request: { ...request, toolCall: { ...request.toolCall, arguments: { metrics: [] } } } },
]) test('client edits to the displayed proposal require a new revision, not execution of the supplied tool', async () => {
  const f = scriptedDatabase([{ table: 'agent_tool_calls', data: await storedProposal() }])
  await assert.rejects(helpers().claimApprovalDecision(f.db, sessionId, context, changed), /proposal was changed/); f.done()
})
for (const patch of [ { entityId: 'another-profile' }, { mode: 'create_profile' }, { visibleState: { ...context.visibleState, metrics: [] } }, { allowedTools: ['read_profile'] }, { surface: 'dashboard' } ]) test('approval is bound to entity, mode, relevant draft and current tool policy: ' + Object.keys(patch), async () => {
  const f = scriptedDatabase([{ table: 'agent_tool_calls', data: await storedProposal() }])
  await assert.rejects(helpers().claimApprovalDecision(f.db, sessionId, { ...context, ...patch }, decision), error => error.status === 409); f.done()
})
test('rejection remains possible after editing the draft, without applying a tool', async () => {
  const row = await storedProposal(), f = scriptedDatabase([{ table: 'agent_tool_calls', data: row }, { table: 'agent_tool_calls', data: { tool_call_id: row.tool_call_id } }])
  const rejected = await helpers().claimApprovalDecision(f.db, sessionId, { ...context, visibleState: { metrics: [] } }, { ...decision, decision: 'reject' })
  assert.equal(rejected.decision, 'reject'); f.done()
})
for (const status of ['running', 'completed', 'failed']) test('already decided/claimed approvals cannot replay: ' + status, async () => {
  const f = scriptedDatabase([{ table: 'agent_tool_calls', data: { ...await storedProposal(), result_status: status } }])
  await assert.rejects(helpers().claimApprovalDecision(f.db, sessionId, context, decision), /already been decided/); f.done()
})
test('lost concurrent approval claim never returns a tool for execution', async () => {
  const f = scriptedDatabase([{ table: 'agent_tool_calls', data: await storedProposal() }, { table: 'agent_tool_calls' }])
  await assert.rejects(helpers().claimApprovalDecision(f.db, sessionId, context, decision), /already been claimed/); f.done()
})
for (const applied of [true, false]) test('successful execution consumes approval; validation failure restores only the same claimed proposal: ' + applied, async () => {
  const f = scriptedDatabase([{ table: 'agent_tool_calls', data: { tool_call_id: requestId.slice(9) } }])
  await helpers().finishApprovalDecision(f.db, sessionId, decision, applied)
  assert.equal(f.queries[0].steps.find(step => step[0] === 'update')[1].result_status, applied ? 'completed' : 'pending')
  assert.ok(f.queries[0].steps.some(step => step[0] === 'eq' && step[1] === 'result_status' && step[2] === 'running')); f.done()
})
test('finalization errors do not acknowledge or expose a patch as successfully applied', async () => {
  const f = scriptedDatabase([{ table: 'agent_tool_calls', error: { message: 'Denied' } }])
  await assert.rejects(helpers().finishApprovalDecision(f.db, sessionId, decision, true), error => error.status === 503); f.done()
})
test('pending-proposal storage errors block the returned approval', async () => {
  const f = scriptedDatabase([{ table: 'agent_tool_calls', error: { message: 'Denied' } }])
  await assert.rejects(helpers().persistPendingApprovals(f.db, sessionId, context, [request]), error => error.status === 503); f.done()
})

const opik = { withOpikTrace: async (_config, run) => run(), withOpikSpan: async (_config, run) => run() }
const response = (patch = {}) => ({ session_id: sessionId, messages: [{ id: 'm', role: 'assistant', content: 'Review this proposal.' }], sources: [], tool_events: [], approval_requests: [request], status: 'Needs approval', approval_required: true, ...patch })
function route(f, result = response(), ledgerAvailable = true) {
  let calls = 0
  const routeModule = loadWebSource('app/api/user/evaluation-profile-assistant/route.ts', {
    '@/lib/server-auth': { requireRole: async () => ({ user: { id: 'actor' }, supabase: f.db }), createServiceRoleClient: () => ledgerAvailable ? f.db : null }, '@/lib/observability/opik': opik,
    '@/lib/assistant/runtime/runner': { runAssistant: async () => { calls++; return result } },
  })
  return { module: routeModule, get calls() { return calls } }
}
function assistantRequest(approve = null, ctx = context) {
  const form = new FormData(); form.set('session_id', sessionId); form.set('surface_context', JSON.stringify(ctx)); form.set('message', approve ? '' : 'Improve this rubric')
  if (approve) form.set('approval_decision', JSON.stringify(approve))
  return new Request('https://app.invalid/api/user/evaluation-profile-assistant', { method: 'POST', body: form })
}
test('API proposal is not returned until its canonical session-bound ledger row has been recorded', async () => {
  const f = scriptedDatabase([{ table: 'agent_sessions', data: { owner_user_id: 'actor', status: 'active' } }, { table: 'agent_tool_calls' }, { table: 'agent_messages' }]), r = route(f)
  const res = await r.module.POST(assistantRequest()); assert.equal(res.status, 200); assert.deepEqual((await res.json()).approval_requests, [request]); assert.equal(r.calls, 1); f.done()
})
test('API refuses a cross-actor session before model execution or persistence', async () => {
  const f = scriptedDatabase([{ table: 'agent_sessions', data: { owner_user_id: 'other', status: 'active' } }]), r = route(f)
  assert.equal((await r.module.POST(assistantRequest())).status, 403); assert.equal(r.calls, 0); f.done()
})
test('API replay is denied before executing the approved tool', async () => {
  const f = scriptedDatabase([{ table: 'agent_sessions', data: { owner_user_id: 'actor', status: 'active' } }, { table: 'agent_tool_calls', data: { ...await storedProposal(), result_status: 'completed' } }]), r = route(f)
  assert.equal((await r.module.POST(assistantRequest(decision))).status, 409); assert.equal(r.calls, 0); f.done()
})
test('API approval completion failure never returns the resulting patch', async () => {
  const f = scriptedDatabase([{ table: 'agent_sessions', data: { owner_user_id: 'actor', status: 'active' } }, { table: 'agent_tool_calls', data: await storedProposal() }, { table: 'agent_tool_calls', data: { tool_call_id: requestId.slice(9) } }, { table: 'agent_tool_calls', error: { message: 'Denied' } }]), r = route(f, response({ status: 'Applied', applied_patch: { rubricName: 'Changed' } }))
  const res = await r.module.POST(assistantRequest(decision)); assert.equal(res.status, 503); assert.equal((await res.json()).applied_patch, undefined); assert.equal(r.calls, 1); f.done()
})
test('approval proposals fail closed when a server-only ledger writer is not configured', async () => {
  const f = scriptedDatabase([{ table: 'agent_sessions', data: { owner_user_id: 'actor', status: 'active' } }]), r = route(f, response(), false)
  const res = await r.module.POST(assistantRequest()); assert.equal(res.status, 503); assert.equal((await res.json()).approval_requests, undefined); f.done()
})
test('migration removes browser write grants/policy while retaining owner-scoped audit reads and server writes', () => {
  const sql = readFileSync(new URL('../../../infra/supabase/migrations/49_lock_assistant_tool_ledger_writes.sql', import.meta.url), 'utf8')
  assert.match(sql, /DROP POLICY IF EXISTS p_agent_tool_calls_owner_all/)
  assert.match(sql, /FOR SELECT/); assert.match(sql, /s\.owner_user_id = auth\.uid\(\)/)
  assert.match(sql, /REVOKE ALL ON TABLE public\.agent_tool_calls FROM PUBLIC, anon, authenticated/)
  assert.match(sql, /GRANT SELECT ON TABLE public\.agent_tool_calls TO authenticated/)
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public\.agent_tool_calls TO service_role/)
  assert.doesNotMatch(sql, /DELETE FROM|TRUNCATE TABLE|DROP TABLE/)
})

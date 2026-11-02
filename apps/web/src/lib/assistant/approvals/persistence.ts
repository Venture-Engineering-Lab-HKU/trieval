import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { ApprovalDecision, ApprovalRequest, SurfaceContext } from '@/lib/assistant/runtime/state'
import { requiresApproval } from './policy'

export class ApprovalError extends Error {
  constructor(message: string, readonly status = 409) { super(message) }
}

export function assistantSessionId(value: unknown): string | null {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) ? value : null
}

export function requestKey(value: unknown) {
  return typeof value === 'string' && value.startsWith('approval_') ? assistantSessionId(value.slice(9)) : null
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    return `{${Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(',')}}`
  }
  return JSON.stringify(value ?? null)
}

export function contextFingerprint(context: SurfaceContext, request: ApprovalRequest) {
  const keys = request.toolCall.name === 'update_evaluator_prompt'
    ? ['promptName', 'promptDescription', 'promptTemplate', 'visualPromptTemplate', 'guidancePrompt']
    : request.toolCall.name === 'add_judge' || request.toolCall.name === 'update_judges'
      ? ['judges'] : ['metrics', 'rubricName', 'rubricDescription', 'rejectionReasons']
  const visible = Object.fromEntries(keys.map(key => [key, context.visibleState?.[key] ?? null]))
  return createHash('sha256').update(canonical({ surface: context.surface, mode: context.mode, entityId: context.entityId, visible })).digest('hex')
}

/** Explicit ownership remains necessary even when legacy admin RLS is broad. */
export async function ensureOwnedAssistantSession(db: SupabaseClient, ownerUserId: string, sessionId: string, create = true) {
  const { data, error } = await db.from('agent_sessions').select('owner_user_id, status').eq('session_id', sessionId).maybeSingle()
  if (error) throw new ApprovalError('Assistant session unavailable', 503)
  if (data) {
    if (data.owner_user_id !== ownerUserId) throw new ApprovalError('Forbidden: session belongs to another account', 403)
    if (data.status !== 'active') throw new ApprovalError('Assistant session is no longer active')
    return
  }
  if (!create) throw new ApprovalError('Assistant session not found', 404)
  const { error: insertError } = await db.from('agent_sessions').insert({ session_id: sessionId, owner_user_id: ownerUserId, context_type: 'profiles', status: 'active' })
  if (insertError) throw new ApprovalError('Unable to create assistant session; retry the request', 503)
}

// Reuse the existing tool-call ledger; never execute the tool embedded in a
// client-submitted decision. A pending row is a canonical server-issued proposal.
export async function persistPendingApprovals(db: SupabaseClient, sessionId: string, context: SurfaceContext, requests: ApprovalRequest[]) {
  if (!requests.length) return
  const rows = requests.map(request => {
    const key = requestKey(request.id)
    if (!key || request.status !== 'pending' || !requiresApproval(request.toolCall)) throw new ApprovalError('Invalid approval proposal', 500)
    return { tool_call_id: key, session_id: sessionId, tool_name: request.toolCall.name, result_status: 'pending',
      arguments_summary: JSON.stringify({ request, fingerprint: contextFingerprint(context, request) }) }
  })
  const { error } = await db.from('agent_tool_calls').insert(rows)
  if (error) throw new ApprovalError('Unable to record approval proposal', 503)
}

export async function claimApprovalDecision(db: SupabaseClient, sessionId: string, context: SurfaceContext, value: unknown): Promise<ApprovalDecision> {
  const { decision, key } = parseApprovalDecision(value)
  const { data, error } = await db.from('agent_tool_calls').select('arguments_summary, result_status, tool_name')
    .eq('session_id', sessionId).eq('tool_call_id', key).maybeSingle()
  if (error) throw new ApprovalError('Approval unavailable', 503)
  if (!data || data.result_status !== 'pending') throw new ApprovalError('Approval is missing or has already been decided')
  let stored: { request: ApprovalRequest; fingerprint: string }
  try { stored = JSON.parse(data.arguments_summary) } catch { throw new ApprovalError('Approval record is invalid', 503) }
  const accepted = validateStoredApproval(context, decision, stored, data.tool_name)
  const { data: claimed, error: claimError } = await db.from('agent_tool_calls').update({ result_status: 'running' })
    .eq('session_id', sessionId).eq('tool_call_id', key).eq('result_status', 'pending').select('tool_call_id').maybeSingle()
  if (claimError) throw new ApprovalError('Unable to record approval decision', 503)
  if (!claimed) throw new ApprovalError('Approval has already been claimed')
  return accepted
}

export function parseApprovalDecision(value: unknown) {
  const decision = value as Partial<ApprovalDecision> | null
  const submittedRequest = decision?.request
  const key = requestKey(decision?.requestId)
  if (!key || (decision?.decision !== 'approve' && decision?.decision !== 'reject') || !submittedRequest || submittedRequest.id !== decision.requestId) {
    throw new ApprovalError('Invalid approval decision', 400)
  }
  return { decision: decision as ApprovalDecision, key }
}

export function validateStoredApproval(context: SurfaceContext, decision: ApprovalDecision, stored: { request: ApprovalRequest; fingerprint: string }, toolName: string): ApprovalDecision {
  const request = stored?.request
  if (!request || request.id !== decision.requestId || request.status !== 'pending' || !request.toolCall ||
      request.toolCall.name !== toolName || !requiresApproval(request.toolCall)) throw new ApprovalError('Approval record is invalid', 503)
  if (canonical(decision.request.toolCall) !== canonical(request.toolCall)) throw new ApprovalError('Approval proposal was changed; request a revision')
  if (context.surface !== 'profile-editor' && context.surface !== 'team-judges') throw new ApprovalError('Approval is not available on this surface')
  if (context.allowedTools && !context.allowedTools.includes(request.toolCall.name)) throw new ApprovalError('Tool is no longer allowed on this surface')
  // Rejection is always safe, even if the user edited the draft after a proposal.
  if (decision.decision === 'approve' && stored.fingerprint !== contextFingerprint(context, request)) {
    throw new ApprovalError('The draft changed after this proposal; request a revision')
  }
  return { requestId: request.id, decision: decision.decision, request }
}

export async function finishApprovalDecision(db: SupabaseClient, sessionId: string, decision: ApprovalDecision, applied: boolean) {
  const { data, error } = await db.from('agent_tool_calls')
    .update({ result_status: decision.decision === 'reject' || applied ? 'completed' : 'pending',
      error_message: decision.decision === 'reject' ? 'Rejected by user' : null })
    .eq('session_id', sessionId).eq('tool_call_id', requestKey(decision.requestId)!).eq('result_status', 'running')
    .select('tool_call_id').maybeSingle()
  if (error || !data) throw new ApprovalError('Unable to finalize approval decision. Request a revision before applying changes.', 503)
}

import type { SupabaseClient } from '@supabase/supabase-js'
import type { ApprovalDecision, ApprovalRequest, SurfaceContext } from '@/lib/assistant/runtime/state'
import { ApprovalError, claimApprovalDecision, ensureOwnedAssistantSession, finishApprovalDecision, persistPendingApprovals } from './persistence'
import { createStorageApprovalStore } from './storage-persistence'

export async function createAssistantApprovalStore(db: SupabaseClient, serverDb: SupabaseClient | null, ownerUserId: string) {
  const ledger = () => {
    if (!serverDb) throw new ApprovalError('Server approval persistence is not configured', 503)
    return serverDb
  }
  if (process.env.SCOUT_PERSISTENCE_BACKEND === 'storage') {
    return { backend: 'storage' as const, ...await createStorageApprovalStore(ledger(), ownerUserId) }
  }
  return {
    backend: 'database' as const,
    ensureSession: (id: string, create = true) => ensureOwnedAssistantSession(db, ownerUserId, id, create),
    persistPending: (id: string, context: SurfaceContext, requests: ApprovalRequest[]) => persistPendingApprovals(ledger(), id, context, requests),
    claim: (id: string, context: SurfaceContext, value: unknown) => claimApprovalDecision(ledger(), id, context, value),
    finish: (id: string, decision: ApprovalDecision, applied: boolean) => finishApprovalDecision(ledger(), id, decision, applied),
    async recordApproval(sessionId: string, approvalText: string, resultRef: string | null) {
      const { data, error } = await db.from('agent_approvals').insert({ session_id: sessionId, action_type: 'create_profile', approval_text: approvalText, approved_by_user_id: ownerUserId, result_ref: resultRef }).select('approval_id').single()
      if (error) throw new ApprovalError('Unable to record template approval', 503)
      return data.approval_id as string
    },
    recordRun: undefined,
  }
}

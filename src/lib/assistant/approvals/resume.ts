import type { ApprovalDecision } from '@/lib/assistant/runtime/state'

export function isApprovalAccepted(decision: ApprovalDecision | null | undefined) {
  return decision?.decision === 'approve'
}

export function isApprovalRejected(decision: ApprovalDecision | null | undefined) {
  return decision?.decision === 'reject'
}

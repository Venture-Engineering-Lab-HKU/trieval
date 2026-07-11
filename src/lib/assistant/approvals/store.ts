import type { ApprovalRequest } from '@/lib/assistant/runtime/state'

export function latestPendingApproval(requests: ApprovalRequest[] = []) {
  return [...requests].reverse().find((request) => request.status === 'pending') || null
}

export function replaceApproval(
  requests: ApprovalRequest[],
  nextRequest: ApprovalRequest
) {
  return [
    ...requests.filter((request) => request.id !== nextRequest.id),
    nextRequest,
  ]
}

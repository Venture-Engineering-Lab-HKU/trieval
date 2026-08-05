import type { ApprovalRequest, Message } from '@/lib/assistant/runtime/state'

export function pendingApprovalsFromMessages(messages: Message[]) {
  return messages.flatMap((message) => (
    message.parts
      ?.filter((part): part is { type: 'approval'; request: ApprovalRequest } => (
        part.type === 'approval' && part.request.status === 'pending'
      ))
      .map((part) => part.request) || []
  )).slice(-6)
}

export function applyApprovalStatus(
  messages: Message[],
  requests: ApprovalRequest[]
) {
  if (!requests.length) return messages
  const byId = new Map(requests.map((request) => [request.id, request]))
  return messages.map((message) => ({
    ...message,
    parts: message.parts?.map((part) => {
      if (part.type !== 'approval') return part
      const next = byId.get(part.request.id)
      return next ? { ...part, request: next } : part
    }),
  }))
}

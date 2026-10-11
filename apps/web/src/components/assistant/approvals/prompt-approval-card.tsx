import type { ApprovalRequest } from '@/lib/assistant/runtime/state'

export function PromptApprovalCard({ request }: { request: ApprovalRequest }) {
  const promptTemplate = typeof request.toolCall.arguments.promptTemplate === 'string'
    ? request.toolCall.arguments.promptTemplate
    : ''

  return (
    <pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap rounded-[var(--radius-control)] bg-card p-3 text-xs font-semibold leading-5 text-foreground shadow-sm">
      {promptTemplate || 'No prompt text provided.'}
    </pre>
  )
}

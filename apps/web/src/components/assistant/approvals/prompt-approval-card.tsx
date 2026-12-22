import type { ApprovalRequest } from '@/lib/assistant/runtime/state'

export function PromptApprovalCard({ request }: { request: ApprovalRequest }) {
  const promptTemplate = typeof request.toolCall.arguments.promptTemplate === 'string'
    ? request.toolCall.arguments.promptTemplate
    : ''

  return (
    <pre className="mx-4 mt-3 mb-3 max-h-56 overflow-auto whitespace-pre-wrap rounded-[var(--radius-control)] bg-muted p-3 text-xs font-semibold leading-5 text-foreground">
      {promptTemplate || 'No instructions were given.'}
    </pre>
  )
}

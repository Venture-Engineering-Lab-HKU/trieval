import type { ApprovalRequest } from '@/lib/assistant/runtime/state'

export function PromptApprovalCard({ request }: { request: ApprovalRequest }) {
  const promptTemplate = typeof request.toolCall.arguments.promptTemplate === 'string'
    ? request.toolCall.arguments.promptTemplate
    : ''

  return (
    <pre className="mt-3 max-h-56 overflow-auto whitespace-pre-wrap rounded-[8px] bg-white p-3 text-xs font-semibold leading-5 text-[#2f312f] shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
      {promptTemplate || 'No prompt text provided.'}
    </pre>
  )
}

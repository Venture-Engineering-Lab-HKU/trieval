import { Check, RotateCcw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ApprovalRequest } from '@/lib/assistant/runtime/state'
import { JudgesApprovalCard } from '@/components/assistant/approvals/judges-approval-card'
import { PromptApprovalCard } from '@/components/assistant/approvals/prompt-approval-card'
import { RubricApprovalCard } from '@/components/assistant/approvals/rubric-approval-card'

type Props = {
  request: ApprovalRequest
  onApprove: (request: ApprovalRequest) => void
  onReject: (request: ApprovalRequest) => void
  onRevise: (request: ApprovalRequest) => void
}

export function ApprovalCard({ request, onApprove, onReject, onRevise }: Props) {
  const disabled = request.status !== 'pending'

  return (
    <section className="rounded-[8px] bg-[#fbfcf8] p-3 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.10)]">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="text-[10px] font-black uppercase tracking-[0.18em] text-[#454745]">
            Approval required
          </div>
          <h4 className="mt-1 text-base font-black leading-tight text-[#0e0f0c]">{request.title}</h4>
          <p className="mt-1 text-xs font-semibold leading-5 text-[#454745]">{request.summary}</p>
        </div>
        <span className={cn(
          'w-fit rounded-[8px] px-2 py-1 text-[10px] font-black uppercase',
          request.status === 'approved' ? 'bg-[#e2f6d5] text-[#163300]' : '',
          request.status === 'rejected' ? 'bg-[#ffe4e1] text-[#7a241f]' : '',
          request.status === 'edited' ? 'bg-[#fff3cf] text-[#6a4a00]' : '',
          request.status === 'pending' ? 'bg-white text-[#454745]' : ''
        )}
        >
          {request.status}
        </span>
      </div>

      {request.toolCall.name === 'update_rubric' || request.toolCall.name === 'add_rubric_metric'
        ? <RubricApprovalCard request={request} />
        : null}
      {request.toolCall.name === 'update_evaluator_prompt' ? <PromptApprovalCard request={request} /> : null}
      {request.toolCall.name === 'update_judges' || request.toolCall.name === 'add_judge'
        ? <JudgesApprovalCard request={request} />
        : null}

      <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-[rgba(14,15,12,0.08)] pt-3">
        <Button type="button" size="sm" variant="outline" onClick={() => onReject(request)} disabled={disabled} className="rounded-[8px]">
          <X className="size-3.5" />
          Reject
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onRevise(request)} disabled={request.status === 'approved'} className="rounded-[8px]">
          <RotateCcw className="size-3.5" />
          Revise
        </Button>
        <Button type="button" size="sm" onClick={() => onApprove(request)} disabled={disabled} className="rounded-[8px]">
          <Check className="size-3.5" />
          Accept
        </Button>
      </div>
    </section>
  )
}

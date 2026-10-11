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
    <section className="rounded-[var(--radius-control)] bg-muted/40 p-3 shadow-sm">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Approval required
          </div>
          <h4 className="mt-1 text-base font-semibold leading-tight text-foreground">{request.title}</h4>
          <p className="mt-1 text-xs font-semibold leading-5 text-muted-foreground">{request.summary}</p>
        </div>
        <span className={cn(
          'w-fit rounded-[var(--radius-control)] px-2 py-1 text-[10px] font-semibold uppercase',
          request.status === 'approved' ? 'bg-success-surface text-success' : '',
          request.status === 'rejected' ? 'bg-danger-surface text-destructive' : '',
          request.status === 'edited' ? 'bg-warning/20 text-warning-foreground' : '',
          request.status === 'pending' ? 'bg-card text-muted-foreground' : ''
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

      <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-border pt-3">
        <Button type="button" size="sm" variant="outline" onClick={() => onReject(request)} disabled={disabled} className="rounded-[var(--radius-control)]">
          <X className="size-3.5" />
          Reject
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onRevise(request)} disabled={request.status === 'approved'} className="rounded-[var(--radius-control)]">
          <RotateCcw className="size-3.5" />
          Revise
        </Button>
        <Button type="button" size="sm" onClick={() => onApprove(request)} disabled={disabled} className="rounded-[var(--radius-control)]">
          <Check className="size-3.5" />
          Accept
        </Button>
      </div>
    </section>
  )
}

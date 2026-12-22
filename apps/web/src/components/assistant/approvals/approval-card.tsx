import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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

const STATUS_LABEL: Record<ApprovalRequest['status'], string> = { pending: '', approved: 'Accepted', rejected: 'Rejected', edited: 'Changed' }

// A change Scout prepared, shown in full so the person can decide. Nothing is
// put in the template until they accept it.
export function ApprovalCard({ request, onApprove, onReject, onRevise }: Props) {
  const disabled = request.status !== 'pending'
  const status = STATUS_LABEL[request.status]

  return (
    <section aria-label={request.title} className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 pt-3.5">
        <div className="min-w-0">
          <h4 className="text-[0.9375rem] font-extrabold leading-5 text-foreground">{request.title}</h4>
          <p className="mt-0.5 text-xs font-semibold leading-5 text-muted-foreground">{request.summary}</p>
        </div>
        {status ? <Badge variant={request.status === 'rejected' ? 'neutral' : 'secondary'} className="font-extrabold">{status}</Badge> : null}
      </div>

      {request.toolCall.name === 'update_rubric' || request.toolCall.name === 'add_rubric_metric'
        ? <RubricApprovalCard request={request} />
        : null}
      {request.toolCall.name === 'update_evaluator_prompt' ? <PromptApprovalCard request={request} /> : null}
      {request.toolCall.name === 'update_judges' || request.toolCall.name === 'add_judge'
        ? <JudgesApprovalCard request={request} />
        : null}

      <div className="flex flex-wrap justify-end gap-2 border-t border-border px-4 py-3">
        <Button type="button" size="sm" variant="ghost" className="h-9 px-3 font-bold" onClick={() => onReject(request)} disabled={disabled}>Reject</Button>
        <Button type="button" size="sm" variant="outline" className="h-9 px-3 font-bold" onClick={() => onRevise(request)} disabled={request.status === 'approved'}>Ask for changes</Button>
        <Button type="button" size="sm" className="h-9 px-4" onClick={() => onApprove(request)} disabled={disabled}>Accept</Button>
      </div>
    </section>
  )
}

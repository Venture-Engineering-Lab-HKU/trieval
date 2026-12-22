import type { ApprovalRequest, ProfileJudge } from '@/lib/assistant/runtime/state'

// The judges Scout prepared, with the same fields the Judges tab shows.
export function JudgesApprovalCard({ request }: { request: ApprovalRequest }) {
  const judge = request.toolCall.arguments.judge
  const judges = Array.isArray(request.toolCall.arguments.judges)
    ? request.toolCall.arguments.judges as ProfileJudge[]
    : judge && typeof judge === 'object'
      ? [judge as ProfileJudge]
      : []

  return (
    <ul aria-label="Judges" className="mt-3 border-t border-border">
      {judges.map((judge, index) => (
        <li key={`${judge.name}-${index}`} className="min-w-0 border-b border-border px-4 py-3 last:border-b-0">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <p className="min-w-0 break-words text-sm font-extrabold leading-5 text-foreground">
              {judge.name}
              {judge.role_label || judge.title ? <span className="font-semibold text-muted-foreground"> · {judge.role_label || judge.title}</span> : null}
            </p>
            {judge.strictness || judge.risk_tolerance ? (
              <p className="shrink-0 text-xs font-bold text-muted-foreground">Strictness {judge.strictness || '3'} · Risk {judge.risk_tolerance || '3'}</p>
            ) : null}
          </div>
          {judge.investment_strategy ? <p className="mt-1 break-words text-[0.8125rem] font-semibold leading-5 text-foreground">{judge.investment_strategy}</p> : null}
          {judge.expertise ? <p className="mt-1 break-words text-xs font-semibold leading-5 text-muted-foreground">{judge.expertise}</p> : null}
        </li>
      ))}
    </ul>
  )
}

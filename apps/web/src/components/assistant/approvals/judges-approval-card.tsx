import type { ApprovalRequest, ProfileJudge } from '@/lib/assistant/runtime/state'

export function JudgesApprovalCard({ request }: { request: ApprovalRequest }) {
  const judge = request.toolCall.arguments.judge
  const judges = Array.isArray(request.toolCall.arguments.judges)
    ? request.toolCall.arguments.judges as ProfileJudge[]
    : judge && typeof judge === 'object'
      ? [judge as ProfileJudge]
      : []

  return (
    <div className="mt-3 grid min-w-0 gap-2">
      {judges.map((judge, index) => (
        <div key={`${judge.name}-${index}`} className="rounded-[var(--radius-control)] bg-card p-2 shadow-sm">
          <div className="text-sm font-semibold leading-tight text-foreground">{judge.name}</div>
          <div className="mt-1 text-xs font-semibold leading-5 text-muted-foreground">
            {judge.role_label || judge.title || judge.expertise || 'Reviewer'}
          </div>
        </div>
      ))}
    </div>
  )
}

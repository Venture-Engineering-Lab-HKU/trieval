import type { ApprovalRequest, ProfileJudge } from '@/lib/assistant/runtime/state'

export function JudgesApprovalCard({ request }: { request: ApprovalRequest }) {
  const judge = request.toolCall.arguments.judge
  const judges = Array.isArray(request.toolCall.arguments.judges)
    ? request.toolCall.arguments.judges as ProfileJudge[]
    : judge && typeof judge === 'object'
      ? [judge as ProfileJudge]
      : []

  return (
    <div className="mt-3 grid gap-2">
      {judges.map((judge, index) => (
        <div key={`${judge.name}-${index}`} className="rounded-[8px] bg-white p-2 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
          <div className="text-sm font-black leading-tight text-[#0e0f0c]">{judge.name}</div>
          <div className="mt-1 text-xs font-semibold leading-5 text-[#454745]">
            {judge.role_label || judge.title || judge.expertise || 'Reviewer'}
          </div>
        </div>
      ))}
    </div>
  )
}

import type { ApprovalRequest } from '@/lib/assistant/runtime/state'
import type { EvaluationMetric } from '@/lib/types'

export function RubricApprovalCard({ request }: { request: ApprovalRequest }) {
  const metric = request.toolCall.arguments.metric
  const metrics = Array.isArray(request.toolCall.arguments.metrics)
    ? request.toolCall.arguments.metrics as EvaluationMetric[]
    : metric && typeof metric === 'object'
      ? [metric as EvaluationMetric]
      : []

  return (
    <div className="mt-3 grid gap-2">
      {metrics.map((metric) => (
        <div key={metric.id || metric.name} className="rounded-[8px] bg-white p-2 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-black leading-tight text-[#0e0f0c]">{metric.name}</div>
              <div className="mt-1 text-xs font-semibold leading-5 text-[#454745]">{metric.description}</div>
            </div>
            <span className="shrink-0 rounded-[8px] bg-[#eef3e9] px-2 py-1 text-[10px] font-black text-[#454745]">
              {metric.weight}%
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}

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
    <div className="mt-3 grid min-w-0 gap-2">
      {metrics.map((metric) => (
        <div key={metric.id || metric.name} className="rounded-[var(--radius-control)] bg-card p-2 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold leading-tight text-foreground">{metric.name}</div>
              <div className="mt-1 text-xs font-semibold leading-5 text-muted-foreground">{metric.description}</div>
            </div>
            <span className="shrink-0 rounded-[var(--radius-control)] bg-secondary px-2 py-1 text-[10px] font-semibold text-muted-foreground">
              {metric.weight}%
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}

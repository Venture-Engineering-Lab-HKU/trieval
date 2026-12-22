import type { ApprovalRequest } from '@/lib/assistant/runtime/state'
import type { EvaluationMetric } from '@/lib/types'

// The scoring parts Scout prepared: name, weight, what it checks, signals.
export function RubricApprovalCard({ request }: { request: ApprovalRequest }) {
  const metric = request.toolCall.arguments.metric
  const metrics = Array.isArray(request.toolCall.arguments.metrics)
    ? request.toolCall.arguments.metrics as EvaluationMetric[]
    : metric && typeof metric === 'object'
      ? [metric as EvaluationMetric]
      : []

  return (
    <ul aria-label="Scoring parts" className="mt-3 border-t border-border">
      {metrics.map((metric) => {
        const signals = (metric.subcriteria || []).map(item => item.name).filter(Boolean)
        return (
          <li key={metric.id || metric.name} className="min-w-0 border-b border-border px-4 py-3 last:border-b-0">
            <div className="flex items-baseline justify-between gap-3">
              <p className="min-w-0 break-words text-sm font-extrabold leading-5 text-foreground">{metric.name}</p>
              <p className="shrink-0 text-sm font-black tabular-nums text-foreground">{metric.weight}%</p>
            </div>
            {metric.description ? <p className="mt-1 break-words text-[0.8125rem] font-semibold leading-5 text-foreground">{metric.description}</p> : null}
            {signals.length ? <p className="mt-1 break-words text-xs font-semibold leading-5 text-muted-foreground">Signals: {signals.join(' · ')}</p> : null}
          </li>
        )
      })}
    </ul>
  )
}

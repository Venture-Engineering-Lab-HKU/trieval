'use client'

import type { TeamSettingsController } from '@/lib/workspace/team-settings/client/use-team-settings'
import { Button } from '@/components/ui/button'
import { Plus } from 'lucide-react'

type Props = Pick<
  TeamSettingsController,
  'metrics'
  | 'selectedMetricId'
  | 'setSelectedMetricId'
  | 'sortedMetrics'
  | 'addMetric'
>

export function TeamRubricCriterionList({
  metrics,
  selectedMetricId,
  setSelectedMetricId,
  sortedMetrics,
  addMetric,
}: Props) {
  return (
    <aside className="min-w-0 rounded-[var(--radius-panel)] bg-muted/40 p-3">
      <div className="flex items-center justify-between gap-3 px-1">
        <div>
          <h3 className="text-base font-semibold">Criteria</h3>
          <p className="text-xs font-semibold text-muted-foreground">
            Select one to edit details.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addMetric}
          disabled={metrics.length >= 100}
          className="h-9 rounded-full px-3 font-semibold"
        >
          <Plus className="size-4" />
          Add
        </Button>
      </div>

      <div className="mt-3 max-h-[620px] space-y-2 overflow-y-auto pr-1">
        {sortedMetrics.map((metric, index) => {
          const selected = metric.id === selectedMetricId
          const subcriteriaCount = metric.subcriteria?.length ?? 0
          return (
            <Button variant="ghost" size="sm"
              key={metric.id}
              type="button"
              aria-pressed={selectedMetricId === metric.id}
              onClick={() => setSelectedMetricId(metric.id)}
              className={["inline-block h-auto min-w-0 whitespace-normal", `w-full rounded-[var(--radius-control)] p-3 text-left transition ${
                selected
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'bg-card text-foreground hover:bg-secondary'
              }`].join(" ")}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] opacity-60">
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="mt-1 block break-words text-sm font-semibold">{metric.name}</span>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                  selected ? 'bg-primary text-success' : 'bg-secondary text-success'
                }`}>
                  {metric.weight}%
                </span>
              </div>
              <p className={`mt-2 line-clamp-2 text-xs font-semibold leading-5 ${
                selected ? 'text-primary-foreground' : 'text-muted-foreground'
              }`}>
                {metric.description || 'No description yet.'}
              </p>
              <div className={`mt-3 flex flex-wrap gap-1.5 text-[11px] font-semibold ${
                selected ? 'text-foreground' : 'text-muted-foreground'
              }`}>
                <span className={`rounded-full px-2 py-1 ${selected ? 'bg-card' : 'bg-muted'}`}>
                  {subcriteriaCount} subcriteria
                </span>
                <span className={`rounded-full px-2 py-1 ${selected ? 'bg-card' : 'bg-muted'}`}>
                  {(metric.evidence_requirements?.length ?? 0)} evidence rules
                </span>
              </div>
            </Button>
          )
        })}
      </div>
    </aside>
  )
}

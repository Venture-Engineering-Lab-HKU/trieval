'use client'

import type { TeamSettingsController } from '@/lib/workspace/team-settings/client/use-team-settings'
import type { EvaluationMetric } from '@/lib/types'
import { Textarea } from '@/components/ui/textarea'
import { listToLines, linesToList } from '@/lib/profiles/rubric-draft'
import { Braces, ListChecks } from 'lucide-react'

type Props = Pick<
  TeamSettingsController,
  'updateSelectedMetricPatch'
> & { selectedMetric: EvaluationMetric }

export function TeamCriterionEvidence({
  selectedMetric,
  updateSelectedMetricPatch,
}: Props) {
  return (
    <section className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.45fr)]">
      <label className="grid min-w-0 gap-2 rounded-[var(--radius-panel)] bg-muted/40 p-4">
        <span className="flex items-center gap-2 text-base font-semibold">
          <ListChecks className="size-4" />
          Evidence requirements
        </span>
        <span className="text-xs font-semibold text-muted-foreground">
          One requirement per line. These guide the evaluator toward visible proof.
        </span>
        <Textarea
          value={listToLines(selectedMetric.evidence_requirements)}
          onChange={(event) => updateSelectedMetricPatch({ evidence_requirements: linesToList(event.target.value) })}
          rows={7}
          className="min-h-[160px] rounded-[var(--radius-control)] bg-card text-sm font-semibold leading-6"
          placeholder="Customer evidence&#10;Revenue proof&#10;Market sizing logic"
        />
      </label>

      <div className="rounded-[var(--radius-panel)] bg-muted/40 p-4">
        <span className="flex items-center gap-2 text-base font-semibold">
          <Braces className="size-4" />
          Criterion ID
        </span>
        <p className="mt-2 break-all rounded-[var(--radius-control)] bg-card p-3 text-sm font-semibold text-muted-foreground">
          {selectedMetric.id}
        </p>
        <p className="mt-2 text-xs font-semibold leading-5 text-muted-foreground">
          Used internally to connect scores and reports. It stays stable when the visible name changes.
        </p>
      </div>
    </section>
  )
}

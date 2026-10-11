'use client'

import type { TeamSettingsController } from '@/lib/workspace/team-settings/client/use-team-settings'
import type { EvaluationMetric } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { scoreNumber } from '@/lib/profiles/rubric-draft'
import { Plus, Trash2 } from 'lucide-react'

type Props = Pick<
  TeamSettingsController,
  'addSubcriterion'
  | 'updateSubcriterion'
  | 'deleteSubcriterion'
> & { selectedMetric: EvaluationMetric }

export function TeamCriterionSubcriteria({
  selectedMetric,
  addSubcriterion,
  updateSubcriterion,
  deleteSubcriterion,
}: Props) {
  return (
    <section className="rounded-[var(--radius-panel)] bg-muted/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="text-base font-semibold">Subcriteria</h4>
          <p className="mt-1 text-xs font-semibold text-muted-foreground">
            Smaller signals inside this criterion. Use them when the rubric needs more precision.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={addSubcriterion} className="rounded-full font-semibold">
          <Plus className="size-4" />
          Add subcriterion
        </Button>
      </div>
      <div className="mt-4 grid min-w-0 gap-3">
        {(selectedMetric.subcriteria ?? []).length === 0 ? (
          <div className="rounded-[var(--radius-control)] border border-dashed border-border bg-card p-4 text-sm font-semibold text-muted-foreground">
            No subcriteria yet. The evaluator will score this criterion as one whole area.
          </div>
        ) : (
          (selectedMetric.subcriteria ?? []).map((item, index) => (
            <div key={item.id || index} className="grid min-w-0 gap-3 rounded-[var(--radius-control)] bg-card p-3 @5xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)_minmax(0,0.4fr)_auto]">
              <Input
                aria-label={`Subcriterion ${index + 1} name`}
                value={item.name}
                onChange={(event) => updateSubcriterion(index, { name: event.target.value })}
                placeholder="Name"
                className="h-11 rounded-[var(--radius-control)] font-semibold"
              />
              <Input
                aria-label={`Subcriterion ${index + 1} description`}
                value={item.description ?? ''}
                onChange={(event) => updateSubcriterion(index, { description: event.target.value })}
                placeholder="Description"
                className="h-11 rounded-[var(--radius-control)] font-semibold"
              />
              <Input
                aria-label={`Subcriterion ${index + 1} weight`}
                type="number"
                value={item.weight ?? ''}
                onChange={(event) => updateSubcriterion(index, {
                  weight: event.target.value === '' ? undefined : scoreNumber(event.target.value, item.weight ?? 0),
                })}
                placeholder="Weight"
                className="h-11 rounded-[var(--radius-control)] font-semibold"
              />
              <Button type="button" variant="outline" size="icon" aria-label={`Delete subcriterion ${index + 1}`} onClick={() => deleteSubcriterion(index)} className="h-11 w-11 rounded-full">
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))
        )}
      </div>
    </section>
  )
}

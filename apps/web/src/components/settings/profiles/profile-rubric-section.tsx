'use client'

import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft } from '@/lib/profiles/editor-contracts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { EditorSectionHeader } from './profile-editor-parts'
import { orderedMetrics, subcriteriaToLines, linesToSubcriteria } from '@/lib/profiles/editor-draft'
import { Plus, Trash2 } from 'lucide-react'

type Props = Pick<
  ProfileEditorController,
  'totalWeight'
  | 'lockedSystem'
  | 'setDraft'
  | 'updateMetric'
  | 'addMetric'
  | 'removeMetric'
> & { draft: ProfileDraft }

export function ProfileRubricSection({
  draft,
  totalWeight,
  lockedSystem,
  setDraft,
  updateMetric,
  addMetric,
  removeMetric,
}: Props) {
  return (
    <div className="mx-auto max-w-[1280px] space-y-5">
      <EditorSectionHeader
        title="Rubric"
        subtitle="Metrics are the scored parts of the evaluator rubric."
        action={
          <div className={cn(
            'rounded-[var(--radius-control)] px-3 py-1.5 text-xs font-semibold',
            Math.abs(totalWeight - 100) <= 0.01 ? 'bg-success-surface text-success' : 'bg-warning/20 text-warning-foreground'
          )}
          >
            {totalWeight}% total
          </div>
        }
      />
      <div className="grid min-w-0 gap-4 rounded-[var(--radius-control)] bg-muted/40 p-4 shadow-sm lg:grid-cols-2">
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Rubric name</span>
          <Input
            value={draft.rubricName}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, rubricName: event.target.value })}
            className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Rubric note</span>
          <Input
            value={draft.rubricDescription}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, rubricDescription: event.target.value })}
            className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
          />
        </label>
      </div>

      {draft.metrics.length === 0 ? (
        <div className="rounded-[var(--radius-control)] bg-muted/40 p-5 shadow-sm">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div>
              <h3 className="text-lg font-semibold leading-tight text-foreground">No rubric metrics yet</h3>
              <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-muted-foreground">
                Start with the actual scoring dimensions. Scout can help draft them, but this profile will not pretend a metric already exists.
              </p>
            </div>
            {!lockedSystem ? (
              <Button onClick={addMetric} className="w-fit rounded-[var(--radius-control)]">
                <Plus className="size-4" />
                Add first metric
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="grid min-w-0 gap-3">
        {orderedMetrics(draft.metrics).map((metric, index) => (
          <article key={metric.id} className="rounded-[var(--radius-control)] bg-muted/40 p-4 shadow-sm">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid min-w-0 size-8 shrink-0 place-items-center rounded-[var(--radius-control)] bg-primary text-xs font-semibold text-primary-foreground">
                  {index + 1}
                </span>
                <div className="min-w-0">
                  <div className="break-words text-base font-semibold">{metric.name || `Metric ${index + 1}`}</div>
                  <div className="mt-0.5 text-xs font-semibold text-muted-foreground">{Number(metric.weight) || 0}% weight</div>
                </div>
              </div>
              {!lockedSystem ? (
                <Button variant="outline" size="sm" onClick={() => removeMetric(metric.id)} className="self-start rounded-[var(--radius-control)]">
                  <Trash2 className="size-4" />
                  Remove
                </Button>
              ) : null}
            </div>

            <div className="mt-4 grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1fr)_132px]">
              <label className="space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Metric name</span>
                <Input
                  value={metric.name}
                  disabled={lockedSystem}
                  onChange={(event) => updateMetric(metric.id, { name: event.target.value })}
                  className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                />
              </label>
              <label className="space-y-1.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Weight</span>
                <Input
                  type="number"
                  value={metric.weight}
                  disabled={lockedSystem}
                  onChange={(event) => updateMetric(metric.id, { weight: Number(event.target.value) || 0 })}
                  className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                />
              </label>
              <label className="space-y-1.5 lg:col-span-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">What this metric checks</span>
                <Textarea
                  value={metric.description}
                  disabled={lockedSystem}
                  onChange={(event) => updateMetric(metric.id, { description: event.target.value })}
                  className="min-h-[88px] rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                />
              </label>
              <label className="space-y-1.5 lg:col-span-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Evidence signals</span>
                <Textarea
                  value={subcriteriaToLines(metric.subcriteria)}
                  disabled={lockedSystem}
                  onChange={(event) => updateMetric(metric.id, { subcriteria: linesToSubcriteria(event.target.value) })}
                  placeholder="One signal per line. Example: Customer proof: named pilots, users, or revenue."
                  className="min-h-[88px] rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
                />
              </label>
            </div>
          </article>
        ))}
        </div>
      )}

      <div className="grid min-w-0 gap-4 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-start">
        {!lockedSystem && draft.metrics.length > 0 ? (
          <Button variant="outline" onClick={addMetric} className="w-fit rounded-[var(--radius-control)]">
            <Plus className="size-4" />
            Add metric
          </Button>
        ) : <span />}
        <label className="space-y-1.5 rounded-[var(--radius-control)] bg-muted/40 p-4 shadow-sm">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Automatic rejection reasons</span>
          <Textarea
            value={draft.rejectionReasons}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, rejectionReasons: event.target.value })}
            placeholder="One reason per line. Example: No product, customer, or business evidence is present."
            className="min-h-[104px] rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
          />
        </label>
      </div>
    </div>
  )
}

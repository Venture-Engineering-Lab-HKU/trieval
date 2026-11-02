'use client'

import { useEffect, useMemo, useState } from 'react'
import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft } from '@/lib/profiles/editor-contracts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { orderedMetrics, subcriteriaToLines, linesToSubcriteria } from '@/lib/profiles/editor-draft'
import { Plus } from 'lucide-react'

type Props = Pick<ProfileEditorController, 'totalWeight' | 'lockedSystem' | 'setDraft' | 'updateMetric' | 'addMetric' | 'removeMetric'> & { draft: ProfileDraft }

export function ProfileRubricSection({ draft, totalWeight, lockedSystem, setDraft, updateMetric, addMetric, removeMetric }: Props) {
  const metrics = useMemo(() => orderedMetrics(draft.metrics), [draft.metrics])
  const [selectedId, setSelectedId] = useState(metrics[0]?.id || '')
  const selected = metrics.find((metric) => metric.id === selectedId) || metrics[0]

  useEffect(() => {
    if (metrics.length > 0 && !metrics.some((metric) => metric.id === selectedId)) setSelectedId(metrics[0].id)
  }, [metrics, selectedId])

  return (
    <div className="space-y-4">
      <div className="grid min-w-0 gap-3 md:grid-cols-2">
        <label className="space-y-1"><span className="text-[0.6875rem] font-bold">Rubric name</span><Input value={draft.rubricName} disabled={lockedSystem} onChange={(event) => setDraft({ ...draft, rubricName: event.target.value })} /></label>
        <label className="space-y-1"><span className="text-[0.6875rem] font-bold">Rubric note</span><Input value={draft.rubricDescription} disabled={lockedSystem} onChange={(event) => setDraft({ ...draft, rubricDescription: event.target.value })} /></label>
      </div>

      <section className="grid min-w-0 overflow-hidden rounded-[var(--radius-control)] border border-border lg:grid-cols-[minmax(12rem,0.72fr)_minmax(0,1.28fr)]">
        <div className="border-b border-border bg-muted/40 p-3 lg:border-b-0 lg:border-r">
          <div className="flex items-center justify-between gap-2"><h2 className="text-xs font-black">Criteria</h2><span className={cn('text-[0.625rem] font-bold', Math.abs(totalWeight - 100) <= 0.01 ? 'text-success' : 'text-destructive')}>{totalWeight}% of 100%</span></div>
          <div className="mt-2 space-y-1">
            {metrics.map((metric) => (
              <Button key={metric.id} type="button" variant="ghost" onClick={() => setSelectedId(metric.id)} aria-pressed={selected?.id === metric.id}
                className={cn('h-auto w-full justify-between whitespace-normal rounded-[0.45rem] px-2.5 py-2 text-left text-[0.6875rem]', selected?.id === metric.id ? 'bg-card shadow-[inset_0_0_0_1px_var(--foreground)] hover:bg-card' : 'hover:bg-card')}>
                <span className="min-w-0"><strong className="block text-xs">{metric.name || 'Untitled criterion'}</strong><span className="line-clamp-1 font-normal text-muted-foreground">{metric.description || 'No description'}</span></span>
                <span className="shrink-0 font-black">{metric.weight}%</span>
              </Button>
            ))}
          </div>
          {!lockedSystem ? <Button type="button" variant="outline" size="sm" className="mt-3 w-full" onClick={addMetric}><Plus className="size-3.5" />Add criterion</Button> : null}
        </div>

        <div className="min-w-0 p-3">
          {selected ? (
            <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_7rem]">
              <label className="space-y-1"><span className="text-[0.6875rem] font-bold">Criterion name</span><Input value={selected.name} disabled={lockedSystem} onChange={(event) => updateMetric(selected.id, { name: event.target.value })} /></label>
              <label className="space-y-1">
                <span className="text-[0.6875rem] font-bold">Weight</span>
                <Input type="number" value={selected.weight} disabled={lockedSystem} onChange={(event) => {
                  const input = event.currentTarget
                  const normalized = input.value.replace(/^0+(?=\d)/, '')
                  // React keeps numerically equivalent number-input text, including leading zeros.
                  if (input.value !== normalized) input.value = normalized
                  updateMetric(selected.id, { weight: Number(normalized) || 0 })
                }} />
              </label>
              <label className="space-y-1 md:col-span-2"><span className="text-[0.6875rem] font-bold">What this criterion checks</span><Textarea value={selected.description} disabled={lockedSystem} onChange={(event) => updateMetric(selected.id, { description: event.target.value })} rows={3} /></label>
              <label className="space-y-1 md:col-span-2"><span className="text-[0.6875rem] font-bold">Evidence signals</span><Textarea value={subcriteriaToLines(selected.subcriteria)} disabled={lockedSystem} onChange={(event) => updateMetric(selected.id, { subcriteria: linesToSubcriteria(event.target.value) })} placeholder="One signal per line." rows={4} /><span className="block text-[0.625rem] text-muted-foreground">One signal per line. Judges look for these in the material.</span></label>
              {!lockedSystem ? <Button type="button" variant="outline" size="sm" className="w-fit md:col-span-2" onClick={() => removeMetric(selected.id)}>Remove criterion</Button> : null}
            </div>
          ) : <div className="grid min-h-56 place-items-center text-sm text-muted-foreground">Add a criterion to begin.</div>}
        </div>
      </section>

      <label className="block space-y-1 rounded-[var(--radius-control)] border border-border p-3"><span className="text-[0.6875rem] font-bold">Automatic rejection reasons</span><Textarea value={draft.rejectionReasons} disabled={lockedSystem} onChange={(event) => setDraft({ ...draft, rejectionReasons: event.target.value })} placeholder="One reason per line." rows={2} /><span className="block text-[0.625rem] text-muted-foreground">One reason per line. Any match fails the submission before scoring.</span></label>
    </div>
  )
}

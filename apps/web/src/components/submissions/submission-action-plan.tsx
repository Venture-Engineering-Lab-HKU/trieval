'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { EvaluationResultsReport } from '@/lib/evaluation/reports/contracts'
import type { GrowthAction } from '@/lib/workspace/submissions/growth/contracts'
import { evaluationActionCandidates, mergeEvaluationActions } from '@/lib/workspace/submissions/growth/actions'
import type { GrowthResource } from '@/lib/workspace/submissions/growth/use-growth-section'
import { GrowthState } from './growth-state'
import { MaterialLink } from './material-link'

export const ACTION_STATUSES = { todo: 'To do', in_progress: 'In progress', done: 'Done', dismissed: 'Dismissed' } as const

export function SubmissionActionPlan({ reports, resource, materialUrl }: { reports: EvaluationResultsReport[]; resource: GrowthResource<'actions'>; materialUrl?: string | null }) {
  const heading = useId()
  const candidates = useMemo(() => evaluationActionCandidates(reports), [reports])
  const merged = useMemo(() => mergeEvaluationActions(resource.data.items, candidates), [resource.data.items, candidates])
  const seeded = useRef('')
  const [filter, setFilter] = useState('active')
  const [expanded, setExpanded] = useState(false)
  const changed = JSON.stringify(merged) !== JSON.stringify(resource.data.items)
  useEffect(() => {
    const signature = `${resource.revision}:${JSON.stringify(candidates)}`
    if (!resource.ready || resource.saving || resource.error || !changed || seeded.current === signature) return
    seeded.current = signature
    void resource.save({ items: merged })
  }, [resource, candidates, merged, changed])
  const active = merged.filter(item => !['done', 'dismissed'].includes(item.status))
  const complete = merged.filter(item => item.status === 'done')
  const items = filter === 'done' ? complete : active
  const visible = expanded ? items : items.slice(0, 5)
  const update = (item: GrowthAction, status: GrowthAction['status']) => resource.save({ items: merged.map(row => row.id === item.id ? { ...row, status } : row) })
  const disabled = !resource.ready || resource.saving
  const total = active.length + complete.length
  return <section aria-labelledby={heading} className="space-y-4">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id={heading} className="text-2xl font-bold tracking-tight">Action plan</h2><p className="mt-1 text-sm text-muted-foreground">Priorities from your saved feedback, with the next step and evidence for each change.</p></div>
      {total ? <p className="text-xs text-muted-foreground">{complete.length} of {total} done</p> : null}
    </div>
    <GrowthState {...resource} updatedAt={null} />
    {total ? <div className="flex gap-2" role="group" aria-label="Filter action plan">
      {[{ id: 'active', label: `Next steps · ${active.length}` }, { id: 'done', label: `Completed · ${complete.length}` }].map(tab => <Button key={tab.id} type="button" size="sm" variant={filter === tab.id ? 'default' : 'outline'} aria-pressed={filter === tab.id} onClick={() => setFilter(tab.id)}>{tab.label}</Button>)}
    </div> : null}
    {resource.loaded ? visible.length ? <ol className="divide-y divide-border overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card">
      {visible.map((item, index) => <li key={item.id} className="grid min-w-0 grid-cols-[2rem_minmax(0,1fr)] items-start gap-x-4 gap-y-3 px-5 py-5 sm:grid-cols-[2rem_minmax(0,1fr)_9rem_2rem] sm:items-center sm:px-6">
        <span className="text-center text-2xl font-extrabold tabular-nums">{index + 1}</span>
        <div className="min-w-0 space-y-2">
          <h3 className={cn('break-words text-[17px] font-extrabold leading-6', item.status === 'done' && 'text-muted-foreground line-through')}>{item.title}</h3>
          {item.nextStep ? <p className="break-words text-sm leading-6 text-muted-foreground">{item.nextStep}</p> : null}
          <details className="text-xs"><summary className="cursor-pointer font-semibold text-muted-foreground">Evidence and reasoning{item.reportIds.length > 1 ? ` · ${item.reportIds.length} judge reports` : ''}</summary>
            <div className="mt-3 space-y-2 leading-6 text-muted-foreground">
              {item.reason ? <p>{item.reason}</p> : null}
              {item.completion ? <p><span className="font-semibold text-foreground">Done when: </span>{item.completion}</p> : null}
              {item.references.map(reference => /^https?:\/\//.test(reference) ? <a key={reference} href={reference} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="block break-all underline">Source</a> : <p key={reference}>{reference}</p>)}
              {materialUrl && /^https?:\/\//.test(materialUrl) && item.origin === 'evaluation' ? <MaterialLink fileUrl={materialUrl} target="_blank" rel="noopener noreferrer" className="inline-block underline">Open submission evidence</MaterialLink> : null}
              {item.notes ? <p className="whitespace-pre-wrap">{item.notes}</p> : null}
              {item.owner || item.dueDate ? <p>{item.owner}{item.dueDate ? ` · ${item.dueDate}` : ''}</p> : null}
            </div>
          </details>
        </div>
        <div className="col-start-2 space-y-1 text-xs text-muted-foreground sm:col-start-auto">
          <p className={cn('font-semibold', item.priority === 'High' && 'text-destructive')}>{item.priority} priority</p>
          <p>{item.category.split(' · ').at(-1) || item.origin}</p>
          {item.status === 'in_progress' ? <p>In progress</p> : item.status === 'todo' ? <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" disabled={disabled} onClick={() => void update(item, 'in_progress')}>Start this</Button> : null}
        </div>
        <label className="col-start-2 flex items-center gap-2 text-xs text-muted-foreground sm:col-start-auto sm:justify-end">
          <input type="checkbox" checked={item.status === 'done'} disabled={disabled} aria-label={item.status === 'done' ? `Reopen: ${item.title}` : `Mark done: ${item.title}`} onChange={() => void update(item, item.status === 'done' ? 'todo' : 'done')} className="size-4 accent-foreground" />
          <span className="sm:sr-only">{item.status === 'done' ? 'Done' : 'Mark done'}</span>
        </label>
      </li>)}
    </ol> : <p className="py-6 text-sm text-muted-foreground">{filter === 'done' ? 'Completed actions will appear here.' : reports.length ? 'No additional priorities were identified in the available default Pitch Deck feedback. You can add competitor validation and program preparation tasks here.' : 'An action plan will appear when feedback is available. Competitor and program discovery can be used now.'}</p> : null}
    {items.length > 5 ? <Button type="button" variant="outline" size="sm" onClick={() => setExpanded(value => !value)}>{expanded ? 'Show fewer' : `See ${items.length - 5} more actions`}</Button> : null}
    {changed && resource.error ? <Button type="button" variant="outline" disabled={disabled} onClick={() => void resource.save({ items: merged })}>Save feedback again</Button> : null}
  </section>
}

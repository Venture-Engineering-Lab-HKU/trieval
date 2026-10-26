'use client'

import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { ArrowRight, Check, CheckCheck, Circle, CircleCheck, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { EvaluationResultsReport } from '@/lib/evaluation/reports/contracts'
import type { GrowthAction } from '@/lib/workspace/submissions/growth/contracts'
import { evaluationActionCandidates, mergeEvaluationActions } from '@/lib/workspace/submissions/growth/actions'
import type { GrowthResource } from '@/lib/workspace/submissions/growth/use-growth-section'
import { GrowthState } from './growth-state'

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
  return <section aria-labelledby={heading} className="space-y-5">
    <div className="flex flex-wrap items-start justify-between gap-4"><div><h3 id={heading} className="text-lg font-bold">Make your next version stronger</h3><p className="mt-1 max-w-prose text-sm text-muted-foreground">The most useful changes from your saved feedback, already prioritized. Start one, make the change, then check it off.</p></div>{total > 0 ? <div className="flex items-center gap-2 rounded-full bg-secondary px-3 py-1.5 text-xs font-semibold text-secondary-foreground"><CheckCheck className="size-4" aria-hidden="true" />{complete.length} of {total} done</div> : null}</div>
    <GrowthState {...resource} updatedAt={null} />
    {total > 0 ? <div className="space-y-4"><div role="progressbar" aria-label="Action plan completion" aria-valuemin={0} aria-valuemax={total} aria-valuenow={complete.length} className="h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${complete.length / total * 100}%` }} /></div><div className="flex gap-2" role="group" aria-label="Filter action plan">{[{ id: 'active', label: `Next steps · ${active.length}` }, { id: 'done', label: `Completed · ${complete.length}` }].map(tab => <Button key={tab.id} type="button" size="sm" variant={filter === tab.id ? 'secondary' : 'ghost'} aria-pressed={filter === tab.id} onClick={() => setFilter(tab.id)}>{tab.label}</Button>)}</div></div> : null}
    {resource.loaded ? visible.length ? <ol className="space-y-3">{visible.map((item, index) => <li key={item.id} className={cn('rounded-[var(--radius-card)] border p-4 sm:p-5', index === 0 && filter === 'active' ? 'border-primary bg-secondary/30' : 'border-border bg-card')}>
      <div className="flex items-start gap-3"><Button type="button" size="icon-sm" variant={item.status === 'done' ? 'secondary' : 'ghost'} disabled={disabled} aria-label={item.status === 'done' ? `Reopen: ${item.title}` : `Mark done: ${item.title}`} onClick={() => void update(item, item.status === 'done' ? 'todo' : 'done')}>{item.status === 'done' ? <CircleCheck aria-hidden="true" /> : <Circle aria-hidden="true" />}</Button><div className="min-w-0 flex-1 space-y-2"><div className="flex flex-wrap items-center gap-2">{index === 0 && filter === 'active' ? <span className="text-xs font-bold text-success">NEXT UP</span> : null}<span className="text-xs text-muted-foreground">{item.category.split(' · ').at(-1) || item.origin}</span>{item.priority === 'High' ? <Badge variant="outline">High priority</Badge> : null}{item.status === 'in_progress' ? <Badge variant="secondary">In progress</Badge> : null}</div><h4 className={cn('break-words text-sm font-bold sm:text-base', item.status === 'done' && 'text-muted-foreground line-through')}>{item.title}</h4>{item.nextStep ? <p className="max-w-prose break-words text-sm leading-relaxed text-muted-foreground">{item.nextStep}</p> : null}
        <details className="pt-1 text-xs"><summary className="cursor-pointer font-semibold text-muted-foreground hover:text-foreground">Why this matters{item.reportIds.length > 1 ? ` · ${item.reportIds.length} judge reports` : ''}</summary><div className="mt-3 space-y-3 border-t border-border pt-3 leading-relaxed text-muted-foreground">{item.reason ? <p>{item.reason}</p> : null}{item.completion ? <p><span className="font-semibold text-foreground">Done when: </span>{item.completion}</p> : null}{item.references.length ? <div className="flex flex-wrap gap-2">{item.references.map(reference => /^https?:\/\//.test(reference) ? <a key={reference} href={reference} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="break-all underline">Source</a> : <span key={reference} className="rounded-md bg-muted px-2 py-1">{reference}</span>)}</div> : null}{materialUrl && /^https?:\/\//.test(materialUrl) && item.origin === 'evaluation' ? <a href={materialUrl} target="_blank" rel="noopener noreferrer" className="inline-block underline">Open submission evidence</a> : null}{item.notes ? <p className="whitespace-pre-wrap">{item.notes}</p> : null}{item.owner || item.dueDate ? <p>{item.owner}{item.dueDate ? ` · ${item.dueDate}` : ''}</p> : null}</div></details>
        <div className="flex flex-wrap gap-2 pt-2">{item.status === 'done' ? <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void update(item, 'todo')}><RotateCcw aria-hidden="true" />Reopen</Button> : <>{item.status === 'todo' ? <Button type="button" variant={index === 0 ? 'default' : 'outline'} size="sm" disabled={disabled} onClick={() => void update(item, 'in_progress')}>Start this<ArrowRight aria-hidden="true" /></Button> : null}<Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void update(item, 'done')}><Check aria-hidden="true" />Mark done</Button></>}</div>
      </div></div>
    </li>)}</ol> : <div className="flex flex-col items-center gap-2 rounded-[var(--radius-card)] bg-muted/40 px-5 py-10 text-center"><CircleCheck className="size-7 text-success" aria-hidden="true" /><p className="text-sm font-semibold">{filter === 'done' ? 'Your progress starts with one change' : complete.length ? 'You’ve worked through your action plan' : 'Your next steps will appear here'}</p><p className="max-w-md text-sm text-muted-foreground">{filter === 'done' ? 'Completed actions stay here so you can see what changed.' : reports.length ? 'No additional weak criteria were identified in the available default Pitch Deck feedback. Competitor and program tasks can also be added here.' : 'Complete an evaluation to turn the judges’ feedback into a prioritized checklist.'}</p></div> : null}
    {items.length > 5 ? <Button type="button" variant="ghost" size="sm" onClick={() => setExpanded(value => !value)}>{expanded ? 'Show fewer' : `See ${items.length - 5} more actions`}</Button> : null}
    {changed && resource.error ? <Button type="button" variant="outline" disabled={disabled} onClick={() => void resource.save({ items: merged })}>Save feedback again</Button> : null}
  </section>
}

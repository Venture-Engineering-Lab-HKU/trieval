'use client'

import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import type { EvaluationResultsReport } from '@/lib/evaluation/reports/contracts'
import { actionSchema, type GrowthAction } from '@/lib/workspace/submissions/growth/contracts'
import { evaluationActionCandidates, mergeEvaluationActions, newGrowthAction } from '@/lib/workspace/submissions/growth/actions'
import type { GrowthResource } from '@/lib/workspace/submissions/growth/use-growth-section'
import { SubmissionActionDialog } from './submission-action-dialog'
import { GrowthState } from './growth-state'

export const ACTION_STATUSES = { todo: 'To do', in_progress: 'In progress', done: 'Done', dismissed: 'Dismissed' } as const

export function SubmissionActionPlan({ reports, resource, materialUrl }: { reports: EvaluationResultsReport[]; resource: GrowthResource<'actions'>; materialUrl?: string | null }) {
  const heading = useId()
  const candidates = useMemo(() => evaluationActionCandidates(reports), [reports])
  const merged = useMemo(() => mergeEvaluationActions(resource.data.items, candidates), [resource.data.items, candidates])
  const seeded = useRef('')
  const [filter, setFilter] = useState('active')
  const [expanded, setExpanded] = useState(false)
  const [draft, setDraft] = useState<GrowthAction | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const changed = JSON.stringify(merged) !== JSON.stringify(resource.data.items)
  const omitted = candidates.filter(candidate => !merged.some(item => item.id === candidate.id)).length
  useEffect(() => {
    const signature = `${resource.revision}:${JSON.stringify(candidates)}`
    if (!resource.ready || resource.saving || resource.error || !changed || seeded.current === signature) return
    seeded.current = signature
    void resource.save({ items: merged })
  }, [resource, candidates, merged, changed])
  const items = merged.filter(item => filter === 'all' || (filter === 'active' ? !['done', 'dismissed'].includes(item.status) : item.status === filter))
  const visible = expanded ? items : items.slice(0, 5)
  const open = (item?: GrowthAction) => { setDraft(item || newGrowthAction({ id: crypto.randomUUID(), title: '', origin: 'manual', sourceId: '' })); setFormError(null) }
  const save = async (event: FormEvent) => {
    event.preventDefault()
    const parsed = actionSchema.safeParse(draft)
    if (!parsed.success) { setFormError(parsed.error.issues[0]?.message || 'Check this action.'); return }
    const next = merged.some(item => item.id === parsed.data.id) ? merged.map(item => item.id === parsed.data.id ? parsed.data : item) : [...merged, parsed.data]
    if (await resource.save({ items: next })) { setDraft(null); setFormError(null) }
  }
  return <section aria-labelledby={heading} className="mt-5 min-w-0 space-y-4 rounded-[var(--radius-panel)] border border-border bg-card p-5">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 id={heading} className="text-2xl font-bold">Action plan</h2><p className="mt-1 text-sm text-muted-foreground">What to change before your next version. Missing evidence means it was not shown in this submission.</p></div><Button type="button" disabled={!resource.ready || resource.saving || merged.length >= 100} onClick={() => open()}>Add action</Button></div>
    <GrowthState {...resource} />
    {resource.loaded ? <>
      <div className="flex flex-wrap items-end justify-between gap-3"><p className="text-sm text-muted-foreground">{merged.filter(item => item.status === 'done').length} of {merged.filter(item => item.status !== 'dismissed').length} completed</p><Field label="Show actions">{control => <NativeSelect {...control} value={filter} onChange={event => setFilter(event.target.value)}><option value="active">Active</option><option value="all">All actions</option>{Object.entries(ACTION_STATUSES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</NativeSelect>}</Field></div>
      {!items.length ? <p className="text-sm text-muted-foreground">{merged.length ? 'No actions match this filter.' : 'Grounded feedback will appear here after a default Pitch Deck evaluation. You can also add an action.'}</p> : <ol className="divide-y divide-border">{visible.map((item, index) => <li key={item.id} className="grid min-w-0 gap-3 py-4 sm:grid-cols-[2rem_minmax(0,1fr)_auto]">
        <span className="text-xl font-bold">{index + 1}</span><div className="min-w-0 space-y-2"><div className="flex flex-wrap gap-2"><Badge variant="outline">{item.priority} priority</Badge><Badge variant="outline">{ACTION_STATUSES[item.status]}</Badge><span className="text-xs text-muted-foreground">{item.category || item.origin}</span></div><p className="break-words text-sm font-bold">{item.title}</p>{item.reason ? <p className="break-words text-sm text-muted-foreground"><strong>Why: </strong>{item.reason}</p> : null}{item.nextStep ? <p className="break-words text-sm text-muted-foreground"><strong>Try next: </strong>{item.nextStep}</p> : null}{item.owner || item.dueDate ? <p className="text-xs text-muted-foreground">{item.owner ? `Owner: ${item.owner}` : 'No owner'}{item.dueDate ? ` · Due ${item.dueDate}` : ''}</p> : null}
          <details className="text-sm"><summary className="cursor-pointer font-semibold">Evidence and completion criteria</summary><div className="mt-2 space-y-2 text-muted-foreground"><p>{item.completion || 'Record the result and supporting evidence in your notes.'}</p>{item.references.map(reference => <p key={reference} className="break-words">{/^https?:\/\//.test(reference) ? <a href={reference} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="break-all underline">{reference}</a> : reference}</p>)}{materialUrl && /^https?:\/\//.test(materialUrl) && item.origin === 'evaluation' ? <a href={materialUrl} target="_blank" rel="noopener noreferrer" className="inline-block underline">Open submission evidence</a> : null}{item.reportIds.length ? <p>From {item.reportIds.length} saved judge report{item.reportIds.length === 1 ? '' : 's'} · {item.criterionId}</p> : null}{item.notes ? <p className="whitespace-pre-wrap break-words">{item.notes}</p> : null}</div></details>
        </div><Button type="button" variant="outline" size="sm" disabled={!resource.ready || resource.saving} onClick={() => open(item)}>Update action</Button></li>)}</ol>}
      {items.length > 5 ? <Button type="button" variant="outline" onClick={() => setExpanded(value => !value)}>{expanded ? 'Show top five' : `Show all ${items.length} actions`}</Button> : null}
      {omitted ? <p role="status" className="text-sm text-muted-foreground">The plan has reached its 100-action limit. {omitted} additional recommendations remain available in the original judge reports.</p> : null}
      {changed && !resource.saving ? <Button type="button" variant="outline" disabled={!resource.ready} onClick={() => void resource.save({ items: merged })}>Save current feedback</Button> : null}
    </> : null}
    {draft ? <SubmissionActionDialog label="Action details" eyebrow="Action plan" title={draft.origin === 'manual' ? 'Your action' : 'Update action'} description="Changes are saved with this submission version." onClose={() => setDraft(null)}><form className="space-y-4" onSubmit={save} noValidate>
      <Field label="Action" required>{control => <Input {...control} value={draft.title} maxLength={1000} onChange={e => setDraft({ ...draft, title: e.target.value })} />}</Field>
      <div className="grid gap-4 sm:grid-cols-2"><Field label="Status">{control => <NativeSelect {...control} value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value as GrowthAction['status'] })}>{Object.entries(ACTION_STATUSES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</NativeSelect>}</Field><Field label="Priority">{control => <NativeSelect {...control} value={draft.priority} onChange={e => setDraft({ ...draft, priority: e.target.value as GrowthAction['priority'] })}>{['High', 'Medium', 'Low'].map(value => <option key={value}>{value}</option>)}</NativeSelect>}</Field><Field label="Owner" hint="Name or role responsible for this action.">{control => <Input {...control} value={draft.owner} maxLength={120} onChange={e => setDraft({ ...draft, owner: e.target.value })} />}</Field><Field label="Target date">{control => <Input {...control} type="date" value={draft.dueDate} onChange={e => setDraft({ ...draft, dueDate: e.target.value })} />}</Field></div>
      <Field label="Next step">{control => <Textarea {...control} value={draft.nextStep} maxLength={1600} onChange={e => setDraft({ ...draft, nextStep: e.target.value })} />}</Field><Field label="What does done look like?">{control => <Textarea {...control} value={draft.completion} maxLength={1000} onChange={e => setDraft({ ...draft, completion: e.target.value })} />}</Field><Field label="Notes and evidence links">{control => <Textarea {...control} value={draft.notes} maxLength={2500} onChange={e => setDraft({ ...draft, notes: e.target.value })} />}</Field>
      {formError || resource.error ? <p role="alert" className="text-sm text-destructive">{formError || resource.error}</p> : null}
      {resource.error ? <Button type="button" variant="outline" disabled={resource.saving} onClick={resource.reload}>Reload saved work; keep this draft</Button> : null}
      <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setDraft(null)}>Cancel</Button><Button type="submit" disabled={!resource.ready || resource.saving}>{resource.saving ? 'Saving…' : 'Save action'}</Button></div>
    </form></SubmissionActionDialog> : null}
  </section>
}

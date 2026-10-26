'use client'

import { useEffect, useId, useState, type FormEvent } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { NativeSelect } from '@/components/ui/native-select'
import { useStartupOpportunities } from '@/lib/workspace/submissions/client/use-startup-opportunities'
import { OPPORTUNITY_ATTENDANCE, OPPORTUNITY_SECTORS, OPPORTUNITY_STAGES } from '@/lib/workspace/submissions/startup-opportunities'
import { currentOpportunitySuggestions, snapshotOpportunity, savedOpportunityState } from '@/lib/workspace/submissions/growth/opportunities'
import { newGrowthAction } from '@/lib/workspace/submissions/growth/actions'
import type { GrowthAction, SavedOpportunity } from '@/lib/workspace/submissions/growth/contracts'
import type { GrowthResource } from '@/lib/workspace/submissions/growth/use-growth-section'
import { GrowthState } from './growth-state'
import { SubmissionActionDialog } from './submission-action-dialog'

const APPLICATION_STATUSES = { saved: 'Saved', preparing: 'Preparing', applied: 'Applied', accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn' } as const

export function StartupOpportunities({ resource, addAction }: {
  resource: GrowthResource<'opportunities'>; addAction: (action: GrowthAction) => Promise<boolean>
}) {
  const headingId = useId()
  const { profile, setProfile, hasProfile, now } = useStartupOpportunities()
  const [dirty, setDirty] = useState(false)
  const [kind, setKind] = useState('all')
  const [expanded, setExpanded] = useState(false)
  const [editing, setEditing] = useState<SavedOpportunity | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  useEffect(() => { if (resource.loaded && !dirty) setProfile(resource.data.profile) }, [resource.loaded, resource.data.profile, dirty, setProfile])
  const suggestions = now ? currentOpportunitySuggestions(profile, now).filter(item => kind === 'all' || item.kind === kind) : []
  const filters = [
    { field: 'sector', label: 'Sector', options: OPPORTUNITY_SECTORS },
    { field: 'stage', label: 'Stage', options: OPPORTUNITY_STAGES },
    { field: 'attendance', label: 'Where can you participate?', options: OPPORTUNITY_ATTENDANCE },
  ] as const
  const savePreferences = async () => { if (await resource.save({ ...resource.data, profile })) setDirty(false) }
  const saveOpportunity = async (opportunity: typeof suggestions[number]) => {
    if (resource.data.shortlist.some(item => item.opportunity.id === opportunity.id)) return
    const shortlist = [...resource.data.shortlist, { opportunity: snapshotOpportunity(opportunity), status: 'saved' as const, notes: '' }]
    if (await resource.save({ profile, shortlist })) { setDirty(false); setMessage('Opportunity saved to this submission.') }
  }
  const updateApplication = async (event: FormEvent) => {
    event.preventDefault()
    if (!editing) return
    const shortlist = resource.data.shortlist.some(item => item.opportunity.id === editing.opportunity.id)
      ? resource.data.shortlist.map(item => item.opportunity.id === editing.opportunity.id ? editing : item)
      : [...resource.data.shortlist, editing]
    if (await resource.save({ ...resource.data, shortlist })) setEditing(null)
  }
  const prepare = async (item: SavedOpportunity) => {
    const opportunity = item.opportunity
    if (await addAction(newGrowthAction({ id: `opportunity:${opportunity.id}`, title: `Prepare application: ${opportunity.name}`,
      origin: 'opportunity', sourceId: opportunity.id, category: opportunity.kind,
      reason: `Application deadline: ${opportunity.deadlineLabel}. ${opportunity.reason}`,
      nextStep: 'Confirm eligibility, participation and funding terms on the organizer page. Prepare the required deck and application answers.',
      completion: 'The application is ready and submitted, or a decision not to apply is recorded.', references: [opportunity.sourceUrl],
      dueDate: opportunity.deadlineEarliest.slice(0, 10) }))) setMessage('Preparation task added to your action plan.')
  }
  const disabled = !resource.ready || resource.saving
  return <section aria-labelledby={headingId} className="mt-5 min-w-0 space-y-4 rounded-[var(--radius-panel)] border border-border bg-card p-5">
    <div><h2 id={headingId} className="text-2xl font-bold">Competitions and accelerators</h2><p className="mt-1 text-sm text-muted-foreground">Match checked programs, save your shortlist, and track applications. Application deadlines are in the next two calendar months; program dates may be later.</p></div>
    <GrowthState {...resource} />
    {resource.loaded ? <>
      <div className="grid gap-4 sm:grid-cols-3">
        {filters.map(({ field, label, options }) => <Field key={field} label={label}>{control => <NativeSelect {...control} value={profile[field]} onChange={event => { const value = event.currentTarget.value; setDirty(true); setProfile(current => ({ ...current, [field]: value })) }}><option value="">Choose…</option>{options.map(({ value, label: optionLabel }) => <option key={value} value={value}>{optionLabel}</option>)}</NativeSelect>}</Field>)}
      </div>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={profile.impact} onChange={event => { const impact = event.currentTarget.checked; setDirty(true); setProfile(current => ({ ...current, impact })) }} className="mt-1" />My solution has a social or environmental benefit.</label>
      <div className="flex flex-wrap items-end gap-3"><Button type="button" variant="outline" disabled={disabled || !dirty} onClick={() => void savePreferences()}>Save matching preferences</Button><Field label="Program type">{control => <NativeSelect {...control} value={kind} onChange={event => setKind(event.target.value)}><option value="all">All programs</option><option value="Competition">Competitions</option><option value="Accelerator">Accelerators</option></NativeSelect>}</Field></div>
      {dirty ? <p className="text-xs text-muted-foreground">Matching uses your current answers. Save them to use on another device.</p> : null}
      {!hasProfile ? <p role="status" className="text-sm text-muted-foreground">Choose all three options to see relevant suggestions.</p> : !now ? <p role="status" className="text-sm text-muted-foreground">Checking deadline window…</p> : !suggestions.length ? <p role="status" className="text-sm text-muted-foreground">No matching, recently checked deadlines in this small catalog. This is not a global search; older saved applications remain below.</p> : <ul className="divide-y divide-border">
        {(expanded ? suggestions : suggestions.slice(0, 3)).map(opportunity => <li key={opportunity.id} className="min-w-0 space-y-2 py-4">
          <div className="flex flex-wrap items-center gap-2"><h3 className="text-base font-bold">{opportunity.name}</h3><Badge variant="outline">{opportunity.kind}</Badge></div>
          <p className="text-sm font-semibold">Apply by {opportunity.deadline.label}</p><p className="text-sm">{opportunity.summary}</p>
          <p className="text-sm text-muted-foreground"><strong>Why it may fit: </strong>{opportunity.reason}</p><p className="text-sm text-muted-foreground">{opportunity.requirements}</p>
          <p className="text-xs text-muted-foreground">{opportunity.schedule} · Source checked {opportunity.verifiedAt.slice(0, 10)}</p>
          <p className="text-xs text-muted-foreground">{opportunity.terms || 'Confirm funding, equity, fees and travel terms with the organizer.'}</p>
          <div className="flex flex-wrap items-center gap-3"><Button type="button" variant="outline" size="sm" disabled={disabled || resource.data.shortlist.length >= 30 || resource.data.shortlist.some(item => item.opportunity.id === opportunity.id)} onClick={() => void saveOpportunity(opportunity)}>{resource.data.shortlist.some(item => item.opportunity.id === opportunity.id) ? 'Saved' : 'Save opportunity'}</Button><a className="text-sm underline" href={opportunity.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Details and application</a>{opportunity.eligibilityUrl ? <a className="text-sm underline" href={opportunity.eligibilityUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Eligibility and terms</a> : null}</div>
        </li>)}
      </ul>}
      {suggestions.length > 3 ? <Button type="button" variant="outline" onClick={() => setExpanded(value => !value)}>{expanded ? 'Show top three' : `Show all ${suggestions.length} matches`}</Button> : null}
      <p className="text-xs text-muted-foreground">Suggestions require an organizer source check within fourteen days. Matching covers sector, stage and participation; confirm full eligibility, attendance and costs before applying.</p>
      <div className="space-y-3 border-t border-border pt-4"><h3 className="text-base font-bold">Saved applications</h3>
        {!resource.data.shortlist.length ? <p className="text-sm text-muted-foreground">Save a program to keep its details and track your application.</p> : <ul className="divide-y divide-border">{resource.data.shortlist.map(item => <li key={item.opportunity.id} className="space-y-2 py-3">
          <div className="flex flex-wrap gap-2"><p className="text-sm font-bold">{item.opportunity.name}</p><Badge variant="outline">{APPLICATION_STATUSES[item.status]}</Badge></div>
          <p className="text-xs text-muted-foreground">{item.opportunity.deadlineLabel}{now ? ` · ${savedOpportunityState(item, now.getTime())}` : ''}</p>
          {item.notes ? <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{item.notes}</p> : null}
          <div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => setEditing(item)}>Update application</Button><Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => void prepare(item)}>Add preparation task</Button><a className="self-center text-sm underline" href={item.opportunity.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">Check organizer page</a></div>
        </li>)}</ul>}
      </div>
      {message ? <p role="status" className="text-sm text-success">{message}</p> : null}
    </> : null}
    {editing ? <SubmissionActionDialog label="Application details" eyebrow="Saved application" title={editing.opportunity.name} description={editing.opportunity.deadlineLabel} onClose={() => setEditing(null)}>
      <form onSubmit={updateApplication} className="space-y-4"><p className="text-sm text-muted-foreground">{editing.opportunity.requirements}</p><p className="text-sm text-muted-foreground">{editing.opportunity.terms}</p>
        <Field label="Application status">{control => <NativeSelect {...control} value={editing.status} onChange={event => setEditing({ ...editing, status: event.target.value as SavedOpportunity['status'] })}>{Object.entries(APPLICATION_STATUSES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</NativeSelect>}</Field>
        <Field label="Application notes">{control => <Textarea {...control} maxLength={2500} value={editing.notes} onChange={event => setEditing({ ...editing, notes: event.target.value })} />}</Field>
        {resource.error ? <p role="alert" className="text-sm text-destructive">{resource.error}</p> : null}
        {resource.error ? <Button type="button" variant="outline" disabled={resource.saving} onClick={resource.reload}>Reload saved work; keep this draft</Button> : null}
        <div className="flex flex-wrap justify-end gap-2"><Button type="button" variant="ghost" disabled={disabled} onClick={async () => { if (await resource.save({ ...resource.data, shortlist: resource.data.shortlist.filter(item => item.opportunity.id !== editing.opportunity.id) })) setEditing(null) }}>Remove from shortlist</Button><Button type="button" variant="outline" onClick={() => setEditing(null)}>Cancel</Button><Button type="submit" disabled={disabled}>Save application</Button></div>
      </form>
    </SubmissionActionDialog> : null}
  </section>
}

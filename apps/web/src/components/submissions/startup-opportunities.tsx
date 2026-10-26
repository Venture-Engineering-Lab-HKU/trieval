'use client'

import { useState } from 'react'
import { ArrowRight, ArrowUpRight, Bookmark, BookmarkCheck, CalendarDays, Check, Trophy, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useStartupOpportunities } from '@/lib/workspace/submissions/client/use-startup-opportunities'
import { opportunityNeedsRecheck, savedOpportunityState } from '@/lib/workspace/submissions/growth/opportunities'
import { newGrowthAction } from '@/lib/workspace/submissions/growth/actions'
import type { GrowthAction, OpportunitySnapshot, SavedOpportunity } from '@/lib/workspace/submissions/growth/contracts'
import type { GrowthResource } from '@/lib/workspace/submissions/growth/use-growth-section'
import type { CompetitorResearch } from '@/lib/workspace/submissions/growth/use-competitor-research'
import { GrowthState } from './growth-state'
import { DiscoveryState } from './growth-discovery-state'

const APPLICATION_STATUSES = { saved: 'Saved', preparing: 'Preparing', applied: 'Applied', accepted: 'Accepted', declined: 'Declined', withdrawn: 'Withdrawn' } as const

export function StartupOpportunities({ resource, research, addAction }: {
  resource: GrowthResource<'opportunities'>; research: CompetitorResearch; addAction: (action: GrowthAction) => Promise<boolean>
}) {
  const { now } = useStartupOpportunities()
  const [kind, setKind] = useState('all')
  const [message, setMessage] = useState<string | null>(null)
  const latest = research.searches.find(row => row.status === 'completed' && row.result)
  const matches = latest?.result?.opportunities.filter(({ opportunity }) => now && !opportunityNeedsRecheck(opportunity.verifiedAt, now.getTime()) && Date.parse(opportunity.deadlineEarliest) > now.getTime()) || []
  const suggestions = matches.filter(({ opportunity }) => kind === 'all' || opportunity.kind === kind)
  const disabled = !resource.ready || resource.saving
  const saved = (id: string) => resource.data.shortlist.some(item => item.opportunity.id === id)
  const toggle = async (opportunity: OpportunitySnapshot) => {
    const shortlist = saved(opportunity.id) ? resource.data.shortlist.filter(item => item.opportunity.id !== opportunity.id)
      : [...resource.data.shortlist, { opportunity, status: 'saved' as const, notes: '' }]
    if (shortlist.length > 30) { setMessage('Your shortlist has 30 programs. Remove one before saving another.'); return }
    if (await resource.save({ ...resource.data, shortlist })) setMessage(saved(opportunity.id) ? 'Removed from saved applications.' : 'Saved to your applications.')
  }
  const setStatus = async (item: SavedOpportunity, status: SavedOpportunity['status']) => {
    if (await resource.save({ ...resource.data, shortlist: resource.data.shortlist.map(row => row.opportunity.id === item.opportunity.id ? { ...row, status } : row) })) setMessage(`Application marked ${APPLICATION_STATUSES[status].toLowerCase()}.`)
  }
  const prepare = async (opportunity: OpportunitySnapshot) => {
    if (await addAction(newGrowthAction({ id: `opportunity:${opportunity.id}`.slice(0, 180), title: `Prepare your ${opportunity.name} application`.slice(0, 1000),
      origin: 'opportunity', sourceId: opportunity.id, category: opportunity.kind,
      reason: `${opportunity.reason} Application deadline: ${opportunity.deadlineLabel}`.slice(0, 2000),
      nextStep: `Check eligibility and participation requirements, then prepare the deck and answers requested by the organizer. ${opportunity.requirements}`.slice(0, 1600),
      completion: 'Submit the application and retain the confirmation, or record your decision not to apply.', references: [opportunity.sourceUrl],
      dueDate: opportunity.deadlineEarliest.slice(0, 10) }))) setMessage('Application preparation added to your action plan.')
  }
  return <section className="space-y-5" aria-label="Competitions and accelerators">
    <div><h3 className="text-lg font-bold">Find your next opening</h3><p className="mt-1 max-w-prose text-sm text-muted-foreground">Competitions and accelerators discovered for your business, with sourced application deadlines in the next two months.</p></div>
    <GrowthState {...resource} updatedAt={null} />
    <DiscoveryState research={research} />
    {matches.length ? <div className="flex flex-wrap gap-2" role="group" aria-label="Filter programs">{[{ id: 'all', label: 'All programs' }, { id: 'Accelerator', label: 'Accelerators' }, { id: 'Competition', label: 'Competitions' }].map(filter => <Button key={filter.id} type="button" variant={kind === filter.id ? 'secondary' : 'ghost'} size="sm" aria-pressed={kind === filter.id} onClick={() => setKind(filter.id)}>{filter.label}</Button>)}</div> : null}
    {suggestions.length ? <div className="grid items-start gap-4 lg:grid-cols-2">{suggestions.map(({ opportunity, quote, deadlineQuote }) => <article key={opportunity.id} className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-border bg-card">
      <div className="space-y-4 p-5 sm:p-6"><div className="flex items-center justify-between gap-3"><Badge variant="outline">{opportunity.kind}</Badge><Button type="button" variant="ghost" size="icon-sm" disabled={disabled} onClick={() => void toggle(opportunity)} aria-label={`${saved(opportunity.id) ? 'Unsave' : 'Save'} ${opportunity.name}`} aria-pressed={saved(opportunity.id)}>{saved(opportunity.id) ? <BookmarkCheck aria-hidden="true" /> : <Bookmark aria-hidden="true" />}</Button></div><h4 className="break-words text-base font-bold">{opportunity.name}</h4><p className="text-sm leading-relaxed text-muted-foreground">{opportunity.reason}</p>
        <div className="flex items-start gap-2 rounded-[var(--radius-control)] bg-secondary/50 p-3"><CalendarDays className="mt-0.5 size-4 shrink-0" aria-hidden="true" /><div><p className="text-xs font-semibold">Application deadline</p><p className="mt-1 text-xs text-muted-foreground">{opportunity.deadlineLabel}</p></div></div>
        <details className="text-xs"><summary className="cursor-pointer font-semibold text-muted-foreground hover:text-foreground">Requirements and source evidence</summary><div className="mt-3 space-y-3 border-t border-border pt-3 leading-relaxed text-muted-foreground"><p>{opportunity.requirements}</p><p>{opportunity.terms}</p><blockquote className="border-l-2 border-border pl-3">“{quote}”</blockquote><blockquote className="border-l-2 border-border pl-3">“{deadlineQuote}”</blockquote><a href={opportunity.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="inline-block underline">Organizer source · checked {opportunity.verifiedAt.slice(0, 10)}</a></div></details>
      </div><div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3"><Button asChild size="sm"><a href={opportunity.eligibilityUrl || opportunity.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">View application<ArrowUpRight aria-hidden="true" /></a></Button><Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void prepare(opportunity)}>Prepare<ArrowRight aria-hidden="true" /></Button></div>
    </article>)}</div> : latest && !research.running ? <div className="flex flex-col items-center gap-2 rounded-[var(--radius-card)] bg-muted/40 px-5 py-10 text-center"><Trophy className="size-7 text-muted-foreground" aria-hidden="true" /><p className="text-sm font-semibold">{matches.length ? 'No programs of this type in this search' : 'No current deadlines passed the source checks'}</p><p className="max-w-md text-sm text-muted-foreground">Refresh discovery to check again. We only show programs with a published application date; saved applications remain below.</p></div> : null}
    {resource.data.shortlist.length ? <div className="space-y-3 border-t border-border pt-5"><h4 className="text-sm font-bold">Saved applications <span className="font-normal text-muted-foreground">· {resource.data.shortlist.length}</span></h4><ul className="divide-y divide-border">{resource.data.shortlist.map(item => <li key={item.opportunity.id} className="flex flex-wrap items-start justify-between gap-4 py-4"><div className="min-w-0 flex-1 space-y-1.5"><a className="text-sm font-semibold hover:underline" href={item.opportunity.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{item.opportunity.name}</a><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{APPLICATION_STATUSES[item.status]}</Badge><span className="text-xs text-muted-foreground">{item.opportunity.deadlineLabel}</span></div>{now ? <p className="text-xs text-muted-foreground">{savedOpportunityState(item, now.getTime())}</p> : null}{item.notes ? <p className="whitespace-pre-wrap text-xs text-muted-foreground">{item.notes}</p> : null}</div><div className="flex flex-wrap gap-2">{item.status === 'saved' ? <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => void setStatus(item, 'preparing')}>Preparing</Button> : null}{['saved', 'preparing'].includes(item.status) ? <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => void setStatus(item, 'applied')}><Check aria-hidden="true" />Mark applied</Button> : <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void setStatus(item, 'saved')}>Reset to saved</Button>}<Button type="button" variant="ghost" size="icon-sm" disabled={disabled} aria-label={`Remove ${item.opportunity.name} from saved applications`} onClick={() => void toggle(item.opportunity)}><X aria-hidden="true" /></Button></div></li>)}</ul></div> : null}
    {matches.length ? <p className="text-xs leading-relaxed text-muted-foreground">AI relevance is based on your deck. Confirm full eligibility, attendance, fees and closing times with the organizer. Sources are rechecked when you refresh discovery.</p> : null}
    {message ? <p role="status" className="text-sm text-success">{message}</p> : null}
  </section>
}

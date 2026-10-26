'use client'

import { ArrowUpRight, ArrowRight, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { GrowthCompetitor } from '@/lib/workspace/submissions/growth/contracts'
import { companyDomain } from '@/lib/workspace/submissions/growth/competitor-research'
import { CompetitorSources } from './growth-discovery-state'

export function CompetitorResearchPanel({ entries, dismissed, disabled, promote, dismiss }: {
  entries: GrowthCompetitor[]; dismissed: string[]; disabled: boolean; promote: (entry: GrowthCompetitor) => Promise<void>; dismiss: (entry: GrowthCompetitor) => Promise<void>
}) {
  return <div className="grid items-start gap-4 lg:grid-cols-2">{entries.map(entry => <article key={entry.id} className="min-w-0 overflow-hidden rounded-[var(--radius-card)] border border-border bg-card">
    <div className="space-y-4 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3"><div className="flex min-w-0 items-center gap-3"><div aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-secondary text-lg font-bold text-secondary-foreground">{entry.companyName[0]?.toUpperCase()}</div><div className="min-w-0"><a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="inline-flex max-w-full items-center gap-1.5 font-bold hover:underline"><span className="truncate">{entry.companyName}</span><ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /></a><p className="truncate text-xs text-muted-foreground">{companyDomain(entry.sourceUrl)}</p></div></div><Badge variant="outline">{entry.kind}</Badge></div>
      <p className="text-sm leading-relaxed text-muted-foreground">{entry.companySummary}</p>
      <div className="space-y-3 rounded-[var(--radius-control)] bg-muted/60 p-4"><div><p className="text-xs font-semibold">Where you overlap</p><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{entry.similarity}</p></div><div><p className="text-xs font-semibold">A difference to validate</p><p className="mt-1 text-sm leading-relaxed">{entry.difference}</p></div></div>
      {!/^Unknown\b/i.test(entry.pricing) && entry.pricing ? <p className="text-xs text-muted-foreground"><span className="font-semibold text-foreground">Published pricing: </span>{entry.pricing}</p> : null}
      <CompetitorSources entry={entry} />
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3"><Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void promote(entry)}>Test this difference<ArrowRight aria-hidden="true" /></Button><Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void dismiss(entry)} aria-label={`${dismissed.includes(entry.id) ? 'Restore' : 'Hide'} ${entry.companyName}`}><X aria-hidden="true" />{dismissed.includes(entry.id) ? 'Restore' : 'Not relevant'}</Button></div>
  </article>)}</div>
}

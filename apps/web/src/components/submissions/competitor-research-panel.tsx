'use client'

import { Button } from '@/components/ui/button'
import type { GrowthCompetitor } from '@/lib/workspace/submissions/growth/contracts'
import { companyDomain } from '@/lib/workspace/submissions/growth/competitor-research'
import { CompetitorSources } from './growth-discovery-state'

export function CompetitorResearchPanel({ entries, dismissed, disabled, promote, dismiss }: {
  entries: GrowthCompetitor[]; dismissed: string[]; disabled: boolean; promote: (entry: GrowthCompetitor) => Promise<void>; dismiss: (entry: GrowthCompetitor) => Promise<void>
}) {
  return <div className="divide-y divide-border overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card">
    {entries.map(entry => <article key={entry.id} className="min-w-0 space-y-4 px-5 py-5 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0"><a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="break-words text-[17px] font-extrabold hover:underline">{entry.companyName}</a><p className="mt-1 text-xs text-muted-foreground">{companyDomain(entry.sourceUrl)} · {entry.kind} competitor</p></div>
        <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void dismiss(entry)} aria-label={`${dismissed.includes(entry.id) ? 'Restore' : 'Hide'} ${entry.companyName}`}>{dismissed.includes(entry.id) ? 'Restore' : 'Not relevant'}</Button>
      </div>
      <p className="text-sm leading-6 text-muted-foreground">{entry.companySummary}</p>
      <div className="grid gap-4 sm:grid-cols-2"><div><p className="text-xs font-semibold">Where you overlap</p><p className="mt-1 text-sm leading-6 text-muted-foreground">{entry.similarity}</p></div><div><p className="text-xs font-semibold">Difference to validate</p><p className="mt-1 text-sm leading-6 text-muted-foreground">{entry.difference}</p></div></div>
      {!/^Unknown\b/i.test(entry.pricing) && entry.pricing ? <p className="text-xs text-muted-foreground"><span className="font-semibold text-foreground">Published pricing: </span>{entry.pricing}</p> : null}
      <div className="flex flex-wrap items-start justify-between gap-3"><CompetitorSources entry={entry} /><Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => void promote(entry)}>Add validation task</Button></div>
    </article>)}
  </div>
}

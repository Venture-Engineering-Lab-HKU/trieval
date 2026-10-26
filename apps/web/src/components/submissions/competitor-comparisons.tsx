'use client'

import { useEffect, useState } from 'react'
import { Download, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { readCompetitorComparisons, competitorStorageKey } from '@/lib/workspace/submissions/competitor-comparison'
import { mergeLocalComparisons, growthCompetitorsCsv } from '@/lib/workspace/submissions/growth/competitors'
import { newGrowthAction } from '@/lib/workspace/submissions/growth/actions'
import { companyDomain } from '@/lib/workspace/submissions/growth/competitor-research'
import type { GrowthAction, GrowthCompetitor } from '@/lib/workspace/submissions/growth/contracts'
import type { GrowthResource } from '@/lib/workspace/submissions/growth/use-growth-section'
import type { CompetitorResearch } from '@/lib/workspace/submissions/growth/use-competitor-research'
import { GrowthState } from './growth-state'
import { DiscoveryState } from './growth-discovery-state'
import { CompetitorResearchPanel } from './competitor-research-panel'

export function CompetitorComparisons({ actorId, versionId, resource, research, addAction }: {
  actorId: string; versionId: string; resource: GrowthResource<'competitors'>; research: CompetitorResearch; addAction: (action: GrowthAction) => Promise<boolean>
}) {
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [importAvailable, setImportAvailable] = useState(false)
  const [showHidden, setShowHidden] = useState(false)
  useEffect(() => {
    try { setImportAvailable(readCompetitorComparisons(window.localStorage.getItem(competitorStorageKey(actorId, versionId))).length > 0) } catch { /* Old browser notes remain untouched. */ }
  }, [actorId, versionId])
  const latest = research.searches.find(row => row.status === 'completed' && row.result)
  const entries = [...latest?.result?.candidates || []]
  for (const saved of resource.data.entries) if (!entries.some(entry => companyDomain(entry.sourceUrl) === companyDomain(saved.sourceUrl))) entries.push(saved)
  const visible = entries.filter(entry => showHidden || !resource.data.dismissed.includes(entry.id))
  const promote = async (entry: GrowthCompetitor) => {
    if (await addAction(newGrowthAction({ id: `competitor:${entry.id}`.slice(0, 180), title: `Validate your difference from ${entry.companyName}`,
      origin: 'competitor', sourceId: entry.id, reason: entry.similarity, nextStep: entry.nextTest || 'Ask target customers to compare both alternatives and record what would make them switch.',
      completion: 'Record customer feedback supporting or challenging this difference.', references: [entry.sourceUrl], category: 'Competitive positioning' }))) setMessage('Added to your action plan.')
  }
  const dismiss = async (entry: GrowthCompetitor) => {
    const dismissed = resource.data.dismissed.includes(entry.id) ? resource.data.dismissed.filter(id => id !== entry.id) : [...resource.data.dismissed, entry.id]
    if (dismissed.length > 100) { setError('Your hidden list is full. Restore some companies before hiding more.'); return }
    if (await resource.save({ ...resource.data, dismissed })) setMessage(resource.data.dismissed.includes(entry.id) ? 'Company restored.' : 'Company hidden. You can show hidden companies below.')
  }
  const importLocal = async () => {
    try {
      const entries = mergeLocalComparisons(resource.data.entries, readCompetitorComparisons(window.localStorage.getItem(competitorStorageKey(actorId, versionId))))
      if (await resource.save({ ...resource.data, entries })) { setImportAvailable(false); setMessage('Previous browser notes recovered. The original copy was retained.') }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Previous notes could not be loaded.') }
  }
  const exportCsv = () => {
    let url: string | null = null
    try {
      url = URL.createObjectURL(new Blob([growthCompetitorsCsv(visible)], { type: 'text/csv;charset=utf-8;' }))
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `competitors-${versionId}.csv`; anchor.click()
    } catch { setError('The download could not be created. Try again.') }
    finally { if (url) URL.revokeObjectURL(url) }
  }
  return <section className="space-y-5" aria-label="Competitor discovery">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-bold">Who else solves this problem?</h3><p className="mt-1 max-w-prose text-sm text-muted-foreground">Found from your deck. Compare the overlap, explore a possible edge, and inspect the evidence.</p></div>{visible.length ? <Button type="button" variant="ghost" size="sm" onClick={exportCsv}><Download aria-hidden="true" />Export</Button> : null}</div>
    <GrowthState {...resource} updatedAt={null} />
    <DiscoveryState research={research} />
    {latest?.result?.brief ? <p className="rounded-[var(--radius-control)] bg-muted/50 px-4 py-3 text-xs leading-relaxed text-muted-foreground"><span className="font-semibold text-foreground">Researching your business: </span>{latest.result.brief.description}</p> : null}
    {visible.length ? <CompetitorResearchPanel entries={visible} dismissed={resource.data.dismissed} disabled={!resource.ready || resource.saving} promote={promote} dismiss={dismiss} /> : latest && !research.running ? <div className="flex flex-col items-center gap-2 py-10 text-center"><Search className="size-6 text-muted-foreground" aria-hidden="true" /><p className="text-sm font-semibold">{entries.length ? 'All companies are hidden' : 'No competitors passed the source checks'}</p><p className="max-w-md text-sm text-muted-foreground">{entries.length ? 'Show hidden companies to restore them.' : 'We found too little company-site evidence to publish a comparison. Refresh discovery to try again.'}</p></div> : null}
    {entries.some(entry => resource.data.dismissed.includes(entry.id)) ? <Button type="button" variant="ghost" size="sm" onClick={() => setShowHidden(value => !value)}>{showHidden ? 'Hide dismissed companies' : 'Show hidden companies'}</Button> : null}
    {importAvailable ? <Button type="button" variant="ghost" size="sm" disabled={!resource.ready || resource.saving} onClick={() => void importLocal()}>Recover previous browser notes</Button> : null}
    {latest?.result ? <div className="space-y-2 text-xs text-muted-foreground"><p>Sources checked {latest.result.checkedAt.slice(0, 10)}. Summaries, relevance and possible differences are AI interpretations; inspect the source evidence.{research.now && research.now - Date.parse(latest.result.checkedAt) > 7 * 86400000 ? ' These results are over a week old; refresh before relying on them.' : ''}</p>{latest.result.warnings.length ? <details><summary className="cursor-pointer font-semibold">Research notes</summary><ul className="mt-2 space-y-1">{latest.result.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul></details> : null}</div> : null}
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}{message ? <p role="status" className="text-sm text-success">{message}</p> : null}
  </section>
}

'use client'

import { useEffect, useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { competitorStorageKey, readCompetitorComparisons, emptyCompetitorDraft } from '@/lib/workspace/submissions/competitor-comparison'
import type { GrowthCompetitor, GrowthAction } from '@/lib/workspace/submissions/growth/contracts'
import { mergeLocalComparisons, growthCompetitorsCsv } from '@/lib/workspace/submissions/growth/competitors'
import { newGrowthAction } from '@/lib/workspace/submissions/growth/actions'
import type { GrowthResource } from '@/lib/workspace/submissions/growth/use-growth-section'
import { CompetitorResearchPanel } from './competitor-research-panel'
import { CompetitorComparisonEditor } from './competitor-comparison-editor'
import { GrowthState } from './growth-state'

export function CompetitorComparisons({ actorId, versionId, resource, addAction }: {
  actorId: string; versionId: string; resource: GrowthResource<'competitors'>; addAction: (action: GrowthAction) => Promise<boolean>
}) {
  const heading = useId()
  const [draft, setDraft] = useState<GrowthCompetitor | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [importAvailable, setImportAvailable] = useState(false)
  useEffect(() => {
    try { setImportAvailable(window.localStorage.getItem(competitorStorageKey(actorId, versionId)) !== null) } catch { setError('Browser notes could not be checked for import. Saved submission comparisons are unaffected.') }
  }, [actorId, versionId])
  const open = (entry?: GrowthCompetitor) => {
    setDraft(entry || { ...emptyCompetitorDraft(), id: crypto.randomUUID(), updatedAt: new Date().toISOString(), kind: 'Direct', pricing: 'Not recorded', origin: 'manual', researchId: '', sources: [] })
    setError(null)
  }
  const duplicate = (entry: GrowthCompetitor) => resource.data.entries.some(row => row.id !== entry.id && row.companyName.toLowerCase() === entry.companyName.toLowerCase())
  const saveEntry = async (entry: GrowthCompetitor) => {
    if (duplicate(entry)) { setError('This company is already listed. Edit its existing comparison.'); return false }
    const entries = resource.data.entries.some(row => row.id === entry.id) ? resource.data.entries.map(row => row.id === entry.id ? entry : row) : [...resource.data.entries, entry]
    return resource.save({ ...resource.data, entries })
  }
  const keep = async (entry: GrowthCompetitor) => {
    if (resource.data.entries.some(row => row.id === entry.id) || duplicate(entry)) { setMessage('This company is already in your saved comparison.'); return }
    if (await saveEntry(entry)) setMessage(`${entry.companyName} added to your comparison.`)
  }
  const promote = async (entry: GrowthCompetitor) => {
    if (await addAction(newGrowthAction({ id: `competitor:${entry.id}`.slice(0, 180), title: `Test the proposed difference from ${entry.companyName}`,
      origin: 'competitor', sourceId: entry.id, reason: entry.similarity, nextStep: entry.nextTest || 'Ask target customers to compare both alternatives and record their reasons.',
      completion: 'Record customer feedback and evidence supporting or challenging the proposed difference.', references: [entry.sourceUrl], category: 'Competitive positioning' }))) setMessage('Added to your action plan.')
  }
  const importLocal = async () => {
    setError(null)
    try {
      const local = readCompetitorComparisons(window.localStorage.getItem(competitorStorageKey(actorId, versionId)))
      const entries = mergeLocalComparisons(resource.data.entries, local)
      if (await resource.save({ ...resource.data, entries })) { setImportAvailable(false); setMessage('Browser comparisons imported. The original browser copy was retained.') }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Browser notes could not be imported. Nothing was overwritten.') }
  }
  const exportCsv = () => {
    let url: string | null = null
    try {
      url = URL.createObjectURL(new Blob([growthCompetitorsCsv(resource.data.entries)], { type: 'text/csv;charset=utf-8;' }))
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `competitors-${versionId}.csv`; anchor.click()
    } catch { setError('The download could not be created. Try again.') }
    finally { if (url) URL.revokeObjectURL(url) }
  }
  const disabled = !resource.ready || resource.saving
  return <section aria-labelledby={heading} className="mt-5 min-w-0 space-y-4 rounded-[var(--radius-panel)] border border-border bg-card p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div><h2 id={heading} className="text-2xl font-bold">Competitor comparisons</h2><p className="mt-1 text-sm text-muted-foreground">Research alternatives, check the sources, and save your comparison with this submission version.</p></div>
      <div className="flex flex-wrap gap-2">{resource.data.entries.length ? <Button type="button" variant="outline" disabled={!resource.loaded} onClick={exportCsv}>Download CSV</Button> : null}<Button type="button" disabled={disabled || resource.data.entries.length >= 5} onClick={() => open()}>Add competitor</Button></div>
    </div>
    <GrowthState {...resource} />
    {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}{message ? <p role="status" className="text-sm text-success">{message}</p> : null}
    {resource.loaded ? <>
      <CompetitorResearchPanel actorId={actorId} versionId={versionId} resource={resource} keep={keep} />
      {importAvailable ? <Button type="button" variant="outline" disabled={disabled} onClick={() => void importLocal()}>Import browser comparisons</Button> : null}
      {resource.data.entries.length ? <Table scrollLabel="Competitor comparison table">
        <TableCaption>Your startup: {resource.data.context.name || 'this submission'} · {resource.data.context.description || 'Add your product and customer above.'} · Up to five saved companies.</TableCaption>
        <TableHeader><TableRow>{['Company', 'Overlap', 'Difference to test', 'Next test', 'Manage'].map(label => <TableHead key={label} scope="col">{label}</TableHead>)}</TableRow></TableHeader>
        <TableBody>{resource.data.entries.map(entry => <TableRow key={entry.id}>
          <TableCell className="max-w-sm whitespace-normal break-words align-top"><p className="font-semibold">{entry.companyName}</p><p>{entry.companySummary}</p><p className="mt-1 text-xs text-muted-foreground">{entry.kind} · {entry.pricing}</p><a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="underline">Company source</a><p className="mt-1 text-xs text-muted-foreground">{entry.origin === 'research' ? 'Based on web research; may include your edits' : 'Manually entered'} · Updated {entry.updatedAt.slice(0, 10)}</p></TableCell>
          <TableCell className="max-w-sm whitespace-normal break-words align-top">{entry.similarity}</TableCell><TableCell className="max-w-sm whitespace-normal break-words align-top">{entry.difference}</TableCell><TableCell className="max-w-sm whitespace-normal break-words align-top">{entry.nextTest || 'Not recorded'}</TableCell>
          <TableCell className="align-top"><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => open(entry)}>Edit</Button><Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => void promote(entry)}>Add validation task</Button><Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void resource.save({ ...resource.data, entries: resource.data.entries.filter(row => row.id !== entry.id) })}>Remove</Button></div></TableCell>
        </TableRow>)}</TableBody>
      </Table> : <p className="text-sm text-muted-foreground">Keep a researched candidate or add a company to build your comparison.</p>}
    </> : null}
    {draft ? <CompetitorComparisonEditor key={draft.id} initial={draft} pending={disabled} error={error || resource.error} save={saveEntry} reloadSaved={resource.reload} onClose={() => setDraft(null)} /> : null}
  </section>
}

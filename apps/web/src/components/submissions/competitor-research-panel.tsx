'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { authFetch } from '@/lib/api-client'
import { emptyStartupContext, startupContextSchema, sameStartupContext, type GrowthCompetitor, type StartupContext } from '@/lib/workspace/submissions/growth/contracts'
import { useCompetitorResearch } from '@/lib/workspace/submissions/growth/use-competitor-research'
import type { GrowthResource } from '@/lib/workspace/submissions/growth/use-growth-section'

export function CompetitorResearchPanel({ actorId, versionId, resource, keep }: {
  actorId: string; versionId: string; resource: GrowthResource<'competitors'>; keep: (entry: GrowthCompetitor) => Promise<void>
}) {
  const research = useCompetitorResearch(actorId, versionId)
  const [context, setContext] = useState<StartupContext>(emptyStartupContext)
  const [dirty, setDirty] = useState(false)
  const [prefilling, setPrefilling] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => { if (resource.loaded && !dirty) setContext(resource.data.context) }, [resource.loaded, resource.data.context, dirty])
  const latest = research.searches.find(row => row.status === 'completed' && row.result)
  const candidates = latest?.result?.candidates.filter(row => !resource.data.dismissed.includes(row.id)) || []
  const change = (key: keyof StartupContext, value: string) => { setContext(current => ({ ...current, [key]: value })); setDirty(true) }
  const prefill = async () => {
    setPrefilling(true); setError(null)
    try {
      const response = await authFetch(`/api/user/versions/${encodeURIComponent(versionId)}/growth/competitors/context`, { cache: 'no-store' })
      const body = await response.json()
      if (!response.ok) throw new Error(body.error || 'Submission summary unavailable.')
      const suggested = startupContextSchema.parse(body.context)
      if (!suggested.description) throw new Error('No business summary is saved for this version. Enter the customer, problem and product below.')
      setContext(suggested); setDirty(true)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Submission summary unavailable.') }
    finally { setPrefilling(false) }
  }
  const saveContext = async () => {
    if (!await resource.save({ ...resource.data, context })) return false
    setDirty(false); return true
  }
  const run = async () => {
    setError(null)
    if (context.description.trim().length < 20) { setError('Describe the customer, problem and product in at least 20 characters.'); return }
    if (await saveContext()) await research.run(context)
  }
  const disabled = !resource.ready || resource.saving || research.running
  return <div className="space-y-4">
    <details open={!latest} className="space-y-3">
      <summary className="cursor-pointer text-sm font-semibold">Your startup and research context</summary>
      <p className="text-sm text-muted-foreground">This editable business summary is used in public web searches. Describe the customer, problem and offering.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {([{ key: 'name', label: 'Startup name', max: 120 }, { key: 'geography', label: 'Target geography', max: 150 },
          { key: 'customer', label: 'Customer', max: 350 }, { key: 'market', label: 'Market', max: 350 }] as const).map(({ key, label, max }) => (
          <Field key={key} label={label}>{control => <Input {...control} value={context[key]} maxLength={max} onChange={event => change(key, event.target.value)} />}</Field>
        ))}
      </div>
      <Field label="Problem and product" required>{control => <Textarea {...control} value={context.description} maxLength={1800} onChange={event => change('description', event.target.value)} />}</Field>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={prefilling || research.running} onClick={() => void prefill()}>Use submission summary</Button>
        <Button type="button" variant="outline" disabled={disabled} onClick={() => void saveContext()}>Save startup context</Button>
      </div>
    </details>
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" disabled={disabled || research.loading || research.needsReload || !research.configured} onClick={() => void run()}>{research.running ? 'Researching competitors…' : latest ? 'Refresh web research' : 'Find competitors on the web'}</Button>
      <Button type="button" variant="outline" size="sm" disabled={research.requestInFlight} onClick={research.reload}>Reload saved research</Button>
    </div>
    <p className="text-xs text-muted-foreground">Up to three web searches per refresh; five minutes between runs, ten runs per account per day. Facts link to sources; fit and proposed differences are interpretations to test.</p>
    {!research.loading && !research.configured ? <p className="text-sm text-muted-foreground">Automatic research is not configured on this deployment. You can still add and save comparisons manually.</p> : null}
    {research.error || error ? <p role="alert" className="text-sm text-destructive">{error || research.error}</p> : null}
    {research.searches[0]?.status === 'failed' ? <p role="alert" className="text-sm text-destructive">{research.searches[0].error || 'The last research run failed.'}</p> : null}
    {research.searches[0]?.status === 'running' && !research.running ? <p role="status" className="text-sm text-muted-foreground">The last request timed out. Saved comparisons were retained.</p> : null}
    {latest?.result ? <div className="space-y-3">
      <p className="text-sm font-semibold">Research checked {new Date(latest.result.checkedAt).toLocaleString()}</p>
      {research.now && research.now - Date.parse(latest.result.checkedAt) > 7 * 86400000 ? <p className="text-sm text-warning-foreground">This research is over seven days old. Check the sources or refresh before relying on it.</p> : null}
      {!sameStartupContext(context, latest.context) ? <p className="text-sm text-muted-foreground">These results used a different startup summary. Refresh to research your current context.</p> : null}
      {latest.result.warnings.map(warning => <p key={warning} className="text-xs text-muted-foreground">{warning}</p>)}
      {!candidates.length ? <p className="text-sm text-muted-foreground">No remaining candidates in this snapshot. Refine the context or add a company manually.</p> : <ul className="divide-y divide-border">
        {candidates.map(entry => <li key={entry.id} className="min-w-0 space-y-2 py-4">
          <div className="flex flex-wrap gap-2"><h3 className="text-base font-bold">{entry.companyName}</h3><Badge variant="outline">{entry.kind}</Badge></div>
          <p className="break-words text-sm"><strong>AI summary: </strong>{entry.companySummary}</p>
          <p className="text-sm text-muted-foreground"><strong>Why it may compete: </strong>{entry.similarity}</p>
          <p className="text-sm text-muted-foreground"><strong>Proposed difference: </strong>{entry.difference}</p>
          <p className="text-sm text-muted-foreground"><strong>Pricing: </strong>{entry.pricing}</p>
          <details className="text-sm"><summary className="cursor-pointer font-semibold">Sources and matching excerpts</summary>
            {entry.sources.map((source, index) => <div key={`${source.url}:${index}`} className="mt-2 space-y-1">
              <a className="break-all underline" href={source.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer">{source.title}</a>
              {source.quote ? <blockquote className="break-words text-muted-foreground">“{source.quote}”</blockquote> : null}
            </div>)}
          </details>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" disabled={disabled || resource.data.entries.length >= 5} onClick={() => void keep(entry)}>Keep in comparison</Button>
            <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => void resource.save({ ...resource.data, dismissed: [...new Set([...resource.data.dismissed, entry.id])] })}>Dismiss candidate</Button>
          </div>
        </li>)}
      </ul>}
    </div> : null}
  </div>
}

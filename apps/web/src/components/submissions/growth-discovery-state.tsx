'use client'

import { LoaderCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { CompetitorResearch } from '@/lib/workspace/submissions/growth/use-competitor-research'
import type { GrowthCompetitor } from '@/lib/workspace/submissions/growth/contracts'

export function DiscoveryState({ research }: { research: CompetitorResearch }) {
  const failed = research.searches[0]?.status === 'failed' ? research.searches[0].error || 'The last discovery did not finish. Your earlier results are still saved.' : null
  const canRetry = !!failed && research.configured && !research.needsReload
  if (research.loading || research.running) return <div className="space-y-5 py-4" aria-busy="true">
    <div className="flex items-center gap-3"><LoaderCircle className="size-5 motion-safe:animate-spin" aria-hidden="true" /><div><p role="status" className="text-sm font-semibold">{research.running ? 'Finding your competitors and next opportunities' : 'Loading your discovery'}</p><p className="mt-1 text-xs text-muted-foreground">{research.running ? 'Reading your existing pitch, searching the web, and checking the source excerpts. Results are saved automatically.' : 'Your saved results will appear here.'}</p></div></div>
    {!research.searches.some(row => row.status === 'completed') ? <div className="divide-y divide-border border-y border-border">{[1, 2].map(index => <div key={index} className="space-y-3 py-5"><Skeleton className="h-5 w-1/3" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /><Skeleton className="h-16 w-full" /></div>)}</div> : null}
  </div>
  if (research.error || failed) return <div className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-card)] border border-border bg-muted/40 p-4"><p role="alert" className="max-w-prose text-sm">{research.error || failed}</p><Button type="button" variant="outline" size="sm"
    disabled={canRetry && research.cooldownMinutes > 0}
    onClick={() => canRetry ? void research.run(true) : research.reload()}>
    {canRetry ? research.cooldownMinutes > 0 ? `Available in ${research.cooldownMinutes}m` : 'Retry discovery' : 'Check saved results'}
  </Button></div>
  if (research.searches[0]?.status === 'running') return <p role="status" className="rounded-[var(--radius-card)] bg-muted/50 p-4 text-sm text-muted-foreground">The previous discovery timed out. Earlier results are still saved. Refresh discovery when the cooldown ends.</p>
  if (!research.configured) return <div className="flex gap-3 rounded-[var(--radius-card)] bg-muted/50 p-5"><div><p className="text-sm font-semibold">Web discovery is unavailable</p><p className="mt-1 text-sm text-muted-foreground">Your workspace administrator needs to enable web discovery. Once enabled, this section uses your deck automatically.</p></div></div>
  return null
}

export function CompetitorSources({ entry }: { entry: GrowthCompetitor }) {
  return <details className="group text-xs"><summary className="cursor-pointer font-semibold text-muted-foreground hover:text-foreground">{entry.sources.length ? `${entry.sources.length} source${entry.sources.length === 1 ? '' : 's'} · view evidence` : 'View company source'}</summary>
    <div className="mt-3 space-y-4 border-t border-border pt-3">{entry.sources.length ? entry.sources.map((source, index) => <div key={`${source.url}:${index}`} className="space-y-2"><a href={source.url} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="inline-flex max-w-full items-center gap-1 font-semibold underline underline-offset-4"><span className="break-words">{source.title}</span></a>{source.quote ? <blockquote className="border-l-2 border-border pl-3 leading-relaxed text-muted-foreground">“{source.quote}”</blockquote> : null}</div>) : <a href={entry.sourceUrl} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" className="underline">Company source</a>}</div>
  </details>
}

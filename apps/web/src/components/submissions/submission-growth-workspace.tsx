'use client'

import { useId, useMemo, useState, type KeyboardEvent } from 'react'
import { CheckCheck, Compass, RefreshCw, Search, Sparkles, Trophy } from 'lucide-react'
import type { EvaluationResultsReport } from '@/lib/evaluation/reports/contracts'
import type { GrowthAction } from '@/lib/workspace/submissions/growth/contracts'
import { useGrowthSection } from '@/lib/workspace/submissions/growth/use-growth-section'
import { useCompetitorResearch } from '@/lib/workspace/submissions/growth/use-competitor-research'
import { evaluationActionCandidates, mergeEvaluationActions } from '@/lib/workspace/submissions/growth/actions'
import { EvaluationResultsView } from '@/components/evaluation/evaluation-results-view'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { SubmissionActionPlan } from './submission-action-plan'
import { CompetitorComparisons } from './competitor-comparisons'
import { StartupOpportunities } from './startup-opportunities'

export function SubmissionGrowthWorkspace({ actorId, versionId, reports, selectedReportId, onReportSelect, materialUrl }: {
  actorId: string; versionId: string; reports: EvaluationResultsReport[]; selectedReportId?: string | null; onReportSelect: (id: string) => void
  materialUrl?: string | null
}) {
  const id = useId()
  const actions = useGrowthSection({ actorId, versionId, section: 'actions' })
  const competitors = useGrowthSection({ actorId, versionId, section: 'competitors' })
  const opportunities = useGrowthSection({ actorId, versionId, section: 'opportunities' })
  const research = useCompetitorResearch(actorId, versionId, competitors.ready && !competitors.forbidden && reports.length > 0)
  const [selected, setSelected] = useState('actions')
  const [taskError, setTaskError] = useState<string | null>(null)
  const plan = useMemo(() => mergeEvaluationActions(actions.data.items, evaluationActionCandidates(reports)), [actions.data.items, reports])
  const addAction = async (action: GrowthAction) => {
    setTaskError(null)
    if (!actions.ready || actions.saving) { setTaskError('The action plan is still saving. Try again in a moment.'); return false }
    if (actions.data.items.some(item => item.id === action.id)) { setTaskError('This task is already in your action plan.'); return false }
    if (actions.data.items.length >= 100) { setTaskError('The action plan has reached its 100-item limit.'); return false }
    const saved = await actions.save({ items: [...actions.data.items, action] })
    if (!saved) setTaskError('The task could not be confirmed. Check the action plan save message before retrying.')
    return saved
  }
  const latest = research.searches.find(row => row.status === 'completed' && row.result)
  const tabs = [
    { id: 'actions', label: 'Action plan', icon: CheckCheck, count: plan.filter(item => !['done', 'dismissed'].includes(item.status)).length },
    { id: 'competitors', label: 'Competitors', icon: Search, count: latest?.result?.candidates.filter(item => !competitors.data.dismissed.includes(item.id)).length || 0 },
    { id: 'opportunities', label: 'Competitions & accelerators', icon: Trophy, count: latest?.result?.opportunities.length || 0 },
  ]
  const navigate = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const current = tabs.findIndex(tab => tab.id === selected)
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (current + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    setSelected(tabs[index].id)
    document.getElementById(`${id}-${tabs[index].id}-tab`)?.focus()
  }
  const cooldown = research.now && research.searches[0] ? Math.max(0, Math.ceil((Date.parse(research.searches[0].started_at) + 300_000 - research.now) / 60_000)) : 0
  if (actions.forbidden) return reports.length
    ? <EvaluationResultsView reports={reports} selectedReportId={selectedReportId} onReportSelect={onReportSelect} /> : null
  return <>
    {reports.length ? <EvaluationResultsView reports={reports} selectedReportId={selectedReportId} onReportSelect={onReportSelect} actionPlan={<></>} /> : null}
    <section aria-labelledby={`${id}-heading`} className="mt-6 min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card">
      <div className="space-y-5 border-b border-border px-5 pt-6 sm:px-7"><div className="flex flex-wrap items-start justify-between gap-4"><div className="flex items-start gap-3"><div className="flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-secondary text-secondary-foreground"><Compass className="size-5" aria-hidden="true" /></div><div><div className="mb-1 flex items-center gap-2 text-xs font-semibold text-muted-foreground"><Sparkles className="size-3.5" aria-hidden="true" />FROM YOUR DECK</div><h2 id={`${id}-heading`} className="text-xl font-bold tracking-tight">Your next move</h2><p className="mt-1 max-w-prose text-sm text-muted-foreground">A clearer plan, your competitive landscape, and places to grow.</p></div></div>{selected !== 'actions' ? <Button type="button" variant="outline" size="sm" disabled={research.running || research.loading || (!research.needsReload && (!research.configured || cooldown > 0))} onClick={() => research.needsReload ? research.reload() : void research.run(true)}><RefreshCw className={research.running ? 'motion-safe:animate-spin' : ''} aria-hidden="true" />{research.needsReload ? 'Check saved results' : research.running ? 'Researching…' : cooldown ? `Refresh in ${cooldown}m` : 'Refresh discovery'}</Button> : null}</div>
        <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Submission next steps" onKeyDown={navigate}>{tabs.map(tab => <Button key={tab.id} type="button" role="tab" id={`${id}-${tab.id}-tab`} aria-controls={`${id}-${tab.id}-panel`} aria-selected={selected === tab.id} tabIndex={selected === tab.id ? 0 : -1} variant="ghost" className={cn('h-12 rounded-none border-b-2 px-3 text-sm sm:px-4', selected === tab.id ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground')} onClick={() => setSelected(tab.id)}><tab.icon aria-hidden="true" />{tab.label}{tab.count ? <span className="rounded-md bg-muted px-1.5 py-0.5 text-xs tabular-nums">{tab.count}</span> : null}</Button>)}</div>
      </div>
      <div className="p-5 sm:p-7">{taskError ? <p role="alert" className="mb-4 text-sm text-destructive">{taskError}</p> : null}
        <div hidden={selected !== 'actions'} role="tabpanel" id={`${id}-actions-panel`} aria-labelledby={`${id}-actions-tab`} tabIndex={0}><SubmissionActionPlan reports={reports} resource={actions} materialUrl={materialUrl} /></div>
        <div hidden={selected !== 'competitors'} role="tabpanel" id={`${id}-competitors-panel`} aria-labelledby={`${id}-competitors-tab`} tabIndex={0}>{reports.length ? <CompetitorComparisons actorId={actorId} versionId={versionId} resource={competitors} research={research} addAction={addAction} /> : <p className="py-8 text-center text-sm text-muted-foreground">Evaluate this version to discover competitors automatically from your deck.</p>}</div>
        <div hidden={selected !== 'opportunities'} role="tabpanel" id={`${id}-opportunities-panel`} aria-labelledby={`${id}-opportunities-tab`} tabIndex={0}>{reports.length ? <StartupOpportunities resource={opportunities} research={research} addAction={addAction} /> : <p className="py-8 text-center text-sm text-muted-foreground">Evaluate this version to find relevant competitions and accelerators automatically.</p>}</div>
      </div>
    </section>
  </>
}

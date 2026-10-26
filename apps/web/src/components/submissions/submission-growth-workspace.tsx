'use client'

import { useId, useMemo, useState } from 'react'
import type { EvaluationResultsReport } from '@/lib/evaluation/reports/contracts'
import type { GrowthAction } from '@/lib/workspace/submissions/growth/contracts'
import { useGrowthSection } from '@/lib/workspace/submissions/growth/use-growth-section'
import { useCompetitorResearch } from '@/lib/workspace/submissions/growth/use-competitor-research'
import { evaluationActionCandidates, mergeEvaluationActions } from '@/lib/workspace/submissions/growth/actions'
import { EvaluationResultsView } from '@/components/evaluation/evaluation-results-view'
import { Button } from '@/components/ui/button'
import { SubmissionDetailPillSelector } from './submission-detail'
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
  // Discovery has its own authenticated read/claim boundary. An absent report or
  // an unavailable notes document must not block researching the existing pitch.
  const research = useCompetitorResearch(actorId, versionId, !competitors.forbidden)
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
    { id: 'actions', label: 'Action plan', count: plan.filter(item => !['done', 'dismissed'].includes(item.status)).length },
    { id: 'competitors', label: 'Competitors', count: latest?.result?.candidates.filter(item => !competitors.data.dismissed.includes(item.id)).length || 0 },
    { id: 'opportunities', label: 'Competitions & accelerators', count: latest?.result?.opportunities.length || 0 },
  ]
  const cooldown = research.now && research.searches[0] ? Math.max(0, Math.ceil((Date.parse(research.searches[0].started_at) + 300_000 - research.now) / 60_000)) : 0
  if (actions.forbidden) return reports.length
    ? <EvaluationResultsView reports={reports} selectedReportId={selectedReportId} onReportSelect={onReportSelect} /> : null
  return <>
    {reports.length ? <EvaluationResultsView reports={reports} selectedReportId={selectedReportId} onReportSelect={onReportSelect} actionPlan={<></>} /> : null}
    <section aria-label="Submission next steps" className="mt-7 min-w-0 space-y-5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <SubmissionDetailPillSelector label="Submission next steps" items={tabs.map(tab => ({
          id: tab.id, label: tab.label, detail: tab.count ? String(tab.count) : undefined, active: selected === tab.id, onClick: () => setSelected(tab.id),
        }))} />
        {selected !== 'actions' ? <Button type="button" variant="outline" size="sm"
          disabled={research.running || research.loading || (!research.needsReload && (!research.configured || cooldown > 0))}
          onClick={() => research.needsReload ? research.reload() : void research.run(true)}>
          {research.needsReload ? 'Check saved results' : research.running ? 'Finding matches…' : cooldown ? `Available in ${cooldown}m` : latest ? 'Refresh discovery' : 'Find competitors and programs'}
        </Button> : null}
      </div>
      {taskError ? <p role="alert" className="text-sm text-destructive">{taskError}</p> : null}
      <div hidden={selected !== 'actions'} role="region" id={`${id}-actions-panel`} aria-label="Action plan">
        <SubmissionActionPlan reports={reports} resource={actions} materialUrl={materialUrl} />
      </div>
      <div hidden={selected !== 'competitors'} role="region" id={`${id}-competitors-panel`} aria-label="Competitors">
        <CompetitorComparisons actorId={actorId} versionId={versionId} resource={competitors} research={research} addAction={addAction} />
      </div>
      <div hidden={selected !== 'opportunities'} role="region" id={`${id}-opportunities-panel`} aria-label="Competitions and accelerators">
        <StartupOpportunities resource={opportunities} research={research} addAction={addAction} />
      </div>
    </section>
  </>
}

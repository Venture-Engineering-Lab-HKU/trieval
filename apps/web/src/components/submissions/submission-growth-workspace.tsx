'use client'

import { useState } from 'react'
import type { EvaluationResultsReport, PanelSummary } from '@/lib/evaluation/reports/contracts'
import type { GrowthAction } from '@/lib/workspace/submissions/growth/contracts'
import { useGrowthSection } from '@/lib/workspace/submissions/growth/use-growth-section'
import { EvaluationResultsView } from '@/components/evaluation/evaluation-results-view'
import { SubmissionActionPlan } from './submission-action-plan'
import { SubmissionIntelligenceWorkspace } from './submission-intelligence-workspace'

export function SubmissionGrowthWorkspace({ actorId, versionId, reports, panelSummary, selectedReportId, onReportSelect, materialUrl }: {
  actorId: string; versionId: string; reports: EvaluationResultsReport[]; panelSummary?: PanelSummary | null; selectedReportId?: string | null; onReportSelect: (id: string) => void
  materialUrl?: string | null
}) {
  const actions = useGrowthSection({ actorId, versionId, section: 'actions' })
  const [taskError, setTaskError] = useState<string | null>(null)
  const addAction = async (action: GrowthAction) => {
    setTaskError(null)
    if (!actions.ready || actions.saving) { setTaskError('The action plan is still saving. Try again in a moment.'); return false }
    if (actions.data.items.some(item => item.id === action.id)) { setTaskError('This task is already in your action plan.'); return false }
    if (actions.data.items.length >= 100) { setTaskError('The action plan has reached its 100-item limit.'); return false }
    const saved = await actions.save({ items: [...actions.data.items, action] })
    if (!saved) setTaskError('The task could not be confirmed. Check the action plan save message before retrying.')
    return saved
  }
  if (actions.forbidden) return reports.length
    ? <EvaluationResultsView reports={reports} panelSummary={panelSummary} selectedReportId={selectedReportId} onReportSelect={onReportSelect} /> : null
  return <>
    {reports.length ? <EvaluationResultsView reports={reports} panelSummary={panelSummary} selectedReportId={selectedReportId} onReportSelect={onReportSelect} actionPlan={<></>} /> : null}
    <section aria-label="Submission next steps" className="mt-7 min-w-0 space-y-5">
      {taskError ? <p role="alert" className="text-sm text-destructive">{taskError}</p> : null}
      <div role="region" aria-label="Action plan">
        <SubmissionActionPlan reports={reports} resource={actions} materialUrl={materialUrl} />
      </div>
      <SubmissionIntelligenceWorkspace key={`${actorId}:${versionId}`} actorId={actorId} versionId={versionId} addAction={addAction} />
    </section>
  </>
}

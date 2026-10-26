'use client'

import { useState } from 'react'
import type { EvaluationResultsReport } from '@/lib/evaluation/reports/contracts'
import type { GrowthAction } from '@/lib/workspace/submissions/growth/contracts'
import { useGrowthSection } from '@/lib/workspace/submissions/growth/use-growth-section'
import { EvaluationResultsView } from '@/components/evaluation/evaluation-results-view'
import { isJudgeOwnedReportPayload } from '@/lib/evaluation/reports/report-contract'
import { SubmissionActionPlan } from './submission-action-plan'
import { CompetitorComparisons } from './competitor-comparisons'
import { StartupOpportunities } from './startup-opportunities'

export function SubmissionGrowthWorkspace({ actorId, versionId, reports, selectedReportId, onReportSelect, materialUrl }: {
  actorId: string; versionId: string; reports: EvaluationResultsReport[]; selectedReportId?: string | null; onReportSelect: (id: string) => void
  materialUrl?: string | null
}) {
  const actions = useGrowthSection({ actorId, versionId, section: 'actions' })
  const competitors = useGrowthSection({ actorId, versionId, section: 'competitors' })
  const opportunities = useGrowthSection({ actorId, versionId, section: 'opportunities' })
  const [taskError, setTaskError] = useState<string | null>(null)
  const addAction = async (action: GrowthAction) => {
    setTaskError(null)
    if (!actions.ready || actions.saving) { setTaskError('Load the action plan before adding a task.'); return false }
    if (actions.data.items.some(item => item.id === action.id)) { setTaskError('This task is already in your action plan.'); return false }
    if (actions.data.items.length >= 100) { setTaskError('The action plan has reached its 100-item limit.'); return false }
    const saved = await actions.save({ items: [...actions.data.items, action] })
    if (!saved) setTaskError('The task was not acknowledged. Check the action plan save message before retrying.')
    return saved
  }
  const actionPlan = <SubmissionActionPlan reports={reports} resource={actions} materialUrl={materialUrl} />
  if (actions.forbidden) return reports.length
    ? <EvaluationResultsView reports={reports} selectedReportId={selectedReportId} onReportSelect={onReportSelect} /> : null
  return <>
    {reports.length ? <EvaluationResultsView reports={reports} selectedReportId={selectedReportId} onReportSelect={onReportSelect} actionPlan={actionPlan} /> : actionPlan}
    {reports.length && !reports.some(isJudgeOwnedReportPayload) ? actionPlan : null}
    {taskError ? <p role="alert" className="mt-3 text-sm text-destructive">{taskError}</p> : null}
    <CompetitorComparisons actorId={actorId} versionId={versionId} resource={competitors} addAction={addAction} />
    <StartupOpportunities resource={opportunities} addAction={addAction} />
  </>
}

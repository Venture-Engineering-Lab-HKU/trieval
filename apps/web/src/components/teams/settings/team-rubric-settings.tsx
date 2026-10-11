'use client'

import type { TeamSettingsController } from '@/lib/workspace/team-settings/client/use-team-settings'
import { Button } from '@/components/ui/button'
import { CheckCircle2, Loader2, Save, ShieldCheck } from 'lucide-react'
import { TeamRubricCriterionEditor } from './team-rubric-criterion-editor'
import { TeamRubricCriterionList } from './team-rubric-criterion-list'
import { TeamRubricSources } from './team-rubric-sources'

type Props = Pick<
  TeamSettingsController,
  'metrics'
  | 'selectedMetricId'
  | 'setSelectedMetricId'
  | 'sortedMetrics'
  | 'selectedMetric'
  | 'selectedSortedIndex'
  | 'totalWeight'
  | 'weightIsValid'
  | 'addMetric'
  | 'updateSelectedMetricPatch'
  | 'deleteSelectedMetric'
  | 'moveSelectedMetric'
  | 'addSubcriterion'
  | 'updateSubcriterion'
  | 'deleteSubcriterion'
  | 'addScoreAnchor'
  | 'updateScoreAnchor'
  | 'deleteScoreAnchor'
  | 'addCalibrationExample'
  | 'updateCalibrationExample'
  | 'deleteCalibrationExample'
  | 'importMetrics'
  | 'saving'
  | 'copyingRubric'
  | 'creatingRubricGroup'
  | 'switchingRubricGroup'
  | 'source'
  | 'rubricGroups'
  | 'activeRubricGroupId'
  | 'rubricCopySources'
  | 'copySourceCohortId'
  | 'setCopySourceCohortId'
  | 'newRubricName'
  | 'setNewRubricName'
  | 'activeRubricGroup'
  | 'switchRubricGroup'
  | 'createRubricGroup'
  | 'saveRubric'
  | 'resetRubric'
  | 'copyRubricFromTeam'
>

export function TeamRubricSettings({
  metrics,
  selectedMetricId,
  setSelectedMetricId,
  sortedMetrics,
  selectedMetric,
  selectedSortedIndex,
  totalWeight,
  weightIsValid,
  addMetric,
  updateSelectedMetricPatch,
  deleteSelectedMetric,
  moveSelectedMetric,
  addSubcriterion,
  updateSubcriterion,
  deleteSubcriterion,
  addScoreAnchor,
  updateScoreAnchor,
  deleteScoreAnchor,
  addCalibrationExample,
  updateCalibrationExample,
  deleteCalibrationExample,
  importMetrics,
  saving,
  copyingRubric,
  creatingRubricGroup,
  switchingRubricGroup,
  source,
  rubricGroups,
  activeRubricGroupId,
  rubricCopySources,
  copySourceCohortId,
  setCopySourceCohortId,
  newRubricName,
  setNewRubricName,
  activeRubricGroup,
  switchRubricGroup,
  createRubricGroup,
  saveRubric,
  resetRubric,
  copyRubricFromTeam,
}: Props) {
  return (
    <div className="space-y-5">
      <section className="rounded-[var(--radius-panel)] bg-primary p-5 text-primary-foreground">
        <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-primary-foreground">
              <ShieldCheck className="size-4 text-primary-foreground" />
              Team scoring system
            </div>
            <h3 className="mt-3 text-3xl font-semibold tracking-tight">
              {activeRubricGroup?.name || (source === 'cohort' ? 'Team rubric' : 'System rubric')}
            </h3>
            <p className="mt-2 text-sm font-semibold leading-6 text-primary-foreground">
              Build the criteria AI evaluators use. Keep the list compact here, then edit one criterion at a time.
            </p>
          </div>
          <div className="grid min-w-0 gap-2 sm:grid-cols-3">
            <div className="rounded-[var(--radius-control)] bg-card/10 px-4 py-3">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-primary-foreground">Criteria</span>
              <span className="mt-1 block text-2xl font-semibold">{metrics.length}</span>
            </div>
            <div className="rounded-[var(--radius-control)] bg-card/10 px-4 py-3">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-primary-foreground">Weight</span>
              <span className={`mt-1 block text-2xl font-semibold ${weightIsValid ? 'text-primary-foreground' : 'text-primary-foreground'}`}>
                {totalWeight.toFixed(totalWeight % 1 === 0 ? 0 : 1)}%
              </span>
            </div>
            <div className="rounded-[var(--radius-control)] bg-card/10 px-4 py-3">
              <span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-primary-foreground">Source</span>
              <span className="mt-1 block text-lg font-semibold">{source === 'cohort' ? 'Team' : 'System'}</span>
            </div>
          </div>
        </div>
      </section>

      <section className="grid min-w-0 gap-4 rounded-[var(--radius-panel)] border border-border bg-card p-4 @5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
        <TeamRubricCriterionList
          metrics={metrics}
          selectedMetricId={selectedMetricId}
          setSelectedMetricId={setSelectedMetricId}
          sortedMetrics={sortedMetrics}
          addMetric={addMetric}
        />

        <div className="min-w-0">
          <TeamRubricCriterionEditor
            metrics={metrics}
            sortedMetrics={sortedMetrics}
            selectedMetric={selectedMetric}
            selectedSortedIndex={selectedSortedIndex}
            updateSelectedMetricPatch={updateSelectedMetricPatch}
            deleteSelectedMetric={deleteSelectedMetric}
            moveSelectedMetric={moveSelectedMetric}
            addSubcriterion={addSubcriterion}
            updateSubcriterion={updateSubcriterion}
            deleteSubcriterion={deleteSubcriterion}
            addScoreAnchor={addScoreAnchor}
            updateScoreAnchor={updateScoreAnchor}
            deleteScoreAnchor={deleteScoreAnchor}
            addCalibrationExample={addCalibrationExample}
            updateCalibrationExample={updateCalibrationExample}
            deleteCalibrationExample={deleteCalibrationExample}
          />
        </div>
      </section>

      <TeamRubricSources
        metrics={metrics}
        importMetrics={importMetrics}
        saving={saving}
        copyingRubric={copyingRubric}
        creatingRubricGroup={creatingRubricGroup}
        switchingRubricGroup={switchingRubricGroup}
        rubricGroups={rubricGroups}
        activeRubricGroupId={activeRubricGroupId}
        rubricCopySources={rubricCopySources}
        copySourceCohortId={copySourceCohortId}
        setCopySourceCohortId={setCopySourceCohortId}
        newRubricName={newRubricName}
        setNewRubricName={setNewRubricName}
        switchRubricGroup={switchRubricGroup}
        createRubricGroup={createRubricGroup}
        resetRubric={resetRubric}
        copyRubricFromTeam={copyRubricFromTeam}
      />

      <div className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 className={`size-5 ${weightIsValid ? 'text-success' : 'text-warning-foreground'}`} />
          {weightIsValid ? 'Weights are ready to save.' : `Weights must total 100%. Current total is ${totalWeight.toFixed(1)}%.`}
        </div>
        <Button
          type="button"
          onClick={saveRubric}
          disabled={saving || !weightIsValid || metrics.length === 0}
          className="rounded-full font-semibold"
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          Save rubric
        </Button>
      </div>
    </div>
  )
}

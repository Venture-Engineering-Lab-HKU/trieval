'use client'

import type { TeamSettingsController } from '@/lib/workspace/team-settings/client/use-team-settings'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { scoreNumber } from '@/lib/profiles/rubric-draft'
import { BookOpen, ChevronDown, ChevronUp, Target, Trash2 } from 'lucide-react'
import { TeamCriterionSubcriteria } from './team-criterion-subcriteria'
import { TeamCriterionEvidence } from './team-criterion-evidence'
import { TeamCriterionCalibration } from './team-criterion-calibration'

type Props = Pick<
  TeamSettingsController,
  'metrics'
  | 'sortedMetrics'
  | 'selectedMetric'
  | 'selectedSortedIndex'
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
>

export function TeamRubricCriterionEditor({
  metrics,
  sortedMetrics,
  selectedMetric,
  selectedSortedIndex,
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
}: Props) {
  return (
    <>
      {selectedMetric ? (
        <div className="space-y-5">
          <div className="flex flex-col gap-3 rounded-[var(--radius-panel)] bg-muted/40 p-4 md:flex-row md:items-start md:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                <Target className="size-4" />
                Criterion {selectedSortedIndex + 1}
              </div>
              <h3 className="mt-2 text-2xl font-semibold tracking-tight">{selectedMetric.name}</h3>
              <p className="mt-1 max-w-3xl text-sm font-semibold leading-6 text-muted-foreground">
                This is the full scoring definition for the selected rubric criterion.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => moveSelectedMetric('up')}
                disabled={selectedSortedIndex <= 0}
                className="rounded-full font-semibold"
              >
                <ChevronUp className="size-4" />
                Up
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => moveSelectedMetric('down')}
                disabled={selectedSortedIndex < 0 || selectedSortedIndex >= sortedMetrics.length - 1}
                className="rounded-full font-semibold"
              >
                <ChevronDown className="size-4" />
                Down
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={deleteSelectedMetric}
                disabled={metrics.length <= 1}
                className="rounded-full font-semibold"
              >
                <Trash2 className="size-4" />
                Delete
              </Button>
            </div>
          </div>

          <div className="grid min-w-0 gap-4 @lg:grid-cols-[minmax(0,1fr)_minmax(0,0.4fr)]">
            <label className="grid min-w-0 gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.10em] text-muted-foreground">Criterion name</span>
              <Input
                value={selectedMetric.name}
                onChange={(event) => updateSelectedMetricPatch({ name: event.target.value })}
                className="h-12 rounded-[var(--radius-control)] bg-card text-base font-semibold"
              />
            </label>
            <label className="grid min-w-0 gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.10em] text-muted-foreground">Weight</span>
              <Input
                type="number"
                min="1"
                max="100"
                step="0.1"
                value={selectedMetric.weight}
                onChange={(event) => updateSelectedMetricPatch({ weight: scoreNumber(event.target.value, selectedMetric.weight) })}
                className="h-12 rounded-[var(--radius-control)] bg-card text-base font-semibold"
              />
            </label>
          </div>

          <label className="grid min-w-0 gap-2">
            <span className="text-xs font-semibold uppercase tracking-[0.10em] text-muted-foreground">What this criterion evaluates</span>
            <Textarea
              value={selectedMetric.description}
              onChange={(event) => updateSelectedMetricPatch({ description: event.target.value })}
              rows={4}
              className="min-h-[120px] rounded-[var(--radius-control)] bg-card text-sm font-semibold leading-6"
            />
          </label>

          <div className="grid min-w-0 gap-4 md:grid-cols-3">
            <label className="grid min-w-0 gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.10em] text-muted-foreground">Minimum score</span>
              <Input
                type="number"
                value={selectedMetric.min_score ?? 1}
                onChange={(event) => updateSelectedMetricPatch({ min_score: scoreNumber(event.target.value, selectedMetric.min_score ?? 1) })}
                className="h-11 rounded-[var(--radius-control)] bg-card font-semibold"
              />
            </label>
            <label className="grid min-w-0 gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.10em] text-muted-foreground">Maximum score</span>
              <Input
                type="number"
                value={selectedMetric.max_score ?? 10}
                onChange={(event) => updateSelectedMetricPatch({ max_score: scoreNumber(event.target.value, selectedMetric.max_score ?? 10) })}
                className="h-11 rounded-[var(--radius-control)] bg-card font-semibold"
              />
            </label>
            <label className="grid min-w-0 gap-2">
              <span className="text-xs font-semibold uppercase tracking-[0.10em] text-muted-foreground">Step</span>
              <Input
                type="number"
                step="0.1"
                value={selectedMetric.score_step ?? 0.1}
                onChange={(event) => updateSelectedMetricPatch({ score_step: scoreNumber(event.target.value, selectedMetric.score_step ?? 0.1) })}
                className="h-11 rounded-[var(--radius-control)] bg-card font-semibold"
              />
            </label>
          </div>

          <TeamCriterionSubcriteria
            selectedMetric={selectedMetric}
            addSubcriterion={addSubcriterion}
            updateSubcriterion={updateSubcriterion}
            deleteSubcriterion={deleteSubcriterion}
          />

          <TeamCriterionEvidence selectedMetric={selectedMetric} updateSelectedMetricPatch={updateSelectedMetricPatch} />

          <TeamCriterionCalibration
            selectedMetric={selectedMetric}
            addScoreAnchor={addScoreAnchor}
            updateScoreAnchor={updateScoreAnchor}
            deleteScoreAnchor={deleteScoreAnchor}
            addCalibrationExample={addCalibrationExample}
            updateCalibrationExample={updateCalibrationExample}
            deleteCalibrationExample={deleteCalibrationExample}
          />
        </div>
      ) : (
        <div className="flex min-h-[420px] items-center justify-center rounded-[var(--radius-panel)] bg-muted/40 p-8 text-center">
          <div>
            <BookOpen className="mx-auto size-8 text-muted-foreground" />
            <h3 className="mt-3 text-lg font-semibold">No criterion selected</h3>
            <p className="mt-1 text-sm font-semibold text-muted-foreground">
              Add or select a criterion to edit this rubric.
            </p>
          </div>
        </div>
      )}
    </>
  )
}

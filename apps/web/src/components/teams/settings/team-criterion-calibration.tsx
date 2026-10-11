'use client'

import type { TeamSettingsController } from '@/lib/workspace/team-settings/client/use-team-settings'
import type { EvaluationMetric } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { scoreNumber } from '@/lib/profiles/rubric-draft'
import { Plus, Trash2 } from 'lucide-react'

type Props = Pick<
  TeamSettingsController,
  'addScoreAnchor'
  | 'updateScoreAnchor'
  | 'deleteScoreAnchor'
  | 'addCalibrationExample'
  | 'updateCalibrationExample'
  | 'deleteCalibrationExample'
> & { selectedMetric: EvaluationMetric }

export function TeamCriterionCalibration({
  selectedMetric,
  addScoreAnchor,
  updateScoreAnchor,
  deleteScoreAnchor,
  addCalibrationExample,
  updateCalibrationExample,
  deleteCalibrationExample,
}: Props) {
  return (
    <>
      <details className="rounded-[var(--radius-panel)] border border-border bg-card p-4">
        <summary className="cursor-pointer text-base font-semibold">Score anchors</summary>
        <p className="mt-2 text-xs font-semibold text-muted-foreground">
          Optional labels that explain what different score levels mean.
        </p>
        <div className="mt-4 grid min-w-0 gap-3">
          {(selectedMetric.score_anchors ?? []).map((item, index) => (
            <div key={`${item.score}-${index}`} className="grid min-w-0 gap-3 rounded-[var(--radius-control)] bg-muted/40 p-3 @5xl:grid-cols-[minmax(0,0.3fr)_minmax(0,0.4fr)_minmax(0,1fr)_auto]">
              <Input
                aria-label={`Score anchor ${index + 1} score`}
                type="number"
                value={item.score}
                onChange={(event) => updateScoreAnchor(index, { score: scoreNumber(event.target.value, item.score) })}
                className="h-11 rounded-[var(--radius-control)] font-semibold"
              />
              <Input
                aria-label={`Score anchor ${index + 1} label`}
                value={item.label}
                onChange={(event) => updateScoreAnchor(index, { label: event.target.value })}
                placeholder="Label"
                className="h-11 rounded-[var(--radius-control)] font-semibold"
              />
              <Input
                aria-label={`Score anchor ${index + 1} description`}
                value={item.description}
                onChange={(event) => updateScoreAnchor(index, { description: event.target.value })}
                placeholder="Description"
                className="h-11 rounded-[var(--radius-control)] font-semibold"
              />
              <Button type="button" variant="outline" size="icon" aria-label={`Delete score anchor ${index + 1}`} onClick={() => deleteScoreAnchor(index)} className="h-11 w-11 rounded-full">
                <Trash2 className="size-4" />
              </Button>
            </div>
          ))}
          <Button type="button" variant="outline" onClick={addScoreAnchor} className="w-fit rounded-full font-semibold">
            <Plus className="size-4" />
            Add score anchor
          </Button>
        </div>
      </details>
      <details className="rounded-[var(--radius-panel)] border border-border bg-card p-4">
        <summary className="cursor-pointer text-base font-semibold">Calibration examples</summary>
        <p className="mt-2 text-xs font-semibold text-muted-foreground">
          Optional examples that help future AI agents understand scoring expectations.
        </p>
        <div className="mt-4 grid min-w-0 gap-3">
          {(selectedMetric.calibration_examples ?? []).map((item, index) => (
            <div key={item.id || index} className="grid min-w-0 gap-3 rounded-[var(--radius-control)] bg-muted/40 p-3">
              <div className="grid min-w-0 gap-3 @xl:grid-cols-[minmax(0,1fr)_minmax(0,0.3fr)_auto]">
                <Input
                aria-label={`Calibration example ${index + 1} label`}
                  value={item.label}
                  onChange={(event) => updateCalibrationExample(index, { label: event.target.value })}
                  placeholder="Example label"
                  className="h-11 rounded-[var(--radius-control)] font-semibold"
                />
                <Input
                aria-label={`Calibration example ${index + 1} score`}
                  type="number"
                  value={item.score}
                  onChange={(event) => updateCalibrationExample(index, { score: scoreNumber(event.target.value, item.score) })}
                  className="h-11 rounded-[var(--radius-control)] font-semibold"
                />
                <Button type="button" variant="outline" size="icon" aria-label={`Delete calibration example ${index + 1}`} onClick={() => deleteCalibrationExample(index)} className="h-11 w-11 rounded-full">
                  <Trash2 className="size-4" />
                </Button>
              </div>
              <Textarea
                aria-label={`Calibration example ${index + 1} summary`}
                value={item.summary}
                onChange={(event) => updateCalibrationExample(index, { summary: event.target.value })}
                rows={2}
                placeholder="Summary"
                className="rounded-[var(--radius-control)] text-sm font-semibold"
              />
              <Textarea
                aria-label={`Calibration example ${index + 1} evidence`}
                value={item.evidence ?? ''}
                onChange={(event) => updateCalibrationExample(index, { evidence: event.target.value })}
                rows={2}
                placeholder="Evidence"
                className="rounded-[var(--radius-control)] text-sm font-semibold"
              />
              <Textarea
                aria-label={`Calibration example ${index + 1} notes`}
                value={item.notes ?? ''}
                onChange={(event) => updateCalibrationExample(index, { notes: event.target.value })}
                rows={2}
                placeholder="Notes"
                className="rounded-[var(--radius-control)] text-sm font-semibold"
              />
            </div>
          ))}
          <Button type="button" variant="outline" onClick={addCalibrationExample} className="w-fit rounded-full font-semibold">
            <Plus className="size-4" />
            Add calibration example
          </Button>
        </div>
      </details>
    </>
  )
}

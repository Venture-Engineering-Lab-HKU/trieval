'use client'

import { useId, type FormEvent } from 'react'
import type { EvaluationMetric } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'

function ScoreStepper({ id, label, value, min, max, onChange }: {
  id: string
  label: string
  value: number | null
  min: number
  max: number
  onChange: (value: number | null) => void
}) {
  const clamp = (next: number) => Math.min(max, Math.max(min, Math.round(next * 10) / 10))
  return (
    <div className="flex shrink-0 items-center gap-1" role="group" aria-label={label}>
      <Button type="button" variant="outline" size="icon-sm" className="size-9" onClick={() => onChange(clamp((value ?? min) - 0.5))} disabled={value === null || value <= min} aria-label={`Decrease ${label}`}>−</Button>
      <label htmlFor={id} className="sr-only">{label}</label>
      <input id={id} type="number" min={min} max={max} step="0.1" value={value ?? ''} placeholder="—"
        onChange={(event) => onChange(event.target.value === '' ? null : clamp(Number(event.target.value)))}
        className="h-9 w-16 rounded-[0.5rem] border border-foreground bg-card px-1 text-center text-sm font-black tabular-nums outline-none placeholder:text-muted-foreground"
        aria-label={label} aria-describedby={`${id}-hint`} />
      <span id={`${id}-hint`} className="sr-only">Enter a score from {min} to {max}.</span>
      <Button type="button" variant="outline" size="icon-sm" className="size-9" onClick={() => onChange(value === null ? min : clamp(value + 0.5))} disabled={value !== null && value >= max} aria-label={`Increase ${label}`}>+</Button>
    </div>
  )
}

// Presentation only. The route owns drafts, final validation, persistence and redirects.
export function ManualReviewForm({ metrics, scores, onScoreChange, feedbackPros, feedbackCons, feedbackRecommendations, onProsChange, onConsChange, onRecommendationsChange, decision, onDecisionChange, saving, existingEvaluation, onSubmit, onSaveDraft }: {
  metrics: EvaluationMetric[]
  scores: Record<string, number | null>
  onScoreChange: (id: string, value: number | null) => void
  feedbackPros: string
  feedbackCons: string
  feedbackRecommendations: string
  onProsChange: (value: string) => void
  onConsChange: (value: string) => void
  onRecommendationsChange: (value: string) => void
  decision: 'pass' | 'fail'
  onDecisionChange: (value: 'pass' | 'fail') => void
  saving: boolean
  existingEvaluation: boolean
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onSaveDraft: () => void
}) {
  const prefix = useId()
  const missingScores = metrics.filter(metric => typeof scores[metric.id] !== 'number').length
  const missingFeedback = [feedbackPros, feedbackCons, feedbackRecommendations].filter(value => !value.trim()).length
  return (
    <form className="min-w-0" onSubmit={onSubmit} aria-busy={saving}>
      <section aria-labelledby={`${prefix}-scores`}>
        <h3 id={`${prefix}-scores`} className="text-sm font-black">Scores</h3>
        <p className="mt-1 text-xs font-semibold leading-5 text-muted-foreground">1 to 10 for each metric. Each one carries its configured share of the score.</p>
        <div className="mt-2 divide-y divide-border">
          {metrics.map((metric) => {
            const min = metric.min_score ?? ((metric.max_score ?? 7) >= 10 ? 0 : 1)
            const max = metric.max_score ?? 7
            const value = Object.prototype.hasOwnProperty.call(scores, metric.id) ? scores[metric.id] : min
            return (
              <div key={metric.id} className="grid min-h-[5.45rem] min-w-0 gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-xs font-bold text-muted-foreground">{metric.name}</h4>
                    <span className="text-xs font-semibold text-muted-foreground">{metric.weight}%</span>
                  </div>
                  {metric.description ? <p className="mt-1 max-w-[20rem] text-xs font-semibold leading-5 text-muted-foreground">{metric.description}</p> : null}
                </div>
                <ScoreStepper id={`${prefix}-metric-${metric.id}`} label={`${metric.name} score`} value={value} min={min} max={max} onChange={(next) => onScoreChange(metric.id, next)} />
              </div>
            )
          })}
        </div>
      </section>

      <div className="mt-4 space-y-4">
        <Field label="Strengths" required hint="What is working.">{control => <Textarea {...control} value={feedbackPros} onChange={event => onProsChange(event.target.value)} rows={3} />}</Field>
        <Field label="Weaknesses" required hint="What needs attention.">{control => <Textarea {...control} value={feedbackCons} onChange={event => onConsChange(event.target.value)} rows={3} />}</Field>
        <Field label="Recommendations" required hint="The most useful next steps.">{control => <Textarea {...control} value={feedbackRecommendations} onChange={event => onRecommendationsChange(event.target.value)} rows={3} />}</Field>
        <fieldset>
          <legend className="text-xs font-bold">Pass/fail decision</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {(['pass', 'fail'] as const).map(option => (
              <label key={option} className={`flex min-h-12 cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border p-3 ${decision === option ? 'border-foreground bg-muted' : 'border-border bg-card'}`}>
                <input type="radio" name={`${prefix}-decision`} value={option} checked={decision === option} onChange={() => onDecisionChange(option)} className="mt-1 size-4 accent-primary" />
                <span><strong className="block text-xs">{option === 'pass' ? 'Pass' : 'Fail'}</strong><span className="text-[0.6875rem] text-muted-foreground">{option === 'pass' ? 'Recommend it moves forward' : 'Not ready to move forward'}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="sticky bottom-0 mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card py-3">
        <span className="text-xs font-semibold text-muted-foreground">{missingScores} score{missingScores === 1 ? '' : 's'} and {missingFeedback} feedback field{missingFeedback === 1 ? '' : 's'} left</span>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onSaveDraft} disabled={saving}>Save draft</Button>
          <Button type="submit" size="sm" disabled={saving}>{saving ? 'Saving…' : existingEvaluation ? 'Update review' : 'Submit review'}</Button>
        </div>
      </div>
    </form>
  )
}

'use client'

import { useId, type FormEvent } from 'react'
import type { EvaluationMetric } from '@/lib/types'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { ReviewMetricCard } from './review-workspace'

// Presentation only. The route owns drafts, final validation, persistence and redirects.
export function ManualReviewForm({ metrics, scores, onScoreChange, feedbackPros, feedbackCons, feedbackRecommendations, onProsChange, onConsChange, onRecommendationsChange, decision, onDecisionChange, saving, existingEvaluation, onSubmit, onSaveDraft, onBack }: {
  metrics: EvaluationMetric[]
  scores: Record<string, number>
  onScoreChange: (id: string, value: number) => void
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
  onBack: () => void
}) {
  const prefix = useId()
  return <form className="@container min-w-0 space-y-6" onSubmit={onSubmit} aria-busy={saving}>
    <div className="space-y-4">{metrics.map(metric => {
      const min = metric.min_score ?? ((metric.max_score ?? 7) >= 10 ? 0 : 1)
      const max = metric.max_score ?? 7
      return <ReviewMetricCard key={metric.id} title={metric.name} description={metric.description} weightLabel={`Weight ${metric.weight}%`} rangeLabel={`${min}-${max}`}>
        <Field id={`${prefix}-metric-${metric.id}`} label={`Score: ${metric.name}`} hint={`${metric.description || 'Rubric score'}. Range ${min}–${max}; weight ${metric.weight}%.`}>
          {control => <div className="space-y-3"><output htmlFor={control.id} className="inline-block rounded-full bg-success-surface px-3 py-1 text-sm font-semibold text-success">{scores[metric.id] ?? min}</output><input {...control} type="range" min={min} max={max} step="0.1" value={scores[metric.id] ?? min} onChange={event => onScoreChange(metric.id, Number(event.target.value))} className="min-h-11 w-full cursor-pointer accent-primary" /></div>}
        </Field>
      </ReviewMetricCard>
    })}</div>
    <p className="text-sm text-muted-foreground">Strengths, weaknesses and recommendations are required for a final review. Drafts can be incomplete.</p>
    <Field label="Strengths" hint="Explain what is working. Required for final submission.">{control => <Textarea {...control} value={feedbackPros} onChange={event => onProsChange(event.target.value)} rows={4} />}</Field>
    <Field label="Weaknesses" hint="Describe risks and missing evidence. Required for final submission.">{control => <Textarea {...control} value={feedbackCons} onChange={event => onConsChange(event.target.value)} rows={4} />}</Field>
    <Field label="Recommendations" hint="Give actionable next steps. Required for final submission.">{control => <Textarea {...control} value={feedbackRecommendations} onChange={event => onRecommendationsChange(event.target.value)} rows={4} />}</Field>
    <fieldset className="space-y-3"><legend className="text-sm font-semibold">Pass/fail decision</legend><div className="grid gap-2 @sm:grid-cols-2">{(['pass', 'fail'] as const).map(option => <label key={option} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-[var(--radius-control)] border p-4 ${decision === option ? 'border-primary bg-success-surface text-success' : 'border-border bg-card'}`}><input type="radio" name={`${prefix}-decision`} value={option} checked={decision === option} onChange={() => onDecisionChange(option)} className="size-4 accent-primary" /><span>{option === 'pass' ? 'Pass' : 'Fail'}</span></label>)}</div></fieldset>
    <div className="flex flex-wrap gap-2 border-t border-border pt-4">
      <Button type="button" variant="outline" onClick={onSaveDraft} disabled={saving}>Save draft</Button>
      <Button type="button" variant="outline" onClick={onBack}>Back to workspace</Button>
      <Button type="submit" disabled={saving}>{saving ? 'Saving...' : existingEvaluation ? 'Update review' : 'Submit review'}</Button>
    </div>
  </form>
}

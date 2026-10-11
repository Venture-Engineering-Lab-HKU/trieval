'use client'

import type { EvaluationMetric } from '@/lib/types'
import { Card, CardContent } from '@/components/ui/card'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Trash2, ChevronUp, ChevronDown } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'

interface MetricCardProps {
  metric: EvaluationMetric
  onUpdate: (metric: EvaluationMetric) => void
  onDelete: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  canMoveUp: boolean
  canMoveDown: boolean
}

export function MetricCard({ metric, onUpdate, onDelete, onMoveUp, onMoveDown, canMoveUp, canMoveDown }: MetricCardProps) {
  const handleWeightChange = (value: string) => {
    const weight = parseFloat(value) || 0
    onUpdate({ ...metric, weight: Math.max(0, Math.min(100, weight)) })
  }

  return (
    <Card className="@container min-w-0 rounded-[var(--radius-panel)] border-l-4 border-l-primary">
      <CardContent className="space-y-5 p-4 sm:p-5">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <h3 className="min-w-0 flex-1 break-words text-lg font-semibold">{metric.order}. {metric.name || 'Unnamed metric'}</h3>
          <div role="group" aria-label={`Actions for ${metric.name}`} className="flex flex-wrap gap-1">
            <Button type="button" variant="ghost" size="icon" onClick={onMoveUp} disabled={!canMoveUp} aria-label={`Move ${metric.name} up`}><ChevronUp className="size-4" /></Button>
            <Button type="button" variant="ghost" size="icon" onClick={onMoveDown} disabled={!canMoveDown} aria-label={`Move ${metric.name} down`}><ChevronDown className="size-4" /></Button>
            <Button type="button" variant="ghost" size="icon" onClick={onDelete} aria-label={`Delete ${metric.name}`} className="text-destructive hover:bg-danger-surface hover:text-destructive"><Trash2 className="size-4" /></Button>
          </div>
        </div>
        <Field id={`name-${metric.id}`} label="Metric name">
          {(control) => <Input {...control} value={metric.name} onChange={event => onUpdate({ ...metric, name: event.target.value })} placeholder="e.g., Team Quality" />}
        </Field>
        <Field id={`desc-${metric.id}`} label="Description (for LLM evaluation)">
          {(control) => <Textarea {...control} value={metric.description} onChange={event => onUpdate({ ...metric, description: event.target.value })} placeholder="Detailed description to guide the AI evaluator..." rows={3} />}
        </Field>
        <div className="grid min-w-0 gap-4 @sm:grid-cols-[minmax(0,1fr)_120px] @sm:items-center">
          <Field id={`weight-${metric.id}`} label="Weight slider" hint={`${metric.weight}% of the total rubric weight`}>
            {(control) => <input {...control} type="range" min="1" max="100" value={metric.weight}
              onChange={event => handleWeightChange(event.target.value)}
              className="min-h-11 w-full min-w-0 cursor-pointer accent-primary"
              style={{ background: `linear-gradient(to right, var(--success) 0%, var(--success) ${metric.weight}%, var(--muted) ${metric.weight}%, var(--muted) 100%)` }} />}
          </Field>
          <Field id={`weight-number-${metric.id}`} label="Weight (%)">
            {(control) => <Input {...control} type="number" value={metric.weight} onChange={event => handleWeightChange(event.target.value)} min="1" max="100" />}
          </Field>
        </div>
      </CardContent>
    </Card>
  )
}

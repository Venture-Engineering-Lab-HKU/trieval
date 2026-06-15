'use client'

import { EvaluationMetric } from '@/lib/types'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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

export function MetricCard({
  metric,
  onUpdate,
  onDelete,
  onMoveUp,
  onMoveDown,
  canMoveUp,
  canMoveDown,
}: MetricCardProps) {
  const defaultScoreStep = (metric.min_score ?? 0) === 0 && (metric.max_score ?? 10) === 10 ? 0.1 : 1

  const handleWeightChange = (value: string) => {
    const weight = parseFloat(value) || 0
    onUpdate({ ...metric, weight: Math.max(0, Math.min(100, weight)) })
  }

  const handleScoreNumberChange = (
    field: 'min_score' | 'max_score' | 'score_step',
    value: string
  ) => {
    const parsed = Number(value)
    onUpdate({
      ...metric,
      [field]: Number.isFinite(parsed) ? parsed : undefined,
    })
  }

  return (
    <Card className="rounded-2xl border border-gray-200 shadow-lg border-l-4 border-l-[#9fe870]">
      <CardContent className="p-6 md:p-8">
        <div className="flex items-start gap-4">
          {/* Order controls */}
          <div className="flex flex-col gap-1 pt-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={onMoveUp}
              disabled={!canMoveUp}
              className="h-8 w-8 p-0 hover:bg-gray-100 text-gray-600 hover:text-[#0e0f0c]"
            >
              <ChevronUp className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={onMoveDown}
              disabled={!canMoveDown}
              className="h-8 w-8 p-0 hover:bg-gray-100 text-gray-600 hover:text-[#0e0f0c]"
            >
              <ChevronDown className="h-4 w-4" />
            </Button>
          </div>

          {/* Main content */}
          <div className="flex-1 space-y-4">
            {/* Name input */}
            <div>
              <Label htmlFor={`name-${metric.id}`} className="text-sm font-semibold text-[#0e0f0c]">
                Metric Name
              </Label>
              <Input
                id={`name-${metric.id}`}
                value={metric.name}
                onChange={(e) => onUpdate({ ...metric, name: e.target.value })}
                placeholder="e.g., Team Quality"
                className="mt-1 h-12 bg-white border-gray-200 focus-visible:ring-2 focus-visible:ring-[#163300] focus-visible:ring-offset-0"
              />
            </div>

            {/* Description */}
            <div>
              <Label htmlFor={`desc-${metric.id}`} className="text-sm font-semibold text-[#0e0f0c]">
                Description (for LLM evaluation)
              </Label>
              <Textarea
                id={`desc-${metric.id}`}
                value={metric.description}
                onChange={(e) => onUpdate({ ...metric, description: e.target.value })}
                placeholder="Detailed description to guide the AI evaluator..."
                rows={3}
                className="mt-1 bg-white border-gray-200 focus-visible:ring-2 focus-visible:ring-[#163300] focus-visible:ring-offset-0"
              />
            </div>

            {/* Weight slider */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <Label htmlFor={`weight-${metric.id}`} className="text-sm font-semibold text-[#0e0f0c]">
                  Weight
                </Label>
                <span className="text-sm font-bold text-[#9fe870]">{metric.weight}%</span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  id={`weight-${metric.id}`}
                  min="1"
                  max="50"
                  value={metric.weight}
                  onChange={(e) => handleWeightChange(e.target.value)}
                  className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-[#163300]"
                  style={{
                    background: `linear-gradient(to right, #163300 0%, #163300 ${(metric.weight / 50) * 100}%, #E5E7EB ${(metric.weight / 50) * 100}%, #E5E7EB 100%)`
                  }}
                />
                <Input
                  type="number"
                  value={metric.weight}
                  onChange={(e) => handleWeightChange(e.target.value)}
                  min="1"
                  max="50"
                  className="w-20 text-center h-10 border-gray-200 focus-visible:ring-2 focus-visible:ring-[#163300] focus-visible:ring-offset-0"
                />
              </div>
            </div>

            <div>
              <Label className="text-sm font-semibold text-[#0e0f0c]">
                Score Scale
              </Label>
              <div className="mt-2 grid gap-3 sm:grid-cols-3">
                <div>
                  <Label htmlFor={`min-score-${metric.id}`} className="text-xs font-semibold text-gray-600">
                    Minimum
                  </Label>
                  <Input
                    id={`min-score-${metric.id}`}
                    type="number"
                    value={metric.min_score ?? 0}
                    onChange={(e) => handleScoreNumberChange('min_score', e.target.value)}
                    className="mt-1 h-10 border-gray-200 bg-white text-center focus-visible:ring-2 focus-visible:ring-[#163300] focus-visible:ring-offset-0"
                  />
                </div>
                <div>
                  <Label htmlFor={`max-score-${metric.id}`} className="text-xs font-semibold text-gray-600">
                    Maximum
                  </Label>
                  <Input
                    id={`max-score-${metric.id}`}
                    type="number"
                    value={metric.max_score ?? 10}
                    onChange={(e) => handleScoreNumberChange('max_score', e.target.value)}
                    className="mt-1 h-10 border-gray-200 bg-white text-center focus-visible:ring-2 focus-visible:ring-[#163300] focus-visible:ring-offset-0"
                  />
                </div>
                <div>
                  <Label htmlFor={`score-step-${metric.id}`} className="text-xs font-semibold text-gray-600">
                    Step
                  </Label>
                  <Input
                    id={`score-step-${metric.id}`}
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={metric.score_step ?? defaultScoreStep}
                    onChange={(e) => handleScoreNumberChange('score_step', e.target.value)}
                    className="mt-1 h-10 border-gray-200 bg-white text-center focus-visible:ring-2 focus-visible:ring-[#163300] focus-visible:ring-offset-0"
                  />
                  <p className="mt-1 text-[11px] font-semibold text-gray-500">Use 1 for whole numbers, 0.1 for decimals.</p>
                </div>
              </div>
            </div>
          </div>

          {/* Delete button */}
          <Button
            variant="ghost"
            size="sm"
            onClick={onDelete}
            className="text-red-500 hover:text-red-700 hover:bg-red-50"
          >
            <Trash2 className="h-5 w-5" />
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

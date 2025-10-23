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
  const handleWeightChange = (value: string) => {
    const weight = parseFloat(value) || 0
    onUpdate({ ...metric, weight: Math.max(0, Math.min(100, weight)) })
  }

  return (
    <Card className="rounded-2xl border border-gray-200 shadow-lg border-l-4 border-l-[#0FA4AF]">
      <CardContent className="p-6 md:p-8">
        <div className="flex items-start gap-4">
          {/* Order controls */}
          <div className="flex flex-col gap-1 pt-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={onMoveUp}
              disabled={!canMoveUp}
              className="h-8 w-8 p-0 hover:bg-gray-100 text-gray-600 hover:text-[#003135]"
            >
              <ChevronUp className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={onMoveDown}
              disabled={!canMoveDown}
              className="h-8 w-8 p-0 hover:bg-gray-100 text-gray-600 hover:text-[#003135]"
            >
              <ChevronDown className="h-4 w-4" />
            </Button>
          </div>

          {/* Main content */}
          <div className="flex-1 space-y-4">
            {/* Name input */}
            <div>
              <Label htmlFor={`name-${metric.id}`} className="text-sm font-semibold text-[#003135]">
                Metric Name
              </Label>
              <Input
                id={`name-${metric.id}`}
                value={metric.name}
                onChange={(e) => onUpdate({ ...metric, name: e.target.value })}
                placeholder="e.g., Team Quality"
                className="mt-1 h-12 bg-white border-gray-200 focus-visible:ring-2 focus-visible:ring-[#024950] focus-visible:ring-offset-0"
              />
            </div>

            {/* Description */}
            <div>
              <Label htmlFor={`desc-${metric.id}`} className="text-sm font-semibold text-[#003135]">
                Description (for LLM evaluation)
              </Label>
              <Textarea
                id={`desc-${metric.id}`}
                value={metric.description}
                onChange={(e) => onUpdate({ ...metric, description: e.target.value })}
                placeholder="Detailed description to guide the AI evaluator..."
                rows={3}
                className="mt-1 bg-white border-gray-200 focus-visible:ring-2 focus-visible:ring-[#024950] focus-visible:ring-offset-0"
              />
            </div>

            {/* Weight slider */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <Label htmlFor={`weight-${metric.id}`} className="text-sm font-semibold text-[#003135]">
                  Weight
                </Label>
                <span className="text-sm font-bold text-[#0FA4AF]">{metric.weight}%</span>
              </div>
              <div className="flex items-center gap-3">
                <input
                  type="range"
                  id={`weight-${metric.id}`}
                  min="1"
                  max="50"
                  value={metric.weight}
                  onChange={(e) => handleWeightChange(e.target.value)}
                  className="flex-1 h-2 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-[#024950]"
                  style={{
                    background: `linear-gradient(to right, #024950 0%, #024950 ${(metric.weight / 50) * 100}%, #E5E7EB ${(metric.weight / 50) * 100}%, #E5E7EB 100%)`
                  }}
                />
                <Input
                  type="number"
                  value={metric.weight}
                  onChange={(e) => handleWeightChange(e.target.value)}
                  min="1"
                  max="50"
                  className="w-20 text-center h-10 border-gray-200 focus-visible:ring-2 focus-visible:ring-[#024950] focus-visible:ring-offset-0"
                />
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

'use client'

import { EvaluationMetric } from '@/lib/types'
import { CheckCircle2, AlertTriangle, XCircle } from 'lucide-react'

interface WeightValidatorProps {
  metrics: EvaluationMetric[]
}

export function WeightValidator({ metrics }: WeightValidatorProps) {
  const totalWeight = metrics.reduce((sum, m) => sum + m.weight, 0)
  const isValid = Math.abs(totalWeight - 100) < 0.01
  const difference = 100 - totalWeight

  let status: 'valid' | 'warning' | 'error'
  let statusColor: string
  let statusIcon: React.ReactNode

  if (isValid) {
    status = 'valid'
    statusColor = 'bg-[#0FA4AF]'
    statusIcon = <CheckCircle2 className="h-5 w-5 text-[#0FA4AF]" />
  } else if (Math.abs(difference) <= 5) {
    status = 'warning'
    statusColor = 'bg-amber-500'
    statusIcon = <AlertTriangle className="h-5 w-5 text-amber-600" />
  } else {
    status = 'error'
    statusColor = 'bg-red-500'
    statusIcon = <XCircle className="h-5 w-5 text-red-600" />
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-[#003135]">Weight Distribution</h3>
        <div className="flex items-center gap-2">
          {statusIcon}
          <span className="text-sm font-bold text-[#003135]">{totalWeight.toFixed(1)}% / 100%</span>
        </div>
      </div>

      {/* Progress bar */}
      <div className="relative w-full h-4 bg-gray-200 rounded-full overflow-hidden shadow-inner">
        <div
          className={`h-full transition-all duration-300 ${statusColor}`}
          style={{ width: `${Math.min(totalWeight, 100)}%` }}
        />
        {totalWeight > 100 && (
          <div
            className="absolute top-0 h-full bg-red-700 opacity-50"
            style={{
              left: '100%',
              width: `${totalWeight - 100}%`,
            }}
          />
        )}
      </div>

      {/* Status message */}
      <div>
        {isValid && (
          <p className="text-sm text-[#0FA4AF] font-semibold">
            ✓ Weights sum to 100% - Ready to save!
          </p>
        )}
        {status === 'warning' && difference > 0 && (
          <p className="text-sm text-amber-600 font-semibold">
            ⚠ Need {difference.toFixed(1)}% more weight
          </p>
        )}
        {status === 'warning' && difference < 0 && (
          <p className="text-sm text-amber-600 font-semibold">
            ⚠ Reduce weight by {Math.abs(difference).toFixed(1)}%
          </p>
        )}
        {status === 'error' && difference > 0 && (
          <p className="text-sm text-red-600 font-semibold">
            ✗ Need {difference.toFixed(1)}% more weight
          </p>
        )}
        {status === 'error' && difference < 0 && (
          <p className="text-sm text-red-600 font-semibold">
            ✗ Reduce weight by {Math.abs(difference).toFixed(1)}%
          </p>
        )}
      </div>
    </div>
  )
}

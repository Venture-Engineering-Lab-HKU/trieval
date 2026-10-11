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
    statusColor = 'bg-success'
    statusIcon = <CheckCircle2 className="h-5 w-5 text-success" />
  } else if (Math.abs(difference) <= 5) {
    status = 'warning'
    statusColor = 'bg-warning'
    statusIcon = <AlertTriangle className="h-5 w-5 text-warning-foreground" />
  } else {
    status = 'error'
    statusColor = 'bg-destructive'
    statusIcon = <XCircle className="h-5 w-5 text-destructive" />
  }

  return (
    <div role="status" aria-live="polite" className="min-w-0 space-y-3">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-foreground">Weight Distribution</h3>
        <div className="flex items-center gap-2">
          {statusIcon}
          <span className="text-sm font-bold text-foreground">{totalWeight.toFixed(1)}% / 100%</span>
        </div>
      </div>

      {/* Progress bar */}
      <div aria-hidden="true" className="relative w-full h-4 bg-muted rounded-full overflow-hidden shadow-inner">
        <div
          className={`h-full transition-all duration-300 ${statusColor}`}
          style={{ width: `${Math.min(totalWeight, 100)}%` }}
        />
        {totalWeight > 100 && (
          <div
            className="absolute top-0 h-full bg-destructive opacity-50"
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
          <p className="text-sm text-success font-semibold">
            ✓ Weights sum to 100% - Ready to save!
          </p>
        )}
        {status === 'warning' && difference > 0 && (
          <p className="rounded-[var(--radius-control)] bg-warning p-3 text-sm text-warning-foreground font-semibold">
            ⚠ Need {difference.toFixed(1)}% more weight
          </p>
        )}
        {status === 'warning' && difference < 0 && (
          <p className="rounded-[var(--radius-control)] bg-warning p-3 text-sm text-warning-foreground font-semibold">
            ⚠ Reduce weight by {Math.abs(difference).toFixed(1)}%
          </p>
        )}
        {status === 'error' && difference > 0 && (
          <p className="text-sm text-destructive font-semibold">
            ✗ Need {difference.toFixed(1)}% more weight
          </p>
        )}
        {status === 'error' && difference < 0 && (
          <p className="text-sm text-destructive font-semibold">
            ✗ Reduce weight by {Math.abs(difference).toFixed(1)}%
          </p>
        )}
      </div>
    </div>
  )
}

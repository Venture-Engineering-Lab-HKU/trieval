'use client'

import { Button } from '@/components/ui/button'
import { REPORT_OUTPUT_OPTIONS, type ReportOutputField } from '@/lib/evaluation/reports/display-preferences'
import { cn } from '@/lib/utils'

export function ReportDisplayFieldPicker({
  visibleFields,
  onToggle,
  showHeading = true,
  className,
}: {
  visibleFields: ReportOutputField[]
  onToggle: (field: ReportOutputField) => void
  showHeading?: boolean
  className?: string
}) {
  return (
    <section className={cn('min-w-0', className)} aria-label="Report display">
      {showHeading ? <h3 className="text-sm font-extrabold">Report display</h3> : null}
      <p className={cn('max-w-3xl text-sm font-medium leading-5 text-muted-foreground', showHeading && 'mt-1')}>
        Scores and all 26 criteria always stay visible. Turn off an active option to hide that optional section.
      </p>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Optional report sections">
        {REPORT_OUTPUT_OPTIONS.map(({ value, label }) => {
          const active = visibleFields.includes(value)
          return (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={active ? 'default' : 'outline'}
              aria-pressed={active}
              onClick={() => onToggle(value)}
            >
              {label}
            </Button>
          )
        })}
      </div>
      <p className="mt-2 text-xs font-semibold text-muted-foreground">
        Display only—your complete evaluation is still generated and saved.
      </p>
    </section>
  )
}

import { cva } from 'class-variance-authority'
import { cn } from '@/lib/utils'

export type SegmentedFilterOption = {
  value: string
  label: string
  count?: number
}

const segmentedFilterOptionVariants = cva(
  'inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-[0.55rem] px-2.5 py-1.5 text-[0.8125rem] font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
  {
    variants: {
      active: {
        true: 'bg-secondary text-primary-foreground',
        false: '',
      },
    },
    defaultVariants: { active: false },
  }
)

export function SegmentedFilter({ options, value, onChange, label, className }: {
  options: SegmentedFilterOption[]
  value: string
  onChange: (value: string) => void
  label: string
  className?: string
}) {
  return (
    <div className={cn('flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[var(--radius-control)] bg-muted p-1', className)} role="group" aria-label={label}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            className={segmentedFilterOptionVariants({ active })}
            onClick={() => onChange(option.value)}
          >
            <span>{option.label}</span>
            {option.count !== undefined ? <span aria-label={`${option.count} results`}>{option.count}</span> : null}
          </button>
        )
      })}
    </div>
  )
}

export { segmentedFilterOptionVariants }

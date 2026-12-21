import { cn } from '@/lib/utils'

export type PillFilterOption<T extends string> = { value: T; label: string; count?: number }

/** A row of pill filters: the chosen one is solid black. Counts show only when given. */
export function PillFilter<T extends string>({ label, options, value, onChange, className }: {
  label: string
  options: ReadonlyArray<PillFilterOption<T>>
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap gap-1.5', className)}>
      {options.map(option => (
        <button key={option.value} type="button" aria-pressed={value === option.value} onClick={() => onChange(option.value)}
          className={cn('h-9 rounded-full px-3.5 text-[0.8125rem] font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', value === option.value ? 'bg-foreground text-background' : 'bg-muted text-foreground hover:bg-neutral-surface')}>
          {option.label}{option.count === undefined ? null : <> <span className="opacity-75">{option.count}</span></>}
        </button>
      ))}
    </div>
  )
}

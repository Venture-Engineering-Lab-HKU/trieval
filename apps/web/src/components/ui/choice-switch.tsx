import { cn } from '@/lib/utils'

export type ChoiceSwitchOption<T extends string> = { value: T; label: string; ariaLabel?: string }

/** One choice out of a few, side by side: the chosen one is solid black. */
export function ChoiceSwitch<T extends string>({ label, options, value, onChange, compact = false, disabled = false, className }: {
  label: string
  options: ReadonlyArray<ChoiceSwitchOption<T>>
  value: T | null
  onChange: (value: T) => void
  /** Narrow, equal-width choices, for a short scale such as 1 to 5. */
  compact?: boolean
  disabled?: boolean
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn('inline-flex max-w-full flex-wrap gap-1 self-start justify-self-start rounded-[0.875rem] bg-muted p-1', className)}>
      {options.map(option => (
        <button key={option.value} type="button" aria-pressed={value === option.value} aria-label={option.ariaLabel} disabled={disabled} onClick={() => onChange(option.value)}
          className={cn('h-10 rounded-[0.625rem] text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60', compact ? 'w-11 font-extrabold' : 'px-4 font-bold', value === option.value ? 'bg-foreground text-background' : 'text-foreground hover:bg-card')}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

'use client'

import { useId } from 'react'
import { Button } from './button'
import { cn } from '@/lib/utils'

// Presentation only: callers own the allowed values and selection/reset policy.
export function OptionCards<T extends string>({ value, onChange, options, columnsClassName = 'md:grid-cols-3', compactMobile = false, label = 'Options' }: {
  value: T; onChange: (value: T) => void; options: Array<{ value: T; label: string; description: string }>; columnsClassName?: string; compactMobile?: boolean; label?: string
}) {
  const prefix = useId()
  // Keep supported legacy prop values, using the actual pane width for them.
  const columns = columnsClassName === 'md:grid-cols-2' ? '@sm:grid-cols-2' : columnsClassName === 'md:grid-cols-3' ? '@lg:grid-cols-3' : columnsClassName
  return <div role="group" aria-label={label} className={cn('grid min-w-0 gap-3', columns)} data-compact={compactMobile || undefined}>
    {options.map((option, index) => <Button key={option.value} type="button" variant="outline" aria-pressed={option.value === value} aria-labelledby={`${prefix}-${index}-label`} aria-describedby={`${prefix}-${index}-description`} onClick={() => onChange(option.value)} className={cn('h-auto min-h-11 max-w-full flex-col items-start whitespace-normal break-words px-4 py-3 text-left', option.value === value && 'border-foreground bg-card text-foreground shadow-[inset_0_0_0_0.5px_var(--foreground)] hover:bg-card')}>
      <span id={`${prefix}-${index}-label`} className="font-bold">{option.label}</span><span id={`${prefix}-${index}-description`} className="text-sm font-semibold leading-5 text-muted-foreground">{option.description}</span>
    </Button>)}
  </div>
}

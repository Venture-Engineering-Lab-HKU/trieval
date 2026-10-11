import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

// Deliberately native: this control has no body portal, so it also works inside
// the native modal's inert/top-layer boundary without a second popup lifecycle.
export function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return (
    <select
      className={cn('min-h-11 w-full min-w-0 rounded-[var(--radius-control)] border border-input bg-card px-3 py-2 text-base text-card-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-sm', className)}
      {...props}
    />
  )
}

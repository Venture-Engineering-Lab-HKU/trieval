import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export function SectionHeading({ title, description, actions, level = 2, className }: {
  title: string
  description?: ReactNode
  actions?: ReactNode
  level?: 2 | 3
  className?: string
}) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <div className={cn('flex min-w-0 flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between', className)}>
      <div className="min-w-0 flex-1">
        <Heading className={cn('break-words font-semibold leading-tight', level === 2 ? 'text-xl sm:text-2xl' : 'text-lg')}>{title}</Heading>
        {description ? <div className="mt-2 max-w-prose text-sm leading-6 text-muted-foreground">{description}</div> : null}
      </div>
      {actions ? <div className="flex max-w-full flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  )
}

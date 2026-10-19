import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type StatStripItem = {
  label: string
  value: ReactNode
  detail?: ReactNode
  tone?: 'default' | 'danger' | 'success'
}

export function StatStrip({ items, className }: { items: StatStripItem[]; className?: string }) {
  return (
    <dl className={cn(
      'grid min-h-[5.875rem] min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card',
      items.length === 2 ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4',
      className
    )}>
      {items.map((item) => (
        <div key={item.label} className="min-w-0 border-border p-5 [&:not(:nth-child(2n+1))]:border-l lg:[&:not(:first-child)]:border-l">
          <dt className="text-[0.6875rem] font-semibold text-muted-foreground">{item.label}</dt>
          <dd className={cn(
            'mt-1 flex min-w-0 flex-wrap items-baseline gap-x-2 text-2xl font-black leading-none tracking-[-0.04em] tabular-nums',
            item.tone === 'danger' && 'text-destructive',
            item.tone === 'success' && 'text-success'
          )}>
            <span>{item.value}</span>
            {item.detail ? <span className="text-[0.6875rem] font-medium tracking-normal text-muted-foreground">{item.detail}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  )
}

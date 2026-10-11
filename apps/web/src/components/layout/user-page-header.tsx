import type { ReactNode } from 'react'
import { PageHeader, type PageHeaderProps } from './page-header'
import { cn } from '@/lib/utils'

type HeaderTone = 'light' | 'dark'

export function UserPageHeader(props: PageHeaderProps) {
  return <PageHeader {...props} />
}

export function UserPageHeaderStats({
  items,
  columnsClassName = 'grid-cols-3',
  tone = 'light',
}: {
  items: Array<{ label: string; value: ReactNode; tone?: 'default' | 'success' | 'warning' }>
  columnsClassName?: string
  tone?: HeaderTone
}) {
  const isDark = tone === 'dark'

  return (
    <dl className={cn('grid min-w-0 gap-2', columnsClassName)}>
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            'min-w-0 rounded-[var(--radius-control)] px-3 py-2',
            isDark && item.tone === 'success' && 'bg-primary text-primary-foreground',
            item.tone === 'warning' && 'bg-warning text-warning-foreground',
            isDark && item.tone !== 'success' && item.tone !== 'warning' && 'border border-background/15 bg-background/10 text-background',
            !isDark && item.tone === 'success' && 'bg-success-surface text-success',
            !isDark && item.tone !== 'success' && item.tone !== 'warning' && 'bg-muted/40 text-foreground'
          )}
        >
          <dt
            className={cn(
              'break-words text-xs font-semibold uppercase tracking-wide',
              isDark && item.tone === 'success' && 'text-primary-foreground',
              item.tone === 'warning' && 'text-warning-foreground',
              isDark && item.tone !== 'success' && item.tone !== 'warning' && 'text-background/75',
              !isDark && item.tone === 'success' && 'text-success',
              !isDark && item.tone !== 'success' && item.tone !== 'warning' && 'text-muted-foreground'
            )}
          >
            {item.label}
          </dt>
          <dd className="mt-1 break-words text-lg font-semibold leading-6">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}

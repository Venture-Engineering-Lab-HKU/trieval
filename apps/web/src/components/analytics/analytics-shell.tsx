'use client'

import type { ReactNode } from 'react'
import { PageState } from '@/components/layout/page-state'
import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader, type PageHeaderProps } from '@/components/layout/page-header'
import { SectionHeading } from '@/components/layout/section-heading'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const analyticsTooltipStyle = {
  borderRadius: 'var(--radius-control)',
  border: '1px solid var(--border)',
  background: 'var(--card)',
  color: 'var(--card-foreground)',
  fontSize: 13,
} as const

export function AnalyticsPageShell({ children, maxWidthClassName }: { children: ReactNode; maxWidthClassName?: string }) {
  return <PageFrame width="wide" maxWidthClassName={maxWidthClassName}><div className="@container min-w-0 space-y-6">{children}</div></PageFrame>
}

export function AnalyticsHero(props: PageHeaderProps) {
  return <PageHeader {...props} />
}

export function AnalyticsMetricGrid({
  children,
  columnsClassName = 'grid-cols-2 @lg:grid-cols-3 @5xl:grid-cols-6',
}: {
  children: ReactNode
  columnsClassName?: string
}) {
  return <div className={cn('grid min-w-0 gap-3', columnsClassName)}>{children}</div>
}

export function AnalyticsMetricCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string
  value: string
  detail?: string
  icon?: ReactNode
}) {
  return (
    <dl className="min-w-0 rounded-[var(--radius-control)] bg-muted/40 p-4">
      <div className="flex min-w-0 items-start justify-between gap-3">
        <dt className="min-w-0 break-words text-xs font-semibold uppercase text-muted-foreground">{label}</dt>
        {icon ? <span aria-hidden="true" className="shrink-0 text-muted-foreground">{icon}</span> : null}
      </div>
      <dd className="mt-2 break-words text-2xl font-semibold leading-tight">{value}</dd>
      {detail ? <dd className="mt-1 break-words text-xs text-muted-foreground">{detail}</dd> : null}
    </dl>
  )
}

export function AnalyticsChartPanel({
  title,
  subtitle,
  children,
}: {
  title: string
  subtitle: string
  children: ReactNode
}) {
  return (
    <section className="@container min-w-0 rounded-[var(--radius-panel)] border border-border bg-card text-card-foreground">
      <SectionHeading title={title} description={subtitle} className="border-b border-border px-5 py-4" />
      <div className="min-w-0 p-5">{children}</div>
    </section>
  )
}

export function AnalyticsEmptyChart({
  message = 'No data for this time range.',
  heightClassName = 'h-[280px]',
}: {
  message?: string
  heightClassName?: string
}) {
  return (
    <div className={cn('flex min-w-0 items-center justify-center rounded-[var(--radius-control)] bg-muted/40 p-4', heightClassName)}>
      <p className="break-words text-sm text-muted-foreground">{message}</p>
    </div>
  )
}

export function AnalyticsUnavailableState({
  title = 'Analytics unavailable',
  description,
}: {
  title?: string
  description: string
}) {
  return (
    <PageState kind="unavailable" title={title} description={description} />
  )
}

export function AnalyticsRangeTabs<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T
  onChange: (value: T) => void
  options: Array<{ value: T; label: string; icon?: ReactNode }>
}) {
  return (
    <fieldset className="min-w-0 rounded-[var(--radius-control)] border border-border bg-muted/40 p-1">
      <legend className="sr-only">Time range</legend>
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        {options.map((option) => (
          <Button
            key={option.value}
            type="button"
            size="sm"
            variant={value === option.value ? 'default' : 'ghost'}
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
          >
            {option.icon ? <span aria-hidden="true">{option.icon}</span> : null}
            {option.label}
          </Button>
        ))}
      </div>
    </fieldset>
  )
}

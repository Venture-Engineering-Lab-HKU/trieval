'use client'

import type { ReactNode } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export const analyticsTooltipStyle = {
  borderRadius: 18,
  border: '1px solid rgba(14,15,12,0.12)',
  fontSize: 13,
} as const

export function AnalyticsPageShell({
  children,
  maxWidthClassName = 'max-w-[1760px]',
}: {
  children: ReactNode
  maxWidthClassName?: string
}) {
  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <main className={cn('mx-auto w-full space-y-5', maxWidthClassName)}>
        {children}
      </main>
    </div>
  )
}

export function AnalyticsHero({
  eyebrow,
  title,
  description,
  actions,
  children,
}: {
  eyebrow?: ReactNode
  title: string
  description?: string
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <section className="rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-6">
      <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div>
          {eyebrow ? <div>{eyebrow}</div> : null}
          <h1 className="mt-3 text-4xl font-black leading-none tracking-normal md:text-5xl">{title}</h1>
          {description ? (
            <p className="mt-3 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
              {description}
            </p>
          ) : null}
        </div>
        {actions}
      </div>
      {children ? <div className="mt-6">{children}</div> : null}
    </section>
  )
}

export function AnalyticsMetricGrid({
  children,
  columnsClassName = 'md:grid-cols-3 xl:grid-cols-6',
}: {
  children: ReactNode
  columnsClassName?: string
}) {
  return <div className={cn('grid gap-3', columnsClassName)}>{children}</div>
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
    <div className="rounded-[20px] bg-[#fbfcf8] p-4">
      <div className="flex items-center justify-between gap-3 text-[#454745]">
        <div className="text-xs font-black uppercase">{label}</div>
        {icon}
      </div>
      <div className="mt-2 truncate text-3xl font-black leading-none">{value}</div>
      {detail ? <div className="mt-1 text-xs font-bold text-[#454745]">{detail}</div> : null}
    </div>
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
    <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
      <h2 className="text-2xl font-black">{title}</h2>
      <p className="mt-1 text-sm font-semibold text-[#454745]">{subtitle}</p>
      <div className="mt-5">{children}</div>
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
    <div className={cn('flex items-center justify-center rounded-[22px] bg-[#fbfcf8]', heightClassName)}>
      <p className="text-sm font-semibold text-[#454745]">{message}</p>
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
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c]">
      <Card className="mx-auto max-w-3xl rounded-[28px]">
        <CardContent className="p-8 text-center">
          <h1 className="text-3xl font-black">{title}</h1>
          <p className="mt-2 text-sm font-semibold text-[#454745]">{description}</p>
        </CardContent>
      </Card>
    </div>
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
    <div className="flex shrink-0 items-center rounded-[20px] bg-[#fbfcf8] p-1 ring-1 ring-[rgba(14,15,12,0.10)]">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={cn(
            'flex items-center gap-1.5 rounded-[16px] px-4 py-2 text-sm font-black transition',
            value === option.value
              ? 'bg-[#9fe870] text-[#163300]'
              : 'text-[#454745] hover:text-[#0e0f0c]'
          )}
        >
          {option.icon}
          {option.label}
        </button>
      ))}
    </div>
  )
}

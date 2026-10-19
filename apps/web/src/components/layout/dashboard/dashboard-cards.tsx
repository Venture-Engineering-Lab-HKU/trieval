'use client'

import { useId, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export function DashboardStat({ label, value, suffix, tone = 'default' }: {
  label: string
  value: ReactNode
  suffix?: string
  tone?: 'default' | 'success'
}) {
  return (
    <div className="flex min-h-[5.875rem] min-w-0 flex-col justify-center px-[1.375rem] py-4">
      <dt className="text-[0.8125rem] font-bold leading-[1.125rem] text-muted-foreground">{label}</dt>
      <dd className={cn('mt-0.5 flex min-w-0 items-baseline gap-1.5 text-[1.75rem] font-black leading-[2.125rem] tracking-[-0.03em]', tone === 'success' && 'text-success')}>
        <span className="break-words">{value}</span>
        {suffix ? <span className="text-[0.8125rem] font-bold text-muted-foreground">{suffix}</span> : null}
      </dd>
    </div>
  )
}

export function DashboardChartPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex min-h-[22rem] min-w-0 flex-col overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card px-[1.375rem] pb-5 pt-[1.125rem] xl:min-h-0">
      <h2 className="text-base font-extrabold leading-[1.375rem]">{title}</h2>
      <div className="mt-[1.125rem] min-h-[17rem] flex-1 xl:min-h-0">{children}</div>
    </section>
  )
}

export function DashboardVerticalBars({ rows }: { rows: Array<{ key: string; label: string; value: number }> }) {
  if (!rows.length) return <p className="text-xs text-muted-foreground">No scored submissions yet.</p>
  return (
    <div className="grid h-full min-h-[17rem] grid-cols-[1.25rem_minmax(0,1fr)] grid-rows-[minmax(0,1fr)_1.25rem] gap-x-2 xl:min-h-0" role="img" aria-label="Average score by month">
      <div aria-hidden="true" className="relative row-start-1 text-[0.6875rem] font-semibold text-muted-foreground">
        <span className="absolute -top-1 right-0">10</span>
        <span className="absolute right-0 top-1/2 -translate-y-1/2">5</span>
        <span className="absolute -bottom-1 right-0">0</span>
      </div>
      <div className="relative col-start-2 row-start-1">
        <span aria-hidden="true" className="absolute inset-x-0 top-0 border-t border-border" />
        <span aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-border" />
        <div className="absolute inset-0 flex items-end gap-3">
          {rows.map((row, index) => (
            <div key={row.key} className="flex h-full min-w-0 flex-1 items-end justify-center">
              <span className="sr-only">{row.label}: {row.value.toFixed(1)}</span>
              <span aria-hidden="true" className={cn('w-[36%] min-w-5 max-w-9 rounded-t-[0.25rem]', index === rows.length - 1 ? 'bg-foreground' : 'bg-input')} style={{ height: `${Math.max(3, Math.min(100, row.value * 10))}%` }} />
            </div>
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="col-start-2 row-start-2 flex gap-3 border-t border-border pt-1.5">
        {rows.map(row => <span key={row.key} className="min-w-0 flex-1 text-center text-xs font-semibold leading-none text-muted-foreground">{row.label}</span>)}
      </div>
    </div>
  )
}

export function DashboardHorizontalBars({ rows }: { rows: Array<{ label: string; value: number }> }) {
  const max = Math.max(1, ...rows.map(row => row.value))
  if (!rows.length) return <p className="text-xs text-muted-foreground">No submission activity yet.</p>
  return (
    <dl className="grid h-full content-around gap-4 py-1">
      {rows.map(row => (
        <div key={row.label} className="grid grid-cols-[7.5rem_minmax(0,1fr)_2rem] items-center gap-3.5">
          <dt className="break-words text-sm font-bold">{row.label}</dt>
          <dd className="h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-foreground" style={{ width: `${Math.max(4, (row.value / max) * 100)}%` }} /></dd>
          <dd className="text-right text-sm font-extrabold">{row.value}</dd>
        </div>
      ))}
    </dl>
  )
}

export function DashboardWorkItem({ title, detail, href, status, tone = 'default' }: {
  title: string
  detail: string
  href: string
  status: string
  tone?: 'default' | 'success' | 'danger'
}) {
  const id = useId()
  return (
    <Link href={href} aria-labelledby={`${id}-title`} aria-describedby={`${id}-detail ${id}-status`}
      className="group grid min-h-[3.25rem] min-w-0 grid-cols-[minmax(0,1fr)_auto_2rem] items-center gap-3 rounded-[0.875rem] px-3 py-2 text-foreground outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <span className="min-w-0">
        <strong id={`${id}-title`} className="block break-words text-[0.9375rem] font-bold leading-5">{title}</strong>
        <span id={`${id}-detail`} className="sr-only">{detail}</span>
      </span>
      <span id={`${id}-status`} className={cn('text-[0.8125rem] font-bold', tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-destructive' : 'text-muted-foreground')}>{status}</span>
      <span className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground" aria-hidden="true"><ArrowUpRight className="size-4" /></span>
    </Link>
  )
}

export function DashboardNavigationCard({ title, description, href, icon }: {
  title: string; description: string; href: string; icon: ReactNode
}) {
  const id = useId()
  return (
    <Link href={href} aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
      className="group block min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4 text-card-foreground outline-none transition hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <span aria-hidden="true" className="flex items-center justify-between gap-4"><span className="grid size-10 place-items-center rounded-full bg-secondary">{icon}</span><ArrowUpRight className="size-4" /></span>
      <h3 id={`${id}-title`} className="mt-3 break-words text-sm font-bold">{title}</h3>
      <p id={`${id}-description`} className="mt-1 break-words text-xs leading-5 text-muted-foreground">{description}</p>
    </Link>
  )
}

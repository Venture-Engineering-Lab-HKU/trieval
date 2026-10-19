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
    <div className="min-w-0 px-4 py-3.5 sm:px-5">
      <dt className="text-[0.6875rem] font-semibold text-muted-foreground">{label}</dt>
      <dd className={cn('mt-1 flex min-w-0 items-baseline gap-1.5 text-xl font-extrabold tracking-[-0.03em]', tone === 'success' && 'text-success')}>
        <span className="break-words">{value}</span>
        {suffix ? <span className="text-[0.6875rem] font-semibold text-muted-foreground">{suffix}</span> : null}
      </dd>
    </div>
  )
}

export function DashboardChartPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-5">
      <h2 className="text-xs font-bold">{title}</h2>
      <div className="mt-5 min-h-52">{children}</div>
    </section>
  )
}

export function DashboardVerticalBars({ rows }: { rows: Array<{ key: string; label: string; value: number }> }) {
  const max = Math.max(1, ...rows.map(row => row.value))
  if (!rows.length) return <p className="text-xs text-muted-foreground">No scored submissions yet.</p>
  return (
    <div className="flex h-52 items-end gap-3 border-b border-border px-2 pt-4" role="img" aria-label="Average score by month">
      {rows.map((row, index) => (
        <div key={row.key} className="flex h-full min-w-0 flex-1 flex-col justify-end gap-2 text-center">
          <span className="sr-only">{row.label}: {row.value.toFixed(1)}</span>
          <span aria-hidden="true" className={cn('mx-auto w-full max-w-10 rounded-t-sm', index === rows.length - 1 ? 'bg-foreground' : 'bg-input')} style={{ height: `${Math.max(8, (row.value / max) * 88)}%` }} />
          <span className="text-[0.625rem] font-semibold text-muted-foreground">{row.label}</span>
        </div>
      ))}
    </div>
  )
}

export function DashboardHorizontalBars({ rows }: { rows: Array<{ label: string; value: number }> }) {
  const max = Math.max(1, ...rows.map(row => row.value))
  if (!rows.length) return <p className="text-xs text-muted-foreground">No submission activity yet.</p>
  return (
    <dl className="grid gap-5">
      {rows.map(row => (
        <div key={row.label} className="grid grid-cols-[6.75rem_minmax(0,1fr)_2rem] items-center gap-3">
          <dt className="break-words text-[0.6875rem] font-semibold">{row.label}</dt>
          <dd className="h-1.5 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-foreground" style={{ width: `${Math.max(4, (row.value / max) * 100)}%` }} /></dd>
          <dd className="text-right text-[0.6875rem] font-bold">{row.value}</dd>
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
      className="group grid min-w-0 grid-cols-[minmax(0,1fr)_auto_2rem] items-center gap-3 rounded-[0.75rem] px-2 py-2 text-foreground outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <span className="min-w-0">
        <strong id={`${id}-title`} className="block break-words text-xs font-bold">{title}</strong>
        <span id={`${id}-detail`} className="mt-0.5 block break-words text-[0.625rem] font-medium text-muted-foreground">{detail}</span>
      </span>
      <span id={`${id}-status`} className={cn('text-[0.625rem] font-bold', tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-destructive' : 'text-muted-foreground')}>{status}</span>
      <span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground" aria-hidden="true"><ArrowUpRight className="size-3.5" /></span>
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

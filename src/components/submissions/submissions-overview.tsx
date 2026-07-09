'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowUpRight, FileText } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export function SubmissionsPageShell({
  children,
  maxWidthClassName = 'max-w-[1680px]',
}: {
  children: ReactNode
  maxWidthClassName?: string
}) {
  return (
    <div className="min-h-screen bg-[#fbfcf8] px-5 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <div className={cn('mx-auto w-full space-y-5', maxWidthClassName)}>
        {children}
      </div>
    </div>
  )
}

export function SubmissionsHero({
  eyebrow,
  title,
  description,
  actions,
  children,
  tone = 'light',
}: {
  eyebrow?: ReactNode
  title: string
  description?: string
  actions?: ReactNode
  children?: ReactNode
  tone?: 'light' | 'dark'
}) {
  const isDark = tone === 'dark'

  return (
    <header
      className={cn(
        'relative overflow-hidden rounded-[28px] border p-5 md:p-7',
        isDark
          ? 'border-white/10 bg-[#0d0f0c] text-white shadow-[0_18px_60px_rgba(14,15,12,0.12)]'
          : 'border-[rgba(14,15,12,0.10)] bg-white'
      )}
    >
      {isDark ? (
        <>
          <div className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-[#9fe870]/[0.18] blur-3xl" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[#9fe870]/40 to-transparent" />
        </>
      ) : null}
      <div className="relative flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
        <div>
          {eyebrow ? (
            <p
              className={cn(
                'text-xs font-black uppercase tracking-widest',
                isDark ? 'text-white/55' : 'text-[#454745]'
              )}
            >
              {eyebrow}
            </p>
          ) : null}
          <h1 className="mt-2 text-4xl font-black leading-none tracking-normal md:text-5xl">{title}</h1>
          {description ? (
            <p
              className={cn(
                'mt-3 max-w-2xl text-sm font-semibold leading-6',
                isDark ? 'text-white/70' : 'text-[#454745]'
              )}
            >
              {description}
            </p>
          ) : null}
        </div>
        {actions}
      </div>
      {children ? <div className="relative mt-6">{children}</div> : null}
    </header>
  )
}

export function SubmissionsStatsGrid({
  items,
  columnsClassName = 'sm:grid-cols-3',
  tone = 'light',
}: {
  items: Array<{ label: string; value: ReactNode; tone?: 'default' | 'success' }>
  columnsClassName?: string
  tone?: 'light' | 'dark'
}) {
  const isDark = tone === 'dark'

  return (
    <div className={cn('grid gap-2', columnsClassName)}>
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            'rounded-[18px] px-4 py-3',
            isDark && item.tone === 'success' && 'bg-[#9fe870] text-[#163300]',
            isDark && item.tone !== 'success' && 'border border-white/10 bg-white/[0.08] text-white',
            !isDark && item.tone === 'success' && 'bg-[#e2f6d5]',
            !isDark && item.tone !== 'success' && 'bg-[#f6f8f3]'
          )}
        >
          <div
            className={cn(
              'text-xs font-black uppercase tracking-wide',
              isDark && item.tone === 'success' && 'text-[#163300]',
              isDark && item.tone !== 'success' && 'text-white/58',
              !isDark && item.tone === 'success' && 'text-[#163300]',
              !isDark && item.tone !== 'success' && 'text-[#545752]'
            )}
          >
            {item.label}
          </div>
          <div className="mt-1.5 text-2xl font-black leading-none">{item.value}</div>
        </div>
      ))}
    </div>
  )
}

export function SubmissionsSection({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5 md:p-7">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h2 className="text-2xl font-black tracking-normal">{title}</h2>
          {description ? (
            <p className="mt-1 text-sm font-semibold text-[#454745]">{description}</p>
          ) : null}
        </div>
        {actions}
      </div>
      <div className="mt-5">{children}</div>
    </section>
  )
}

export function SubmissionsEmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-[24px] border border-dashed border-[rgba(14,15,12,0.18)] bg-[#fbfcf8] px-6 py-12 text-center">
      <div className="mx-auto grid size-12 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
        <FileText className="size-6" />
      </div>
      <h3 className="mt-4 text-xl font-black">{title}</h3>
      <p className="mt-1.5 text-sm font-semibold text-[#454745]">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

export function SubmissionStatusBadge({
  label,
  toneClassName,
}: {
  label: string
  toneClassName: string
}) {
  return (
    <Badge
      variant="outline"
      className={cn('rounded-full px-2.5 py-0.5 text-xs font-black', toneClassName)}
    >
      {label}
    </Badge>
  )
}

export function EntrepreneurSubmissionCard({
  href,
  title,
  track,
  versionCount,
  latestVersionLabel,
  statusLabel,
  scoreLabel,
  updatedAt,
}: {
  href: string
  title: string
  track?: string | null
  versionCount: number
  latestVersionLabel?: string | null
  statusLabel: string
  scoreLabel: string
  updatedAt: string
}) {
  return (
    <Link href={href} className="group block">
      <article className="overflow-hidden rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white transition group-hover:-translate-y-0.5 group-hover:shadow-lg">
        <div className="grid gap-4 p-5 lg:grid-cols-[minmax(0,1fr)_170px_170px_150px_auto] lg:items-center">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h3 className="truncate text-xl font-black">{title}</h3>
              {track ? <Badge variant="outline">{track}</Badge> : null}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-[#454745]">
              <span className="inline-flex items-center gap-1">
                <FileText className="size-4" />
                {versionCount} {versionCount === 1 ? 'version' : 'versions'}
              </span>
              {latestVersionLabel ? <span>Latest version: {latestVersionLabel}</span> : null}
            </div>
          </div>

          <div>
            <div className="text-xs font-bold uppercase text-[#454745]">Latest status</div>
            <div className="mt-1 text-sm font-black">{statusLabel}</div>
          </div>

          <div>
            <div className="text-xs font-bold uppercase text-[#454745]">Latest score</div>
            <div className="mt-1 text-sm font-black">{scoreLabel}</div>
          </div>

          <div>
            <div className="text-xs font-bold uppercase text-[#454745]">Updated</div>
            <div className="mt-1 text-sm font-black">{updatedAt}</div>
          </div>

          <div className="justify-self-start lg:justify-self-end">
            <div className="grid size-11 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
              <ArrowUpRight className="size-5" />
            </div>
          </div>
        </div>
      </article>
    </Link>
  )
}

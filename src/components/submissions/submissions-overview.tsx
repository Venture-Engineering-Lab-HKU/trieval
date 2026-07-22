'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowUpRight, FileText } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { UserPageHeader, UserPageHeaderStats } from '@/components/layout/user-page-header'
import { cn } from '@/lib/utils'

export function SubmissionsPageShell({
  children,
  maxWidthClassName = 'max-w-[1680px]',
}: {
  children: ReactNode
  maxWidthClassName?: string
}) {
  return (
    <div className="min-h-screen bg-[#fbfcf8] px-3 py-3 text-[#0e0f0c] sm:px-6 sm:py-5 lg:px-10">
      <div className={cn('mx-auto w-full space-y-4', maxWidthClassName)}>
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
  return (
    <UserPageHeader
      eyebrow={eyebrow}
      title={title}
      description={description}
      actions={actions}
      tone={tone}
    >
      {children}
    </UserPageHeader>
  )
}

export function SubmissionsStatsGrid({
  items,
  columnsClassName = 'grid-cols-3',
  tone = 'light',
}: {
  items: Array<{ label: string; value: ReactNode; tone?: 'default' | 'success' }>
  columnsClassName?: string
  tone?: 'light' | 'dark'
}) {
  return (
    <UserPageHeaderStats items={items} columnsClassName={columnsClassName} tone={tone} />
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
    <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-4 sm:rounded-[28px] sm:p-5 md:p-7">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h2 className="text-lg font-black tracking-normal sm:text-xl md:text-2xl">{title}</h2>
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
    <div className="rounded-[20px] border border-dashed border-[rgba(14,15,12,0.18)] bg-[#fbfcf8] px-4 py-8 text-center sm:rounded-[24px] sm:px-6 sm:py-12">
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

export function SubmissionCard({
  href,
  title,
  track,
  versionCount,
  latestVersionLabel,
  statusLabel,
  scoreLabel,
  updatedAt,
  contextLabel,
}: {
  href: string
  title: string
  track?: string | null
  versionCount: number
  latestVersionLabel?: string | null
  statusLabel: string
  scoreLabel: string
  updatedAt: string
  contextLabel?: string
}) {
  return (
    <Link href={href} className="group block">
      <article className="overflow-hidden rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white transition group-hover:-translate-y-0.5 group-hover:shadow-lg sm:rounded-[28px]">
        <div className="grid gap-3 p-4 sm:gap-4 sm:p-5 md:grid-cols-[minmax(0,1fr)_minmax(330px,0.8fr)] md:items-start lg:grid-cols-[minmax(0,1fr)_minmax(420px,0.8fr)_auto] lg:items-center">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate text-base font-black sm:text-lg lg:text-xl">{title}</h3>
              {track ? <Badge variant="outline">{track}</Badge> : null}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm font-semibold text-[#454745]">
              <span className="inline-flex items-center gap-1">
                <FileText className="size-4" />
                {versionCount} {versionCount === 1 ? 'version' : 'versions'}
              </span>
              {latestVersionLabel ? <span>Latest version: {latestVersionLabel}</span> : null}
              {contextLabel ? <span>{contextLabel}</span> : null}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 rounded-[16px] bg-[#fbfcf8] p-2.5 sm:gap-3 sm:rounded-[18px] sm:p-3">
            <div>
              <div className="text-[10px] font-bold uppercase text-[#6b6f68]">Status</div>
              <div className="mt-1 text-sm font-black">{statusLabel}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase text-[#6b6f68]">Score</div>
              <div className="mt-1 text-sm font-black">{scoreLabel}</div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase text-[#6b6f68]">Updated</div>
              <div className="mt-1 text-sm font-black">{updatedAt}</div>
            </div>
          </div>

          <div className="hidden justify-self-end lg:block">
            <div className="grid size-11 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
              <ArrowUpRight className="size-5" />
            </div>
          </div>
        </div>
      </article>
    </Link>
  )
}

// Kept for the dashboard and admin list while they transition to the neutral name.
export const EntrepreneurSubmissionCard = SubmissionCard

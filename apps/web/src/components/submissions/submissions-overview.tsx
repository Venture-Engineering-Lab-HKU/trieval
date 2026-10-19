'use client'

import { useId, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowUpRight, FileText } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { UserPageHeader, UserPageHeaderStats } from '@/components/layout/user-page-header'
import { PageFrame } from '@/components/layout/page-frame'
import { SectionHeading } from '@/components/layout/section-heading'
import { ContentState } from '@/components/layout/content-state'
import { cn } from '@/lib/utils'

export function SubmissionsPageShell({ children, maxWidthClassName }: { children: ReactNode; maxWidthClassName?: string }) {
  return <PageFrame width="wide" maxWidthClassName={maxWidthClassName}>{children}</PageFrame>
}

export function SubmissionsHero({
  eyebrow,
  title,
  description,
  actions,
  children,
  tone = 'light',
  variant = 'surface',
}: {
  eyebrow?: ReactNode
  title: string
  description?: string
  actions?: ReactNode
  children?: ReactNode
  tone?: 'light' | 'dark'
  variant?: 'surface' | 'plain'
}) {
  return (
    <UserPageHeader
      eyebrow={eyebrow}
      title={title}
      description={description}
      actions={actions}
      tone={tone}
      variant={variant}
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
    <section className="@container min-w-0 rounded-[var(--radius-panel)] border border-border bg-card">
      <SectionHeading title={title} description={description} actions={actions} className="border-b border-border px-5 py-4 md:px-6" />
      <div className="min-w-0 p-5 md:p-6">{children}</div>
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
  return <ContentState kind="empty" title={title} description={description} action={action} />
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
      className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', toneClassName)}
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
  const id = useId()
  return (
    <Link href={href} aria-labelledby={`${id}-title`} aria-describedby={`${id}-details ${id}-facts`}
      className="@container group block min-w-0 rounded-[var(--radius-panel)] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <article className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card text-card-foreground transition group-hover:border-primary/50 group-hover:shadow-sm">
        <div className="grid min-w-0 gap-4 p-4 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] @3xl:items-start">
          <div className="min-w-0">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <h3 id={`${id}-title`} className="min-w-0 break-words text-lg font-semibold">{title}</h3>
              {track ? <Badge variant="outline" className="max-w-full whitespace-normal break-words">{track}</Badge> : null}
              <ArrowUpRight aria-hidden="true" className="ml-auto size-4 shrink-0 text-primary" />
            </div>
            <div id={`${id}-details`} className="mt-2 flex min-w-0 flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1"><FileText aria-hidden="true" className="size-4" />{versionCount} {versionCount === 1 ? 'version' : 'versions'}</span>
              {latestVersionLabel ? <span className="break-words">Latest version: {latestVersionLabel}</span> : null}
              {contextLabel ? <span className="break-words">{contextLabel}</span> : null}
            </div>
          </div>
          <dl id={`${id}-facts`} className="grid min-w-0 gap-3 rounded-[var(--radius-control)] bg-muted/40 p-3 @sm:grid-cols-3">
            {[['Status', statusLabel], ['Score', scoreLabel], ['Updated', updatedAt]].map(([label, value]) => (
              <div key={label} className="min-w-0"><dt className="text-xs font-semibold text-muted-foreground">{label}</dt><dd className="mt-1 break-words text-sm font-semibold">{value}</dd></div>
            ))}
          </dl>
        </div>
      </article>
    </Link>
  )
}

// Kept for the dashboard and admin list while they transition to the neutral name.
export const EntrepreneurSubmissionCard = SubmissionCard

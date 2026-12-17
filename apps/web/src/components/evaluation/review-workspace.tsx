'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowUpRight, FileText, Scale, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { MaterialLink } from '@/components/submissions/material-link'

export function ReviewQueueCard({
  href,
  title,
  subtitle,
  statusLabel,
  secondaryStatusLabel,
  metricLabel,
  fileUrl,
  actionLabel,
}: {
  href: string
  title: string
  subtitle: string
  statusLabel: string
  secondaryStatusLabel: string
  metricLabel: string
  fileUrl?: string
  actionLabel: string
}) {
  return (
    <article className="grid min-w-0 grid-cols-[minmax(0,1fr)_2rem] items-center gap-x-4 gap-y-1 rounded-[0.875rem] px-3 py-2.5 transition-colors hover:bg-muted/50 md:min-h-13 md:grid-cols-[minmax(13rem,1fr)_minmax(7rem,0.45fr)_minmax(6rem,0.4fr)_minmax(6rem,auto)_2rem]">
      <div className="col-start-1 min-w-0 md:col-auto"><h3 className="break-words text-sm font-bold">{title}</h3><p className="mt-0.5 break-words text-[0.6875rem] text-muted-foreground">{subtitle}</p></div>
      <span className="col-start-1 text-xs font-semibold text-muted-foreground capitalize md:col-auto">{metricLabel}</span>
      <span className="col-start-1 text-xs font-semibold text-muted-foreground md:col-auto">{secondaryStatusLabel}</span>
      <span className={cn('col-start-1 text-xs font-bold capitalize md:col-auto md:text-right', statusLabel === 'completed' ? 'text-success' : 'text-foreground')}>{statusLabel}</span>
      <div className="col-start-2 row-start-1 row-end-5 flex items-center justify-end gap-1 md:col-auto md:row-auto">
        {fileUrl ? <Button asChild size="icon-sm" variant="ghost"><MaterialLink fileUrl={fileUrl} target="_blank" rel="noreferrer" aria-label={`Open material for ${title}`}><FileText className="size-3.5" /></MaterialLink></Button> : null}
        <Button asChild size="icon-sm" className="rounded-full"><Link href={href} aria-label={`${actionLabel}: ${title}`}><ArrowUpRight className="size-3.5" /></Link></Button>
      </div>
    </article>
  )
}

export function ReviewMetricCard({
  title,
  description,
  weightLabel,
  rangeLabel,
  children,
}: {
  title: string
  description?: string
  weightLabel: string
  rangeLabel: string
  children: ReactNode
}) {
  return (
    <div className="@container min-w-0 rounded-[var(--radius-panel)] border border-border bg-muted/40 p-4 sm:p-5">
      <div className="flex flex-col gap-3 @xl:flex-row @xl:items-start @xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">{title}</h3>
            <Badge variant="outline" className="rounded-full bg-card">
              {rangeLabel}
            </Badge>
          </div>
          {description ? (
            <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">{description}</p>
          ) : null}
        </div>
        <div className="rounded-full bg-card px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {weightLabel}
        </div>
      </div>
      <div className="mt-4">{children}</div>
    </div>
  )
}

export function ReviewFieldBlock({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <div className="space-y-3">
      <div>
        <div className="text-base font-semibold">{title}</div>
        {description ? (
          <p className="mt-1 text-sm font-semibold leading-6 text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {children}
    </div>
  )
}

export function ReviewWorkspaceNote({
  icon = 'review',
  title,
  body,
}: {
  icon?: 'review' | 'deck' | 'decision'
  title: string
  body: ReactNode
}) {
  const Icon = icon === 'deck' ? FileText : icon === 'decision' ? Scale : Sparkles

  return (
    <div className="rounded-[var(--radius-panel)] border border-border bg-muted/40 p-5">
      <div className="flex items-start gap-3">
        <div className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-full bg-success-surface text-success">
          <Icon className="size-5" />
        </div>
        <div>
          <div className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
          <div className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">{body}</div>
        </div>
      </div>
    </div>
  )
}

export function ReviewActionBar({
  primaryLabel,
  secondaryLabel,
  onSecondaryAction,
  primaryDisabled,
  submitting,
  submitted,
}: {
  primaryLabel: string
  secondaryLabel: string
  onSecondaryAction: () => void
  primaryDisabled?: boolean
  submitting?: boolean
  submitted?: boolean
}) {
  return (
    <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 -mx-4 -mb-4 grid gap-2 border-t border-border bg-card/95 px-4 pb-4 pt-3 backdrop-blur sm:static sm:mx-0 sm:mb-0 sm:flex sm:flex-row sm:bg-transparent sm:px-0 sm:pb-0 sm:pt-5">
      {!submitted ? (
        <Button type="submit" disabled={primaryDisabled} className="h-12 rounded-full px-6 text-base">
          {submitting ? 'Submitting...' : primaryLabel}
        </Button>
      ) : null}
      <Button
        type="button"
        variant="outline"
        onClick={onSecondaryAction}
        className={cn('h-12 rounded-full px-6 text-base', submitted ? 'sm:min-w-[220px]' : '')}
      >
        {secondaryLabel}
      </Button>
    </div>
  )
}

'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowUpRight, ClipboardCheck, FileText, Scale, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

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
    <article className="@container min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card sm:rounded-[var(--radius-panel)] lg:rounded-[var(--radius-panel)]">
      <div className="grid gap-4 p-4 sm:p-5 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] @4xl:items-center">
        <div className="min-w-0">
          <div className="flex items-center gap-3">
            <div className="grid size-11 shrink-0 place-items-center rounded-full bg-success-surface text-success">
              <ClipboardCheck className="size-5" />
            </div>
            <div className="min-w-0">
              <h3 className="break-words text-base font-semibold sm:text-lg lg:text-xl">{title}</h3>
              <p className="mt-1 break-words text-sm font-semibold text-muted-foreground">{subtitle}</p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 rounded-[var(--radius-control)] bg-muted/40 p-3 ">
          <div>
            <div className="text-[10px] font-bold uppercase text-muted-foreground lg:text-xs">Assignment</div>
            <div className="mt-1">
              <Badge variant="outline" className="max-w-full break-words rounded-full border-border bg-card px-2.5 py-0.5 text-xs font-semibold capitalize text-foreground lg:bg-muted/40">
                {statusLabel}
              </Badge>
            </div>
          </div>

          <div>
            <div className="text-[10px] font-bold uppercase text-muted-foreground lg:text-xs">Material</div>
            <div className="mt-1 text-sm font-semibold">{secondaryStatusLabel}</div>
          </div>

          <div>
            <div className="text-[10px] font-bold uppercase text-muted-foreground lg:text-xs">Review</div>
            <div className="mt-1 text-sm font-semibold">{metricLabel}</div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-start @4xl:justify-end">
          {fileUrl ? (
            <Button asChild size="sm" variant="outline" className="rounded-full">
              <a href={fileUrl} target="_blank" rel="noreferrer">
                Material
              </a>
            </Button>
          ) : null}
          <Button asChild size="sm" className="rounded-full">
            <Link href={href}>
              {actionLabel}
              <ArrowUpRight className="ml-1 size-4" />
            </Link>
          </Button>
        </div>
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

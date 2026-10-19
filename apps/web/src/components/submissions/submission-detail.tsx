'use client'

import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { Dialog } from '@/components/ui/dialog'
import { SectionHeading } from '@/components/layout/section-heading'

export function SubmissionDetailModal({
  title = 'Submission details',
  children,
  onClose,
  size = 'medium',
  alignClassName = 'items-end sm:items-center',
  showCloseButton = true,
  dismissible = true,
  labelledBy,
  describedBy,
}: {
  title?: string
  children: ReactNode
  onClose: () => void
  size?: 'small' | 'medium' | 'large'
  alignClassName?: string
  showCloseButton?: boolean
  dismissible?: boolean
  labelledBy?: string
  describedBy?: string
}) {
  return (
    <Dialog label={title} labelledBy={labelledBy} describedBy={describedBy} onClose={onClose} dismissible={dismissible} size={size}>
      <div className={cn('trieval-modal-content', alignClassName)}>
        <div className="relative max-h-[92dvh] w-full overflow-y-auto rounded-[var(--radius-panel)] bg-card text-card-foreground shadow-xl">
          {showCloseButton && dismissible ? (
            <Button
              type="button"
              onClick={onClose}
              aria-label="Close"
              variant="ghost" className="absolute right-3 top-3 size-11 p-0 sm:right-5 sm:top-5"
            >
              <X className="size-4" />
            </Button>
          ) : null}
          {children}
        </div>
      </div>
    </Dialog>
  )
}

export function SubmissionDetailDrawer({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  return (
    <Dialog label={title} onClose={onClose} size="large">
      <div className="flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden bg-background text-foreground shadow-xl">
        <div className="flex items-center justify-between border-b border-border bg-card px-5 py-4">
          <h2 className="text-xl font-semibold">{title}</h2>
          <Button
            type="button"
            onClick={onClose}
            variant="ghost" className="size-11 p-0"
            aria-label={`Close ${title}`}
          >
            <X className="size-5" />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {children}
        </div>
      </div>
    </Dialog>
  )
}

export function SubmissionDetailWorkspace({
  title,
  badges,
  description,
  actions,
  children,
}: {
  title: string
  badges?: ReactNode
  description?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <Card className="rounded-[var(--radius-panel)]">
      <CardContent className="p-5">
        <div className="border-b border-border pb-5">
          <SectionHeading title={title} description={description} actions={actions} />
          {badges ? <div className="mt-3 flex flex-wrap items-center gap-2">{badges}</div> : null}
        </div>
        <div className="pt-5">
          {children}
        </div>
      </CardContent>
    </Card>
  )
}

export function SubmissionDetailPillSelector({
  items,
  label = 'Reports',
}: {
  label?: string
  items: Array<{
    id: string
    label: string
    detail?: string
    active?: boolean
    onClick: () => void
  }>
}) {
  return (
    <div role="group" aria-label={label} className="flex max-w-full flex-wrap gap-2">
      {items.map((item) => (
        <Button
          key={item.id}
          type="button"
          onClick={item.onClick}
          variant={item.active ? 'default' : 'outline'}
          aria-pressed={Boolean(item.active)}
          className="shrink-0"
        >
          {item.label}
          {item.detail ? (
            <span className={cn('ml-2', item.active ? 'text-primary-foreground' : 'text-foreground')}>
              {item.detail}
            </span>
          ) : null}
        </Button>
      ))}
    </div>
  )
}

export function SubmissionDetailBadgeRow({
  items,
}: {
  items: string[]
}) {
  return (
    <>
      {items.filter(Boolean).map((item) => (
        <Badge key={item} variant="outline">{item}</Badge>
      ))}
    </>
  )
}

export function SubmissionDetailFooter({
  primaryLabel,
  primaryDisabled,
  primaryAction,
  secondaryLabel,
  secondaryAction,
  primaryVariant = 'default',
  primaryType = 'button',
}: {
  primaryLabel: string
  primaryDisabled?: boolean
  primaryAction?: () => void
  secondaryLabel: string
  secondaryAction: () => void
  primaryVariant?: 'default' | 'outline'
  primaryType?: 'button' | 'submit'
}) {
  return (
    <div className="flex min-w-0 flex-wrap gap-3 border-t border-border pt-5">
      <Button
        type={primaryType}
        variant={primaryVariant}
        onClick={primaryAction}
        disabled={primaryDisabled}
        className="h-auto min-h-10 min-w-0 flex-1 whitespace-normal"
      >
        {primaryLabel}
      </Button>
      <Button type="button" variant="outline" onClick={secondaryAction}>
        {secondaryLabel}
      </Button>
    </div>
  )
}

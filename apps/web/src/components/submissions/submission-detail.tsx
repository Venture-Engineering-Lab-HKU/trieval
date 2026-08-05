'use client'

import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'

export function SubmissionDetailModal({
  children,
  onClose,
  maxWidthClassName = 'max-w-[640px]',
  alignClassName = 'items-end sm:items-center',
  showCloseButton = true,
}: {
  children: ReactNode
  onClose: () => void
  maxWidthClassName?: string
  alignClassName?: string
  showCloseButton?: boolean
}) {
  return (
    <div
      className={cn('fixed inset-0 z-50 flex justify-center p-0 sm:p-6', alignClassName)}
      style={{ background: 'rgba(14,15,12,0.55)', backdropFilter: 'blur(6px)' }}
    >
      <div className={cn('relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[28px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px] sm:rounded-[32px]', maxWidthClassName)}>
        {showCloseButton ? (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-3 top-3 grid size-11 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] transition hover:bg-[#e2f6d5] hover:text-[#0e0f0c] sm:right-5 sm:top-5"
          >
            <X className="size-4" />
          </button>
        ) : null}
        {children}
      </div>
    </div>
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
    <div className="fixed inset-0 z-50 bg-[#0e0f0c]/45 p-0 backdrop-blur-sm sm:p-6">
      <div className="ml-auto flex h-full w-full max-w-[720px] flex-col overflow-hidden bg-[#fbfcf8] shadow-[rgba(14,15,12,0.22)_0_24px_70px] sm:rounded-[28px]">
        <div className="flex items-center justify-between border-b border-[rgba(14,15,12,0.10)] bg-white px-5 py-4">
          <h2 className="text-xl font-black">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="grid size-10 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-white text-[#0e0f0c] shadow-sm transition hover:bg-[#e2f6d5]"
            aria-label={`Close ${title}`}
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5">
          {children}
        </div>
      </div>
    </div>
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
    <Card className="rounded-[28px] bg-white">
      <CardContent className="p-5">
        <div className="flex flex-col gap-4 border-b border-[rgba(14,15,12,0.10)] pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-black">{title}</h2>
              {badges}
            </div>
            {description ? (
              <p className="mt-1 max-w-3xl text-sm font-semibold text-[#454745]">{description}</p>
            ) : null}
          </div>
          {actions}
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
}: {
  items: Array<{
    id: string
    label: string
    detail?: string
    active?: boolean
    onClick: () => void
  }>
}) {
  return (
    <div className="flex max-w-full gap-2 overflow-x-auto">
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={item.onClick}
          className={cn(
            'shrink-0 rounded-full px-4 py-2 text-xs font-black transition',
            item.active
              ? 'bg-[#0e0f0c] text-white'
              : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
          )}
        >
          {item.label}
          {item.detail ? (
            <span className={cn('ml-2', item.active ? 'text-[#9fe870]' : 'text-[#0e0f0c]')}>
              {item.detail}
            </span>
          ) : null}
        </button>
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
    <div className="flex gap-3 border-t border-[rgba(14,15,12,0.10)] pt-5">
      <Button
        type={primaryType}
        variant={primaryVariant}
        onClick={primaryAction}
        disabled={primaryDisabled}
        className="h-12 flex-1 text-base"
      >
        {primaryLabel}
      </Button>
      <Button type="button" variant="outline" onClick={secondaryAction} className="h-12 px-6 text-base">
        {secondaryLabel}
      </Button>
    </div>
  )
}

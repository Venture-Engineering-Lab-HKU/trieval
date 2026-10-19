'use client'

import { Button } from '@/components/ui/button'

import { useId, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { X } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'

export function EditorSectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h2 className="text-2xl font-semibold leading-none text-foreground">{title}</h2>
        <p className="mt-1 max-w-3xl text-sm font-semibold leading-6 text-muted-foreground">{subtitle}</p>
      </div>
      {action}
    </div>
  )
}

export function ProfileModal({
  eyebrow,
  title,
  description,
  children,
  footer,
  onClose,
  maxWidthClassName = 'max-w-[780px]',
}: {
  eyebrow: string
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
  maxWidthClassName?: string
}) {
  const titleId = useId()
  const descriptionId = useId()
  return (
    <Dialog label={title} labelledBy={titleId} describedBy={description ? descriptionId : undefined} onClose={onClose} closeOnBackdrop className={maxWidthClassName}>
      <div className={cn(
        'relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[24px] bg-card shadow-sm sm:rounded-[var(--radius-control)]',
        maxWidthClassName
      )}
      >
        <Button variant="ghost" size="sm"
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="inline-block h-auto min-w-0 whitespace-normal absolute right-4 top-4 grid min-w-0 size-11 place-items-center rounded-[var(--radius-control)] bg-muted/40 text-muted-foreground shadow-sm transition hover:bg-success-surface hover:text-foreground sm:right-5 sm:top-5"
        >
          <X className="size-4" />
        </Button>
        <div className="p-4 pr-16 sm:p-6 sm:pr-16">
          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">{eyebrow}</p>
          <h2 id={titleId} className="mt-2 text-2xl font-semibold leading-tight text-foreground">
            {title}
          </h2>
          {description ? <p id={descriptionId} className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-muted-foreground">{description}</p> : null}
        </div>
        <div className="px-4 pb-4 sm:px-6 sm:pb-6">{children}</div>
        {footer ? (
          <div className="grid min-w-0 grid-cols-2 items-center gap-2 bg-muted px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:flex sm:flex-wrap sm:justify-end sm:px-6 sm:pb-4">
            {footer}
          </div>
        ) : null}
      </div>
    </Dialog>
  )
}

export function ModalChoice({
  icon,
  title,
  description,
  onClick,
  disabled = false,
  selected = false,
}: {
  icon: ReactNode
  title: string
  description: string
  onClick: () => void
  disabled?: boolean
  selected?: boolean
}) {
  return (
    <Button variant="ghost" size="sm"
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={cn('grid h-auto min-w-0 grid-cols-[2rem_minmax(0,1fr)] items-start gap-x-3 whitespace-normal rounded-[var(--radius-control)] border p-3 text-left transition hover:bg-success-surface disabled:cursor-not-allowed disabled:opacity-50', selected ? 'border-foreground bg-muted' : 'border-border bg-card')}
    >
      <span className="grid size-8 place-items-center rounded-[0.45rem] bg-primary text-primary-foreground">
        {icon}
      </span>
      <span className="block min-w-0"><span className="block text-sm font-bold leading-tight text-foreground">{title}</span>
      <span className="mt-1 block text-xs leading-5 text-muted-foreground">{description}</span></span>
    </Button>
  )
}

export function ProfileEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-[var(--radius-control)] border border-dashed border-border bg-muted/40 p-8 text-center">
      <div className="mx-auto grid min-w-0 size-12 place-items-center rounded-[var(--radius-control)] bg-success-surface text-success">
        {icon}
      </div>
      <h3 className="mt-4 text-xl font-semibold text-foreground">{title}</h3>
      <p className="mx-auto mt-2 max-w-lg text-sm font-semibold leading-6 text-muted-foreground">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

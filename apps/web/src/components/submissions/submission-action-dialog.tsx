'use client'

import { useId, type ReactNode } from 'react'
import { SubmissionDetailModal } from './submission-detail'

// Framing only. Cancellation, busy dismissal and mutation policy stay with owners.
export function SubmissionActionDialog({
  label, eyebrow, title, description, children, onClose, width = 'max-w-[680px]',
}: {
  label: string
  eyebrow: string
  title: string
  description?: string
  children: ReactNode
  onClose: () => void
  width?: string
}) {
  const id = useId()
  return (
    <SubmissionDetailModal title={label} labelledBy={id + '-title'}
      describedBy={description ? id + '-description' : undefined}
      onClose={onClose} maxWidthClassName={width}>
      <div className="@container min-w-0 space-y-6 p-4 sm:p-6">
        <header className="min-w-0 space-y-2 pr-14">
          <p className="break-words text-xs font-semibold uppercase tracking-wide text-muted-foreground">{eyebrow}</p>
          <h2 id={id + '-title'} className="break-words text-xl font-semibold sm:text-2xl">{title}</h2>
          {description ? <p id={id + '-description'} className="text-sm leading-6 text-muted-foreground">{description}</p> : null}
        </header>
        {children}
      </div>
    </SubmissionDetailModal>
  )
}

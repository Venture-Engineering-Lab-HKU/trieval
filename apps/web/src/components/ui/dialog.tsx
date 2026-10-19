'use client'

import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { cn } from '@/lib/utils'
import { mountDialog } from './dialog-lifecycle'

type Props = {
  children: ReactNode
  label: string
  labelledBy?: string
  describedBy?: string
  onClose: () => void
  dismissible?: boolean
  closeOnBackdrop?: boolean
  variant?: 'modal' | 'drawer'
  size?: 'small' | 'medium' | 'large'
  className?: string
  initialFocus?: RefObject<HTMLElement | null>
}

// Rendered only while open by the owner. Do not set the `open` attribute: it
// creates a non-modal dialog and prevents showModal from establishing modality.
export function Dialog({
  children, label, labelledBy, describedBy, onClose, dismissible = true,
  closeOnBackdrop = false, variant = 'modal', size = 'medium', className, initialFocus,
}: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (!ref.current) return
    return mountDialog(ref.current, initialFocus?.current)
  }, [initialFocus])

  return (
    <dialog
      ref={ref}
      aria-modal="true"
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      data-variant={variant}
      data-size={size}
      className={cn('trieval-dialog', className)}
      onCancel={event => {
        event.preventDefault()
        if (dismissible) onClose()
      }}
      onClick={event => {
        if (!closeOnBackdrop || !dismissible || event.target !== event.currentTarget) return
        const bounds = event.currentTarget.getBoundingClientRect()
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose()
      }}
    >
      {children}
    </dialog>
  )
}

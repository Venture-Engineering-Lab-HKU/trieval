'use client'

import { useId, type ReactNode } from 'react'
import { Label } from './label'
import { cn } from '@/lib/utils'

export type FieldControlProps = {
  id: string
  'aria-describedby'?: string
  'aria-invalid'?: true
  required?: boolean
}

// A render prop keeps the label/help/error association explicit for native and
// custom controls alike. No cloned wrapper, validation or persistence is inferred.
export function Field({ id, label, hint, error, required, children, className, labelClassName, hintClassName }: {
  id?: string
  label: string
  hint?: ReactNode
  error?: string | null
  required?: boolean
  className?: string
  labelClassName?: string
  hintClassName?: string
  children: (control: FieldControlProps) => ReactNode
}) {
  const generatedId = useId()
  const controlId = id || generatedId
  const hintId = `${controlId}-hint`
  const errorId = `${controlId}-error`
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined
  return (
    <div className={cn('min-w-0 space-y-2', className)}>
      <Label htmlFor={controlId} className={cn('text-sm font-semibold', labelClassName)}>
        {label}{required ? <span className="ml-1 text-muted-foreground">(required)</span> : null}
      </Label>
      {children({ id: controlId, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, required: required || undefined })}
      {hint ? <div id={hintId} className={cn('text-sm leading-5 text-muted-foreground', hintClassName)}>{hint}</div> : null}
      {error ? <p id={errorId} role="alert" className="text-sm font-semibold text-destructive">{error}</p> : null}
    </div>
  )
}

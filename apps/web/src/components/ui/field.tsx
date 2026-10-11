'use client'

import { useId, type ReactNode } from 'react'
import { Label } from './label'

export type FieldControlProps = {
  id: string
  'aria-describedby'?: string
  'aria-invalid'?: true
  required?: boolean
}

// A render prop keeps the label/help/error association explicit for native and
// custom controls alike. No cloned wrapper, validation or persistence is inferred.
export function Field({ id, label, hint, error, required, children }: {
  id?: string
  label: string
  hint?: ReactNode
  error?: string | null
  required?: boolean
  children: (control: FieldControlProps) => ReactNode
}) {
  const generatedId = useId()
  const controlId = id || generatedId
  const hintId = `${controlId}-hint`
  const errorId = `${controlId}-error`
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={controlId} className="text-sm font-semibold">
        {label}{required ? <span className="ml-1 text-muted-foreground">(required)</span> : null}
      </Label>
      {children({ id: controlId, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined, required: required || undefined })}
      {hint ? <div id={hintId} className="text-sm leading-5 text-muted-foreground">{hint}</div> : null}
      {error ? <p id={errorId} role="alert" className="text-sm font-semibold text-destructive">{error}</p> : null}
    </div>
  )
}

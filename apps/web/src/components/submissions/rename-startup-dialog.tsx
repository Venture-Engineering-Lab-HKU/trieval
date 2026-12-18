'use client'

import { useId, useRef, useState, type FormEvent } from 'react'
import { Check, X } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { STARTUP_NAME_MAX } from '@/lib/workspace/startups/rename-startup'

export function RenameStartupDialog({ currentName, busy, onSave, onClose }: {
  currentName: string
  busy: boolean
  onSave: (name: string) => Promise<boolean>
  onClose: () => void
}) {
  const titleId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(currentName)
  const trimmed = name.trim()

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!trimmed || trimmed === currentName.trim()) return
    if (await onSave(trimmed)) onClose()
  }

  return (
    <Dialog label="Rename startup" labelledBy={titleId} onClose={onClose} dismissible={!busy} closeOnBackdrop initialFocus={inputRef} size="small">
      <form onSubmit={submit} aria-busy={busy} className="space-y-6 p-6">
        <div className="flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-xl font-semibold">Rename startup</h2>
          <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11" disabled={busy} onClick={onClose} aria-label="Close rename startup"><X className="size-4" /></Button>
        </div>
        <fieldset disabled={busy} className="min-w-0">
          <legend className="sr-only">Startup name</legend>
          <Field label="Startup name" required>
            {control => <Input {...control} ref={inputRef} value={name} maxLength={STARTUP_NAME_MAX} onChange={event => setName(event.target.value)} className="min-h-11" />}
          </Field>
        </fieldset>
        <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || !trimmed || trimmed === currentName.trim()}><Check className="size-4" />{busy ? 'Saving...' : 'Save name'}</Button>
        </div>
      </form>
    </Dialog>
  )
}

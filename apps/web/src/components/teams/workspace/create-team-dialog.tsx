'use client'

import { useId, useRef, type FormEvent } from 'react'
import { Plus, X } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { ContentState } from '@/components/layout/content-state'

export function CreateTeamDialog({ name, description, busy, error, onNameChange, onDescriptionChange, onSubmit, onClose }: {
  name: string
  description: string
  busy: boolean
  error: string | null
  onNameChange: (value: string) => void
  onDescriptionChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  onClose: () => void
}) {
  const titleId = useId()
  const descriptionId = useId()
  const nameRef = useRef<HTMLInputElement>(null)
  return (
    <Dialog label="New team" labelledBy={titleId} describedBy={descriptionId} onClose={onClose} dismissible={!busy} closeOnBackdrop initialFocus={nameRef} className="trieval-width-form">
      <form onSubmit={onSubmit} aria-busy={busy} className="space-y-6 p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={titleId} className="text-xl font-semibold">New team</h2>
            <p id={descriptionId} className="mt-2 text-sm leading-6 text-muted-foreground">Create a shared space for submissions and reviews.</p>
          </div>
          <Button type="button" variant="ghost" size="icon" className="min-h-11 min-w-11" disabled={busy} onClick={onClose} aria-label="Close new team"><X className="size-4" /></Button>
        </div>
        <fieldset disabled={busy} className="min-w-0 space-y-4">
          <legend className="sr-only">Team details</legend>
          <Field label="Team name" required>
            {control => <Input {...control} ref={nameRef} value={name} onChange={event => onNameChange(event.target.value)} placeholder="Team name" className="min-h-11" />}
          </Field>
          <Field label="Description" hint="Optional: tell members what this team is working on.">
            {control => <Textarea {...control} value={description} onChange={event => onDescriptionChange(event.target.value)} rows={4} />}
          </Field>
        </fieldset>
        {error ? <ContentState kind="error" description={error} /> : null}
        <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-4">
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || !name.trim()}><Plus className="size-4" />{busy ? 'Creating...' : 'Create'}</Button>
        </div>
      </form>
    </Dialog>
  )
}

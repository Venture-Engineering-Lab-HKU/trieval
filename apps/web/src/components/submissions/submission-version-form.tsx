'use client'

import { useId, type FormEvent, type ReactNode, type RefObject } from 'react'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { VERSION_UPLOAD_ACCEPT, isPptxFile, materialTitle, resolveFileContentType } from '@/lib/workspace/materials'
import { SubmissionDetailFooter } from './submission-detail'
import { SubmissionUploadDropzone } from './submission-wizard'
import { SubmissionActionDialog } from './submission-action-dialog'

export function SubmissionVersionForm({
  name, notes, file, inputRef, adding, onNameChange, onNotesChange, onFileChange, onCancel, onSubmit, children,
  title = 'Add a revised version',
  description = 'Each version is tracked separately so you can compare results over time.',
  nameHint = 'Name this revision clearly.',
  notesHint = 'Capture the main differences.',
  namePlaceholder = 'Updated evidence, final revision...',
  notesPlaceholder = 'What did you improve or update?',
  fileDescription = 'Upload the updated PDF, PowerPoint or image file.',
}: {
  name: string
  notes: string
  file: File | null
  inputRef: RefObject<HTMLInputElement | null>
  adding: boolean
  onNameChange: (value: string) => void
  onNotesChange: (value: string) => void
  onFileChange: (file: File | null) => void
  onCancel: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  children?: ReactNode
  title?: string
  description?: string
  nameHint?: string
  notesHint?: string
  namePlaceholder?: string
  notesPlaceholder?: string
  fileDescription?: string
}) {
  return (
    <SubmissionActionDialog label="New version" eyebrow="New version" title={title}
      description={description} onClose={onCancel} size="medium">
      <form className="min-w-0 space-y-5" onSubmit={onSubmit} aria-busy={adding}>
        <Field label="Version label" hint={nameHint}>
          {(control) => <Input {...control} value={name} onChange={event => onNameChange(event.target.value)} placeholder={namePlaceholder} />}
        </Field>
        <Field label="What changed" hint={notesHint}>
          {(control) => <Input {...control} value={notes} onChange={event => onNotesChange(event.target.value)} placeholder={notesPlaceholder} />}
        </Field>
        <section className="min-w-0 space-y-2">
          <h3 className="text-sm font-semibold">Revised file</h3>
          <input ref={inputRef} type="file" accept={VERSION_UPLOAD_ACCEPT} className="hidden"
            onChange={event => onFileChange(event.target.files?.[0] || null)} />
          <SubmissionUploadDropzone title="Choose a file" actionLabel="Choose file"
            fileLabel={file ? file.name : undefined}
            description={file ? `${isPptxFile(file) ? 'PowerPoint' : materialTitle(resolveFileContentType(file))} · ${(file.size / 1024 / 1024).toFixed(2)} MB` : fileDescription}
            onClick={() => inputRef.current?.click()} />
        </section>
        {children}
        <SubmissionDetailFooter primaryLabel={adding ? 'Creating...' : 'Create version'}
          primaryDisabled={adding} primaryType="submit" secondaryLabel="Cancel" secondaryAction={onCancel} />
      </form>
    </SubmissionActionDialog>
  )
}

// Visibility and whether this setting carries into an evaluation are caller policy.
export function SubmissionFreshJudgesField({ checked, description, onChange }: {
  checked: boolean
  description: string
  onChange: (checked: boolean) => void
}) {
  const id = useId()
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border border-border bg-muted/40 p-4">
      <input id={id} type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)}
        aria-describedby={id + '-description'} className="mt-1 size-4 shrink-0 accent-primary" />
      <span className="min-w-0">
        <span className="block text-sm font-semibold">Use fresh judges</span>
        <span id={id + '-description'} className="mt-1 block text-sm leading-5 text-muted-foreground">{description}</span>
      </span>
    </label>
  )
}

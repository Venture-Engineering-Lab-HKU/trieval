import type { FormEvent, RefObject } from 'react'
import { SubmissionVersionForm } from '@/components/submissions/submission-version-form'

export function AddVersionModal({
  branchName, branchNotes, branchFile, inputRef, adding,
  onNameChange, onNotesChange, onFileChange, onCancel, onSubmit,
}: {
  branchName: string
  branchNotes: string
  branchFile: File | null
  inputRef: RefObject<HTMLInputElement | null>
  adding: boolean
  onNameChange: (value: string) => void
  onNotesChange: (value: string) => void
  onFileChange: (file: File | null) => void
  onCancel: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  return (
    <SubmissionVersionForm name={branchName} notes={branchNotes} file={branchFile} inputRef={inputRef} adding={adding}
      title="Add a revised version"
      description="Each version is tracked separately, so you can compare results over time."
      nameHint="Use a label that makes comparison easy." notesHint="Optional short note for the version history."
      namePlaceholder="Version 2, investor revision..." notesPlaceholder="Updated traction, pricing, customer proof..."
      fileDescription="Upload the revised PDF, PowerPoint or image file."
      onNameChange={onNameChange} onNotesChange={onNotesChange} onFileChange={onFileChange}
      onCancel={onCancel} onSubmit={onSubmit} />
  )
}

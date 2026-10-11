'use client'

import { Save } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Textarea } from '@/components/ui/textarea'
import { ContentState } from '@/components/layout/content-state'
import type { ProgramType } from '@/lib/types'

const PROGRAM_TYPE_OPTIONS: { value: ProgramType | ''; label: string }[] = [
  { value: '', label: 'No type selected' }, { value: 'incubator', label: 'Incubator' },
  { value: 'course', label: 'Course' }, { value: 'accelerator', label: 'Accelerator' },
  { value: 'competition', label: 'Competition' }, { value: 'other', label: 'Other' },
]

// Metadata only. Team workflow/profile commands remain a separate panel.
export function TeamMetadataForm({ name, description, programType, adminUserId, currentLeadName, adminUsers, leadsState, archived, saving,
  onNameChange, onDescriptionChange, onProgramTypeChange, onAdminUserIdChange, onSave, onRetryLeads,
}: {
  name: string
  description: string
  programType: ProgramType | ''
  adminUserId: string
  currentLeadName: string | null
  adminUsers: Array<{ user_id: string; full_name: string | null }>
  leadsState: 'loading' | 'ready' | 'unavailable'
  archived: boolean
  saving: boolean
  onNameChange: (value: string) => void
  onDescriptionChange: (value: string) => void
  onProgramTypeChange: (value: ProgramType | '') => void
  onAdminUserIdChange: (value: string) => void
  onSave: () => void
  onRetryLeads: () => void
}) {
  return <div className="@container min-w-0 space-y-5" aria-busy={saving}>
    <div className="grid min-w-0 gap-5 @3xl:grid-cols-2">
      <Field id="edit-name" label="Team name" required>{control => <Input {...control} value={name} onChange={event => onNameChange(event.target.value)} disabled={archived} />}</Field>
      <Field id="edit-type" label="Program type">{control => <NativeSelect {...control} value={programType} onChange={event => onProgramTypeChange(event.target.value as ProgramType | '')} disabled={archived}>
        {PROGRAM_TYPE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </NativeSelect>}</Field>
      <div className="@3xl:col-span-2"><Field id="edit-desc" label="Description">{control => <Textarea {...control} value={description} onChange={event => onDescriptionChange(event.target.value)} rows={3} disabled={archived} />}</Field></div>
      <Field id="edit-lead" label="Program lead" hint="Only users with the Program Lead role appear here. The current assignment is retained if the directory is unavailable.">
        {control => <NativeSelect {...control} value={adminUserId} onChange={event => onAdminUserIdChange(event.target.value)} disabled={archived || leadsState !== 'ready'}>
          <option value="">— No lead assigned —</option>
          {adminUserId && !adminUsers.some(user => user.user_id === adminUserId) ? <option value={adminUserId}>{currentLeadName || adminUserId} (current)</option> : null}
          {adminUsers.map(user => <option key={user.user_id} value={user.user_id}>{user.full_name ?? user.user_id}</option>)}
        </NativeSelect>}
      </Field>
    </div>
    {leadsState === 'loading' ? <ContentState kind="loading" description="Loading program leads…" />
      : leadsState === 'unavailable' ? <ContentState kind="unavailable" title="Program leads unavailable"
        description="The lead directory could not be loaded. Other metadata can still be saved with the current lead unchanged."
        action={<Button type="button" variant="outline" onClick={onRetryLeads}>Retry program leads</Button>} /> : null}
    {archived ? <div role="status" className="rounded-[var(--radius-control)] bg-warning p-4 text-sm text-warning-foreground">This team is archived. Settings are read-only.</div>
      : <div className="flex flex-wrap justify-end gap-3 border-t border-border pt-5"><Button type="button" onClick={onSave} disabled={saving}>
        <Save aria-hidden="true" className="size-4" />{saving ? 'Saving…' : 'Save settings'}
      </Button></div>}
  </div>
}

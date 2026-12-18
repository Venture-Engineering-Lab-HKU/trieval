'use client'

import type { FormEvent } from 'react'
import type { TeamSettingsController } from '@/lib/workspace/team-settings/client/use-team-settings'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

type Props = Pick<TeamSettingsController, 'teamName' | 'setTeamName' | 'savingName' | 'saveName'> & { currentName: string }

// The team's own name, for its managers. The controller saves it.
export function TeamNameSettings({ teamName, setTeamName, savingName, saveName, currentName }: Props) {
  const trimmed = teamName.trim()
  const unchanged = trimmed === currentName.trim()
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (trimmed && !unchanged) void saveName()
  }

  return (
    <form onSubmit={submit} aria-busy={savingName} className="flex min-w-0 flex-wrap items-end gap-3 rounded-[var(--radius-panel)] border border-border bg-card p-6">
      <div className="min-w-0 flex-1 basis-64">
        <Field label="Team name" required>
          {control => <Input {...control} value={teamName} maxLength={200} onChange={event => setTeamName(event.target.value)} disabled={savingName} />}
        </Field>
      </div>
      <Button type="submit" disabled={savingName || !trimmed || unchanged}>
        {savingName ? <Loader2 className="size-4 animate-spin" /> : null}Save name
      </Button>
    </form>
  )
}

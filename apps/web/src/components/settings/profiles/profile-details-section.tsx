'use client'

import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft } from '@/lib/profiles/editor-contracts'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { EditorSectionHeader } from './profile-editor-parts'

type Props = Pick<
  ProfileEditorController,
  'lockedSystem'
  | 'setDraft'
> & { draft: ProfileDraft }

export function ProfileDetailsSection({ draft, lockedSystem, setDraft }: Props) {
  return (
    <div className="mx-auto max-w-[1180px] space-y-5">
      <EditorSectionHeader
        title="Details"
        subtitle="Store the profile goal and short description outside the main rubric and prompt workflow."
      />
      <div className="grid min-w-0 gap-4 rounded-[var(--radius-control)] bg-muted/40 p-4 shadow-sm">
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Short description</span>
          <Input
            value={draft.description}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
            className="h-11 rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">What should this profile evaluate?</span>
          <Textarea
            value={draft.purpose}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, purpose: event.target.value })}
            className="min-h-[132px] rounded-[var(--radius-control)] border-transparent font-semibold shadow-sm"
          />
        </label>
      </div>
    </div>
  )
}

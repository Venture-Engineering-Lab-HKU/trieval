'use client'

import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft } from '@/lib/profiles/editor-contracts'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

type Props = Pick<
  ProfileEditorController,
  'lockedSystem'
  | 'setDraft'
> & { draft: ProfileDraft }

export function ProfileDetailsSection({ draft, lockedSystem, setDraft }: Props) {
  return (
    <div className="grid min-w-0 gap-4">
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Short description</span>
          <Input
            value={draft.description}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, description: event.target.value })}
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">What should this profile evaluate?</span>
          <Textarea
            value={draft.purpose}
            disabled={lockedSystem}
            onChange={(event) => setDraft({ ...draft, purpose: event.target.value })}
            className="min-h-[132px]"
          />
          <span className="block text-[0.625rem] text-muted-foreground">The goal behind the rubric. Scout uses this when suggesting changes.</span>
        </label>
    </div>
  )
}

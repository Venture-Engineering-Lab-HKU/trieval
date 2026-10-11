'use client'

import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft } from '@/lib/profiles/editor-contracts'
import { Input } from '@/components/ui/input'

type Props = Pick<ProfileEditorController, 'lockedSystem' | 'setDraft'> & { draft: ProfileDraft }

export function ProfileEditorTitleBar({ draft, lockedSystem, setDraft }: Props) {
  return (
    <div className="shrink-0 px-4 py-3 md:px-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
            {lockedSystem ? 'Default profile' : draft.profile_id ? 'Editing profile' : 'New profile'}
            <span className="rounded-[var(--radius-control)] bg-muted px-2 py-0.5 tracking-normal text-muted-foreground">
              {lockedSystem ? 'Read only' : 'Editable'}
            </span>
          </div>
          {lockedSystem ? (
            <h2 className="mt-1 break-words text-xl font-semibold leading-tight text-foreground md:text-2xl">{draft.name || 'Untitled profile'}</h2>
          ) : (
            <Input
              aria-label="Profile name"
              value={draft.name}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
              placeholder="Profile name"
              className="mt-1 h-11 max-w-3xl rounded-[var(--radius-control)] border-transparent bg-muted px-3 text-xl font-semibold shadow-none focus-visible:bg-card md:text-2xl"
            />
          )}
        </div>

      </div>
    </div>
  )
}

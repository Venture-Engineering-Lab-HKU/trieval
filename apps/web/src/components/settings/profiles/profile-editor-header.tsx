'use client'

import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft, ProfilesPayload } from '@/lib/profiles/editor-contracts'
import { NativeSelect } from '@/components/ui/native-select'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { NEW_PROFILE_ID } from '@/lib/profiles/editor-contracts'
import { Copy, LibraryBig, Plus, Save, Trash2 } from 'lucide-react'

type Props = Pick<
  ProfileEditorController,
  'saving'
  | 'selectedProfileId'
  | 'profiles'
  | 'lockedSystem'
  | 'selectedProfile'
  | 'systemProfile'
  | 'setCreateModalOpen'
  | 'setScoutDrawerOpen'
  | 'setDeleteModalOpen'
  | 'selectProfile'
  | 'copyProfile'
  | 'saveProfile'
> & { draft: ProfileDraft; payload: ProfilesPayload }

export function ProfileWorkbenchHeader({
  saving,
  payload,
  selectedProfileId,
  draft,
  profiles,
  lockedSystem,
  selectedProfile,
  systemProfile,
  setCreateModalOpen,
  setScoutDrawerOpen,
  setDeleteModalOpen,
  selectProfile,
  copyProfile,
  saveProfile,
}: Props) {
  return (
    <header className="shrink-0 px-1">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            <LibraryBig className="size-4" />
            Evaluation profiles
            <span className="rounded-[var(--radius-control)] bg-secondary px-2 py-0.5 tracking-normal">{profiles.length} profiles</span>
            <span className="rounded-[var(--radius-control)] bg-secondary px-2 py-0.5 tracking-normal">{payload.systemJudges.length} judge starters</span>
          </div>
          <h1 className="mt-2 text-xl font-semibold leading-tight text-foreground sm:text-2xl md:text-3xl">
            Reviewer setup workbench
          </h1>
        </div>
        <div className="hidden shrink-0 flex-wrap gap-2 rounded-[var(--radius-control)] bg-card p-1 shadow-sm md:flex">
          <Button variant="outline" onClick={() => setCreateModalOpen(true)} className="rounded-[var(--radius-control)]">
            <Plus className="size-4" />
            New profile
          </Button>
          <Button variant="outline" onClick={() => setScoutDrawerOpen(true)} className="rounded-[var(--radius-control)]">
            {lockedSystem ? 'Ask Scout' : 'Edit with Scout'}
          </Button>
          {lockedSystem ? (
            <Button className="rounded-[var(--radius-control)]" onClick={() => {
              if (systemProfile) copyProfile(systemProfile)
            }}>
              <Copy className="size-4" />
              Make editable copy
            </Button>
          ) : (
            <>
              {draft.profile_id ? (
                <Button variant="outline" className="rounded-[var(--radius-control)]" onClick={() => setDeleteModalOpen(true)} disabled={saving}>
                  <Trash2 className="size-4" />
                  Delete
                </Button>
              ) : null}
              <Button className="rounded-[var(--radius-control)]" onClick={saveProfile} disabled={saving}>
                <Save className="size-4" />
                Save profile
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="mt-3 grid min-w-0 gap-2 @5xl:hidden">
        <label className="grid min-w-0 gap-1.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">Current profile</span>
          <NativeSelect
            value={selectedProfileId}
            onChange={(event) => {
              const profile = profiles.find((item) => item.profile_id === event.target.value)
              if (profile) selectProfile(profile)
            }}
            className="h-11 w-full rounded-[var(--radius-control)] border border-border bg-card px-3 text-sm font-semibold text-foreground"
          >
            {!selectedProfile && <option value={NEW_PROFILE_ID}>New unsaved profile</option>}
            {profiles.map((profile) => (
              <option key={profile.profile_id} value={profile.profile_id}>{profile.name}</option>
            ))}
          </NativeSelect>
        </label>
        <div className="grid min-w-0 grid-cols-2 gap-2 md:hidden">
          <Button variant="outline" onClick={() => setCreateModalOpen(true)} className="rounded-[var(--radius-control)]">
            <Plus className="size-4" />
            New profile
          </Button>
          <Button variant="outline" onClick={() => setScoutDrawerOpen(true)} className="rounded-[var(--radius-control)]">
            {lockedSystem ? 'Ask Scout' : 'Edit with Scout'}
          </Button>
          {lockedSystem ? (
            <Button className="col-span-2 rounded-[var(--radius-control)]" onClick={() => {
              if (systemProfile) copyProfile(systemProfile)
            }}>
              <Copy className="size-4" />
              Make editable copy
            </Button>
          ) : (
            <>
              {draft.profile_id ? (
                <Button variant="outline" className="rounded-[var(--radius-control)]" onClick={() => setDeleteModalOpen(true)} disabled={saving}>
                  <Trash2 className="size-4" />
                  Delete
                </Button>
              ) : null}
              <Button className={cn('rounded-[var(--radius-control)]', !draft.profile_id && 'col-span-2')} onClick={saveProfile} disabled={saving}>
                <Save className="size-4" />
                Save profile
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

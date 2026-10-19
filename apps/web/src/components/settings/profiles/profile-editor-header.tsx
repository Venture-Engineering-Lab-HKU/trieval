'use client'

import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft, ProfilesPayload } from '@/lib/profiles/editor-contracts'
import { NativeSelect } from '@/components/ui/native-select'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { NEW_PROFILE_ID } from '@/lib/profiles/editor-contracts'
import { ArrowLeft, Copy, MessageCircle, Plus, Save, Trash2 } from 'lucide-react'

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
> & { draft: ProfileDraft; payload: ProfilesPayload; onBack: () => void }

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
  onBack,
}: Props) {
  return (
    <header className="shrink-0 px-1">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="flex min-w-0 items-start gap-2">
          <Button type="button" variant="ghost" size="icon" className="-ml-2 mt-0.5 shrink-0" onClick={onBack} aria-label="Back to templates"><ArrowLeft className="size-4" /></Button>
          <div className="min-w-0">
          <h1 className="truncate text-[1.875rem] font-black leading-9 tracking-[-0.04em] text-foreground" title={draft.name || 'New template'}>{draft.name || 'New template'}</h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted-foreground">
            <strong className="text-foreground">{lockedSystem ? 'Ready-made' : 'Mine'}</strong>
            <span>{draft.metrics.length} criteria</span>
            <span>{lockedSystem ? payload.systemJudges.length : draft.judges.length} judges</span>
            <span>{draft.promptTemplate.trim() ? 'Prompt ready' : 'Prompt incomplete'}</span>
          </div>
          </div>
        </div>
        <div className="hidden shrink-0 flex-wrap gap-2 md:flex">
          <Button variant="outline" data-open-scout="true" onClick={() => setScoutDrawerOpen(true)} className="rounded-[var(--radius-control)]">
            <MessageCircle className="size-4" />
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
                <Button variant="outline" data-open-delete="true" className="rounded-[var(--radius-control)]" onClick={() => setDeleteModalOpen(true)} disabled={saving}>
                  Delete
                </Button>
              ) : null}
              <Button className="rounded-[var(--radius-control)]" onClick={saveProfile} disabled={saving}>
                <Save className="size-4" />
                Save template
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
              New template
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
                Save template
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

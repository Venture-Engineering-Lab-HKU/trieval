'use client'

import { useState } from 'react'

import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft, ProfilesPayload } from '@/lib/profiles/editor-contracts'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { ModalChoice, ProfileModal } from './profile-editor-parts'
import { AlertTriangle, Copy, FileText, Plus, Trash2 } from 'lucide-react'

type Props = Pick<
  ProfileEditorController,
  'saving'
  | 'createModalOpen'
  | 'deleteModalOpen'
  | 'judgeModalOpen'
  | 'lockedSystem'
  | 'selectedProfile'
  | 'systemProfile'
  | 'setCreateModalOpen'
  | 'setDeleteModalOpen'
  | 'setJudgeModalOpen'
  | 'startBlank'
  | 'copyProfile'
  | 'addBlankJudge'
  | 'addTemplateJudge'
  | 'deleteProfile'
> & { draft: ProfileDraft; payload: ProfilesPayload }

function NewTemplateDialog({ systemProfile, selectedProfile, onClose, startBlank, copyProfile }: {
  systemProfile?: ProfilesPayload['profiles'][number]
  selectedProfile?: ProfilesPayload['profiles'][number]
  onClose: () => void
  startBlank: (name?: string) => void
  copyProfile: (profile: ProfilesPayload['profiles'][number], name?: string) => void
}) {
  const [source, setSource] = useState<'blank' | 'default' | 'current'>('default')
  const [name, setName] = useState('')
  const create = () => {
    if (source === 'blank') startBlank(name)
    else if (source === 'default' && systemProfile) copyProfile(systemProfile, name)
    else if (source === 'current' && selectedProfile) copyProfile(selectedProfile, name)
  }
  return <ProfileModal eyebrow="New template" title="New template" description="Choose a starting point. Scout opens beside it so you can shape it straight away." onClose={onClose}
    footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={create} disabled={!name.trim() || (source === 'default' && !systemProfile) || (source === 'current' && !selectedProfile)}>Create template</Button></>}>
    <div className="grid min-w-0 gap-2">
      <ModalChoice icon={<Plus className="size-4" />} title="Start from scratch" description="Empty rubric, prompt and judge group." selected={source === 'blank'} onClick={() => setSource('blank')} />
      <ModalChoice icon={<FileText className="size-4" />} title="Start from the default" description="Copy the default criteria, prompt and ready-made judges." selected={source === 'default'} onClick={() => setSource('default')} disabled={!systemProfile} />
      <ModalChoice icon={<Copy className="size-4" />} title="Copy this template" description="Start from the template currently open in the editor." selected={source === 'current'} onClick={() => setSource('current')} disabled={!selectedProfile} />
      <div className="mt-2"><Field label="Template name" required>{control => <Input {...control} value={name} onChange={event => setName(event.target.value)} placeholder="e.g. Series A deck" />}</Field></div>
    </div>
  </ProfileModal>
}

function AddJudgesDialog({ payload, draft, onClose, addBlankJudge, addTemplateJudge }: {
  payload: ProfilesPayload
  draft: ProfileDraft
  onClose: () => void
  addBlankJudge: () => void
  addTemplateJudge: (judge: ProfilesPayload['systemJudges'][number]) => void
}) {
  const alreadyAdded = new Set(draft.judges.map(judge => judge.source_judge_id).filter(Boolean))
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const toggle = (id: string) => setSelectedIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
  const addSelected = () => {
    payload.systemJudges.filter(judge => selectedIds.includes(judge.judge_id)).forEach(judge => addTemplateJudge(judge))
    onClose()
  }
  return <ProfileModal eyebrow="Judge group" title="Add judges" description="Start from ready-made judges or write one yourself. You can edit everything after." onClose={onClose} maxWidthClassName="max-w-[760px]"
    footer={<><span className="mr-auto text-xs font-semibold text-muted-foreground">{selectedIds.length} selected</span><Button variant="outline" onClick={onClose}>Cancel</Button><Button onClick={addSelected} disabled={selectedIds.length === 0}>Add judges</Button></>}>
    <Button type="button" variant="ghost" onClick={() => { addBlankJudge(); onClose() }} className="block h-auto w-full whitespace-normal rounded-[var(--radius-control)] border border-border p-3 text-left hover:bg-muted">
      <strong className="block text-sm">Write a new judge</strong><span className="mt-1 block text-xs font-normal text-muted-foreground">Blank judge with your own lens and instructions.</span>
    </Button>
    <h3 className="mt-4 text-xs font-black">Ready-made judges</h3>
    <div className="mt-2 grid min-w-0 gap-2 sm:grid-cols-2">
      {payload.systemJudges.map(judge => {
        const added = alreadyAdded.has(judge.judge_id)
        const checked = added || selectedIds.includes(judge.judge_id)
        return <label key={judge.judge_id} className="flex cursor-pointer items-start gap-3 rounded-[var(--radius-control)] border border-border p-3 has-[:checked]:border-foreground has-[:checked]:bg-muted">
          <input type="checkbox" className="mt-0.5 size-4 accent-primary" checked={checked} disabled={added} onChange={() => toggle(judge.judge_id)} />
          <span className="min-w-0"><strong className="block text-xs">{judge.name}</strong><span className="mt-0.5 block text-[0.6875rem] text-muted-foreground">{judge.role_label || judge.title || 'Ready-made judge'}{added ? ' · already added' : ''}</span></span>
        </label>
      })}
    </div>
  </ProfileModal>
}

export function ProfileEditorDialogs({
  saving,
  payload,
  draft,
  createModalOpen,
  deleteModalOpen,
  judgeModalOpen,
  lockedSystem,
  selectedProfile,
  systemProfile,
  setCreateModalOpen,
  setDeleteModalOpen,
  setJudgeModalOpen,
  startBlank,
  copyProfile,
  addBlankJudge,
  addTemplateJudge,
  deleteProfile,
}: Props) {
  return (
    <>
      {createModalOpen ? <NewTemplateDialog systemProfile={systemProfile} selectedProfile={selectedProfile} onClose={() => setCreateModalOpen(false)} startBlank={startBlank} copyProfile={copyProfile} /> : null}

      {judgeModalOpen && !lockedSystem ? <AddJudgesDialog payload={payload} draft={draft} onClose={() => setJudgeModalOpen(false)} addBlankJudge={addBlankJudge} addTemplateJudge={addTemplateJudge} /> : null}

      {deleteModalOpen && draft.profile_id && !lockedSystem ? (
        <ProfileModal
          eyebrow="Delete template"
          title={`Delete ${draft.name || 'this template'}?`}
          description="This removes the template and its own judges. Past reports keep their saved copy."
          onClose={() => setDeleteModalOpen(false)}
          maxWidthClassName="max-w-[620px]"
          footer={
            <>
              <Button variant="outline" onClick={() => setDeleteModalOpen(false)} disabled={saving} className="rounded-[var(--radius-control)]">
                Cancel
              </Button>
              <Button variant="destructive" onClick={deleteProfile} disabled={saving} className="rounded-[var(--radius-control)]">
                <Trash2 className="size-4" />
                Delete template
              </Button>
            </>
          }
        >
          <div className="flex gap-3 rounded-[var(--radius-control)] bg-warning/20 p-4 text-warning-foreground shadow-sm">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            <p className="text-sm font-semibold leading-6">
              If a team or draft submission is using this profile, choose a different profile there before running a new evaluation.
            </p>
          </div>
        </ProfileModal>
      ) : null}
    </>
  )
}

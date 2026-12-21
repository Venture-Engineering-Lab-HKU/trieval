'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronRight, Plus, Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { PageFrame } from '@/components/layout/page-frame'
import { useProfileEditor } from '@/lib/profiles/client/use-profile-editor'
import { SYSTEM_PROFILE_ID } from '@/lib/profiles/editor-contracts'
import { cn } from '@/lib/utils'
import { ProfileScoutPanel } from '@/components/assistant/surfaces/profile-editor/profile-scout-panel'
import { ScoutDrawer } from '@/components/assistant/scout-drawer'
import { READ_ONLY_SCOUT_TOOLS, draftToAssistantState } from '@/lib/profiles/editor-scout'
import { ProfileEditorDialogs } from './profile-editor-dialogs'
import { TemplateJudgesTab, TemplatePartsTab, TemplateQuestionsTab } from './template-editor-view'
import { filterProfileDirectory } from '@/lib/profiles/profile-directory-model'

// Templates (owner-approved redesign, 21 December 2026): a plain list, then an
// editor with three tabs. The editor controller keeps every read and command.
export function ProfileEditorScreen({ checking, authorized }: { checking: boolean; authorized: boolean }) {
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const {
    loading,
    readError,
    retryProfiles,
    saving,
    payload,
    selectedProfileId,
    draft,
    createModalOpen,
    scoutDrawerOpen,
    scoutPanelKey,
    deleteModalOpen,
    judgeModalOpen,
    editorTab,
    profileSearch,
    profiles,
    totalWeight,
    lockedSystem,
    selectedProfile,
    systemProfile,
    setDraft,
    setCreateModalOpen,
    setScoutDrawerOpen,
    setDeleteModalOpen,
    setJudgeModalOpen,
    setEditorTab,
    setProfileSearch,
    selectProfile,
    startBlank,
    copyProfile,
    updateMetric,
    addMetric,
    removeMetric,
    addBlankJudge,
    addTemplateJudge,
    updateJudge,
    removeJudge,
    saveProfile,
    deleteProfile,
    applyScoutPatch,
  } = useProfileEditor(authorized)
  const directoryProfiles = useMemo(() => filterProfileDirectory(profiles, profileSearch, 'all'), [profileSearch, profiles])
  // The questions tab is the screen's own; the other two follow the controller's tab (Scout can switch it).
  const [questionsOpen, setQuestionsOpen] = useState(false)
  const [savedKey, setSavedKey] = useState(0)
  const wasSaving = useRef(false)
  useEffect(() => {
    if (wasSaving.current && !saving) setSavedKey(value => value + 1)
    wasSaving.current = saving
  }, [saving])
  useEffect(() => { setQuestionsOpen(false) }, [editorTab, selectedProfileId])

  if (!checking && !authorized) return null
  if (checking || loading) {
    return (
      <PageFrame width="standard" contentClassName="space-y-6">
        <div role="status" aria-label="Loading templates" className="space-y-6">
          <div className="space-y-2.5"><Skeleton className="h-3.5 w-32" /><Skeleton className="h-9 w-64" /></div>
          <div className="rounded-[var(--radius-panel)] border border-border px-6 py-2">{Array.from({ length: 3 }, (_, index) => <div key={index} className="flex items-center justify-between gap-6 border-b border-border py-4.5 last:border-b-0"><div className="flex-1 space-y-2"><Skeleton className="h-3.5 w-2/5" /><Skeleton className="h-2.5 w-3/5" /></div><Skeleton className="h-9 w-24" /></div>)}</div>
        </div>
      </PageFrame>
    )
  }
  if (!payload || !draft) return (
    <PageFrame width="standard" contentClassName="space-y-4">
      <p role="alert" className="text-sm font-semibold">{readError || 'No templates available.'}</p>
      <div><Button type="button" variant="outline" onClick={retryProfiles}>Try again</Button></div>
    </PageFrame>
  )

  const crumb = 'inline-flex items-center text-[0.8125rem] font-semibold leading-none text-muted-foreground hover:text-foreground'
  const rubricOf = (profile: (typeof profiles)[number]) => payload.rubrics.find(rubric => rubric.rubric_version_id === profile.rubric_version_id)
  const describe = (profile: (typeof profiles)[number]) => {
    const parts = rubricOf(profile)?.metrics.length
    const judges = profile.source_type === 'system' ? payload.systemJudges.length : profile.default_system_judge_ids.length + profile.default_custom_judge_ids.length
    return [profile.source_type === 'system' ? 'Made by Trieval' : 'Yours', parts ? `${parts} scoring ${parts === 1 ? 'part' : 'parts'}` : null, judges ? `${judges} ${judges === 1 ? 'judge' : 'judges'}` : null].filter(Boolean).join(' · ')
  }
  const active = questionsOpen ? 'questions' : editorTab === 'judges' ? 'judges' : 'parts'
  const judgeCount = lockedSystem ? payload.systemJudges.length : draft.judges.length
  const tabs: Array<{ key: typeof active; label: string; open: () => void }> = [
    { key: 'parts', label: 'Scoring parts', open: () => { setEditorTab('rubric'); setQuestionsOpen(false) } },
    { key: 'judges', label: 'Judges', open: () => { setEditorTab('judges'); setQuestionsOpen(false) } },
    { key: 'questions', label: 'Questions', open: () => setQuestionsOpen(true) },
  ]
  const saveBar = lockedSystem ? null : (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-[var(--radius-panel)] border border-border bg-card py-4 pl-6 pr-5">
      <span className="text-sm font-bold leading-5">{active === 'judges' ? `${draft.judges.length} ${draft.judges.length === 1 ? 'judge' : 'judges'} on the panel. A template needs at least 3.` : 'Saving writes the questions for you. It takes about a minute.'}</span>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="h-11 font-bold" onClick={() => setWorkspaceOpen(false)} disabled={saving}>Back to templates</Button>
        <Button type="button" className="h-11" onClick={saveProfile} disabled={saving}>{saving ? 'Saving' : 'Save template'}</Button>
      </div>
    </div>
  )

  return (
    <PageFrame width="standard" contentClassName="@container min-w-0 space-y-6">
      {readError ? <div role="alert" className="flex flex-wrap items-center gap-3 text-sm font-semibold">
        <p>{readError}</p><Button type="button" variant="outline" size="sm" onClick={retryProfiles} disabled={saving}>Try again</Button>
      </div> : null}
      {!workspaceOpen ? <>
        <header className="flex min-w-0 flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <Link href="/user/settings" className={cn(crumb, 'mb-2.5')}>Settings</Link>
            <h1 className="text-[1.875rem] font-black leading-[1.15] tracking-[-0.035em]">Templates</h1>
            <p className="mt-1.5 text-[0.8125rem] font-semibold leading-5 text-muted-foreground">A template says how decks are judged: its scoring parts and its judges.</p>
          </div>
          <Button type="button" className="h-10" onClick={() => setCreateModalOpen(true)}><Plus className="size-4" />New template</Button>
        </header>
        {profiles.length > 6 ? (
          <div className="flex h-10 w-full max-w-70 items-center gap-2 rounded-[var(--radius-control)] border border-input bg-card px-3 text-muted-foreground focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2">
            <Search aria-hidden="true" className="size-4 shrink-0" />
            <Input type="search" value={profileSearch} onChange={event => setProfileSearch(event.target.value)} aria-label="Search templates" placeholder="Search templates" className="h-9 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0" />
          </div>
        ) : null}
        <ul aria-label="Templates" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-6 py-1">
          {directoryProfiles.length === 0 ? <li className="py-4.5 text-sm font-semibold text-muted-foreground">No templates match this search.</li> : directoryProfiles.map(profile => (
            <li key={profile.profile_id} className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-border py-3.5 last:border-b-0">
              <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                <div className="min-w-0">
                  <p className="break-words text-sm font-bold leading-5">{profile.name}</p>
                  <p className="mt-0.5 break-words text-xs font-semibold leading-4 text-muted-foreground">{describe(profile)}</p>
                </div>
                {profile.source_type === 'system' ? <Badge variant="secondary" className="font-extrabold">Default</Badge> : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {profile.source_type === 'system' ? <Button type="button" variant="ghost" className="h-9 px-3 font-bold" onClick={() => { selectProfile(profile); setWorkspaceOpen(true) }}>View</Button> : null}
                <Button type="button" variant="outline" className="h-9 px-4 font-bold" onClick={() => { if (profile.source_type === 'system') copyProfile(profile); else selectProfile(profile); setWorkspaceOpen(true) }}>{profile.source_type === 'system' ? 'Copy and edit' : 'Open'}</Button>
              </div>
            </li>
          ))}
        </ul>
      </> : <>
        <header className="flex min-w-0 flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
              <Link href="/user/settings" className={crumb}>Settings</Link>
              <ChevronRight aria-hidden="true" className="size-3.5 text-muted-foreground" />
              <button type="button" onClick={() => setWorkspaceOpen(false)} className={cn(crumb, 'outline-none focus-visible:ring-2 focus-visible:ring-ring')}>Templates</button>
            </div>
            <h1 className="break-words text-[1.875rem] font-black leading-[1.15] tracking-[-0.035em]">{draft.name || 'New template'}</h1>
            <p className="mt-1.5 text-[0.8125rem] font-semibold leading-5 text-muted-foreground">
              {lockedSystem ? 'Made by Trieval' : 'Your template'} · {draft.metrics.length} scoring {draft.metrics.length === 1 ? 'part' : 'parts'} · {judgeCount} {judgeCount === 1 ? 'judge' : 'judges'}{lockedSystem ? ' · copy it to make changes' : draft.profile_id ? '' : ' · not saved yet'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" data-open-scout="true" className="h-10 font-bold" onClick={() => setScoutDrawerOpen(true)}>Ask Scout</Button>
            {lockedSystem ? (
              <Button type="button" className="h-10" onClick={() => { if (systemProfile) copyProfile(systemProfile) }}>Copy and edit</Button>
            ) : (
              <>
                {draft.profile_id ? <Button type="button" variant="outline" data-open-delete="true" className="h-10 font-bold" onClick={() => setDeleteModalOpen(true)} disabled={saving}>Delete</Button> : null}
                <Button type="button" className="h-10" onClick={saveProfile} disabled={saving}>{saving ? 'Saving' : 'Save template'}</Button>
              </>
            )}
          </div>
        </header>
        <nav aria-label="Template" className="!mt-4 flex max-w-full min-w-0 flex-wrap gap-x-7 border-b border-border">
          {tabs.map(tab => (
            <button key={tab.key} type="button" data-profile-tab={tab.key} aria-current={active === tab.key ? 'page' : undefined} onClick={tab.open}
              className={cn('-mb-px inline-flex h-11 shrink-0 items-center border-b-[3px] border-transparent px-0.5 text-[0.9375rem] font-semibold text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring', active === tab.key && 'border-foreground font-extrabold text-foreground')}>
              {tab.label}
            </button>
          ))}
        </nav>

        {active === 'parts' ? <TemplatePartsTab draft={draft} totalWeight={totalWeight} lockedSystem={lockedSystem} setDraft={setDraft} updateMetric={updateMetric} addMetric={addMetric} removeMetric={removeMetric} /> : null}
        {active === 'judges' ? <TemplateJudgesTab payload={payload} draft={draft} lockedSystem={lockedSystem} addBlankJudge={addBlankJudge} addTemplateJudge={addTemplateJudge} updateJudge={updateJudge} removeJudge={removeJudge} /> : null}
        {active === 'questions' ? <TemplateQuestionsTab profileId={lockedSystem ? SYSTEM_PROFILE_ID : draft.profile_id} savedKey={savedKey} /> : null}
        {active === 'questions' ? null : saveBar}
      </>}

      {scoutDrawerOpen ? (
        <ScoutDrawer label="Profile assistant" onClose={() => setScoutDrawerOpen(false)}>
          <ProfileScoutPanel
            key={scoutPanelKey}
            open={scoutDrawerOpen}
            mode={draft.profile_id || lockedSystem ? 'edit_profile' : 'create_profile'}
            profileState={draftToAssistantState(draft)}
            allowedTools={lockedSystem ? READ_ONLY_SCOUT_TOOLS : undefined}
            onApplyPatch={applyScoutPatch}
            onClose={() => setScoutDrawerOpen(false)}
          />
        </ScoutDrawer>
      ) : null}

      <ProfileEditorDialogs
        saving={saving}
        payload={payload}
        draft={draft}
        createModalOpen={createModalOpen}
        deleteModalOpen={deleteModalOpen}
        judgeModalOpen={judgeModalOpen}
        lockedSystem={lockedSystem}
        selectedProfile={selectedProfile}
        systemProfile={systemProfile}
        setCreateModalOpen={setCreateModalOpen}
        setDeleteModalOpen={setDeleteModalOpen}
        setJudgeModalOpen={setJudgeModalOpen}
        startBlank={(name) => { setWorkspaceOpen(true); startBlank(name) }}
        copyProfile={(profile, name) => { setWorkspaceOpen(true); copyProfile(profile, name) }}
        addBlankJudge={addBlankJudge}
        addTemplateJudge={addTemplateJudge}
        deleteProfile={deleteProfile}
      />

    </PageFrame>
  )
}

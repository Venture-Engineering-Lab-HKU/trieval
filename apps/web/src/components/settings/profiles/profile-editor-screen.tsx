'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Plus } from 'lucide-react'
import { useProfileEditor } from '@/lib/profiles/client/use-profile-editor'
import { PageLoader } from '@/components/layout/page-loader'
import { cn } from '@/lib/utils'
import { ProfileScoutPanel } from '@/components/assistant/surfaces/profile-editor/profile-scout-panel'
import { ScoutDrawer } from '@/components/assistant/scout-drawer'
import { SettingsPageShell } from '@/components/settings/settings-shell'
import { READ_ONLY_SCOUT_TOOLS, draftToAssistantState } from '@/lib/profiles/editor-scout'
import { ProfileDetailsSection } from './profile-details-section'
import { ProfileRubricSection } from './profile-rubric-section'
import { ProfileInstructionsSection } from './profile-instructions-section'
import { ProfileJudgesSection } from './profile-judges-section'
import { ProfileWorkbenchHeader } from './profile-editor-header'
import { ProfileEditorTitleBar } from './profile-editor-title-bar'
import { ProfileEditorDialogs } from './profile-editor-dialogs'
import { ProfileLibraryPanel } from './profile-library-panel'
import { PageHeader } from '@/components/layout/page-header'
import { DirectoryToolbar } from '@/components/layout/directory-toolbar'
import { DataList, DataListButtonRow, DataListItem, DataListItems } from '@/components/ui/data-list'
import { SubmissionsEmptyState } from '@/components/submissions/submissions-overview'
import { filterProfileDirectory, summarizeProfileDirectory, type ProfileDirectoryFilter } from '@/lib/profiles/profile-directory-model'

export function ProfileEditorScreen({ checking, authorized }: { checking: boolean; authorized: boolean }) {
  const [workspaceOpen, setWorkspaceOpen] = useState(true)
  const [directoryFilter, setDirectoryFilter] = useState<ProfileDirectoryFilter>('all')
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
    missingPromptPlaceholders,
    promptReady,
    lockedSystem,
    judgeGroupReady,
    selectedProfile,
    systemProfile,
    editorTabs,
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
  const directoryTotals = useMemo(() => summarizeProfileDirectory(profiles), [profiles])
  const directoryProfiles = useMemo(
    () => filterProfileDirectory(profiles, profileSearch, directoryFilter),
    [directoryFilter, profileSearch, profiles]
  )
  if (checking || loading) return <PageLoader label="Loading profiles" />
  if (!authorized) return null
  if (!payload || !draft) return <SettingsPageShell>
    <p role="status">{readError || 'No profiles available.'}</p>
    <Button type="button" variant="outline" onClick={retryProfiles}>Retry profiles</Button>
  </SettingsPageShell>

  return (
    <SettingsPageShell maxWidthClassName="max-w-none">
      {readError ? <div role="status" className="mb-3 flex flex-wrap items-center gap-3 text-sm">
        <p>{readError}</p><Button type="button" variant="outline" onClick={retryProfiles} disabled={saving}>Retry profiles</Button>
      </div> : null}
      {!workspaceOpen ? <>
        <PageHeader
          title="Templates"
          variant="plain"
          actions={<Button type="button" onClick={() => setCreateModalOpen(true)}><Plus className="size-4" />New template</Button>}
        />
        <DirectoryToolbar
          query={profileSearch}
          onQueryChange={setProfileSearch}
          searchLabel="Search templates"
          activeFilter={directoryFilter}
          onFilterChange={(value) => setDirectoryFilter(value as ProfileDirectoryFilter)}
          filters={[
            { value: 'all', label: 'All', count: directoryTotals.all },
            { value: 'mine', label: 'Mine', count: directoryTotals.mine },
            { value: 'ready-made', label: 'Ready made', count: directoryTotals.readyMade },
          ]}
        />
        <DataList viewportFill footer={<><span>{directoryProfiles.length} of {profiles.length}</span><span>Evaluation templates</span></>}>
          {directoryProfiles.length === 0 ? (
            <SubmissionsEmptyState title="No matching templates" description="Change the search or filter, or create a new template." />
          ) : (
            <DataListItems label="Evaluation templates">
              {directoryProfiles.map(profile => (
                <DataListItem key={profile.profile_id}>
                  <DataListButtonRow
                    title={profile.name}
                    description={profile.purpose || profile.description || 'Reusable evaluation setup'}
                    actionLabel="Edit template"
                    onClick={() => { selectProfile(profile); setWorkspaceOpen(true) }}
                    values={[
                      { label: 'Source', value: profile.source_type === 'system' ? 'Ready made' : 'Mine' },
                      { label: 'Mode', value: profile.judge_selection === 'manual' ? 'Choose judges' : 'Random judges', align: 'end' },
                    ]}
                  />
                </DataListItem>
              ))}
            </DataListItems>
          )}
        </DataList>
      </> : <div className="flex min-h-0 flex-col trieval-workspace-inset-height gap-3">
          <ProfileWorkbenchHeader
            saving={saving}
            payload={payload}
            selectedProfileId={selectedProfileId}
            draft={draft}
            profiles={profiles}
            lockedSystem={lockedSystem}
            selectedProfile={selectedProfile}
            systemProfile={systemProfile}
            setCreateModalOpen={setCreateModalOpen}
            setScoutDrawerOpen={setScoutDrawerOpen}
            setDeleteModalOpen={setDeleteModalOpen}
            selectProfile={selectProfile}
            copyProfile={copyProfile}
            saveProfile={saveProfile}
          />
        <div className="grid min-h-0 min-w-0 flex-1 gap-3 @5xl:grid-cols-[13.5rem_minmax(0,1fr)]">
          <ProfileLibraryPanel
            profiles={directoryProfiles}
            totalProfiles={profiles.length}
            query={profileSearch}
            onQueryChange={setProfileSearch}
            selectedProfileId={selectedProfileId}
            onSelect={selectProfile}
            onCreate={() => setCreateModalOpen(true)}
          />
          <section className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-[var(--radius-control)] border border-border bg-card">
            <ProfileEditorTitleBar
              draft={draft}
              lockedSystem={lockedSystem}
              setDraft={setDraft}
            />

            <div className="shrink-0 border-y border-border bg-muted px-2 py-1">
              <div className="flex max-w-full gap-1 overflow-x-auto">
              {editorTabs.map((tab) => (
                <Button variant="ghost" size="sm"
                  key={tab.key}
                  type="button"
                  aria-pressed={editorTab === tab.key}
                  onClick={() => setEditorTab(tab.key)}
                  className={["inline-block h-auto min-w-0 whitespace-normal", cn(
                    'shrink-0 rounded-[0.5rem] px-3 py-2 text-left transition',
                    editorTab === tab.key
                      ? 'bg-card text-foreground shadow-[inset_0_0_0_1px_var(--foreground)]'
                      : 'text-muted-foreground hover:bg-card hover:text-foreground'
                  )].join(" ")}
                >
                  <span className="text-sm font-semibold">{tab.label}</span>
                  <span className="ml-2 hidden text-[0.6875rem] font-medium text-muted-foreground sm:inline">
                    {tab.helper}
                  </span>
                </Button>
              ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {editorTab === 'details' ? (
                <ProfileDetailsSection draft={draft} lockedSystem={lockedSystem} setDraft={setDraft} />
              ) : null}

              {editorTab === 'rubric' ? (
                <ProfileRubricSection
                  draft={draft}
                  totalWeight={totalWeight}
                  lockedSystem={lockedSystem}
                  setDraft={setDraft}
                  updateMetric={updateMetric}
                  addMetric={addMetric}
                  removeMetric={removeMetric}
                />
              ) : null}

              {editorTab === 'instructions' ? (
                <ProfileInstructionsSection
                  draft={draft}
                  missingPromptPlaceholders={missingPromptPlaceholders}
                  promptReady={promptReady}
                  lockedSystem={lockedSystem}
                  setDraft={setDraft}
                />
              ) : null}

              {editorTab === 'judges' ? (
                <ProfileJudgesSection
                  payload={payload}
                  draft={draft}
                  lockedSystem={lockedSystem}
                  judgeGroupReady={judgeGroupReady}
                  setJudgeModalOpen={setJudgeModalOpen}
                  updateJudge={updateJudge}
                  removeJudge={removeJudge}
                />
              ) : null}
            </div>
          </section>

        </div>
      </div>}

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

    </SettingsPageShell>
  )
}

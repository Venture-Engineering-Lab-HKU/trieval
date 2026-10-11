'use client'

import { Button } from '@/components/ui/button'

import { useProfileEditor } from '@/lib/profiles/client/use-profile-editor'
import { PageLoader } from '@/components/layout/page-loader'
import { cn } from '@/lib/utils'
import { ProfileScoutPanel } from '@/components/assistant/surfaces/profile-editor/profile-scout-panel'
import { ScoutDrawer } from '@/components/assistant/scout-drawer'
import { SettingsPageShell } from '@/components/settings/settings-shell'
import { ProfileLibraryPanel } from './profile-library-panel'
import { READ_ONLY_SCOUT_TOOLS, draftToAssistantState } from '@/lib/profiles/editor-scout'
import { ProfileDetailsSection } from './profile-details-section'
import { ProfileRubricSection } from './profile-rubric-section'
import { ProfileInstructionsSection } from './profile-instructions-section'
import { ProfileJudgesSection } from './profile-judges-section'
import { ProfileWorkbenchHeader } from './profile-editor-header'
import { ProfileEditorTitleBar } from './profile-editor-title-bar'
import { ProfileEditorDialogs } from './profile-editor-dialogs'

export function ProfileEditorScreen({ checking, authorized }: { checking: boolean; authorized: boolean }) {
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
    visibleProfiles,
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
    addAllOfficialJudges,
    updateJudge,
    removeJudge,
    saveProfile,
    deleteProfile,
    applyScoutPatch,
  } = useProfileEditor(authorized)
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
      <div className="flex min-h-0 flex-col trieval-workspace-inset-height gap-4">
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
        <div className="grid min-w-0 min-h-0 flex-1 gap-4 @5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
            <div className="hidden min-h-0 @5xl:block">
              <ProfileLibraryPanel
                profiles={visibleProfiles}
                totalProfiles={profiles.length}
                query={profileSearch}
                onQueryChange={setProfileSearch}
                selectedProfileId={selectedProfileId}
                onSelect={selectProfile}
                onCreate={() => setCreateModalOpen(true)}
              />
            </div>
          <section className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-card rounded-[var(--radius-control)] shadow-sm">
            <ProfileEditorTitleBar
              draft={draft}
              lockedSystem={lockedSystem}
              setDraft={setDraft}
            />

            <div className="shrink-0 border-y border-border bg-muted/40 px-3 py-2 md:px-5">
              <div className="flex max-w-full gap-1 overflow-x-auto">
              {editorTabs.map((tab) => (
                <Button variant="ghost" size="sm"
                  key={tab.key}
                  type="button"
                  aria-pressed={editorTab === tab.key}
                  onClick={() => setEditorTab(tab.key)}
                  className={["inline-block h-auto min-w-0 whitespace-normal", cn(
                    'shrink-0 rounded-[var(--radius-control)] px-4 py-2 text-left transition',
                    editorTab === tab.key
                      ? 'bg-primary text-primary-foreground'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                  )].join(" ")}
                >
                  <span className="text-sm font-semibold">{tab.label}</span>
                  <span className={cn('ml-2 hidden text-xs font-semibold sm:inline', editorTab === tab.key ? 'text-primary-foreground/65' : 'text-muted-foreground')}>
                    {tab.helper}
                  </span>
                </Button>
              ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-5">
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
        </div>
      </div>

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
        startBlank={startBlank}
        copyProfile={copyProfile}
        addBlankJudge={addBlankJudge}
        addTemplateJudge={addTemplateJudge}
        addAllOfficialJudges={addAllOfficialJudges}
        deleteProfile={deleteProfile}
      />

    </SettingsPageShell>
  )
}

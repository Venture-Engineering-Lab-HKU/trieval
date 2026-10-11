'use client'

import { type ReactNode } from 'react'
import { Bot, FileText, RefreshCcw, Route, TestTube2, Users } from 'lucide-react'

import { Button } from '@/components/ui/button'

import { ProfileScoutPanel } from '@/components/assistant/surfaces/profile-editor/profile-scout-panel'
import { ScoutDrawer } from '@/components/assistant/scout-drawer'
import { NativeSelect } from '@/components/ui/native-select'

import type { ProfileEditorState } from '@/lib/assistant/surfaces/profile-editor/state'
import { type ProfilesPayload } from '@/lib/profiles/editor-contracts'
import { weightTotal, orderedMetrics } from '@/lib/profiles/editor-draft'

import type { useProfilePlayground } from '@/lib/profiles/client/use-profile-playground'

export function ProfilePlaygroundScreen({ payload, profileState, selectedProfileId, selectedProfile, panelOpen, setPanelOpen, panelKey, appliedTools, routeSelectedProfile, resetSandbox, applyAssistantPatch }: ReturnType<typeof useProfilePlayground> & { payload: ProfilesPayload; profileState: ProfileEditorState }) {
  const totalWeight = weightTotal(profileState.metrics)

  return (
    <div className="trieval-workspace-height overflow-hidden bg-background text-foreground">
      <div className="flex h-full min-h-0">
        <section className="flex min-w-0 flex-1 flex-col">
          <header className="shrink-0 border-b border-border bg-card px-3 py-3 sm:px-5 sm:py-4">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div>
                <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                  <TestTube2 className="size-4" />
                  Assistant playground
                </div>
                <h1 className="mt-1 text-xl font-semibold leading-tight sm:text-2xl">Route profiles into Scout</h1>
                <p className="mt-2 hidden max-w-3xl text-sm font-semibold leading-6 text-muted-foreground sm:block">
                  Test-only page. It loads a real profile into local state, routes that state to the existing assistant,
                  and applies approved patches locally without saving them.
                </p>
              </div>
              <div className="grid min-w-0 grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <Button variant="outline" onClick={resetSandbox} className="rounded-[var(--radius-control)]">
                  <RefreshCcw className="size-4" />
                  Reset sandbox
                </Button>
                <Button onClick={() => setPanelOpen(true)} className="rounded-[var(--radius-control)]">
                  <Bot className="size-4" />
                  Open Scout
                </Button>
              </div>
            </div>
          </header>

          <div className="@container min-h-0 min-w-0 flex-1 overflow-y-auto p-3 sm:p-5">
            <div className="grid min-w-0 gap-5 @5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
              <aside className="space-y-4">
                <section className="rounded-[var(--radius-control)] bg-card p-4 shadow-sm">
                  <div className="flex items-center gap-2 text-sm font-semibold">
                    <Route className="size-4" />
                    Profile router
                  </div>
                  <label className="mt-4 block space-y-1.5">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Evaluation profile</span>
                    <NativeSelect
                      value={selectedProfileId}
                      onChange={(event) => routeSelectedProfile(event.target.value)}
                      className="h-11 w-full rounded-[var(--radius-control)] border-0 bg-muted/40 px-3 text-sm font-bold text-foreground shadow-sm outline-none"
                    >
                      {payload.profiles.map((profile) => (
                        <option key={profile.profile_id} value={profile.profile_id}>
                          {profile.name}
                        </option>
                      ))}
                    </NativeSelect>
                  </label>
                  <div className="mt-4 rounded-[var(--radius-control)] bg-warning/20 p-3 text-xs font-bold leading-5 text-warning-foreground">
                    This playground does not call the profile save API. Refreshing or resetting discards approved assistant patches.
                  </div>
                </section>

                <section className="rounded-[var(--radius-control)] bg-card p-4 shadow-sm">
                  <div className="text-sm font-semibold">Routed state</div>
                  <div className="mt-3 grid min-w-0 grid-cols-2 gap-2 2xl:grid-cols-1">
                    <StatCard icon={<FileText className="size-4" />} label="Rubric metrics" value={String(profileState.metrics.length)} />
                    <StatCard icon={<Users className="size-4" />} label="Judges routed" value={String(profileState.judges.length)} />
                    <StatCard icon={<Route className="size-4" />} label="Rubric weight" value={`${Math.round(totalWeight * 100) / 100}%`} />
                    <StatCard icon={<Bot className="size-4" />} label="Applied tools" value={String(appliedTools.length)} />
                  </div>
                </section>
              </aside>

              <section className="space-y-4">
                <article className="rounded-[var(--radius-control)] bg-card p-5 shadow-sm">
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {selectedProfile?.source_type || profileState.source_type} profile
                      </div>
                      <h2 className="mt-1 text-2xl font-semibold">{profileState.name}</h2>
                      <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-muted-foreground">
                        {profileState.description || 'No profile description.'}
                      </p>
                    </div>
                    <div className="rounded-[var(--radius-control)] bg-success-surface px-3 py-2 text-xs font-semibold text-success">
                      Local sandbox
                    </div>
                  </div>
                  <div className="mt-4 rounded-[var(--radius-control)] bg-muted/40 p-4 text-sm font-semibold leading-6 text-foreground shadow-sm">
                    {profileState.purpose || 'No purpose defined.'}
                  </div>
                </article>

                <div className="grid min-w-0 gap-4 xl:grid-cols-2">
                  <article className="rounded-[var(--radius-control)] bg-card p-5 shadow-sm">
                    <h3 className="text-lg font-semibold">Rubric preview</h3>
                    <p className="mt-1 text-xs font-semibold text-muted-foreground">{profileState.rubricName}</p>
                    <div className="mt-4 space-y-2">
                      {orderedMetrics(profileState.metrics).map((metric, index) => (
                        <div key={metric.id || `${metric.name}-${index}`} className="rounded-[var(--radius-control)] bg-muted/40 p-3 shadow-sm">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-sm font-semibold">{index + 1}. {metric.name}</div>
                              <p className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-muted-foreground">
                                {metric.description}
                              </p>
                            </div>
                            <div className="shrink-0 rounded-[var(--radius-control)] bg-card px-2 py-1 text-xs font-semibold text-muted-foreground shadow-sm">
                              {Number(metric.weight) || 0}%
                            </div>
                          </div>
                        </div>
                      ))}
                      {profileState.metrics.length === 0 ? (
                        <div className="rounded-[var(--radius-control)] bg-muted/40 p-3 text-sm font-semibold text-muted-foreground">
                          No metrics routed.
                        </div>
                      ) : null}
                    </div>
                  </article>

                  <article className="rounded-[var(--radius-control)] bg-card p-5 shadow-sm">
                    <h3 className="text-lg font-semibold">Judge preview</h3>
                    <p className="mt-1 text-xs font-semibold text-muted-foreground">
                      Routed from custom judge group or selected system judge ids.
                    </p>
                    <div className="mt-4 space-y-2">
                      {profileState.judges.slice(0, 8).map((judge, index) => (
                        <div key={judge.custom_judge_id || judge.source_judge_id || `${judge.name}-${index}`} className="rounded-[var(--radius-control)] bg-muted/40 p-3 shadow-sm">
                          <div className="text-sm font-semibold">{judge.name}</div>
                          <p className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-muted-foreground">
                            {judge.role_label || judge.title || judge.expertise || 'Reviewer'}
                          </p>
                        </div>
                      ))}
                      {profileState.judges.length > 8 ? (
                        <div className="text-xs font-semibold text-muted-foreground">+{profileState.judges.length - 8} more judges</div>
                      ) : null}
                      {profileState.judges.length === 0 ? (
                        <div className="rounded-[var(--radius-control)] bg-muted/40 p-3 text-sm font-semibold text-muted-foreground">
                          No judges routed.
                        </div>
                      ) : null}
                    </div>
                  </article>
                </div>

                <article className="rounded-[var(--radius-control)] bg-primary p-5 text-primary-foreground shadow-sm">
                  <h3 className="text-lg font-semibold">Current routed state JSON</h3>
                  <p className="mt-1 text-xs font-semibold text-primary-foreground/60">
                    Use this to inspect what the assistant sees after local patch application.
                  </p>
                  <pre className="mt-4 max-h-[360px] overflow-auto rounded-[var(--radius-control)] bg-black/35 p-4 text-xs leading-5 text-primary-foreground/80">
                    {JSON.stringify(profileState, null, 2)}
                  </pre>
                </article>
              </section>
            </div>
          </div>
        </section>

        {panelOpen ? (
          <ScoutDrawer label="Profile sandbox assistant" onClose={() => setPanelOpen(false)}>
            <ProfileScoutPanel
              key={panelKey}
              open={panelOpen}
              mode="edit_profile"
              profileState={profileState}
              onApplyPatch={applyAssistantPatch}
              onClose={() => setPanelOpen(false)}
            />
          </ScoutDrawer>
        ) : null}
      </div>
    </div>
  )
}

function StatCard({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[var(--radius-control)] bg-muted/40 p-3 shadow-sm">
      <div className="flex min-w-0 items-center gap-2 text-xs font-semibold text-muted-foreground">
        {icon}
        <span className="break-words">{label}</span>
      </div>
      <div className="shrink-0 text-sm font-semibold text-foreground">{value}</div>
    </div>
  )
}

'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  Bot,
  FileText,
  RefreshCcw,
  Route,
  TestTube2,
  Users,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { PageLoader } from '@/components/layout/page-loader'
import { ProfileScoutPanel } from '@/components/assistant/surfaces/profile-editor/profile-scout-panel'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import type { EvaluationMetric } from '@/lib/types'
import type { ProfileJudge, ProfilePatch, ToolName } from '@/lib/assistant/runtime/state'
import type { ProfileEditorState } from '@/lib/assistant/surfaces/profile-editor/state'
import { DEFAULT_EVALUATOR_PROMPT_TEMPLATE } from '@/lib/evaluation/prompt-template'

const SYSTEM_PROFILE_ID = 'venture-pitch-review'

type EvaluationProfile = {
  profile_id: string
  name: string
  description?: string | null
  purpose?: string | null
  rubric_version_id?: string | null
  prompt_version_id?: string | null
  judge_selection: 'random' | 'manual'
  default_system_judge_ids: string[]
  default_custom_judge_ids: string[]
  source_type: 'system' | 'custom'
  is_default: boolean
}

type RubricVersion = {
  rubric_version_id: string
  name: string
  description?: string | null
  metrics: EvaluationMetric[]
  rejection_reasons?: string[]
}

type PromptVersion = {
  prompt_version_id: string
  name: string
  description?: string | null
  prompt_template: string
  visual_prompt_template?: string | null
  guidance_prompt?: string | null
}

type RawSystemJudge = {
  judge_id: string
  name?: string | null
  role_label?: string | null
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
  traits?: unknown
}

type RawCustomJudge = {
  custom_judge_id: string
  evaluation_profile_id?: string | null
  source_judge_id?: string | null
  name?: string | null
  role_label?: string | null
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
  traits?: unknown
  authoring_mode?: 'form' | 'prompt' | string | null
  prompt_override?: string | null
  display_order?: number | null
}

type ProfilesPayload = {
  profiles: EvaluationProfile[]
  rubrics: RubricVersion[]
  prompts: PromptVersion[]
  systemJudges: RawSystemJudge[]
  customJudges: RawCustomJudge[]
}

function traitsObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}

function oneToFive(value: unknown, fallback = 3) {
  const parsed = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(parsed)) return String(fallback)
  return String(Math.min(5, Math.max(1, Math.round(parsed))))
}

function listToLine(value: unknown, fallback = '') {
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).join(', ')
  }
  return typeof value === 'string' ? value : fallback
}

function cloneMetrics(metrics: EvaluationMetric[]) {
  return metrics.map((metric, index) => ({
    ...metric,
    order: metric.order ?? index + 1,
    subcriteria: Array.isArray(metric.subcriteria)
      ? metric.subcriteria.map((item) => ({ ...item }))
      : [],
    score_anchors: Array.isArray(metric.score_anchors)
      ? metric.score_anchors.map((item) => ({ ...item }))
      : [],
    calibration_examples: Array.isArray(metric.calibration_examples)
      ? metric.calibration_examples.map((item) => ({ ...item }))
      : [],
    evidence_requirements: Array.isArray(metric.evidence_requirements)
      ? [...metric.evidence_requirements]
      : [],
  }))
}

function officialTemplateToJudge(template: RawSystemJudge): ProfileJudge {
  const traits = traitsObject(template.traits)
  return {
    source_judge_id: template.judge_id,
    name: template.name ? `${template.name} style judge` : 'New judge',
    role_label: template.role_label || '',
    title: template.title || '',
    firm: template.firm || '',
    expertise: template.expertise || '',
    years_in_vc: template.years_in_vc == null ? '' : String(template.years_in_vc),
    investment_strategy: template.investment_strategy || '',
    personality: template.personality || '',
    strictness: oneToFive(traits.strictness),
    risk_tolerance: oneToFive(traits.risk_tolerance),
    experience_level: oneToFive(traits.experience_level),
    industry_focus: listToLine(traits.industry_focus, template.expertise || ''),
    authoring_mode: 'form',
    prompt_override: '',
  }
}

function customJudgeToDraft(judge: RawCustomJudge, index: number): ProfileJudge {
  const traits = traitsObject(judge.traits)
  return {
    custom_judge_id: judge.custom_judge_id,
    source_judge_id: judge.source_judge_id || null,
    name: judge.name || `Judge ${index + 1}`,
    role_label: judge.role_label || '',
    title: judge.title || '',
    firm: judge.firm || '',
    expertise: judge.expertise || '',
    years_in_vc: judge.years_in_vc == null ? '' : String(judge.years_in_vc),
    investment_strategy: judge.investment_strategy || '',
    personality: judge.personality || '',
    strictness: oneToFive(traits.strictness),
    risk_tolerance: oneToFive(traits.risk_tolerance),
    experience_level: oneToFive(traits.experience_level),
    industry_focus: listToLine(traits.industry_focus, judge.expertise || ''),
    authoring_mode: judge.authoring_mode === 'prompt' ? 'prompt' : 'form',
    prompt_override: judge.prompt_override || (typeof traits.prompt_override === 'string' ? traits.prompt_override : ''),
  }
}

function findSystemRubric(payload: ProfilesPayload) {
  return payload.rubrics.find((rubric) => rubric.rubric_version_id === 'system-default-rubric') || payload.rubrics[0]
}

function findSystemPrompt(payload: ProfilesPayload) {
  return payload.prompts.find((prompt) => prompt.prompt_version_id === 'system-default-prompt') || payload.prompts[0]
}

function weightTotal(metrics: EvaluationMetric[]) {
  return metrics.reduce((sum, metric) => sum + (Number(metric.weight) || 0), 0)
}

function orderedMetrics(metrics: EvaluationMetric[]) {
  return [...metrics].sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
}

function profileJudges(profile: EvaluationProfile, payload: ProfilesPayload) {
  const customIds = new Set((profile.default_custom_judge_ids || []).map((id) => id.replace(/^custom:/, '')))
  const customJudges = (payload.customJudges || [])
    .filter((judge) =>
      judge.evaluation_profile_id === profile.profile_id ||
      customIds.has(judge.custom_judge_id)
    )
    .sort((left, right) => (left.display_order ?? 999) - (right.display_order ?? 999))
    .map(customJudgeToDraft)

  if (customJudges.length > 0) return customJudges

  const systemIds = new Set(profile.default_system_judge_ids || [])
  const systemJudges = systemIds.size > 0
    ? payload.systemJudges.filter((judge) => systemIds.has(judge.judge_id))
    : profile.source_type === 'system'
      ? payload.systemJudges
      : []

  return systemJudges.map(officialTemplateToJudge)
}

function profileToPlaygroundState(profile: EvaluationProfile, payload: ProfilesPayload): ProfileEditorState {
  const rubric = profile.rubric_version_id
    ? payload.rubrics.find((item) => item.rubric_version_id === profile.rubric_version_id) || findSystemRubric(payload)
    : findSystemRubric(payload)
  const prompt = profile.prompt_version_id
    ? payload.prompts.find((item) => item.prompt_version_id === profile.prompt_version_id) || findSystemPrompt(payload)
    : findSystemPrompt(payload)

  return {
    profile_id: profile.profile_id,
    source_type: profile.source_type,
    name: profile.name,
    description: profile.description || '',
    purpose: profile.purpose || '',
    rubric_version_id: profile.rubric_version_id || null,
    prompt_version_id: profile.prompt_version_id || null,
    rubricName: rubric?.name || `${profile.name} rubric`,
    rubricDescription: rubric?.description || '',
    metrics: cloneMetrics(rubric?.metrics || []),
    rejectionReasons: (rubric?.rejection_reasons || []).join('\n'),
    promptName: prompt?.name || `${profile.name} instructions`,
    promptDescription: prompt?.description || '',
    promptTemplate: prompt?.prompt_template || DEFAULT_EVALUATOR_PROMPT_TEMPLATE,
    visualPromptTemplate: prompt?.visual_prompt_template || '',
    guidancePrompt: prompt?.guidance_prompt || '',
    judges: profileJudges(profile, payload),
  }
}

export default function EvaluationProfileAssistantPlaygroundPage() {
  const { checking, authorized } = useRequireRole(['user', 'entrepreneur', 'team_admin', 'admin'])
  const [payload, setPayload] = useState<ProfilesPayload | null>(null)
  const [selectedProfileId, setSelectedProfileId] = useState(SYSTEM_PROFILE_ID)
  const [profileState, setProfileState] = useState<ProfileEditorState | null>(null)
  const [loading, setLoading] = useState(true)
  const [panelOpen, setPanelOpen] = useState(true)
  const [panelKey, setPanelKey] = useState(0)
  const [appliedTools, setAppliedTools] = useState<ToolName[]>([])

  const selectedProfile = useMemo(
    () => payload?.profiles.find((profile) => profile.profile_id === selectedProfileId) || null,
    [payload, selectedProfileId]
  )

  useEffect(() => {
    if (!authorized) return
    let cancelled = false

    async function loadProfiles() {
      setLoading(true)
      try {
        const res = await authFetch('/api/user/evaluation-profiles')
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'Could not load profiles')
        if (cancelled) return

        const nextPayload = data as ProfilesPayload
        const preferredProfile =
          nextPayload.profiles.find((profile) => profile.profile_id === selectedProfileId) ||
          nextPayload.profiles.find((profile) => profile.profile_id === SYSTEM_PROFILE_ID) ||
          nextPayload.profiles[0]

        setPayload(nextPayload)
        if (preferredProfile) {
          setSelectedProfileId(preferredProfile.profile_id)
          setProfileState(profileToPlaygroundState(preferredProfile, nextPayload))
        }
      } catch (error) {
        if (!cancelled) toast.error(error instanceof Error ? error.message : 'Could not load profiles')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadProfiles()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized])

  const routeSelectedProfile = (profileId: string) => {
    if (!payload) return
    const profile = payload.profiles.find((item) => item.profile_id === profileId)
    if (!profile) return

    setSelectedProfileId(profile.profile_id)
    setProfileState(profileToPlaygroundState(profile, payload))
    setAppliedTools([])
    setPanelOpen(true)
    setPanelKey((current) => current + 1)
  }

  const resetSandbox = () => {
    if (!selectedProfile || !payload) return
    setProfileState(profileToPlaygroundState(selectedProfile, payload))
    setAppliedTools([])
    setPanelOpen(true)
    setPanelKey((current) => current + 1)
  }

  const applyAssistantPatch = (patch: ProfilePatch, sourceTool?: ToolName | null) => {
    setProfileState((current) => current ? ({
      ...current,
      ...(typeof patch.name === 'string' ? { name: patch.name } : {}),
      ...(typeof patch.description === 'string' ? { description: patch.description } : {}),
      ...(typeof patch.purpose === 'string' ? { purpose: patch.purpose } : {}),
      ...(typeof patch.rubricName === 'string' ? { rubricName: patch.rubricName } : {}),
      ...(typeof patch.rubricDescription === 'string' ? { rubricDescription: patch.rubricDescription } : {}),
      ...(Array.isArray(patch.metrics) ? { metrics: cloneMetrics(patch.metrics) } : {}),
      ...(typeof patch.rejectionReasons === 'string' ? { rejectionReasons: patch.rejectionReasons } : {}),
      ...(typeof patch.promptName === 'string' ? { promptName: patch.promptName } : {}),
      ...(typeof patch.promptDescription === 'string' ? { promptDescription: patch.promptDescription } : {}),
      ...(typeof patch.promptTemplate === 'string' ? { promptTemplate: patch.promptTemplate } : {}),
      ...(typeof patch.visualPromptTemplate === 'string' ? { visualPromptTemplate: patch.visualPromptTemplate } : {}),
      ...(typeof patch.guidancePrompt === 'string' ? { guidancePrompt: patch.guidancePrompt } : {}),
      ...(Array.isArray(patch.judges) ? { judges: patch.judges.map((judge) => ({ ...judge })) } : {}),
    }) : current)

    if (sourceTool) setAppliedTools((current) => [...current, sourceTool])
  }

  if (checking || loading) return <PageLoader label="Loading assistant playground..." />

  if (!authorized) return null

  if (!payload || !profileState) {
    return (
      <main className="min-h-screen bg-[#f4f7f0] p-6">
        <div className="mx-auto max-w-3xl rounded-[8px] bg-white p-6 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
          <AlertTriangle className="size-8 text-[#6a4a00]" />
          <h1 className="mt-3 text-2xl font-black text-[#0e0f0c]">No profiles available</h1>
          <p className="mt-2 text-sm font-semibold text-[#454745]">
            Create or load an evaluation profile before using this assistant playground.
          </p>
        </div>
      </main>
    )
  }

  const totalWeight = weightTotal(profileState.metrics)

  return (
    <main className="h-[calc(100dvh-9.5rem)] overflow-hidden bg-[#f4f7f0] text-[#0e0f0c] md:h-[calc(100dvh-72px)]">
      <div className="flex h-full min-h-0">
        <section className="flex min-w-0 flex-1 flex-col">
          <header className="shrink-0 border-b border-[rgba(14,15,12,0.08)] bg-white px-3 py-3 sm:px-5 sm:py-4">
            <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div>
                <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.2em] text-[#454745]">
                  <TestTube2 className="size-4" />
                  Assistant playground
                </div>
                <h1 className="mt-1 text-2xl font-black leading-tight sm:text-3xl sm:leading-none">Route profiles into Scout</h1>
                <p className="mt-2 hidden max-w-3xl text-sm font-semibold leading-6 text-[#454745] sm:block">
                  Test-only page. It loads a real profile into local state, routes that state to the existing assistant,
                  and applies approved patches locally without saving them.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                <Button variant="outline" onClick={resetSandbox} className="rounded-[8px]">
                  <RefreshCcw className="size-4" />
                  Reset sandbox
                </Button>
                <Button onClick={() => setPanelOpen(true)} className="rounded-[8px]">
                  <Bot className="size-4" />
                  Open Scout
                </Button>
              </div>
            </div>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto p-3 sm:p-5">
            <div className="grid gap-5 2xl:grid-cols-[360px_minmax(0,1fr)]">
              <aside className="space-y-4">
                <section className="rounded-[8px] bg-white p-4 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
                  <div className="flex items-center gap-2 text-sm font-black">
                    <Route className="size-4" />
                    Profile router
                  </div>
                  <label className="mt-4 block space-y-1.5">
                    <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Evaluation profile</span>
                    <select
                      value={selectedProfileId}
                      onChange={(event) => routeSelectedProfile(event.target.value)}
                      className="h-11 w-full rounded-[8px] border-0 bg-[#fbfcf8] px-3 text-sm font-bold text-[#0e0f0c] shadow-[inset_0_0_0_1px_rgba(14,15,12,0.10)] outline-none"
                    >
                      {payload.profiles.map((profile) => (
                        <option key={profile.profile_id} value={profile.profile_id}>
                          {profile.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="mt-4 rounded-[8px] bg-[#fff3cf] p-3 text-xs font-bold leading-5 text-[#6a4a00]">
                    This playground does not call the profile save API. Refreshing or resetting discards approved assistant patches.
                  </div>
                </section>

                <section className="rounded-[8px] bg-white p-4 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
                  <div className="text-sm font-black">Routed state</div>
                  <div className="mt-3 grid grid-cols-2 gap-2 2xl:grid-cols-1">
                    <StatCard icon={<FileText className="size-4" />} label="Rubric metrics" value={String(profileState.metrics.length)} />
                    <StatCard icon={<Users className="size-4" />} label="Judges routed" value={String(profileState.judges.length)} />
                    <StatCard icon={<Route className="size-4" />} label="Rubric weight" value={`${Math.round(totalWeight * 100) / 100}%`} />
                    <StatCard icon={<Bot className="size-4" />} label="Applied tools" value={String(appliedTools.length)} />
                  </div>
                </section>
              </aside>

              <section className="space-y-4">
                <article className="rounded-[8px] bg-white p-5 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
                  <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                    <div>
                      <div className="text-xs font-black uppercase tracking-wide text-[#454745]">
                        {selectedProfile?.source_type || profileState.source_type} profile
                      </div>
                      <h2 className="mt-1 text-2xl font-black">{profileState.name}</h2>
                      <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
                        {profileState.description || 'No profile description.'}
                      </p>
                    </div>
                    <div className="rounded-[8px] bg-[#e2f6d5] px-3 py-2 text-xs font-black text-[#163300]">
                      Local sandbox
                    </div>
                  </div>
                  <div className="mt-4 rounded-[8px] bg-[#fbfcf8] p-4 text-sm font-semibold leading-6 text-[#2f312f] shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
                    {profileState.purpose || 'No purpose defined.'}
                  </div>
                </article>

                <div className="grid gap-4 xl:grid-cols-2">
                  <article className="rounded-[8px] bg-white p-5 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
                    <h3 className="text-lg font-black">Rubric preview</h3>
                    <p className="mt-1 text-xs font-semibold text-[#454745]">{profileState.rubricName}</p>
                    <div className="mt-4 space-y-2">
                      {orderedMetrics(profileState.metrics).map((metric, index) => (
                        <div key={metric.id || `${metric.name}-${index}`} className="rounded-[8px] bg-[#fbfcf8] p-3 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <div className="text-sm font-black">{index + 1}. {metric.name}</div>
                              <p className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-[#454745]">
                                {metric.description}
                              </p>
                            </div>
                            <div className="shrink-0 rounded-[8px] bg-white px-2 py-1 text-xs font-black text-[#454745] shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
                              {Number(metric.weight) || 0}%
                            </div>
                          </div>
                        </div>
                      ))}
                      {profileState.metrics.length === 0 ? (
                        <div className="rounded-[8px] bg-[#fbfcf8] p-3 text-sm font-semibold text-[#454745]">
                          No metrics routed.
                        </div>
                      ) : null}
                    </div>
                  </article>

                  <article className="rounded-[8px] bg-white p-5 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
                    <h3 className="text-lg font-black">Judge preview</h3>
                    <p className="mt-1 text-xs font-semibold text-[#454745]">
                      Routed from custom judge group or selected system judge ids.
                    </p>
                    <div className="mt-4 space-y-2">
                      {profileState.judges.slice(0, 8).map((judge, index) => (
                        <div key={judge.custom_judge_id || judge.source_judge_id || `${judge.name}-${index}`} className="rounded-[8px] bg-[#fbfcf8] p-3 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
                          <div className="text-sm font-black">{judge.name}</div>
                          <p className="mt-1 line-clamp-2 text-xs font-semibold leading-5 text-[#454745]">
                            {judge.role_label || judge.title || judge.expertise || 'Reviewer'}
                          </p>
                        </div>
                      ))}
                      {profileState.judges.length > 8 ? (
                        <div className="text-xs font-black text-[#454745]">+{profileState.judges.length - 8} more judges</div>
                      ) : null}
                      {profileState.judges.length === 0 ? (
                        <div className="rounded-[8px] bg-[#fbfcf8] p-3 text-sm font-semibold text-[#454745]">
                          No judges routed.
                        </div>
                      ) : null}
                    </div>
                  </article>
                </div>

                <article className="rounded-[8px] bg-[#0e0f0c] p-5 text-white shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
                  <h3 className="text-lg font-black">Current routed state JSON</h3>
                  <p className="mt-1 text-xs font-semibold text-white/60">
                    Use this to inspect what the assistant sees after local patch application.
                  </p>
                  <pre className="mt-4 max-h-[360px] overflow-auto rounded-[8px] bg-black/35 p-4 text-xs leading-5 text-white/80">
                    {JSON.stringify(profileState, null, 2)}
                  </pre>
                </article>
              </section>
            </div>
          </div>
        </section>

        {panelOpen ? (
          <div className="fixed inset-0 z-50 w-full bg-[#fbfcf8] md:static md:z-auto md:w-[min(560px,42vw)] md:min-w-[420px] md:max-w-[640px] md:border-l md:border-[rgba(14,15,12,0.10)]">
            <ProfileScoutPanel
              key={panelKey}
              open={panelOpen}
              mode="edit_profile"
              profileState={profileState}
              onApplyPatch={applyAssistantPatch}
              onClose={() => setPanelOpen(false)}
            />
          </div>
        ) : null}
      </div>
    </main>
  )
}

function StatCard({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[8px] bg-[#fbfcf8] p-3 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
      <div className="flex min-w-0 items-center gap-2 text-xs font-black text-[#454745]">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className="shrink-0 text-sm font-black text-[#0e0f0c]">{value}</div>
    </div>
  )
}

'use client'

import { useEffect, useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  Check,
  Copy,
  FileText,
  LibraryBig,
  Plus,
  Save,
  Sparkles,
  Trash2,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageLoader } from '@/components/page-loader'
import { Textarea } from '@/components/ui/textarea'
import { EvaluationProfileAssistantModal } from '@/components/evaluation-profile-assistant/evaluation-profile-assistant-modal'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { cn } from '@/lib/utils'
import type { EvaluationMetric, EvaluationSubcriterion } from '@/lib/types'
import {
  SettingsPageShell,
  SettingsSectionHeader,
  SettingsSurface,
} from '@/components/settings-shell'

const SYSTEM_PROFILE_ID = 'venture-pitch-review'
const NEW_PROFILE_ID = '__new_profile__'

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

type ProfileJudgeDraft = {
  custom_judge_id?: string | null
  source_judge_id?: string | null
  name: string
  role_label: string
  title: string
  firm: string
  expertise: string
  years_in_vc: string
  investment_strategy: string
  personality: string
  strictness: string
  risk_tolerance: string
  experience_level: string
  industry_focus: string
  authoring_mode: 'form' | 'prompt'
  prompt_override: string
}

type ProfileDraft = {
  profile_id: string | null
  source_type: 'system' | 'custom'
  name: string
  description: string
  purpose: string
  rubric_version_id: string | null
  prompt_version_id: string | null
  rubricName: string
  rubricDescription: string
  metrics: EvaluationMetric[]
  rejectionReasons: string
  promptName: string
  promptDescription: string
  promptTemplate: string
  visualPromptTemplate: string
  guidancePrompt: string
  judges: ProfileJudgeDraft[]
}

type EditorTab = 'overview' | 'rubric' | 'instructions' | 'judges'

const STARTER_PROMPT = `You are {{judge_name}}, a careful evaluator reviewing the submitted deck.

Score the deck using the rubric below.

{{criteria_list}}

Return clear strengths, concerns, and actions. Use visible evidence from the deck.`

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

function starterMetric(): EvaluationMetric {
  return {
    id: `criterion_${Date.now()}`,
    name: 'Main criterion',
    description: 'Describe what this profile should evaluate.',
    weight: 100,
    order: 1,
    min_score: 1,
    max_score: 10,
    score_step: 0.1,
    subcriteria: [],
    score_anchors: [],
    calibration_examples: [],
    evidence_requirements: [],
  }
}

function blankJudge(index: number): ProfileJudgeDraft {
  return {
    name: `Judge ${index + 1}`,
    role_label: '',
    title: '',
    firm: '',
    expertise: '',
    years_in_vc: '',
    investment_strategy: '',
    personality: '',
    strictness: '3',
    risk_tolerance: '3',
    experience_level: '3',
    industry_focus: '',
    authoring_mode: 'form',
    prompt_override: '',
  }
}

function officialTemplateToJudge(template: RawSystemJudge): ProfileJudgeDraft {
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

function customJudgeToDraft(judge: RawCustomJudge, index: number): ProfileJudgeDraft {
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

function slug(value: string, fallback: string) {
  const normalized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return normalized || fallback
}

function weightTotal(metrics: EvaluationMetric[]) {
  return metrics.reduce((sum, metric) => sum + (Number(metric.weight) || 0), 0)
}

function orderedMetrics(metrics: EvaluationMetric[]) {
  return [...metrics].sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
}

function subcriteriaToLines(items?: EvaluationSubcriterion[]) {
  return (items || [])
    .map((item) => item.description ? `${item.name}: ${item.description}` : item.name)
    .join('\n')
}

function linesToSubcriteria(value: string): EvaluationSubcriterion[] {
  return value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const [name, ...descriptionParts] = line.split(':')
      return {
        id: slug(name, `signal_${index + 1}`),
        name: name.trim(),
        description: descriptionParts.join(':').trim(),
        weight: 0,
      }
    })
}

function findSystemRubric(payload: ProfilesPayload) {
  return payload.rubrics.find((rubric) => rubric.rubric_version_id === 'system-default-rubric') || payload.rubrics[0]
}

function findSystemPrompt(payload: ProfilesPayload) {
  return payload.prompts.find((prompt) => prompt.prompt_version_id === 'system-default-prompt') || payload.prompts[0]
}

function profileJudges(profile: EvaluationProfile, payload: ProfilesPayload) {
  const ids = new Set((profile.default_custom_judge_ids || []).map((id) => id.replace(/^custom:/, '')))
  return (payload.customJudges || [])
    .filter((judge) =>
      judge.evaluation_profile_id === profile.profile_id ||
      ids.has(judge.custom_judge_id)
    )
    .sort((left, right) => (left.display_order ?? 999) - (right.display_order ?? 999))
    .map(customJudgeToDraft)
}

function profileToDraft(profile: EvaluationProfile, payload: ProfilesPayload): ProfileDraft {
  const rubric = profile.rubric_version_id
    ? payload.rubrics.find((item) => item.rubric_version_id === profile.rubric_version_id) || findSystemRubric(payload)
    : findSystemRubric(payload)
  const prompt = profile.prompt_version_id
    ? payload.prompts.find((item) => item.prompt_version_id === profile.prompt_version_id) || findSystemPrompt(payload)
    : findSystemPrompt(payload)

  return {
    profile_id: profile.source_type === 'system' ? null : profile.profile_id,
    source_type: profile.source_type,
    name: profile.name,
    description: profile.description || '',
    purpose: profile.purpose || '',
    rubric_version_id: profile.rubric_version_id || null,
    prompt_version_id: profile.prompt_version_id || null,
    rubricName: rubric?.name || `${profile.name} rubric`,
    rubricDescription: rubric?.description || '',
    metrics: cloneMetrics(rubric?.metrics || [starterMetric()]),
    rejectionReasons: (rubric?.rejection_reasons || []).join('\n'),
    promptName: prompt?.name || `${profile.name} instructions`,
    promptDescription: prompt?.description || '',
    promptTemplate: prompt?.prompt_template || STARTER_PROMPT,
    visualPromptTemplate: prompt?.visual_prompt_template || '',
    guidancePrompt: prompt?.guidance_prompt || '',
    judges: profile.source_type === 'system' ? [] : profileJudges(profile, payload),
  }
}

function newBlankDraft(): ProfileDraft {
  return {
    profile_id: null,
    source_type: 'custom',
    name: 'New evaluation profile',
    description: '',
    purpose: 'Describe what this profile should evaluate.',
    rubric_version_id: null,
    prompt_version_id: null,
    rubricName: 'New rubric',
    rubricDescription: '',
    metrics: [starterMetric()],
    rejectionReasons: '',
    promptName: 'New instructions',
    promptDescription: '',
    promptTemplate: STARTER_PROMPT,
    visualPromptTemplate: '',
    guidancePrompt: '',
    judges: [],
  }
}

function copyDraftFromProfile(profile: EvaluationProfile, payload: ProfilesPayload): ProfileDraft {
  const draft = profileToDraft(profile, payload)
  const templateJudges = draft.judges.length > 0
    ? draft.judges.map((judge) => ({ ...judge, custom_judge_id: null }))
    : payload.systemJudges.map(officialTemplateToJudge)

  return {
    ...draft,
    profile_id: null,
    source_type: 'custom',
    name: `${profile.name} copy`,
    rubric_version_id: null,
    prompt_version_id: null,
    rubricName: `${profile.name} rubric copy`,
    promptName: `${profile.name} instructions copy`,
    judges: templateJudges,
  }
}

function lines(value: string) {
  return value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
}

export default function EvaluationProfilesPage() {
  const { checking, authorized } = useRequireRole(['user', 'entrepreneur', 'team_admin', 'admin'])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [payload, setPayload] = useState<ProfilesPayload | null>(null)
  const [selectedProfileId, setSelectedProfileId] = useState(SYSTEM_PROFILE_ID)
  const [draft, setDraft] = useState<ProfileDraft | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [assistantModalOpen, setAssistantModalOpen] = useState(false)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [judgeModalOpen, setJudgeModalOpen] = useState(false)
  const [editorTab, setEditorTab] = useState<EditorTab>('overview')

  const profiles = payload?.profiles || []
  const customProfiles = profiles.filter((profile) => profile.source_type === 'custom')
  const totalWeight = draft ? weightTotal(draft.metrics) : 0
  const promptReady = Boolean(draft?.promptTemplate.includes('{{criteria_list}}'))
  const lockedSystem = draft?.source_type === 'system'
  const judgeGroupReady = lockedSystem || (draft?.judges.length ?? 0) >= 3

  const loadProfiles = async (preferredProfileId?: string) => {
    setLoading(true)
    try {
      const res = await authFetch('/api/user/evaluation-profiles')
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not load profiles')
      const nextPayload = data as ProfilesPayload
      setPayload(nextPayload)

      const nextProfileId = preferredProfileId || selectedProfileId
      const nextProfile =
        nextPayload.profiles.find((profile) => profile.profile_id === nextProfileId) ||
        nextPayload.profiles.find((profile) => profile.profile_id === SYSTEM_PROFILE_ID) ||
        nextPayload.profiles[0]

      if (nextProfile) {
        setSelectedProfileId(nextProfile.profile_id)
        setDraft(profileToDraft(nextProfile, nextPayload))
        setEditorTab('overview')
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not load profiles')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (authorized) void loadProfiles(SYSTEM_PROFILE_ID)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized])

  const selectProfile = (profile: EvaluationProfile) => {
    if (!payload) return
    setSelectedProfileId(profile.profile_id)
    setDraft(profileToDraft(profile, payload))
    setCreateModalOpen(false)
    setDeleteModalOpen(false)
    setJudgeModalOpen(false)
    setEditorTab('overview')
  }

  const startBlank = () => {
    setSelectedProfileId(NEW_PROFILE_ID)
    setDraft(newBlankDraft())
    setCreateModalOpen(false)
    setEditorTab('overview')
  }

  const copyProfile = (profile: EvaluationProfile) => {
    if (!payload) return
    setSelectedProfileId(NEW_PROFILE_ID)
    setDraft(copyDraftFromProfile(profile, payload))
    setCreateModalOpen(false)
    setEditorTab('overview')
  }

  const updateMetric = (metricId: string, updates: Partial<EvaluationMetric>) => {
    setDraft((current) => current ? ({
      ...current,
      metrics: current.metrics.map((metric) =>
        metric.id === metricId ? { ...metric, ...updates } : metric
      ),
    }) : current)
  }

  const addMetric = () => {
    setDraft((current) => {
      if (!current) return current
      const nextOrder = current.metrics.length + 1
      return {
        ...current,
        metrics: [
          ...current.metrics,
          {
            ...starterMetric(),
            id: `criterion_${Date.now()}`,
            name: `Criterion ${nextOrder}`,
            weight: 0,
            order: nextOrder,
          },
        ],
      }
    })
  }

  const removeMetric = (metricId: string) => {
    setDraft((current) => {
      if (!current || current.metrics.length <= 1) return current
      return {
        ...current,
        metrics: current.metrics
          .filter((metric) => metric.id !== metricId)
          .map((metric, index) => ({ ...metric, order: index + 1 })),
      }
    })
  }

  const addBlankJudge = () => {
    setDraft((current) => current ? ({
      ...current,
      judges: [...current.judges, blankJudge(current.judges.length)],
    }) : current)
  }

  const addTemplateJudge = (template: RawSystemJudge) => {
    setDraft((current) => {
      if (!current) return current
      if (current.judges.some((judge) => judge.source_judge_id === template.judge_id)) return current
      return {
        ...current,
        judges: [...current.judges, officialTemplateToJudge(template)],
      }
    })
  }

  const addAllOfficialJudges = () => {
    if (!payload) return
    setDraft((current) => {
      if (!current) return current
      const existingSourceIds = new Set(current.judges.map((judge) => judge.source_judge_id).filter(Boolean))
      const missingTemplates = payload.systemJudges.filter((judge) => !existingSourceIds.has(judge.judge_id))
      if (missingTemplates.length === 0) return current
      return {
        ...current,
        judges: [
          ...current.judges,
          ...missingTemplates.map(officialTemplateToJudge),
        ],
      }
    })
  }

  const updateJudge = (index: number, updates: Partial<ProfileJudgeDraft>) => {
    setDraft((current) => current ? ({
      ...current,
      judges: current.judges.map((judge, judgeIndex) =>
        judgeIndex === index ? { ...judge, ...updates } : judge
      ),
    }) : current)
  }

  const removeJudge = (index: number) => {
    setDraft((current) => current ? ({
      ...current,
      judges: current.judges.filter((_, judgeIndex) => judgeIndex !== index),
    }) : current)
  }

  const saveProfile = async () => {
    if (!draft || lockedSystem) return
    if (!draft.name.trim()) {
      toast.error('Profile name is required')
      return
    }
    if (Math.abs(totalWeight - 100) > 0.01) {
      toast.error('Rubric weights must add up to 100%')
      return
    }
    if (!promptReady) {
      toast.error('Instructions must include {{criteria_list}}')
      return
    }
    if (draft.judges.length < 3) {
      toast.error('Create at least 3 judges for this profile')
      return
    }
    const missingJudgeName = draft.judges.findIndex((judge) => !judge.name.trim())
    if (missingJudgeName >= 0) {
      toast.error(`Judge ${missingJudgeName + 1} needs a name`)
      return
    }

    setSaving(true)
    try {
      const normalizedMetrics = orderedMetrics(draft.metrics).map((metric, index) => ({
        ...metric,
        id: slug(metric.name || metric.id, `criterion_${index + 1}`),
        name: metric.name.trim() || `Criterion ${index + 1}`,
        description: metric.description.trim() || 'No description provided.',
        weight: Number(metric.weight) || 0,
        order: index + 1,
        min_score: 1,
        max_score: 10,
        score_step: 0.1,
      }))

      const res = await authFetch('/api/user/evaluation-profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile_id: draft.profile_id,
          name: draft.name,
          description: draft.description,
          purpose: draft.purpose,
          rubric_version_id: draft.rubric_version_id,
          prompt_version_id: draft.prompt_version_id,
          judge_selection: 'manual',
          rubric: {
            id: draft.rubric_version_id,
            name: draft.rubricName || `${draft.name} rubric`,
            description: draft.rubricDescription,
            metrics: normalizedMetrics,
            rejection_reasons: lines(draft.rejectionReasons),
          },
          prompt: {
            id: draft.prompt_version_id,
            name: draft.promptName || `${draft.name} instructions`,
            description: draft.promptDescription,
            prompt_template: draft.promptTemplate,
            visual_prompt_template: draft.visualPromptTemplate,
            guidance_prompt: draft.guidancePrompt,
          },
          judge_group: draft.judges.map((judge) => ({
            ...judge,
            years_in_vc: judge.years_in_vc ? Number(judge.years_in_vc) : null,
            strictness: Number(judge.strictness || 3),
            risk_tolerance: Number(judge.risk_tolerance || 3),
            experience_level: Number(judge.experience_level || 3),
          })),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not save profile')
      toast.success('Profile saved')
      await loadProfiles(data.profile?.profile_id)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save profile')
    } finally {
      setSaving(false)
    }
  }

  const deleteProfile = async () => {
    if (!draft?.profile_id || lockedSystem) return
    setSaving(true)
    try {
      const res = await authFetch('/api/user/evaluation-profiles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', profile_id: draft.profile_id }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || 'Could not delete profile')
      toast.success('Profile deleted')
      setDeleteModalOpen(false)
      await loadProfiles(SYSTEM_PROFILE_ID)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not delete profile')
    } finally {
      setSaving(false)
    }
  }

  const selectedProfile = profiles.find((profile) => profile.profile_id === selectedProfileId)
  const systemProfile = profiles.find((profile) => profile.profile_id === SYSTEM_PROFILE_ID)
  const editorTabs: Array<{ key: EditorTab; label: string; helper: string }> = [
    { key: 'overview', label: 'Overview', helper: 'Name and purpose' },
    { key: 'rubric', label: 'Rubric', helper: `${draft?.metrics.length || 0} criteria` },
    { key: 'instructions', label: 'Instructions', helper: promptReady ? 'Prompt ready' : 'Prompt missing token' },
    { key: 'judges', label: 'Judges', helper: lockedSystem ? '10 official judges' : `${draft?.judges.length || 0} in group` },
  ]

  if (checking || loading) return <PageLoader label="Loading profiles" />
  if (!authorized || !payload || !draft) return null

  return (
    <SettingsPageShell maxWidthClassName="max-w-[1560px]">
      <ProfileLibraryToolbar
        profileCount={profiles.length}
        customProfileCount={customProfiles.length}
        readyMadeJudgeCount={payload.systemJudges.length}
        activeProfileLabel={lockedSystem ? 'Default profile' : 'Custom profile'}
        onBuildWithAssistant={() => setAssistantModalOpen(true)}
      />

      <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)] xl:items-start">
        <div className="xl:sticky xl:top-24">
          <SettingsSurface>
            <ProfileListHeader
              onCreate={() => setCreateModalOpen(true)}
            />

            <div className="mt-5 space-y-2">
              {profiles.map((profile) => (
                <button
                  key={profile.profile_id}
                  type="button"
                  onClick={() => selectProfile(profile)}
                  className={cn(
                    'w-full rounded-[18px] border px-4 py-3 text-left transition',
                    selectedProfileId === profile.profile_id
                      ? 'border-[#0e0f0c] bg-[#0e0f0c] text-white'
                      : 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] hover:bg-[#e2f6d5]'
                  )}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-black">{profile.name}</span>
                    <span className={cn(
                      'rounded-full px-2 py-1 text-[10px] font-black uppercase',
                      selectedProfileId === profile.profile_id ? 'bg-white/10 text-white' : 'bg-white text-[#454745]'
                    )}
                    >
                      {profile.source_type === 'system' ? 'Default' : 'Custom'}
                    </span>
                  </div>
                  <p className={cn(
                    'mt-1 line-clamp-2 text-xs font-semibold',
                    selectedProfileId === profile.profile_id ? 'text-white/65' : 'text-[#454745]'
                  )}
                  >
                    {profile.purpose || profile.description || 'Reusable evaluation setup.'}
                  </p>
                </button>
              ))}
            </div>
          </SettingsSurface>
        </div>

        <div className="space-y-5">
          <SettingsSurface>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-[#454745]">
                  <LibraryBig className="size-4" />
                  {lockedSystem ? 'Default profile' : draft.profile_id ? 'Edit profile' : 'New profile'}
                </div>
                {lockedSystem ? (
                  <h2 className="mt-2 text-4xl font-black">{draft.name || 'Untitled profile'}</h2>
                ) : (
                  <Input
                    value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                    placeholder="Profile name"
                    className="mt-2 h-14 max-w-3xl rounded-[18px] border-[rgba(14,15,12,0.12)] px-4 text-3xl font-black"
                  />
                )}
                <p className="mt-2 max-w-2xl text-sm font-semibold leading-6 text-[#454745]">
                  {lockedSystem
                    ? 'The platform default is locked. Copy it to create your own rubric, prompts, and judges.'
                    : 'This custom profile saves its own rubric, prompts, and judge pool.'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {lockedSystem ? (
                  <Button onClick={() => {
                    if (systemProfile) copyProfile(systemProfile)
                  }}>
                    <Copy className="size-4" />
                    Make editable copy
                  </Button>
                ) : (
                  <>
                    {draft.profile_id ? (
                      <Button variant="outline" onClick={() => setDeleteModalOpen(true)} disabled={saving}>
                        <Trash2 className="size-4" />
                        Delete
                      </Button>
                    ) : null}
                    <Button onClick={saveProfile} disabled={saving}>
                      <Save className="size-4" />
                      Save profile
                    </Button>
                  </>
                )}
              </div>
            </div>
            <div className="mt-5 grid gap-2 md:grid-cols-4">
              {editorTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setEditorTab(tab.key)}
                  className={cn(
                    'rounded-[18px] px-4 py-3 text-left transition',
                    editorTab === tab.key
                      ? 'bg-[#0e0f0c] text-white'
                      : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                  )}
                >
                  <span className="block text-sm font-black">{tab.label}</span>
                  <span className={cn('mt-1 block text-xs font-semibold', editorTab === tab.key ? 'text-white/65' : 'text-[#454745]')}>
                    {tab.helper}
                  </span>
                </button>
              ))}
            </div>
          </SettingsSurface>

          {editorTab === 'overview' ? (
          <SettingsSurface>
            <SettingsSectionHeader
              title="Overview"
              subtitle="Name the profile and describe what kind of material it reviews."
            />
            <div className="mt-5 grid gap-4">
              <label className="space-y-2">
                <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Short description</span>
                <Input
                  value={draft.description}
                  disabled={lockedSystem}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                  className="h-11 font-semibold"
                />
              </label>
              <label className="space-y-2 lg:col-span-2">
                <span className="text-xs font-black uppercase tracking-wide text-[#454745]">What should this profile evaluate?</span>
                <Textarea
                  value={draft.purpose}
                  disabled={lockedSystem}
                  onChange={(event) => setDraft({ ...draft, purpose: event.target.value })}
                  className="min-h-[96px] font-semibold"
                />
              </label>
            </div>
          </SettingsSurface>
          ) : null}

          {editorTab === 'rubric' ? (
          <SettingsSurface>
            <SettingsSectionHeader
              title="Rubric"
              subtitle="Each criterion gets a score. Keep the criteria small, clear, and weighted to 100%."
              action={
                <div className={cn(
                  'rounded-full px-4 py-2 text-sm font-black',
                  Math.abs(totalWeight - 100) <= 0.01 ? 'bg-[#e2f6d5] text-[#163300]' : 'bg-[#fff3cf] text-[#6a4a00]'
                )}
                >
                  {totalWeight}% total
                </div>
              }
            />
            <div className="mt-5 grid gap-4">
              <div className="grid gap-4 lg:grid-cols-2">
                <label className="space-y-2">
                  <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Rubric name</span>
                  <Input
                    value={draft.rubricName}
                    disabled={lockedSystem}
                    onChange={(event) => setDraft({ ...draft, rubricName: event.target.value })}
                    className="h-11 font-semibold"
                  />
                </label>
                <label className="space-y-2">
                  <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Rubric note</span>
                  <Input
                    value={draft.rubricDescription}
                    disabled={lockedSystem}
                    onChange={(event) => setDraft({ ...draft, rubricDescription: event.target.value })}
                    className="h-11 font-semibold"
                  />
                </label>
              </div>

              <div className="grid gap-3">
                {orderedMetrics(draft.metrics).map((metric, index) => (
                  <article key={metric.id} className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4">
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="flex items-center gap-3">
                        <div className="grid size-9 place-items-center rounded-full bg-[#0e0f0c] text-sm font-black text-white">
                          {index + 1}
                        </div>
                        <div>
                          <div className="text-sm font-black">{metric.name || `Criterion ${index + 1}`}</div>
                          <div className="text-xs font-semibold text-[#454745]">{Number(metric.weight) || 0}% weight</div>
                        </div>
                      </div>
                      {!lockedSystem && draft.metrics.length > 1 ? (
                        <Button variant="outline" size="sm" onClick={() => removeMetric(metric.id)}>
                          <Trash2 className="size-4" />
                          Remove
                        </Button>
                      ) : null}
                    </div>

                    <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_120px]">
                      <label className="space-y-2">
                        <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Criterion name</span>
                        <Input
                          value={metric.name}
                          disabled={lockedSystem}
                          onChange={(event) => updateMetric(metric.id, { name: event.target.value })}
                          className="h-11 font-semibold"
                        />
                      </label>
                      <label className="space-y-2">
                        <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Weight</span>
                        <Input
                          type="number"
                          value={metric.weight}
                          disabled={lockedSystem}
                          onChange={(event) => updateMetric(metric.id, { weight: Number(event.target.value) || 0 })}
                          className="h-11 font-semibold"
                        />
                      </label>
                      <label className="space-y-2 lg:col-span-2">
                        <span className="text-xs font-black uppercase tracking-wide text-[#454745]">What this criterion checks</span>
                        <Textarea
                          value={metric.description}
                          disabled={lockedSystem}
                          onChange={(event) => updateMetric(metric.id, { description: event.target.value })}
                          className="min-h-[84px] font-semibold"
                        />
                      </label>
                      <label className="space-y-2 lg:col-span-2">
                        <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Signals inside this criterion</span>
                        <Textarea
                          value={subcriteriaToLines(metric.subcriteria)}
                          disabled={lockedSystem}
                          onChange={(event) => updateMetric(metric.id, { subcriteria: linesToSubcriteria(event.target.value) })}
                          placeholder="One signal per line. Example: Customer proof: named pilots, users, or revenue."
                          className="min-h-[88px] font-semibold"
                        />
                      </label>
                    </div>
                  </article>
                ))}
              </div>

              {!lockedSystem ? (
                <Button variant="outline" onClick={addMetric} className="w-fit">
                  <Plus className="size-4" />
                  Add criterion
                </Button>
              ) : null}
            </div>
          </SettingsSurface>
          ) : null}

          {editorTab === 'instructions' ? (
          <SettingsSurface>
            <SettingsSectionHeader
              title="Instructions"
              subtitle="These prompts are sent to each judge with the full PDF."
              action={
                <div className={cn(
                  'flex items-center gap-2 rounded-full px-4 py-2 text-sm font-black',
                  promptReady ? 'bg-[#e2f6d5] text-[#163300]' : 'bg-[#fff3cf] text-[#6a4a00]'
                )}
                >
                  <FileText className="size-4" />
                  {promptReady ? 'Ready' : 'Needs {{criteria_list}}'}
                </div>
              }
            />
            <div className="mt-5 grid gap-4">
              <div className="grid gap-4 lg:grid-cols-2">
                <label className="space-y-2">
                  <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Instruction name</span>
                  <Input
                    value={draft.promptName}
                    disabled={lockedSystem}
                    onChange={(event) => setDraft({ ...draft, promptName: event.target.value })}
                    className="h-11 font-semibold"
                  />
                </label>
                <label className="space-y-2">
                  <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Instruction note</span>
                  <Input
                    value={draft.promptDescription}
                    disabled={lockedSystem}
                    onChange={(event) => setDraft({ ...draft, promptDescription: event.target.value })}
                    className="h-11 font-semibold"
                  />
                </label>
              </div>
              <label className="space-y-2">
                <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Main prompt</span>
                <Textarea
                  value={draft.promptTemplate}
                  disabled={lockedSystem}
                  onChange={(event) => setDraft({ ...draft, promptTemplate: event.target.value })}
                  className="min-h-[260px] font-mono text-sm"
                />
              </label>
              <label className="space-y-2">
                <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Extra guidance</span>
                <Textarea
                  value={draft.guidancePrompt}
                  disabled={lockedSystem}
                  onChange={(event) => setDraft({ ...draft, guidancePrompt: event.target.value })}
                  placeholder="Optional: add tone, evidence, or scoring rules."
                  className="min-h-[110px] font-semibold"
                />
              </label>
            </div>
          </SettingsSurface>
          ) : null}

          {editorTab === 'judges' ? (
          <SettingsSurface>
            <SettingsSectionHeader
              title="Judge group"
              subtitle="Create a judge pool for this profile. Evaluations select the needed panel from this group."
              action={
                <div className={cn(
                  'flex items-center gap-2 rounded-full px-4 py-2 text-sm font-black',
                  judgeGroupReady ? 'bg-[#e2f6d5] text-[#163300]' : 'bg-[#fff3cf] text-[#6a4a00]'
                )}
                >
                  <Users className="size-4" />
                  {lockedSystem ? '10 official judges' : `${draft.judges.length} judges`}
                </div>
              }
            />

            <div className="mt-5 grid gap-5">
              {!lockedSystem ? (
                <div className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex items-start gap-3">
                      <div className="grid size-11 shrink-0 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
                        <Users className="size-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-black">Judge pool builder</h3>
                        <p className="mt-1 max-w-2xl text-xs font-semibold leading-5 text-[#454745]">
                          Create judges yourself, or start from one of the 10 ready-made judges and edit it.
                        </p>
                      </div>
                    </div>
                    <Button onClick={() => setJudgeModalOpen(true)}>
                      <Plus className="size-4" />
                      Add judge
                    </Button>
                  </div>
                </div>
              ) : null}

              {lockedSystem ? (
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">
                  {payload.systemJudges.map((judge) => (
                    <article key={judge.judge_id} className="rounded-[16px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-3">
                      <div className="text-sm font-black">{judge.name}</div>
                      <div className="mt-1 text-xs font-semibold leading-5 text-[#454745]">
                        {judge.role_label || judge.title || 'Ready-made judge'}
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="grid gap-4">
                  {draft.judges.length === 0 ? (
                    <ProfileEmptyState
                      icon={<Users className="size-6" />}
                      title="No judges in this profile"
                      description="Add at least 3 judges. You can write them yourself or start from ready-made judges and edit them."
                      action={
                        <Button onClick={() => setJudgeModalOpen(true)}>
                          <Plus className="size-4" />
                          Add judge
                        </Button>
                      }
                    />
                  ) : null}

                  {draft.judges.map((judge, index) => (
                    <article key={`${judge.custom_judge_id || judge.source_judge_id || 'new'}-${index}`} className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div className="flex items-center gap-3">
                          <div className="grid size-9 place-items-center rounded-full bg-[#0e0f0c] text-sm font-black text-white">
                            {index + 1}
                          </div>
                          <div>
                            <div className="text-sm font-black">{judge.name || `Judge ${index + 1}`}</div>
                            <div className="text-xs font-semibold text-[#454745]">{judge.role_label || judge.title || 'Custom profile judge'}</div>
                          </div>
                        </div>
                        <Button variant="outline" size="sm" onClick={() => removeJudge(index)}>
                          <Trash2 className="size-4" />
                          Remove
                        </Button>
                      </div>

                      <div className="mt-4 grid gap-3 lg:grid-cols-2">
                        <Input
                          value={judge.name}
                          onChange={(event) => updateJudge(index, { name: event.target.value })}
                          placeholder="Judge name"
                          className="h-11 font-semibold"
                        />
                        <Input
                          value={judge.role_label}
                          onChange={(event) => updateJudge(index, { role_label: event.target.value })}
                          placeholder="Judge lens, e.g. Environmental Data Reviewer"
                          className="h-11 font-semibold"
                        />
                        <Input
                          value={judge.title}
                          onChange={(event) => updateJudge(index, { title: event.target.value })}
                          placeholder="Role/title"
                          className="h-11 font-semibold"
                        />
                        <Input
                          value={judge.firm}
                          onChange={(event) => updateJudge(index, { firm: event.target.value })}
                          placeholder="Organization/background"
                          className="h-11 font-semibold"
                        />
                        <Input
                          value={judge.expertise}
                          onChange={(event) => updateJudge(index, { expertise: event.target.value })}
                          placeholder="Expertise"
                          className="h-11 font-semibold"
                        />
                        <Input
                          value={judge.years_in_vc}
                          onChange={(event) => updateJudge(index, { years_in_vc: event.target.value })}
                          placeholder="Years of experience"
                          type="number"
                          min="0"
                          className="h-11 font-semibold"
                        />
                        <Textarea
                          value={judge.personality}
                          onChange={(event) => updateJudge(index, { personality: event.target.value })}
                          placeholder="Personality and judging style"
                          className="min-h-[92px] font-semibold lg:col-span-2"
                        />
                        <Textarea
                          value={judge.investment_strategy}
                          onChange={(event) => updateJudge(index, { investment_strategy: event.target.value })}
                          placeholder="How this judge evaluates submissions"
                          className="min-h-[104px] font-semibold lg:col-span-2"
                        />
                      </div>

                      <div className="mt-4 grid gap-3 rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
                        <div className="grid gap-3 md:grid-cols-3">
                          <label className="grid gap-1">
                            <span className="text-xs font-black text-[#454745]">Strictness</span>
                            <Input
                              value={judge.strictness}
                              onChange={(event) => updateJudge(index, { strictness: event.target.value })}
                              type="number"
                              min="1"
                              max="5"
                              className="h-11 font-semibold"
                            />
                          </label>
                          <label className="grid gap-1">
                            <span className="text-xs font-black text-[#454745]">Risk tolerance</span>
                            <Input
                              value={judge.risk_tolerance}
                              onChange={(event) => updateJudge(index, { risk_tolerance: event.target.value })}
                              type="number"
                              min="1"
                              max="5"
                              className="h-11 font-semibold"
                            />
                          </label>
                          <label className="grid gap-1">
                            <span className="text-xs font-black text-[#454745]">Experience level</span>
                            <Input
                              value={judge.experience_level}
                              onChange={(event) => updateJudge(index, { experience_level: event.target.value })}
                              type="number"
                              min="1"
                              max="5"
                              className="h-11 font-semibold"
                            />
                          </label>
                        </div>
                        <Input
                          value={judge.industry_focus}
                          onChange={(event) => updateJudge(index, { industry_focus: event.target.value })}
                          placeholder="Focus areas, comma separated"
                          className="h-11 font-semibold"
                        />
                        <div className="flex flex-wrap gap-2">
                          {(['form', 'prompt'] as const).map((mode) => (
                            <Button
                              key={mode}
                              type="button"
                              variant={judge.authoring_mode === mode ? 'default' : 'outline'}
                              onClick={() => updateJudge(index, { authoring_mode: mode })}
                              className="rounded-full font-black"
                            >
                              {mode === 'form' ? 'Profile fields' : 'Advanced judge prompt'}
                            </Button>
                          ))}
                        </div>
                        {judge.authoring_mode === 'prompt' ? (
                          <Textarea
                            value={judge.prompt_override}
                            onChange={(event) => updateJudge(index, { prompt_override: event.target.value })}
                            placeholder="Judge-specific instructions applied before the profile prompt."
                            className="min-h-[170px] font-mono text-sm"
                          />
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </SettingsSurface>
          ) : null}

          {!lockedSystem ? (
            <div className="sticky bottom-4 z-10 flex justify-end rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white/95 p-3 shadow-[0_18px_50px_rgba(14,15,12,0.12)] backdrop-blur">
              <Button onClick={saveProfile} disabled={saving}>
                <Save className="size-4" />
                Save profile
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      {createModalOpen ? (
        <ProfileModal
          eyebrow="Create profile"
          title="How do you want to start?"
          description="Choose the starting point first. You can rename the profile and edit rubrics, prompts, and judges in the workbench right after this."
          onClose={() => setCreateModalOpen(false)}
          footer={
            <Button variant="outline" onClick={() => setCreateModalOpen(false)}>
              Cancel
            </Button>
          }
        >
          <div className="grid gap-3 lg:grid-cols-3">
            <ModalChoice
              icon={<Plus className="size-5" />}
              title="Start from scratch"
              description="Empty rubric, prompt, and judge group. Best when the evaluation is not a pitch deck review."
              onClick={startBlank}
            />
            <ModalChoice
              icon={<Sparkles className="size-5" />}
              title="Start from default"
              description="Copy Venture Pitch Review with 5 criteria, one instruction set, and the 10 ready-made judges."
              onClick={() => {
                if (systemProfile) copyProfile(systemProfile)
              }}
              disabled={!systemProfile}
            />
            <ModalChoice
              icon={<Copy className="size-5" />}
              title="Copy selected profile"
              description="Use the currently open profile as the starting point, then edit the copy."
              onClick={() => {
                if (selectedProfile) copyProfile(selectedProfile)
              }}
              disabled={!selectedProfile}
            />
          </div>
        </ProfileModal>
      ) : null}

      {judgeModalOpen && !lockedSystem ? (
        <ProfileModal
          eyebrow="Judge group"
          title="Add judges to this profile"
          description="Create judges for this profile or start from ready-made examples. Everything you add here can be edited."
          onClose={() => setJudgeModalOpen(false)}
          maxWidthClassName="max-w-[1080px]"
          footer={
            <>
              <div className="mr-auto rounded-full bg-[#e2f6d5] px-4 py-2 text-sm font-black text-[#163300]">
                {draft.judges.length} judges in group
              </div>
              <Button variant="outline" onClick={() => setJudgeModalOpen(false)}>
                Done
              </Button>
            </>
          }
        >
          <div className="grid gap-5 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
            <div className="rounded-[26px] bg-[#0e0f0c] p-5 text-white">
              <div className="grid size-12 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
                <UserRound className="size-6" />
              </div>
              <h3 className="mt-5 text-2xl font-black">Create a new judge</h3>
              <p className="mt-2 text-sm font-semibold leading-6 text-white/70">
                Start with blank fields, then define the judge lens, expertise, personality, and scoring behavior.
              </p>
              <Button
                className="mt-5 bg-white text-[#0e0f0c] hover:bg-[#9fe870]"
                onClick={() => {
                  addBlankJudge()
                  setJudgeModalOpen(false)
                }}
              >
                <Plus className="size-4" />
                Create from scratch
              </Button>
            </div>

            <div className="rounded-[26px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="text-xl font-black">Ready-made judge starters</h3>
                  <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-[#454745]">
                    Add ready-made judges to this profile, then edit their role, expertise, and judging style.
                  </p>
                </div>
                <Button variant="outline" onClick={addAllOfficialJudges}>
                  <Copy className="size-4" />
                  Add all
                </Button>
              </div>

              <div className="mt-5 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {payload.systemJudges.map((judge) => {
                  const alreadyAdded = draft.judges.some((item) => item.source_judge_id === judge.judge_id)
                  return (
                    <article key={judge.judge_id} className="rounded-[18px] border border-[rgba(14,15,12,0.10)] bg-white p-3">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-black">{judge.name}</div>
                          <div className="mt-1 min-h-10 text-xs font-semibold leading-5 text-[#454745]">
                            {judge.role_label || judge.title || 'Ready-made judge'}
                          </div>
                        </div>
                        {alreadyAdded ? (
                          <span className="grid size-7 shrink-0 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
                            <Check className="size-4" />
                          </span>
                        ) : null}
                      </div>
                      <Button
                        variant={alreadyAdded ? 'secondary' : 'outline'}
                        size="sm"
                        className="mt-3 w-full"
                        onClick={() => addTemplateJudge(judge)}
                        disabled={alreadyAdded}
                      >
                        {alreadyAdded ? <Check className="size-3.5" /> : <Plus className="size-3.5" />}
                        {alreadyAdded ? 'Added' : 'Add judge'}
                      </Button>
                    </article>
                  )
                })}
              </div>
            </div>
          </div>
        </ProfileModal>
      ) : null}

      {deleteModalOpen && draft.profile_id && !lockedSystem ? (
        <ProfileModal
          eyebrow="Delete profile"
          title={`Delete ${draft.name || 'this profile'}?`}
          description="This removes the profile and its profile-owned judges. Past evaluation reports keep their saved snapshots."
          onClose={() => setDeleteModalOpen(false)}
          maxWidthClassName="max-w-[620px]"
          footer={
            <>
              <Button variant="outline" onClick={() => setDeleteModalOpen(false)} disabled={saving}>
                Cancel
              </Button>
              <Button variant="destructive" onClick={deleteProfile} disabled={saving}>
                <Trash2 className="size-4" />
                Delete profile
              </Button>
            </>
          }
        >
          <div className="flex gap-3 rounded-[22px] border border-[#f2d48b] bg-[#fff7d8] p-4 text-[#6a4a00]">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            <p className="text-sm font-semibold leading-6">
              If a team or draft submission is using this profile, choose a different profile there before running a new evaluation.
            </p>
          </div>
        </ProfileModal>
      ) : null}

      <EvaluationProfileAssistantModal
        open={assistantModalOpen}
        onClose={() => setAssistantModalOpen(false)}
        onProfileSaved={async (profileId) => {
          setAssistantModalOpen(false)
          await loadProfiles(profileId)
        }}
      />
    </SettingsPageShell>
  )
}

function ProfileLibraryToolbar({
  profileCount,
  customProfileCount,
  readyMadeJudgeCount,
  activeProfileLabel,
  onBuildWithAssistant,
}: {
  profileCount: number
  customProfileCount: number
  readyMadeJudgeCount: number
  activeProfileLabel: string
  onBuildWithAssistant: () => void
}) {
  return (
    <section className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white px-5 py-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-[#454745]">
            <LibraryBig className="size-4" />
            Evaluation library
          </div>
          <div className="mt-2 flex flex-wrap items-end gap-3">
            <h1 className="text-3xl font-black leading-none text-[#0e0f0c] md:text-4xl">
              Evaluation profiles
            </h1>
            <span className="rounded-full bg-[#e2f6d5] px-3 py-1 text-xs font-black text-[#163300]">
              {profileCount} profiles
            </span>
          </div>
          <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
            Build reusable review setups. Each profile owns a rubric, prompts, and a judge group.
          </p>
        </div>

        <div className="grid gap-3 lg:min-w-[500px]">
          <div className="grid gap-2 sm:grid-cols-3">
            <ProfileToolbarStat label="Ready-made judges" value={String(readyMadeJudgeCount)} />
            <ProfileToolbarStat label="Custom profiles" value={String(customProfileCount)} />
            <ProfileToolbarStat label="Editing" value={activeProfileLabel} />
          </div>
          <Button onClick={onBuildWithAssistant} className="w-full justify-center">
            <Sparkles className="size-4" />
            Build with assistant
          </Button>
        </div>
      </div>
    </section>
  )
}

function ProfileToolbarStat({
  label,
  value,
}: {
  label: string
  value: string
}) {
  return (
    <div className="rounded-[18px] bg-[#fbfcf8] px-4 py-3">
      <div className="text-[11px] font-black uppercase tracking-wide text-[#454745]">{label}</div>
      <div className="mt-1 truncate text-base font-black text-[#0e0f0c]">{value}</div>
    </div>
  )
}

function ProfileListHeader({
  onCreate,
}: {
  onCreate: () => void
}) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[rgba(14,15,12,0.10)] pb-5">
      <div>
        <h2 className="text-2xl font-black">Profiles</h2>
        <p className="mt-1 max-w-[220px] text-sm font-semibold leading-5 text-[#454745]">
          Select one to edit, or create a new review setup.
        </p>
      </div>
      <Button size="sm" onClick={onCreate}>
        <Plus className="size-4" />
        New
      </Button>
    </div>
  )
}

function ProfileModal({
  eyebrow,
  title,
  description,
  children,
  footer,
  onClose,
  maxWidthClassName = 'max-w-[780px]',
}: {
  eyebrow: string
  title: string
  description?: string
  children: ReactNode
  footer?: ReactNode
  onClose: () => void
  maxWidthClassName?: string
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#0e0f0c]/55 p-4 py-8 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className={cn(
        'relative w-full overflow-hidden rounded-[32px] border border-[rgba(14,15,12,0.10)] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px]',
        maxWidthClassName
      )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-5 top-5 grid size-9 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] transition hover:bg-[#e2f6d5] hover:text-[#0e0f0c]"
        >
          <X className="size-4" />
        </button>
        <div className="border-b border-[rgba(14,15,12,0.10)] p-7 pr-16">
          <p className="text-xs font-black uppercase tracking-widest text-[#454745]">{eyebrow}</p>
          <h2 id="profile-modal-title" className="mt-2 text-3xl font-black leading-tight text-[#0e0f0c]">
            {title}
          </h2>
          {description ? <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">{description}</p> : null}
        </div>
        <div className="p-7">{children}</div>
        {footer ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[rgba(14,15,12,0.10)] bg-[#f6f8f3] px-7 py-4">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  )
}

function ModalChoice({
  icon,
  title,
  description,
  onClick,
  disabled = false,
}: {
  icon: ReactNode
  title: string
  description: string
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="min-h-[220px] rounded-[26px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5 text-left transition hover:-translate-y-0.5 hover:border-[#0e0f0c] hover:bg-[#e2f6d5] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:border-[rgba(14,15,12,0.10)] disabled:hover:bg-[#fbfcf8]"
    >
      <span className="grid size-12 place-items-center rounded-full bg-[#0e0f0c] text-white">
        {icon}
      </span>
      <span className="mt-5 block text-xl font-black leading-tight text-[#0e0f0c]">{title}</span>
      <span className="mt-3 block text-sm font-semibold leading-6 text-[#454745]">{description}</span>
    </button>
  )
}

function ProfileEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-[26px] border border-dashed border-[rgba(14,15,12,0.18)] bg-[#fbfcf8] p-10 text-center">
      <div className="mx-auto grid size-14 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
        {icon}
      </div>
      <h3 className="mt-4 text-xl font-black text-[#0e0f0c]">{title}</h3>
      <p className="mx-auto mt-2 max-w-lg text-sm font-semibold leading-6 text-[#454745]">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

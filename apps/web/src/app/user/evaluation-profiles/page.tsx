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
  Search,
  Trash2,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageLoader } from '@/components/layout/page-loader'
import { Textarea } from '@/components/ui/textarea'
import { ProfileScoutPanel } from '@/components/assistant/surfaces/profile-editor/profile-scout-panel'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { cn } from '@/lib/utils'
import type { EvaluationMetric, EvaluationSubcriterion } from '@/lib/types'
import type { ProfilePatch, ToolName } from '@/lib/assistant/runtime/state'
import type { ProfileEditorState } from '@/lib/assistant/surfaces/profile-editor/state'
import {
  DEFAULT_EVALUATOR_PROMPT_TEMPLATE,
  REQUIRED_EVALUATOR_PROMPT_PLACEHOLDERS,
  missingEvaluatorPromptPlaceholders,
} from '@/lib/evaluation/prompt-template'
import {
  SettingsPageShell,
} from '@/components/settings/settings-shell'
import { normalizeStandardProfileConfig, type StoredEvaluationProfileConfig } from '@/lib/evaluation-agent/standard-profile'

const SYSTEM_PROFILE_ID = 'venture-pitch-review'
const NEW_PROFILE_ID = '__new_profile__'
const READ_ONLY_SCOUT_TOOLS: ToolName[] = ['read_profile', 'validate_profile']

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
  profile_config?: StoredEvaluationProfileConfig | null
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
  evaluatorInstructions: string
  defaultOutputFields: string
  guidance: string
  assumptions: string
  preferredModel: string
  preferredReasoningEffort: string
  judges: ProfileJudgeDraft[]
}

type EditorTab = 'rubric' | 'instructions' | 'judges' | 'details'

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
    name: 'Main metric',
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
  const customJudges = (payload.customJudges || [])
    .filter((judge) =>
      judge.evaluation_profile_id === profile.profile_id ||
      ids.has(judge.custom_judge_id)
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
    promptTemplate: prompt?.prompt_template || DEFAULT_EVALUATOR_PROMPT_TEMPLATE,
    visualPromptTemplate: prompt?.visual_prompt_template || '',
    guidancePrompt: prompt?.guidance_prompt || '',
    evaluatorInstructions: profile.profile_config?.evaluator_instructions || '',
    defaultOutputFields: (profile.profile_config?.default_output_fields || ['score']).join(', '),
    guidance: profile.profile_config?.guidance || '',
    assumptions: (profile.profile_config?.assumptions || []).join('\n'),
    preferredModel: profile.profile_config?.preferred_model || '',
    preferredReasoningEffort: profile.profile_config?.preferred_reasoning_effort || '',
    judges: profileJudges(profile, payload),
  }
}

function newBlankDraft(): ProfileDraft {
  return {
    profile_id: null,
    source_type: 'custom',
    name: 'New evaluation profile',
    description: '',
    purpose: '',
    rubric_version_id: null,
    prompt_version_id: null,
    rubricName: 'New rubric',
    rubricDescription: '',
    metrics: [],
    rejectionReasons: '',
    promptName: 'New instructions',
    promptDescription: '',
    promptTemplate: DEFAULT_EVALUATOR_PROMPT_TEMPLATE,
    visualPromptTemplate: '',
    guidancePrompt: '',
    evaluatorInstructions: '',
    defaultOutputFields: 'score',
    guidance: '',
    assumptions: '',
    preferredModel: '',
    preferredReasoningEffort: '',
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
    evaluatorInstructions: draft.evaluatorInstructions,
    defaultOutputFields: draft.defaultOutputFields,
    guidance: draft.guidance,
    assumptions: draft.assumptions,
    preferredModel: draft.preferredModel,
    preferredReasoningEffort: draft.preferredReasoningEffort,
    judges: templateJudges,
  }
}

function lines(value: string) {
  return value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
}

function draftToAssistantState(draft: ProfileDraft): ProfileEditorState {
  return {
    profile_id: draft.profile_id,
    source_type: draft.source_type,
    name: draft.name,
    description: draft.description,
    purpose: draft.purpose,
    rubric_version_id: draft.rubric_version_id,
    prompt_version_id: draft.prompt_version_id,
    rubricName: draft.rubricName,
    rubricDescription: draft.rubricDescription,
    metrics: cloneMetrics(draft.metrics),
    rejectionReasons: draft.rejectionReasons,
    promptName: draft.promptName,
    promptDescription: draft.promptDescription,
    promptTemplate: draft.promptTemplate,
    visualPromptTemplate: draft.visualPromptTemplate,
    guidancePrompt: draft.guidancePrompt,
    judges: draft.judges.map((judge) => ({ ...judge })),
  }
}

export default function EvaluationProfilesPage() {
  const { checking, authorized } = useRequireRole(['user', 'entrepreneur', 'team_admin', 'admin'])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [payload, setPayload] = useState<ProfilesPayload | null>(null)
  const [selectedProfileId, setSelectedProfileId] = useState(SYSTEM_PROFILE_ID)
  const [draft, setDraft] = useState<ProfileDraft | null>(null)
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [scoutDrawerOpen, setScoutDrawerOpen] = useState(false)
  const [scoutPanelKey, setScoutPanelKey] = useState(0)
  const [deleteModalOpen, setDeleteModalOpen] = useState(false)
  const [judgeModalOpen, setJudgeModalOpen] = useState(false)
  const [editorTab, setEditorTab] = useState<EditorTab>('rubric')
  const [profileSearch, setProfileSearch] = useState('')

  const profiles = payload?.profiles || []
  const normalizedProfileSearch = profileSearch.trim().toLowerCase()
  const visibleProfiles = normalizedProfileSearch
    ? profiles.filter((profile) => {
      const haystack = [
        profile.name,
        profile.description || '',
        profile.purpose || '',
        profile.source_type,
      ].join(' ').toLowerCase()
      return haystack.includes(normalizedProfileSearch)
    })
    : profiles
  const totalWeight = draft ? weightTotal(draft.metrics) : 0
  const missingPromptPlaceholders = missingEvaluatorPromptPlaceholders(draft?.promptTemplate || '')
  const promptReady = Boolean(draft?.promptTemplate.trim()) && missingPromptPlaceholders.length === 0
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
        setEditorTab('rubric')
        setScoutPanelKey((current) => current + 1)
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
    setEditorTab('rubric')
    setScoutPanelKey((current) => current + 1)
  }

  const enterScoutEditMode = () => {
    setCreateModalOpen(false)
    setDeleteModalOpen(false)
    setJudgeModalOpen(false)
    setEditorTab('rubric')
    setScoutDrawerOpen(true)
  }

  const startBlank = () => {
    setSelectedProfileId(NEW_PROFILE_ID)
    setDraft(newBlankDraft())
    setScoutPanelKey((current) => current + 1)
    enterScoutEditMode()
  }

  const copyProfile = (profile: EvaluationProfile) => {
    if (!payload) return
    setSelectedProfileId(NEW_PROFILE_ID)
    setDraft(copyDraftFromProfile(profile, payload))
    setScoutPanelKey((current) => current + 1)
    enterScoutEditMode()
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
            name: `Metric ${nextOrder}`,
            weight: 0,
            order: nextOrder,
          },
        ],
      }
    })
  }

  const removeMetric = (metricId: string) => {
    setDraft((current) => {
      if (!current) return current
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
    if (draft.metrics.length === 0) {
      toast.error('Add at least one rubric metric')
      return
    }
    if (Math.abs(totalWeight - 100) > 0.01) {
      toast.error('Rubric weights must add up to 100%')
      return
    }
    if (!promptReady) {
      toast.error(`Evaluator prompt is missing: ${missingPromptPlaceholders.map((placeholder) => `{{${placeholder}}}`).join(', ')}`)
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
        name: metric.name.trim() || `Metric ${index + 1}`,
        description: metric.description.trim() || 'No description provided.',
        weight: Number(metric.weight) || 0,
        order: index + 1,
        min_score: Number(metric.min_score) || 1,
        max_score: Number(metric.max_score) || 10,
        score_step: Number(metric.score_step) || 0.1,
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
          profile_config: normalizeStandardProfileConfig({
            version: 1,
            read_only: false,
            evaluator_instructions: draft.evaluatorInstructions,
            default_output_fields: draft.defaultOutputFields.split(',').map((item) => item.trim()).filter(Boolean),
            guidance: draft.guidance,
            assumptions: lines(draft.assumptions),
            preferred_model: draft.preferredModel.trim() || null,
            preferred_reasoning_effort: draft.preferredReasoningEffort.trim() || null,
            source_pack_id: null,
          }),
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

  const applyScoutPatch = (patch: ProfilePatch, sourceTool?: ToolName | null) => {
    if (lockedSystem) {
      toast.error('Make an editable copy before changing the default profile')
      return
    }

    setDraft((current) => {
      if (!current) return current
      return {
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
      }
    })

    if (sourceTool === 'update_rubric' || sourceTool === 'add_rubric_metric') setEditorTab('rubric')
    if (sourceTool === 'update_evaluator_prompt') setEditorTab('instructions')
    if (sourceTool === 'update_judges' || sourceTool === 'add_judge') setEditorTab('judges')
    if (sourceTool === 'update_profile_details') setEditorTab('details')
  }

  const selectedProfile = profiles.find((profile) => profile.profile_id === selectedProfileId)
  const systemProfile = profiles.find((profile) => profile.profile_id === SYSTEM_PROFILE_ID)
  const metricCount = draft?.metrics.length || 0
  const metricCountLabel = `${metricCount} metric${metricCount === 1 ? '' : 's'}`
  const judgeCount = draft?.judges.length || 0
  const judgeCountLabel = lockedSystem ? 'Official pool' : `${judgeCount} in group`
  const editorTabs: Array<{ key: EditorTab; label: string; helper: string }> = [
    { key: 'rubric', label: 'Rubric', helper: metricCountLabel },
    { key: 'instructions', label: 'Evaluator prompt', helper: promptReady ? 'Ready' : `${missingPromptPlaceholders.length} variables missing` },
    { key: 'judges', label: 'Judges', helper: judgeCountLabel },
    { key: 'details', label: 'Details', helper: 'Goal and description' },
  ]

  if (checking || loading) return <PageLoader label="Loading profiles" />
  if (!authorized || !payload || !draft) return null

  return (
    <SettingsPageShell maxWidthClassName="max-w-none">
      <div className={cn(
        'flex min-h-0 flex-col',
        scoutDrawerOpen
          ? 'h-[calc(100dvh-9.5rem)] -mx-3 -my-3 sm:h-[calc(100dvh-72px)] sm:-mx-6 sm:-my-5 lg:-mx-10'
          : 'h-[calc(100dvh-11rem)] gap-3 sm:h-[calc(100dvh-8rem)] sm:gap-4'
      )}
      >
        {!scoutDrawerOpen ? (
        <header className="shrink-0 px-1">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-black uppercase tracking-widest text-[#454745]">
                <LibraryBig className="size-4" />
                Evaluation profiles
                <span className="rounded-[8px] bg-[#eef3e9] px-2 py-0.5 tracking-normal">{profiles.length} profiles</span>
                <span className="rounded-[8px] bg-[#eef3e9] px-2 py-0.5 tracking-normal">{payload.systemJudges.length} judge starters</span>
              </div>
              <h1 className="mt-2 text-xl font-black leading-tight text-[#0e0f0c] sm:text-2xl md:text-3xl">
                Reviewer setup workbench
              </h1>
            </div>
            <div className="hidden shrink-0 flex-wrap gap-2 rounded-[8px] bg-white p-1 shadow-[rgba(14,15,12,0.10)_0_0_0_1px] md:flex">
              <Button variant="outline" onClick={() => setCreateModalOpen(true)} className="rounded-[8px]">
                <Plus className="size-4" />
                New profile
              </Button>
              <Button variant="outline" onClick={() => setScoutDrawerOpen(true)} className="rounded-[8px]">
                {lockedSystem ? 'Ask Scout' : 'Edit with Scout'}
              </Button>
              {lockedSystem ? (
                <Button className="rounded-[8px]" onClick={() => {
                  if (systemProfile) copyProfile(systemProfile)
                }}>
                  <Copy className="size-4" />
                  Make editable copy
                </Button>
              ) : (
                <>
                  {draft.profile_id ? (
                    <Button variant="outline" className="rounded-[8px]" onClick={() => setDeleteModalOpen(true)} disabled={saving}>
                      <Trash2 className="size-4" />
                      Delete
                    </Button>
                  ) : null}
                  <Button className="rounded-[8px]" onClick={saveProfile} disabled={saving}>
                    <Save className="size-4" />
                    Save profile
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="mt-3 grid gap-2 md:hidden">
            <label className="grid gap-1.5">
              <span className="text-[10px] font-black uppercase tracking-[0.12em] text-[#626461]">Current profile</span>
              <select
                value={selectedProfileId}
                onChange={(event) => {
                  const profile = profiles.find((item) => item.profile_id === event.target.value)
                  if (profile) selectProfile(profile)
                }}
                className="h-11 w-full rounded-[10px] border border-[rgba(14,15,12,0.12)] bg-white px-3 text-sm font-black text-[#0e0f0c]"
              >
                {!selectedProfile && <option value={NEW_PROFILE_ID}>New unsaved profile</option>}
                {profiles.map((profile) => (
                  <option key={profile.profile_id} value={profile.profile_id}>{profile.name}</option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => setCreateModalOpen(true)} className="rounded-[10px]">
                <Plus className="size-4" />
                New profile
              </Button>
              <Button variant="outline" onClick={() => setScoutDrawerOpen(true)} className="rounded-[10px]">
                {lockedSystem ? 'Ask Scout' : 'Edit with Scout'}
              </Button>
              {lockedSystem ? (
                <Button className="col-span-2 rounded-[10px]" onClick={() => {
                  if (systemProfile) copyProfile(systemProfile)
                }}>
                  <Copy className="size-4" />
                  Make editable copy
                </Button>
              ) : (
                <>
                  {draft.profile_id ? (
                    <Button variant="outline" className="rounded-[10px]" onClick={() => setDeleteModalOpen(true)} disabled={saving}>
                      <Trash2 className="size-4" />
                      Delete
                    </Button>
                  ) : null}
                  <Button className={cn('rounded-[10px]', !draft.profile_id && 'col-span-2')} onClick={saveProfile} disabled={saving}>
                    <Save className="size-4" />
                    Save profile
                  </Button>
                </>
              )}
            </div>
          </div>
        </header>
        ) : null}

        <div className={cn(
          'grid min-h-0 flex-1 transition-[grid-template-columns] duration-300 ease-out',
          scoutDrawerOpen
            ? 'gap-0 xl:grid-cols-[minmax(0,1fr)_460px] 2xl:grid-cols-[minmax(0,1fr)_520px]'
            : 'gap-4 xl:grid-cols-[320px_minmax(0,1fr)]'
        )}
        >
          {!scoutDrawerOpen ? (
            <div className="hidden min-h-0 xl:block">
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
          ) : null}

          <section className={cn(
            'flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-white',
            scoutDrawerOpen
              ? 'hidden rounded-none border-r border-[rgba(14,15,12,0.10)] xl:flex'
              : 'rounded-[10px] shadow-[rgba(14,15,12,0.10)_0_0_0_1px,rgba(14,15,12,0.04)_0_18px_44px]'
          )}
          >
            <div className="shrink-0 px-4 py-3 md:px-5">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-black uppercase tracking-widest text-[#454745]">
                    {lockedSystem ? 'Default profile' : draft.profile_id ? 'Editing profile' : 'New profile'}
                    <span className="rounded-[8px] bg-[#f4f7f0] px-2 py-0.5 tracking-normal text-[#454745]">
                      {lockedSystem ? 'Read only' : 'Editable'}
                    </span>
                  </div>
                  {lockedSystem ? (
                    <h2 className="mt-1 truncate text-xl font-black leading-tight text-[#0e0f0c] md:text-2xl">{draft.name || 'Untitled profile'}</h2>
                  ) : (
                    <Input
                      value={draft.name}
                      onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                      placeholder="Profile name"
                      className="mt-1 h-11 max-w-3xl rounded-[8px] border-transparent bg-[#f6f8f3] px-3 text-xl font-black shadow-none focus-visible:bg-white md:text-2xl"
                    />
                  )}
                </div>
                {scoutDrawerOpen ? (
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {lockedSystem ? (
                      <Button onClick={() => {
                        if (systemProfile) copyProfile(systemProfile)
                      }} className="rounded-[8px]">
                        <Copy className="size-4" />
                        Make editable copy
                      </Button>
                    ) : (
                      <>
                        {draft.profile_id ? (
                          <Button variant="outline" onClick={() => setDeleteModalOpen(true)} disabled={saving} className="rounded-[8px]">
                            <Trash2 className="size-4" />
                            Delete
                          </Button>
                        ) : null}
                        <Button onClick={saveProfile} disabled={saving} className="rounded-[8px]">
                          <Save className="size-4" />
                          Save profile
                        </Button>
                      </>
                    )}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="shrink-0 border-y border-[rgba(14,15,12,0.08)] bg-[#fbfcf8] px-3 py-2 md:px-5">
              <div className="flex max-w-full gap-1 overflow-x-auto">
              {editorTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setEditorTab(tab.key)}
                  className={cn(
                    'shrink-0 rounded-[8px] px-4 py-2 text-left transition',
                    editorTab === tab.key
                      ? 'bg-[#0e0f0c] text-white'
                      : 'text-[#454745] hover:bg-[#eef3e9] hover:text-[#0e0f0c]'
                  )}
                >
                  <span className="text-sm font-black">{tab.label}</span>
                  <span className={cn('ml-2 hidden text-xs font-semibold sm:inline', editorTab === tab.key ? 'text-white/65' : 'text-[#777b75]')}>
                    {tab.helper}
                  </span>
                </button>
              ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-5">
              {editorTab === 'details' ? (
                <div className="mx-auto max-w-[1180px] space-y-5">
                  <EditorSectionHeader
                    title="Details"
                    subtitle="Store the profile goal and short description outside the main rubric and prompt workflow."
                  />
                  <div className="grid gap-4 rounded-[8px] bg-[#fbfcf8] p-4 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
                    <label className="space-y-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Short description</span>
                      <Input
                        value={draft.description}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                        className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">What should this profile evaluate?</span>
                      <Textarea
                        value={draft.purpose}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, purpose: event.target.value })}
                        className="min-h-[132px] rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                  </div>
                  <div className="grid gap-4 rounded-[8px] bg-[#fbfcf8] p-4 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)] lg:grid-cols-2">
                    <label className="space-y-1.5 lg:col-span-2">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Evaluator instructions</span>
                      <Textarea
                        value={draft.evaluatorInstructions}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, evaluatorInstructions: event.target.value })}
                        placeholder="Portable instructions that travel with the profile snapshot."
                        className="min-h-[110px] rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Default output fields</span>
                      <Input
                        value={draft.defaultOutputFields}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, defaultOutputFields: event.target.value })}
                        placeholder="score, reasoning, evidence"
                        className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Preferred reasoning effort</span>
                      <Input
                        value={draft.preferredReasoningEffort}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, preferredReasoningEffort: event.target.value })}
                        placeholder="medium"
                        className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Preferred model</span>
                      <Input
                        value={draft.preferredModel}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, preferredModel: event.target.value })}
                        placeholder="Use the selected execution engine default"
                        className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Profile guidance</span>
                      <Textarea
                        value={draft.guidance}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, guidance: event.target.value })}
                        placeholder="Cross-judge guidance and scoring assumptions."
                        className="min-h-[92px] rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                    <label className="space-y-1.5 lg:col-span-2">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Assumptions (one per line)</span>
                      <Textarea
                        value={draft.assumptions}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, assumptions: event.target.value })}
                        placeholder="State what the evaluator may assume when the material is incomplete."
                        className="min-h-[92px] rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                  </div>
                </div>
              ) : null}

              {editorTab === 'rubric' ? (
                <div className="mx-auto max-w-[1280px] space-y-5">
                  <EditorSectionHeader
                    title="Rubric"
                    subtitle="Metrics are the scored parts of the evaluator rubric."
                    action={
                      <div className={cn(
                        'rounded-[8px] px-3 py-1.5 text-xs font-black',
                        Math.abs(totalWeight - 100) <= 0.01 ? 'bg-[#e2f6d5] text-[#163300]' : 'bg-[#fff3cf] text-[#6a4a00]'
                      )}
                      >
                        {totalWeight}% total
                      </div>
                    }
                  />
                  <div className="grid gap-4 rounded-[8px] bg-[#fbfcf8] p-4 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)] lg:grid-cols-2">
                    <label className="space-y-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Rubric name</span>
                      <Input
                        value={draft.rubricName}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, rubricName: event.target.value })}
                        className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Rubric note</span>
                      <Input
                        value={draft.rubricDescription}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, rubricDescription: event.target.value })}
                        className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                  </div>

                  {draft.metrics.length === 0 ? (
                    <div className="rounded-[8px] bg-[#fbfcf8] p-5 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
                      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                        <div>
                          <h3 className="text-lg font-black leading-tight text-[#0e0f0c]">No rubric metrics yet</h3>
                          <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-[#454745]">
                            Start with the actual scoring dimensions. Scout can help draft them, but this profile will not pretend a metric already exists.
                          </p>
                        </div>
                        {!lockedSystem ? (
                          <Button onClick={addMetric} className="w-fit rounded-[8px]">
                            <Plus className="size-4" />
                            Add first metric
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-3">
                    {orderedMetrics(draft.metrics).map((metric, index) => (
                      <article key={metric.id} className="rounded-[8px] bg-[#fbfcf8] p-4 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
                        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                          <div className="flex min-w-0 items-center gap-3">
                            <span className="grid size-8 shrink-0 place-items-center rounded-[8px] bg-[#0e0f0c] text-xs font-black text-white">
                              {index + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="truncate text-base font-black">{metric.name || `Metric ${index + 1}`}</div>
                              <div className="mt-0.5 text-xs font-semibold text-[#454745]">{Number(metric.weight) || 0}% weight</div>
                            </div>
                          </div>
                          {!lockedSystem ? (
                            <Button variant="outline" size="sm" onClick={() => removeMetric(metric.id)} className="self-start rounded-[8px]">
                              <Trash2 className="size-4" />
                              Remove
                            </Button>
                          ) : null}
                        </div>

                        <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_132px]">
                          <label className="space-y-1.5">
                            <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Metric name</span>
                            <Input
                              value={metric.name}
                              disabled={lockedSystem}
                              onChange={(event) => updateMetric(metric.id, { name: event.target.value })}
                              className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                            />
                          </label>
                          <label className="space-y-1.5">
                            <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Weight</span>
                            <Input
                              type="number"
                              value={metric.weight}
                              disabled={lockedSystem}
                              onChange={(event) => updateMetric(metric.id, { weight: Number(event.target.value) || 0 })}
                              className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                            />
                          </label>
                          <label className="space-y-1.5 lg:col-span-2">
                            <span className="text-xs font-black uppercase tracking-wide text-[#454745]">What this metric checks</span>
                            <Textarea
                              value={metric.description}
                              disabled={lockedSystem}
                              onChange={(event) => updateMetric(metric.id, { description: event.target.value })}
                              className="min-h-[88px] rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                            />
                          </label>
                          <div className="grid gap-3 sm:grid-cols-3 lg:col-span-2">
                            {([
                              ['min_score', 'Minimum score', metric.min_score ?? 1],
                              ['max_score', 'Maximum score', metric.max_score ?? 10],
                              ['score_step', 'Score step', metric.score_step ?? 0.1],
                            ] as const).map(([key, label, value]) => (
                              <label key={key} className="space-y-1.5">
                                <span className="text-xs font-black uppercase tracking-wide text-[#454745]">{label}</span>
                                <Input
                                  type="number"
                                  value={value}
                                  disabled={lockedSystem}
                                  min={key === 'score_step' ? 0.01 : 0}
                                  step={key === 'score_step' ? 0.01 : 1}
                                  onChange={(event) => updateMetric(metric.id, { [key]: Number(event.target.value) || 0 })}
                                  className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                                />
                              </label>
                            ))}
                          </div>
                          <label className="space-y-1.5 lg:col-span-2">
                            <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Evidence signals</span>
                            <Textarea
                              value={subcriteriaToLines(metric.subcriteria)}
                              disabled={lockedSystem}
                              onChange={(event) => updateMetric(metric.id, { subcriteria: linesToSubcriteria(event.target.value) })}
                              placeholder="One signal per line. Example: Customer proof: named pilots, users, or revenue."
                              className="min-h-[88px] rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                            />
                          </label>
                          <label className="space-y-1.5 lg:col-span-2">
                            <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Evidence requirements</span>
                            <Textarea
                              value={(metric.evidence_requirements || []).join('\n')}
                              disabled={lockedSystem}
                              onChange={(event) => updateMetric(metric.id, {
                                evidence_requirements: lines(event.target.value),
                              })}
                              placeholder="One requirement per line."
                              className="min-h-[76px] rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                            />
                          </label>
                        </div>
                      </article>
                    ))}
                    </div>
                  )}

                  <div className="grid gap-4 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-start">
                    {!lockedSystem && draft.metrics.length > 0 ? (
                      <Button variant="outline" onClick={addMetric} className="w-fit rounded-[8px]">
                        <Plus className="size-4" />
                        Add metric
                      </Button>
                    ) : <span />}
                    <label className="space-y-1.5 rounded-[8px] bg-[#fbfcf8] p-4 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Automatic rejection reasons</span>
                      <Textarea
                        value={draft.rejectionReasons}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, rejectionReasons: event.target.value })}
                        placeholder="One reason per line. Example: No product, customer, or business evidence is present."
                        className="min-h-[104px] rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                  </div>
                </div>
              ) : null}

              {editorTab === 'instructions' ? (
                <div className="mx-auto max-w-[1280px] space-y-5">
                  <EditorSectionHeader
                    title="Evaluator prompt"
                    subtitle="Main instructions sent to every AI judge with the submitted evidence and rubric."
                    action={
                      <div className={cn(
                        'flex items-center gap-2 rounded-[8px] px-3 py-1.5 text-xs font-black',
                        promptReady ? 'bg-[#e2f6d5] text-[#163300]' : 'bg-[#fff3cf] text-[#6a4a00]'
                      )}
                      >
                        <FileText className="size-4" />
                        {promptReady ? 'Ready' : `${missingPromptPlaceholders.length} variables missing`}
                      </div>
                    }
                  />
                  <div className="grid gap-4 rounded-[8px] bg-[#fbfcf8] p-4 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)] lg:grid-cols-2">
                    <label className="space-y-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Instruction name</span>
                      <Input
                        value={draft.promptName}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, promptName: event.target.value })}
                        className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Instruction note</span>
                      <Input
                        value={draft.promptDescription}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, promptDescription: event.target.value })}
                        className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                  </div>
                  <label className="space-y-1.5">
                    <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Evaluator prompt template</span>
                    <Textarea
                      value={draft.promptTemplate}
                      disabled={lockedSystem}
                      onChange={(event) => setDraft({ ...draft, promptTemplate: event.target.value })}
                      className="min-h-[320px] rounded-[8px] border-transparent bg-[#fbfcf8] font-mono text-sm leading-6 text-[#0e0f0c] shadow-[inset_0_0_0_1px_rgba(14,15,12,0.10)] placeholder:text-[#777b75] focus-visible:ring-[#0e0f0c]/15"
                    />
                    <span className="block text-xs font-semibold leading-5 text-[#687068]">
                      Required runtime variables: {REQUIRED_EVALUATOR_PROMPT_PLACEHOLDERS.map((placeholder) => `{{${placeholder}}}`).join(', ')}
                    </span>
                  </label>
                  <div className="grid gap-4 lg:grid-cols-2">
                    <label className="space-y-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Visual evidence prompt</span>
                      <Textarea
                        value={draft.visualPromptTemplate}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, visualPromptTemplate: event.target.value })}
                        placeholder="Optional instructions for reading slide visuals, screenshots, charts, diagrams, or product imagery."
                        className="min-h-[144px] rounded-[8px] border-transparent bg-[#fbfcf8] font-mono text-sm shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                    <label className="space-y-1.5">
                      <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Extra guidance</span>
                      <Textarea
                        value={draft.guidancePrompt}
                        disabled={lockedSystem}
                        onChange={(event) => setDraft({ ...draft, guidancePrompt: event.target.value })}
                        placeholder="Optional: add tone, evidence, or scoring rules that apply across all judges."
                        className="min-h-[144px] rounded-[8px] border-transparent bg-[#fbfcf8] font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                      />
                    </label>
                  </div>
                </div>
              ) : null}

              {editorTab === 'judges' ? (
                <div className="mx-auto max-w-[1360px] space-y-5">
                  <EditorSectionHeader
                    title="Judge group"
                    subtitle="Create a judge pool for this profile. Evaluations select the needed panel from this group."
                    action={
                      <div className={cn(
                        'flex items-center gap-2 rounded-[8px] px-3 py-1.5 text-xs font-black',
                        judgeGroupReady ? 'bg-[#e2f6d5] text-[#163300]' : 'bg-[#fff3cf] text-[#6a4a00]'
                      )}
                      >
                        <Users className="size-4" />
                        {lockedSystem ? '10 official judges' : `${draft.judges.length} judges`}
                      </div>
                    }
                  />
                  <div className="grid gap-4">
              {!lockedSystem ? (
                <div className="rounded-[8px] bg-[#fbfcf8] p-4 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex items-start gap-3">
                      <div className="grid size-10 shrink-0 place-items-center rounded-[8px] bg-[#e2f6d5] text-[#163300]">
                        <Users className="size-5" />
                      </div>
                      <div>
                        <h3 className="text-lg font-black leading-tight">Judge pool builder</h3>
                        <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-[#454745]">
                          Create judges yourself, or start from one of the 10 ready-made judges and edit it.
                        </p>
                      </div>
                    </div>
                    <Button onClick={() => setJudgeModalOpen(true)} className="rounded-[8px]">
                      <Plus className="size-4" />
                      Add judge
                    </Button>
                  </div>
                </div>
              ) : null}

              {lockedSystem ? (
                <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-5">
                  {payload.systemJudges.map((judge) => (
                    <article key={judge.judge_id} className="rounded-[8px] bg-[#fbfcf8] p-4 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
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
                        <Button onClick={() => setJudgeModalOpen(true)} className="rounded-[8px]">
                          <Plus className="size-4" />
                          Add judge
                        </Button>
                      }
                    />
                  ) : null}

                  {draft.judges.map((judge, index) => (
                    <article key={`${judge.custom_judge_id || judge.source_judge_id || 'new'}-${index}`} className="rounded-[8px] bg-[#fbfcf8] p-4 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                        <div className="flex items-center gap-3">
                          <div className="grid size-8 place-items-center rounded-[8px] bg-[#0e0f0c] text-xs font-black text-white">
                            {index + 1}
                          </div>
                          <div>
                            <div className="text-base font-black">{judge.name || `Judge ${index + 1}`}</div>
                            <div className="text-xs font-semibold text-[#454745]">{judge.role_label || judge.title || 'Custom profile judge'}</div>
                          </div>
                        </div>
                        <Button variant="outline" size="sm" onClick={() => removeJudge(index)} className="rounded-[8px]">
                          <Trash2 className="size-4" />
                          Remove
                        </Button>
                      </div>

                      <div className="mt-4 grid gap-3 lg:grid-cols-2">
                        <Input
                          value={judge.name}
                          onChange={(event) => updateJudge(index, { name: event.target.value })}
                          placeholder="Judge name"
                          className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                        />
                        <Input
                          value={judge.role_label}
                          onChange={(event) => updateJudge(index, { role_label: event.target.value })}
                          placeholder="Judge lens, e.g. Environmental Data Reviewer"
                          className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                        />
                        <Input
                          value={judge.title}
                          onChange={(event) => updateJudge(index, { title: event.target.value })}
                          placeholder="Role/title"
                          className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                        />
                        <Input
                          value={judge.firm}
                          onChange={(event) => updateJudge(index, { firm: event.target.value })}
                          placeholder="Organization/background"
                          className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                        />
                        <Input
                          value={judge.expertise}
                          onChange={(event) => updateJudge(index, { expertise: event.target.value })}
                          placeholder="Expertise"
                          className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                        />
                        <Input
                          value={judge.years_in_vc}
                          onChange={(event) => updateJudge(index, { years_in_vc: event.target.value })}
                          placeholder="Years of experience"
                          type="number"
                          min="0"
                          className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                        />
                        <Textarea
                          value={judge.personality}
                          onChange={(event) => updateJudge(index, { personality: event.target.value })}
                          placeholder="Personality and judging style"
                          className="min-h-[104px] rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)] lg:col-span-2"
                        />
                        <Textarea
                          value={judge.investment_strategy}
                          onChange={(event) => updateJudge(index, { investment_strategy: event.target.value })}
                          placeholder="How this judge evaluates submissions"
                          className="min-h-[104px] rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)] lg:col-span-2"
                        />
                      </div>

                      <div className="mt-4 grid gap-3 rounded-[8px] bg-white p-3 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
                        <div className="grid gap-3 md:grid-cols-3">
                          <label className="grid gap-1">
                            <span className="text-xs font-black text-[#454745]">Strictness</span>
                            <Input
                              value={judge.strictness}
                              onChange={(event) => updateJudge(index, { strictness: event.target.value })}
                              type="number"
                              min="1"
                              max="5"
                              className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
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
                              className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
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
                              className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                            />
                          </label>
                        </div>
                        <Input
                          value={judge.industry_focus}
                          onChange={(event) => updateJudge(index, { industry_focus: event.target.value })}
                          placeholder="Focus areas, comma separated"
                          className="h-11 rounded-[8px] border-transparent font-semibold shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]"
                        />
                        <div className="flex flex-wrap gap-2">
                          {(['form', 'prompt'] as const).map((mode) => (
                            <Button
                              key={mode}
                              type="button"
                              variant={judge.authoring_mode === mode ? 'default' : 'outline'}
                              onClick={() => updateJudge(index, { authoring_mode: mode })}
                              className="rounded-[8px] font-black"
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
                            className="min-h-[170px] rounded-[8px] border-transparent bg-[#fbfcf8] font-mono text-sm leading-6 text-[#0e0f0c] shadow-[inset_0_0_0_1px_rgba(14,15,12,0.10)]"
                          />
                        ) : null}
                      </div>
                    </article>
                  ))}
                </div>
              )}
                  </div>
                </div>
              ) : null}
            </div>
          </section>

          {scoutDrawerOpen ? (
            <ProfileScoutPanel
              key={scoutPanelKey}
              open={scoutDrawerOpen}
              mode={draft.profile_id || lockedSystem ? 'edit_profile' : 'create_profile'}
              profileState={draftToAssistantState(draft)}
              allowedTools={lockedSystem ? READ_ONLY_SCOUT_TOOLS : undefined}
              onApplyPatch={applyScoutPatch}
              onClose={() => setScoutDrawerOpen(false)}
            />
          ) : null}
        </div>
      </div>

      {createModalOpen ? (
        <ProfileModal
          eyebrow="Create profile"
          title="How do you want to start?"
          description="Choose a starting point. Scout opens next to the editable profile so you can shape the rubric, evaluator prompt, and judges immediately."
          onClose={() => setCreateModalOpen(false)}
          footer={
            <Button variant="outline" onClick={() => setCreateModalOpen(false)} className="rounded-[8px]">
              Cancel
            </Button>
          }
        >
          <div className="grid gap-3 lg:grid-cols-3">
            <ModalChoice
              icon={<Plus className="size-5" />}
              title="Start from scratch"
              description="Empty rubric, prompt, and judge group. Best for creating a review beyond the default venture profile."
              onClick={startBlank}
            />
            <ModalChoice
              icon={<FileText className="size-5" />}
              title="Start from default"
              description="Copy Startup Event Admission with 8 rubric metrics, one evaluator prompt, and the 10 ready-made judges."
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
              <div className="mr-auto rounded-[8px] bg-[#e2f6d5] px-4 py-2 text-sm font-black text-[#163300]">
                {draft.judges.length} judges in group
              </div>
              <Button variant="outline" onClick={() => setJudgeModalOpen(false)} className="rounded-[8px]">
                Done
              </Button>
            </>
          }
        >
          <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start">
            <div className="rounded-[8px] bg-[#0e0f0c] p-4 text-white">
              <div className="grid size-10 place-items-center rounded-[8px] bg-[#9fe870] text-[#163300]">
                <UserRound className="size-6" />
              </div>
              <h3 className="mt-4 text-xl font-black">Create a new judge</h3>
              <p className="mt-2 text-sm font-semibold leading-6 text-white/70">
                Start with blank fields, then define the judge lens, expertise, personality, and scoring behavior.
              </p>
              <Button
                className="mt-5 rounded-[8px] bg-white text-[#0e0f0c] hover:bg-[#9fe870]"
                onClick={() => {
                  addBlankJudge()
                  setJudgeModalOpen(false)
                }}
              >
                <Plus className="size-4" />
                Create from scratch
              </Button>
            </div>

            <div className="rounded-[8px] bg-[#fbfcf8] p-4 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="text-xl font-black">Ready-made judge starters</h3>
                  <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-[#454745]">
                    Add ready-made judges to this profile, then edit their role, expertise, and judging style.
                  </p>
                </div>
                <Button variant="outline" onClick={addAllOfficialJudges} className="rounded-[8px]">
                  <Copy className="size-4" />
                  Add all
                </Button>
              </div>

              <div className="mt-4 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                {payload.systemJudges.map((judge) => {
                  const alreadyAdded = draft.judges.some((item) => item.source_judge_id === judge.judge_id)
                  return (
                    <article key={judge.judge_id} className="rounded-[8px] bg-white p-3 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-black">{judge.name}</div>
                          <div className="mt-1 min-h-10 text-xs font-semibold leading-5 text-[#454745]">
                            {judge.role_label || judge.title || 'Ready-made judge'}
                          </div>
                        </div>
                        {alreadyAdded ? (
                          <span className="grid size-7 shrink-0 place-items-center rounded-[8px] bg-[#e2f6d5] text-[#163300]">
                            <Check className="size-4" />
                          </span>
                        ) : null}
                      </div>
                      <Button
                        variant={alreadyAdded ? 'secondary' : 'outline'}
                        size="sm"
                        className="mt-3 w-full rounded-[8px]"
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
              <Button variant="outline" onClick={() => setDeleteModalOpen(false)} disabled={saving} className="rounded-[8px]">
                Cancel
              </Button>
              <Button variant="destructive" onClick={deleteProfile} disabled={saving} className="rounded-[8px]">
                <Trash2 className="size-4" />
                Delete profile
              </Button>
            </>
          }
        >
          <div className="flex gap-3 rounded-[8px] bg-[#fff7d8] p-4 text-[#6a4a00] shadow-[inset_0_0_0_1px_#f2d48b]">
            <AlertTriangle className="mt-0.5 size-5 shrink-0" />
            <p className="text-sm font-semibold leading-6">
              If a team or draft submission is using this profile, choose a different profile there before running a new evaluation.
            </p>
          </div>
        </ProfileModal>
      ) : null}

    </SettingsPageShell>
  )
}

function EditorSectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h2 className="text-2xl font-black leading-none text-[#0e0f0c]">{title}</h2>
        <p className="mt-1 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">{subtitle}</p>
      </div>
      {action}
    </div>
  )
}

function ProfileLibraryPanel({
  profiles,
  totalProfiles,
  query,
  onQueryChange,
  selectedProfileId,
  onSelect,
  onCreate,
}: {
  profiles: EvaluationProfile[]
  totalProfiles: number
  query: string
  onQueryChange: (value: string) => void
  selectedProfileId: string
  onSelect: (profile: EvaluationProfile) => void
  onCreate: () => void
}) {
  return (
    <aside className="h-full min-h-0">
      <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-[10px] bg-white shadow-[rgba(14,15,12,0.10)_0_0_0_1px,rgba(14,15,12,0.04)_0_18px_44px]">
        <div className="shrink-0 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-[#454745]">
                <LibraryBig className="size-4" />
                Library
              </div>
              <h2 className="mt-1 text-2xl font-black leading-none">Profiles</h2>
            </div>
            <Button size="icon-sm" onClick={onCreate} aria-label="Create profile" className="size-9 rounded-[8px]">
              <Plus className="size-4" />
            </Button>
          </div>
          <label className="mt-4 flex h-10 items-center gap-2 rounded-[8px] bg-[#f6f8f3] px-3 shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)]">
            <Search className="size-4 shrink-0 text-[#777b75]" />
            <input
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              placeholder="Search profiles"
              className="h-full min-w-0 flex-1 bg-transparent text-sm font-semibold text-[#0e0f0c] outline-none placeholder:text-[#777b75]"
            />
          </label>
        </div>

        <div className="min-h-0 flex-1 space-y-1 overflow-y-auto px-2 pb-3">
          {profiles.length === 0 ? (
            <div className="rounded-[8px] border border-dashed border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] p-4 text-sm font-semibold leading-6 text-[#454745]">
              No profiles match this search.
            </div>
          ) : null}
          {profiles.map((profile) => {
            const active = selectedProfileId === profile.profile_id
            return (
              <button
                key={profile.profile_id}
                type="button"
                onClick={() => onSelect(profile)}
                className={cn(
                  'group relative w-full rounded-[8px] px-3 py-3 text-left transition',
                  active
                    ? 'bg-[#0e0f0c] text-white shadow-[rgba(14,15,12,0.14)_0_10px_30px]'
                    : 'text-[#0e0f0c] hover:bg-[#f1f5eb]'
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <span className="min-w-0 text-sm font-black leading-5">{profile.name}</span>
                  <span className={cn(
                    'shrink-0 rounded-[8px] px-2 py-1 text-[10px] font-black uppercase',
                    active ? 'bg-white/10 text-white' : 'bg-[#eef3e9] text-[#454745]'
                  )}
                  >
                    {profile.source_type === 'system' ? 'Default' : 'Custom'}
                  </span>
                </div>
                <p className={cn(
                  'mt-2 line-clamp-3 text-xs font-semibold leading-5',
                  active ? 'text-white/65' : 'text-[#454745]'
                )}
                >
                  {profile.purpose || profile.description || 'Reusable evaluation setup.'}
                </p>
              </button>
            )
          })}
          {profiles.length < totalProfiles ? (
            <div className="px-2 pt-1 text-xs font-black uppercase tracking-wide text-[#777b75]">
              Showing {profiles.length} of {totalProfiles}
            </div>
          ) : null}
        </div>
      </section>
    </aside>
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
      className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-[#0e0f0c]/55 p-0 backdrop-blur-sm sm:items-start sm:p-6 sm:py-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className={cn(
        'relative max-h-[92dvh] w-full overflow-y-auto rounded-t-[24px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px] sm:rounded-[10px]',
        maxWidthClassName
      )}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-4 top-4 grid size-11 place-items-center rounded-[10px] bg-[#fbfcf8] text-[#454745] shadow-[rgba(14,15,12,0.10)_0_0_0_1px] transition hover:bg-[#e2f6d5] hover:text-[#0e0f0c] sm:right-5 sm:top-5"
        >
          <X className="size-4" />
        </button>
        <div className="p-4 pr-16 sm:p-6 sm:pr-16">
          <p className="text-xs font-black uppercase tracking-widest text-[#454745]">{eyebrow}</p>
          <h2 id="profile-modal-title" className="mt-2 text-2xl font-black leading-tight text-[#0e0f0c]">
            {title}
          </h2>
          {description ? <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">{description}</p> : null}
        </div>
        <div className="px-4 pb-4 sm:px-6 sm:pb-6">{children}</div>
        {footer ? (
          <div className="grid grid-cols-2 items-center gap-2 bg-[#f6f8f3] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 sm:flex sm:flex-wrap sm:justify-end sm:px-6 sm:pb-4">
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
      className="min-h-[132px] rounded-[10px] bg-[#fbfcf8] p-4 text-left shadow-[inset_0_0_0_1px_rgba(14,15,12,0.08)] transition hover:bg-[#e2f6d5] disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#fbfcf8] sm:min-h-[176px] sm:rounded-[8px]"
    >
      <span className="grid size-10 place-items-center rounded-[8px] bg-[#0e0f0c] text-white">
        {icon}
      </span>
      <span className="mt-4 block text-lg font-black leading-tight text-[#0e0f0c]">{title}</span>
      <span className="mt-2 block text-sm font-semibold leading-6 text-[#454745]">{description}</span>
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
    <div className="rounded-[8px] border border-dashed border-[rgba(14,15,12,0.18)] bg-[#fbfcf8] p-8 text-center">
      <div className="mx-auto grid size-12 place-items-center rounded-[8px] bg-[#e2f6d5] text-[#163300]">
        {icon}
      </div>
      <h3 className="mt-4 text-xl font-black text-[#0e0f0c]">{title}</h3>
      <p className="mx-auto mt-2 max-w-lg text-sm font-semibold leading-6 text-[#454745]">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

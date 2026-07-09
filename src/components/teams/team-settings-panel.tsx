'use client'

import { useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  Braces,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  ListChecks,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Target,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { RubricJsonImporter } from '@/components/settings/rubric-json-importer'
import { authFetch } from '@/lib/api-client'
import type {
  EvaluationCalibrationExample,
  EvaluationMetric,
  EvaluationScoreAnchor,
  EvaluationSubcriterion,
  RubricGroup,
} from '@/lib/types'

export type TeamSettingsTab = 'workflow' | 'rubric' | 'prompt'

const SYSTEM_PROFILE_ID = 'venture-pitch-review'

export type TeamSettingsCohort = {
  cohort_id: string
  name: string
  evaluation_mode_policy?: 'entrepreneur_choice' | 'locked' | string | null
  locked_evaluation_mode?: 'ai' | 'human' | 'hybrid' | string | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
}

type RubricCopySource = {
  cohort_id: string
  name: string
}

type EvaluationProfileOption = {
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
}

const DEFAULT_PROFILE_OPTION: EvaluationProfileOption = {
  profile_id: SYSTEM_PROFILE_ID,
  name: 'Venture Pitch Review',
  description: 'Default review setup for startup pitch decks.',
  purpose: 'Evaluate investor readiness, evidence, narrative, execution risk, and deck quality.',
  rubric_version_id: null,
  prompt_version_id: null,
  judge_selection: 'random',
  default_system_judge_ids: [],
  default_custom_judge_ids: [],
  source_type: 'system',
}

type InstructionSection = 'evaluator' | 'guidance'

const STARTER_METRIC: EvaluationMetric = {
  id: 'new_criterion',
  name: 'New criterion',
  description: 'Describe what a strong submission must prove for this criterion.',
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

function orderedMetrics(metrics: EvaluationMetric[]) {
  return [...metrics].sort((left, right) => (left.order ?? 0) - (right.order ?? 0))
}

function rubricWeightTotal(metrics: EvaluationMetric[]) {
  return metrics.reduce((sum, metric) => sum + (Number(metric.weight) || 0), 0)
}

function scoreNumber(value: string, fallback: number) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

function listToLines(items?: string[]) {
  return Array.isArray(items) ? items.join('\n') : ''
}

function linesToList(value: string) {
  return value
    .split('\n')
    .map((item) => item.trim())
    .filter(Boolean)
}

function nextMetric(current: EvaluationMetric[]): EvaluationMetric {
  const nextOrder = current.length + 1
  return {
    ...STARTER_METRIC,
    id: `criterion_${Date.now()}`,
    name: `Criterion ${nextOrder}`,
    weight: 0,
    order: nextOrder,
  }
}

function normalizeMetricOrder(metrics: EvaluationMetric[]) {
  return metrics.map((metric, index) => ({ ...metric, order: index + 1 }))
}

export function TeamSettingsPanel({
  cohort,
  onCohortUpdate,
  activeTab,
  onActiveTabChange,
  hideTabs = false,
}: {
  cohort: TeamSettingsCohort | null
  onCohortUpdate?: (cohort: TeamSettingsCohort) => void
  activeTab?: TeamSettingsTab
  onActiveTabChange?: (tab: TeamSettingsTab) => void
  hideTabs?: boolean
}) {
  const [tab, setTab] = useState<TeamSettingsTab>('workflow')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [copyingRubric, setCopyingRubric] = useState(false)
  const [creatingRubricGroup, setCreatingRubricGroup] = useState(false)
  const [switchingRubricGroup, setSwitchingRubricGroup] = useState<string | null>(null)
  const [source, setSource] = useState<'cohort' | 'system'>('system')
  const [metrics, setMetrics] = useState<EvaluationMetric[]>([])
  const [selectedMetricId, setSelectedMetricId] = useState<string | null>(null)
  const [rubricGroups, setRubricGroups] = useState<RubricGroup[]>([])
  const [activeRubricGroupId, setActiveRubricGroupId] = useState<string | null>(null)
  const [rubricCopySources, setRubricCopySources] = useState<RubricCopySource[]>([])
  const [copySourceCohortId, setCopySourceCohortId] = useState('')
  const [newRubricName, setNewRubricName] = useState('')
  const [promptTemplate, setPromptTemplate] = useState('')
  const [guidancePrompt, setGuidancePrompt] = useState('')
  const [instructionSection, setInstructionSection] = useState<InstructionSection>('evaluator')
  const [evaluationModePolicy, setEvaluationModePolicy] = useState<'entrepreneur_choice' | 'locked'>('entrepreneur_choice')
  const [lockedEvaluationMode, setLockedEvaluationMode] = useState<'ai' | 'human' | 'hybrid'>('ai')
  const [submissionOpensAt, setSubmissionOpensAt] = useState('')
  const [submissionClosesAt, setSubmissionClosesAt] = useState('')
  const [profiles, setProfiles] = useState<EvaluationProfileOption[]>([DEFAULT_PROFILE_OPTION])
  const [selectedProfileId, setSelectedProfileId] = useState(SYSTEM_PROFILE_ID)
  const [savingProfile, setSavingProfile] = useState(false)
  const selectedTab = activeTab ?? tab

  const selectTab = (nextTab: TeamSettingsTab) => {
    if (!activeTab) setTab(nextTab)
    onActiveTabChange?.(nextTab)
  }

  useEffect(() => {
    if (!cohort) return
    setEvaluationModePolicy(cohort.evaluation_mode_policy === 'locked' ? 'locked' : 'entrepreneur_choice')
    setLockedEvaluationMode(
      ['ai', 'human', 'hybrid'].includes(cohort.locked_evaluation_mode ?? '')
        ? cohort.locked_evaluation_mode as 'ai' | 'human' | 'hybrid'
        : 'ai'
    )
    setSubmissionOpensAt(cohort.submission_opens_at ? cohort.submission_opens_at.slice(0, 16) : '')
    setSubmissionClosesAt(cohort.submission_closes_at ? cohort.submission_closes_at.slice(0, 16) : '')
  }, [cohort])

  useEffect(() => {
    if (!cohort) {
      setMetrics([])
      setSelectedMetricId(null)
      setRubricGroups([])
      setActiveRubricGroupId(null)
      setRubricCopySources([])
      setCopySourceCohortId('')
      setPromptTemplate('')
      setGuidancePrompt('')
      setProfiles([DEFAULT_PROFILE_OPTION])
      setSelectedProfileId(SYSTEM_PROFILE_ID)
      return
    }

    const loadSettings = async () => {
      setLoading(true)
      try {
        const [settingsRes, groupsRes, cohortsRes, profilesRes] = await Promise.all([
          authFetch(`/api/cohorts/${cohort.cohort_id}/settings`),
          authFetch(`/api/cohorts/${cohort.cohort_id}/rubric-groups`),
          authFetch('/api/cohorts?status=active'),
          authFetch('/api/user/evaluation-profiles'),
        ])

        if (!settingsRes.ok) throw new Error('Failed to load team settings')
        const { settings } = await settingsRes.json()
        setSource(settings._source ?? 'system')
        setMetrics(settings.evaluation_metrics ?? [])
        setPromptTemplate(settings.evaluation_prompt_template ?? '')
        setGuidancePrompt(settings.guidance_prompt ?? '')
        setSelectedProfileId(settings.evaluation_profile_id || SYSTEM_PROFILE_ID)

        if (groupsRes.ok) {
          const { groups } = await groupsRes.json()
          const teamGroups = (groups ?? []).map((group: RubricGroup) => ({
            ...group,
            is_active: group.group_id === (settings.active_rubric_group_id ?? null),
          }))
          setRubricGroups(teamGroups)
          setActiveRubricGroupId(
            teamGroups.some((group: RubricGroup) => group.group_id === settings.active_rubric_group_id)
              ? settings.active_rubric_group_id
              : null
          )
        } else {
          setRubricGroups([])
          setActiveRubricGroupId(null)
        }

        if (cohortsRes.ok) {
          const { cohorts } = await cohortsRes.json()
          const sources = ((cohorts ?? []) as RubricCopySource[])
            .filter((item) => item.cohort_id && item.cohort_id !== cohort.cohort_id)
            .map((item) => ({ cohort_id: item.cohort_id, name: item.name }))
          setRubricCopySources(sources)
          setCopySourceCohortId((current) =>
            sources.some((item) => item.cohort_id === current) ? current : ''
          )
        } else {
          setRubricCopySources([])
          setCopySourceCohortId('')
        }

        if (profilesRes.ok) {
          const profilesPayload = await profilesRes.json()
          const nextProfiles = (profilesPayload.profiles || []) as EvaluationProfileOption[]
          setProfiles(nextProfiles.length ? nextProfiles : [DEFAULT_PROFILE_OPTION])
        } else {
          setProfiles([DEFAULT_PROFILE_OPTION])
        }
      } catch (error) {
        console.error(error)
        toast.error(error instanceof Error ? error.message : 'Failed to load team settings')
      } finally {
        setLoading(false)
      }
    }

    void loadSettings()
  }, [cohort])

  useEffect(() => {
    if (metrics.length === 0) {
      setSelectedMetricId(null)
      return
    }

    if (!selectedMetricId || !metrics.some((metric) => metric.id === selectedMetricId)) {
      setSelectedMetricId(orderedMetrics(metrics)[0]?.id ?? null)
    }
  }, [metrics, selectedMetricId])

  const sortedMetrics = useMemo(() => orderedMetrics(metrics), [metrics])
  const selectedMetricIndex = selectedMetricId
    ? metrics.findIndex((metric) => metric.id === selectedMetricId)
    : -1
  const selectedMetric = selectedMetricIndex >= 0 ? metrics[selectedMetricIndex] : null
  const selectedSortedIndex = selectedMetric
    ? sortedMetrics.findIndex((metric) => metric.id === selectedMetric.id)
    : -1
  const totalWeight = rubricWeightTotal(metrics)
  const weightIsValid = Math.abs(totalWeight - 100) <= 0.01
  const activeRubricGroup = rubricGroups.find((group) => group.group_id === activeRubricGroupId)
  const activeProfile = profiles.find((profile) => profile.profile_id === selectedProfileId) || profiles[0]

  const instructionSections = useMemo(() => [
    {
      key: 'evaluator' as const,
      title: 'Evaluator instructions',
      description: 'Main instructions used when an AI evaluator scores the deck.',
      required: '{{criteria_list}}',
      value: promptTemplate,
      onChange: setPromptTemplate,
      rows: 16,
    },
    {
      key: 'guidance' as const,
      title: 'Scoring guidance',
      description: 'Plain-language rules appended to the team evaluation run.',
      required: null,
      value: guidancePrompt,
      onChange: setGuidancePrompt,
      rows: 12,
    },
  ], [guidancePrompt, promptTemplate])
  const selectedInstruction = instructionSections.find((section) => section.key === instructionSection) ?? instructionSections[0]

  const saveWorkflow = async () => {
    if (!cohort) return
    setSaving(true)
    try {
      const nextWorkflow = {
        evaluation_mode_policy: evaluationModePolicy,
        locked_evaluation_mode: evaluationModePolicy === 'locked' ? lockedEvaluationMode : null,
        submission_opens_at: submissionOpensAt ? new Date(submissionOpensAt).toISOString() : null,
        submission_closes_at: submissionClosesAt ? new Date(submissionClosesAt).toISOString() : null,
      }
      const res = await authFetch(`/api/cohorts/${cohort.cohort_id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(nextWorkflow),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to save submission rules')
      onCohortUpdate?.({ ...cohort, ...nextWorkflow })
      toast.success('Submission rules saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save submission rules')
    } finally {
      setSaving(false)
    }
  }

  const saveTeamProfile = async () => {
    if (!cohort) return
    setSavingProfile(true)
    try {
      const useSystemProfile = selectedProfileId === SYSTEM_PROFILE_ID
      const res = await authFetch(`/api/cohorts/${cohort.cohort_id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation_profile_id: useSystemProfile ? null : selectedProfileId,
          ...(useSystemProfile ? {
            evaluation_metrics: null,
            evaluation_prompt_template: null,
            visual_analysis_prompt_template: null,
            guidance_prompt: null,
            active_rubric_group_id: null,
          } : {}),
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to save team profile')
      if (useSystemProfile) {
        setSource('system')
        setActiveRubricGroupId(null)
      }
      toast.success('Team profile saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save team profile')
    } finally {
      setSavingProfile(false)
    }
  }

  const switchRubricGroup = async (groupId: string) => {
    if (!cohort) return
    if (groupId === activeRubricGroupId) return
    setSwitchingRubricGroup(groupId)
    try {
      const res = await authFetch(`/api/cohorts/${cohort.cohort_id}/rubric-groups/${groupId}/activate`, { method: 'POST' })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to switch rubric')
      const group = payload.group as RubricGroup
      setRubricGroups((current) => current.map((item) => ({ ...item, is_active: item.group_id === groupId })))
      setActiveRubricGroupId(groupId)
      setMetrics(group.metrics ?? [])
      setSource('cohort')
      toast.success(`Switched to ${group.name}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to switch rubric')
    } finally {
      setSwitchingRubricGroup(null)
    }
  }

  const createRubricGroup = async () => {
    if (!cohort) return
    const name = newRubricName.trim()
    if (!name) {
      toast.error('Rubric name is required')
      return
    }
    setCreatingRubricGroup(true)
    try {
      const seedMetrics = metrics.length > 0 ? metrics : [{ ...STARTER_METRIC }]
      const res = await authFetch(`/api/cohorts/${cohort.cohort_id}/rubric-groups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description: 'Team-owned scoring rubric',
          metrics: seedMetrics,
          rejection_reasons: [],
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to create rubric')
      const group = payload.group as RubricGroup
      const settingsRes = await authFetch(`/api/cohorts/${cohort.cohort_id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation_metrics: group.metrics,
          active_rubric_group_id: group.group_id,
        }),
      })
      const settingsPayload = await settingsRes.json().catch(() => ({}))
      if (!settingsRes.ok) throw new Error(settingsPayload.error || 'Failed to activate rubric')
      setRubricGroups((current) => [
        ...current.map((item) => ({ ...item, is_active: false })),
        { ...group, is_active: true },
      ])
      setActiveRubricGroupId(group.group_id)
      setMetrics(group.metrics ?? [])
      setNewRubricName('')
      setSource('cohort')
      toast.success(`Created ${group.name}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create rubric')
    } finally {
      setCreatingRubricGroup(false)
    }
  }

  const saveRubric = async () => {
    if (!cohort) return
    const totalWeight = metrics.reduce((sum, metric) => sum + metric.weight, 0)
    if (Math.abs(totalWeight - 100) > 0.01) {
      toast.error('Weights must sum to exactly 100%')
      return
    }
    if (metrics.length === 0) {
      toast.error('At least 1 metric is required')
      return
    }
    if (metrics.length > 100) {
      toast.error('Maximum 100 criteria allowed')
      return
    }

    setSaving(true)
    try {
      const activeGroup = rubricGroups.find((group) => group.group_id === activeRubricGroupId)
      let nextActiveGroupId = activeGroup?.cohort_id === cohort.cohort_id ? activeGroup.group_id : null
      let nextGroups = rubricGroups

      if (nextActiveGroupId) {
        const updateRes = await authFetch(`/api/rubric-groups/${nextActiveGroupId}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ metrics }),
        })
        const payload = await updateRes.json().catch(() => ({}))
        if (!updateRes.ok) throw new Error(payload.error || 'Failed to update team rubric')
        nextGroups = rubricGroups.map((item) =>
          item.group_id === payload.group.group_id ? { ...payload.group, is_active: true } : { ...item, is_active: false }
        )
      } else {
        const createRes = await authFetch(`/api/cohorts/${cohort.cohort_id}/rubric-groups`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: `${cohort.name} rubric ${new Date().toISOString()}`,
            description: 'Team-owned scoring rubric',
            metrics,
            rejection_reasons: [],
          }),
        })
        const payload = await createRes.json().catch(() => ({}))
        if (!createRes.ok) throw new Error(payload.error || 'Failed to create team rubric')
        nextActiveGroupId = payload.group.group_id
        nextGroups = [
          ...rubricGroups.map((item) => ({ ...item, is_active: false })),
          { ...payload.group, is_active: true },
        ]
      }

      const settingsRes = await authFetch(`/api/cohorts/${cohort.cohort_id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation_metrics: metrics,
          active_rubric_group_id: nextActiveGroupId,
        }),
      })
      const settingsPayload = await settingsRes.json().catch(() => ({}))
      if (!settingsRes.ok) throw new Error(settingsPayload.error || 'Failed to save team rubric settings')

      setRubricGroups(nextGroups)
      setActiveRubricGroupId(nextActiveGroupId)
      setSource('cohort')
      toast.success('Team rubric saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save team rubric')
    } finally {
      setSaving(false)
    }
  }

  const savePrompt = async () => {
    if (!cohort) return
    if (!promptTemplate.includes('{{criteria_list}}')) {
      toast.error('Evaluator instructions must include {{criteria_list}}')
      return
    }
    setSaving(true)
    try {
      const res = await authFetch(`/api/cohorts/${cohort.cohort_id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation_prompt_template: promptTemplate,
          guidance_prompt: guidancePrompt,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Failed to save AI instructions')
      setSource('cohort')
      toast.success('AI instructions saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save AI instructions')
    } finally {
      setSaving(false)
    }
  }

  const resetRubric = async () => {
    if (!cohort) return
    if (!confirm('Reset this team rubric to the system default? Submission rules will stay unchanged.')) return
    setSaving(true)
    try {
      const res = await authFetch(`/api/cohorts/${cohort.cohort_id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation_metrics: null,
          active_rubric_group_id: null,
        }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Reset failed')
      setSource('system')
      setRubricGroups((current) => current.map((group) => ({ ...group, is_active: false })))
      setActiveRubricGroupId(null)
      toast.success('Team rubric reset to system default')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to reset team rubric')
    } finally {
      setSaving(false)
    }
  }

  const copyRubricFromTeam = async () => {
    if (!cohort || !copySourceCohortId) return
    const sourceTeam = rubricCopySources.find((item) => item.cohort_id === copySourceCohortId)
    setCopyingRubric(true)
    try {
      const sourceRes = await authFetch(`/api/cohorts/${copySourceCohortId}/settings`)
      const sourcePayload = await sourceRes.json().catch(() => ({}))
      if (!sourceRes.ok) throw new Error(sourcePayload.error || 'Failed to load source team rubric')

      const sourceSettings = sourcePayload.settings as {
        evaluation_metrics?: EvaluationMetric[] | null
        active_rubric_group_id?: string | null
      } | undefined
      const copiedMetrics = sourceSettings?.evaluation_metrics
      if (!Array.isArray(copiedMetrics) || copiedMetrics.length === 0) {
        throw new Error('Source team does not have a rubric to copy')
      }

      const sourceGroups = Array.isArray(sourcePayload.rubricGroups)
        ? sourcePayload.rubricGroups as RubricGroup[]
        : []
      const sourceGroup = sourceGroups.find((group) => group.group_id === sourceSettings?.active_rubric_group_id)

      const createRes = await authFetch(`/api/cohorts/${cohort.cohort_id}/rubric-groups`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: `${sourceTeam?.name || 'Team'} rubric copy ${new Date().toISOString()}`,
          description: `Copied from ${sourceTeam?.name || 'another team'}`,
          metrics: copiedMetrics,
          rejection_reasons: sourceGroup?.rejection_reasons || [],
        }),
      })
      const createPayload = await createRes.json().catch(() => ({}))
      if (!createRes.ok) throw new Error(createPayload.error || 'Failed to copy team rubric')

      const copiedGroup = createPayload.group as RubricGroup
      const settingsRes = await authFetch(`/api/cohorts/${cohort.cohort_id}/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          evaluation_metrics: copiedMetrics,
          active_rubric_group_id: copiedGroup.group_id,
        }),
      })
      const settingsPayload = await settingsRes.json().catch(() => ({}))
      if (!settingsRes.ok) throw new Error(settingsPayload.error || 'Failed to activate copied rubric')

      setMetrics(copiedMetrics)
      setRubricGroups((current) => [
        ...current.map((group) => ({ ...group, is_active: false })),
        { ...copiedGroup, is_active: true },
      ])
      setActiveRubricGroupId(copiedGroup.group_id)
      setSource('cohort')
      toast.success(`Copied rubric from ${sourceTeam?.name || 'team'}`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to copy team rubric')
    } finally {
      setCopyingRubric(false)
    }
  }

  const addMetric = () => {
    const metric = nextMetric(metrics)
    setMetrics((current) => normalizeMetricOrder([...orderedMetrics(current), metric]))
    setSelectedMetricId(metric.id)
  }

  const updateSelectedMetric = (updated: EvaluationMetric) => {
    if (!selectedMetric) return
    setMetrics((current) =>
      current.map((metric) => metric.id === selectedMetric.id ? updated : metric)
    )
  }

  const updateSelectedMetricPatch = (patch: Partial<EvaluationMetric>) => {
    if (!selectedMetric) return
    updateSelectedMetric({ ...selectedMetric, ...patch })
  }

  const deleteSelectedMetric = () => {
    if (!selectedMetric) return
    if (metrics.length === 1) {
      toast.error('Cannot delete the last criterion')
      return
    }
    if (!confirm(`Delete "${selectedMetric.name}"?`)) return
    const sorted = orderedMetrics(metrics)
    const currentIndex = sorted.findIndex((metric) => metric.id === selectedMetric.id)
    const next = normalizeMetricOrder(sorted.filter((metric) => metric.id !== selectedMetric.id))
    setSelectedMetricId(next[Math.max(0, currentIndex - 1)]?.id ?? next[0]?.id ?? null)
    setMetrics(next)
  }

  const moveSelectedMetric = (direction: 'up' | 'down') => {
    if (!selectedMetric) return
    const next = orderedMetrics(metrics)
    const index = next.findIndex((metric) => metric.id === selectedMetric.id)
    if ((direction === 'up' && index <= 0) || (direction === 'down' && index === next.length - 1)) return
    const target = direction === 'up' ? index - 1 : index + 1
    ;[next[index], next[target]] = [next[target], next[index]]
    setMetrics(normalizeMetricOrder(next))
  }

  const updateSubcriteria = (subcriteria: EvaluationSubcriterion[]) => {
    updateSelectedMetricPatch({ subcriteria })
  }

  const addSubcriterion = () => {
    if (!selectedMetric) return
    const nextIndex = (selectedMetric.subcriteria?.length ?? 0) + 1
    updateSubcriteria([
      ...(selectedMetric.subcriteria ?? []),
      {
        id: `subcriterion_${Date.now()}`,
        name: `Subcriterion ${nextIndex}`,
        description: '',
        weight: undefined,
      },
    ])
  }

  const updateSubcriterion = (index: number, patch: Partial<EvaluationSubcriterion>) => {
    if (!selectedMetric) return
    updateSubcriteria((selectedMetric.subcriteria ?? []).map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...patch } : item
    ))
  }

  const deleteSubcriterion = (index: number) => {
    if (!selectedMetric) return
    updateSubcriteria((selectedMetric.subcriteria ?? []).filter((_, itemIndex) => itemIndex !== index))
  }

  const updateScoreAnchors = (scoreAnchors: EvaluationScoreAnchor[]) => {
    updateSelectedMetricPatch({ score_anchors: scoreAnchors })
  }

  const addScoreAnchor = () => {
    if (!selectedMetric) return
    updateScoreAnchors([
      ...(selectedMetric.score_anchors ?? []),
      {
        score: selectedMetric.max_score ?? 10,
        label: 'Strong',
        description: '',
      },
    ])
  }

  const updateScoreAnchor = (index: number, patch: Partial<EvaluationScoreAnchor>) => {
    if (!selectedMetric) return
    updateScoreAnchors((selectedMetric.score_anchors ?? []).map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...patch } : item
    ))
  }

  const deleteScoreAnchor = (index: number) => {
    if (!selectedMetric) return
    updateScoreAnchors((selectedMetric.score_anchors ?? []).filter((_, itemIndex) => itemIndex !== index))
  }

  const updateCalibrationExamples = (examples: EvaluationCalibrationExample[]) => {
    updateSelectedMetricPatch({ calibration_examples: examples })
  }

  const addCalibrationExample = () => {
    if (!selectedMetric) return
    updateCalibrationExamples([
      ...(selectedMetric.calibration_examples ?? []),
      {
        id: `example_${Date.now()}`,
        label: 'Example',
        score: selectedMetric.max_score ?? 10,
        summary: '',
        evidence: '',
        notes: '',
      },
    ])
  }

  const updateCalibrationExample = (index: number, patch: Partial<EvaluationCalibrationExample>) => {
    if (!selectedMetric) return
    updateCalibrationExamples((selectedMetric.calibration_examples ?? []).map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...patch } : item
    ))
  }

  const deleteCalibrationExample = (index: number) => {
    if (!selectedMetric) return
    updateCalibrationExamples((selectedMetric.calibration_examples ?? []).filter((_, itemIndex) => itemIndex !== index))
  }

  if (!cohort) {
    return (
      <div className="rounded-[22px] border border-dashed border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] p-8 text-center">
        <h3 className="text-lg font-black">No team selected</h3>
        <p className="mt-2 text-sm font-semibold text-[#454745]">
          Create or select a team before configuring submission rules and rubrics.
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      {!hideTabs ? (
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="inline-flex w-fit rounded-full border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-1">
            <button
              type="button"
              onClick={() => selectTab('workflow')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-black transition ${
                selectedTab === 'workflow' ? 'bg-[#0e0f0c] text-white' : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
              }`}
            >
              <CalendarClock className="size-4" />
              Submission rules
            </button>
            <button
              type="button"
              onClick={() => selectTab('rubric')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-black transition ${
                selectedTab === 'rubric' ? 'bg-[#0e0f0c] text-white' : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
              }`}
            >
              <SlidersHorizontal className="size-4" />
              Rubrics
            </button>
            <button
              type="button"
              onClick={() => selectTab('prompt')}
              className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-black transition ${
                selectedTab === 'prompt' ? 'bg-[#0e0f0c] text-white' : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
              }`}
            >
              <FileText className="size-4" />
              AI instructions
            </button>
          </div>
          <span className="w-fit rounded-full border border-[rgba(14,15,12,0.10)] bg-white px-3 py-1.5 text-xs font-black text-[#454745]">
            {source === 'cohort' ? 'Team rubric active' : 'Using system rubric'}
          </span>
        </div>
      ) : null}

      {loading ? (
        <div className="flex min-h-40 items-center justify-center rounded-[22px] bg-[#fbfcf8]">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : selectedTab === 'workflow' ? (
        <div className="space-y-5">
          <section className="rounded-[24px] bg-[#0e0f0c] p-5 text-white">
            <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
              <div>
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.12em] text-[#9fe870]">
                  <SlidersHorizontal className="size-4" />
                  Evaluation profile
                </div>
                <h3 className="mt-3 text-3xl font-black tracking-tight">
                  {activeProfile?.name || 'Venture Pitch Review'}
                </h3>
                <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-white/65">
                  Team submissions use this fixed profile. Submitters can choose the evaluation type only when team rules allow it.
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <select
                  value={selectedProfileId}
                  onChange={(event) => setSelectedProfileId(event.target.value)}
                  className="h-11 min-w-[260px] rounded-full border border-white/20 bg-white px-4 text-sm font-black text-[#0e0f0c]"
                  aria-label="Select evaluation profile"
                >
                  {profiles.map((profile) => (
                    <option key={profile.profile_id} value={profile.profile_id}>
                      {profile.name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  onClick={saveTeamProfile}
                  disabled={savingProfile}
                  className="bg-[#9fe870] text-[#163300] hover:bg-[#9fe870]"
                >
                  {savingProfile ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                  Save profile
                </Button>
              </div>
            </div>
            <div className="mt-5 grid gap-2 md:grid-cols-3">
              <div className="rounded-[18px] bg-white/10 px-4 py-3">
                <span className="block text-[11px] font-black uppercase tracking-[0.12em] text-white/50">Rubric</span>
                <span className="mt-1 block text-lg font-black">
                  {activeProfile?.rubric_version_id ? 'Custom rubric' : 'Venture Pitch Review'}
                </span>
              </div>
              <div className="rounded-[18px] bg-white/10 px-4 py-3">
                <span className="block text-[11px] font-black uppercase tracking-[0.12em] text-white/50">Instructions</span>
                <span className="mt-1 block text-lg font-black">
                  {activeProfile?.prompt_version_id ? 'Custom instructions' : 'Default instructions'}
                </span>
              </div>
              <div className="rounded-[18px] bg-white/10 px-4 py-3">
                <span className="block text-[11px] font-black uppercase tracking-[0.12em] text-white/50">Judges</span>
                <span className="mt-1 block text-lg font-black">
                  {activeProfile?.judge_selection === 'manual' ? 'Fixed group' : 'Auto-selected'}
                </span>
              </div>
            </div>
          </section>

          <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
            <h3 className="text-lg font-black">Evaluation mode</h3>
            <p className="mt-1 text-sm font-semibold text-[#454745]">
              Decide whether submissions use one review type or let submitters choose when they upload.
            </p>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <button
                type="button"
                onClick={() => setEvaluationModePolicy('entrepreneur_choice')}
                className={`rounded-[18px] border p-4 text-left font-black transition ${
                  evaluationModePolicy === 'entrepreneur_choice'
                    ? 'border-[#163300] bg-[#9fe870] text-[#163300]'
                    : 'border-[rgba(14,15,12,0.12)] bg-white text-[#454745] hover:border-[#9fe870]'
                }`}
              >
                Submitter chooses
              </button>
              <button
                type="button"
                onClick={() => setEvaluationModePolicy('locked')}
                className={`rounded-[18px] border p-4 text-left font-black transition ${
                  evaluationModePolicy === 'locked'
                    ? 'border-[#163300] bg-[#9fe870] text-[#163300]'
                    : 'border-[rgba(14,15,12,0.12)] bg-white text-[#454745] hover:border-[#9fe870]'
                }`}
              >
                Use one review type
              </button>
            </div>

            {evaluationModePolicy === 'locked' ? (
              <div className="mt-4 max-w-sm">
                <Select value={lockedEvaluationMode} onValueChange={(value) => setLockedEvaluationMode(value as typeof lockedEvaluationMode)}>
                  <SelectTrigger className="h-12 rounded-[18px] bg-white font-black">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ai">AI</SelectItem>
                    <SelectItem value="human">Human</SelectItem>
                    <SelectItem value="hybrid">Hybrid</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}
          </section>

          <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
            <h3 className="text-lg font-black">Submission window</h3>
            <p className="mt-1 text-sm font-semibold text-[#454745]">
              Leave either date empty if submissions should not be constrained by that side of the window.
            </p>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <div>
                <label className="text-sm font-black text-[#454745]" htmlFor="submissionOpensAt">Opens</label>
                <Input
                  id="submissionOpensAt"
                  type="datetime-local"
                  value={submissionOpensAt}
                  onChange={(event) => setSubmissionOpensAt(event.target.value)}
                  className="mt-2 h-12 rounded-[18px] bg-white font-semibold"
                />
              </div>
              <div>
                <label className="text-sm font-black text-[#454745]" htmlFor="submissionClosesAt">Closes</label>
                <Input
                  id="submissionClosesAt"
                  type="datetime-local"
                  value={submissionClosesAt}
                  onChange={(event) => setSubmissionClosesAt(event.target.value)}
                  className="mt-2 h-12 rounded-[18px] bg-white font-semibold"
                />
              </div>
            </div>
          </section>

          <Button onClick={saveWorkflow} disabled={saving} className="rounded-full font-black">
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Save submission rules
          </Button>
        </div>
      ) : selectedTab === 'rubric' ? (
        <div className="space-y-5">
          <section className="rounded-[24px] bg-[#0e0f0c] p-5 text-white">
            <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.12em] text-[#9ca19a]">
                  <ShieldCheck className="size-4 text-[#9fe870]" />
                  Team scoring system
                </div>
                <h3 className="mt-3 text-3xl font-black tracking-tight">
                  {activeRubricGroup?.name || (source === 'cohort' ? 'Team rubric' : 'System rubric')}
                </h3>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#c9cec6]">
                  Build the criteria AI evaluators use. Keep the list compact here, then edit one criterion at a time.
                </p>
              </div>
              <div className="grid gap-2 sm:grid-cols-3">
                <div className="rounded-[18px] bg-white/10 px-4 py-3">
                  <span className="block text-[11px] font-black uppercase tracking-[0.12em] text-[#aeb4ab]">Criteria</span>
                  <span className="mt-1 block text-2xl font-black">{metrics.length}</span>
                </div>
                <div className="rounded-[18px] bg-white/10 px-4 py-3">
                  <span className="block text-[11px] font-black uppercase tracking-[0.12em] text-[#aeb4ab]">Weight</span>
                  <span className={`mt-1 block text-2xl font-black ${weightIsValid ? 'text-[#9fe870]' : 'text-[#f3df9a]'}`}>
                    {totalWeight.toFixed(totalWeight % 1 === 0 ? 0 : 1)}%
                  </span>
                </div>
                <div className="rounded-[18px] bg-white/10 px-4 py-3">
                  <span className="block text-[11px] font-black uppercase tracking-[0.12em] text-[#aeb4ab]">Source</span>
                  <span className="mt-1 block text-lg font-black">{source === 'cohort' ? 'Team' : 'System'}</span>
                </div>
              </div>
            </div>
          </section>

          <section className="grid gap-4 rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white p-4 xl:grid-cols-[330px_minmax(0,1fr)]">
            <aside className="min-w-0 rounded-[20px] bg-[#fbfcf8] p-3">
              <div className="flex items-center justify-between gap-3 px-1">
                <div>
                  <h3 className="text-base font-black">Criteria</h3>
                  <p className="text-xs font-semibold text-[#6b6f69]">
                    Select one to edit details.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addMetric}
                  disabled={metrics.length >= 100}
                  className="h-9 rounded-full px-3 font-black"
                >
                  <Plus className="size-4" />
                  Add
                </Button>
              </div>

              <div className="mt-3 max-h-[620px] space-y-2 overflow-y-auto pr-1">
                {sortedMetrics.map((metric, index) => {
                  const selected = metric.id === selectedMetricId
                  const subcriteriaCount = metric.subcriteria?.length ?? 0
                  return (
                    <button
                      key={metric.id}
                      type="button"
                      onClick={() => setSelectedMetricId(metric.id)}
                      className={`w-full rounded-[18px] p-3 text-left transition ${
                        selected
                          ? 'bg-[#0e0f0c] text-white shadow-sm'
                          : 'bg-white text-[#0e0f0c] hover:bg-[#eef5e9]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="block text-[11px] font-black uppercase tracking-[0.12em] opacity-60">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <span className="mt-1 block truncate text-sm font-black">{metric.name}</span>
                        </div>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-black ${
                          selected ? 'bg-[#9fe870] text-[#163300]' : 'bg-[#eef5e9] text-[#254414]'
                        }`}>
                          {metric.weight}%
                        </span>
                      </div>
                      <p className={`mt-2 line-clamp-2 text-xs font-semibold leading-5 ${
                        selected ? 'text-[#cfd5cc]' : 'text-[#5f645d]'
                      }`}>
                        {metric.description || 'No description yet.'}
                      </p>
                      <div className={`mt-3 flex flex-wrap gap-1.5 text-[11px] font-black ${
                        selected ? 'text-[#0e0f0c]' : 'text-[#454745]'
                      }`}>
                        <span className={`rounded-full px-2 py-1 ${selected ? 'bg-white' : 'bg-[#f3f5ef]'}`}>
                          {subcriteriaCount} subcriteria
                        </span>
                        <span className={`rounded-full px-2 py-1 ${selected ? 'bg-white' : 'bg-[#f3f5ef]'}`}>
                          {(metric.evidence_requirements?.length ?? 0)} evidence rules
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            </aside>

            <div className="min-w-0">
              {selectedMetric ? (
                <div className="space-y-5">
                  <div className="flex flex-col gap-3 rounded-[20px] bg-[#fbfcf8] p-4 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.12em] text-[#6b6f69]">
                        <Target className="size-4" />
                        Criterion {selectedSortedIndex + 1}
                      </div>
                      <h3 className="mt-2 text-2xl font-black tracking-tight">{selectedMetric.name}</h3>
                      <p className="mt-1 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
                        This is the full scoring definition for the selected rubric criterion.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => moveSelectedMetric('up')}
                        disabled={selectedSortedIndex <= 0}
                        className="rounded-full font-black"
                      >
                        <ChevronUp className="size-4" />
                        Up
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => moveSelectedMetric('down')}
                        disabled={selectedSortedIndex < 0 || selectedSortedIndex >= sortedMetrics.length - 1}
                        className="rounded-full font-black"
                      >
                        <ChevronDown className="size-4" />
                        Down
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={deleteSelectedMetric}
                        disabled={metrics.length <= 1}
                        className="rounded-full font-black"
                      >
                        <Trash2 className="size-4" />
                        Delete
                      </Button>
                    </div>
                  </div>

                  <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_220px]">
                    <label className="grid gap-2">
                      <span className="text-xs font-black uppercase tracking-[0.10em] text-[#454745]">Criterion name</span>
                      <Input
                        value={selectedMetric.name}
                        onChange={(event) => updateSelectedMetricPatch({ name: event.target.value })}
                        className="h-12 rounded-[16px] bg-white text-base font-black"
                      />
                    </label>
                    <label className="grid gap-2">
                      <span className="text-xs font-black uppercase tracking-[0.10em] text-[#454745]">Weight</span>
                      <Input
                        type="number"
                        min="1"
                        max="50"
                        step="0.1"
                        value={selectedMetric.weight}
                        onChange={(event) => updateSelectedMetricPatch({ weight: scoreNumber(event.target.value, selectedMetric.weight) })}
                        className="h-12 rounded-[16px] bg-white text-base font-black"
                      />
                    </label>
                  </div>

                  <label className="grid gap-2">
                    <span className="text-xs font-black uppercase tracking-[0.10em] text-[#454745]">What this criterion evaluates</span>
                    <Textarea
                      value={selectedMetric.description}
                      onChange={(event) => updateSelectedMetricPatch({ description: event.target.value })}
                      rows={4}
                      className="min-h-[120px] rounded-[16px] bg-white text-sm font-semibold leading-6"
                    />
                  </label>

                  <div className="grid gap-4 md:grid-cols-3">
                    <label className="grid gap-2">
                      <span className="text-xs font-black uppercase tracking-[0.10em] text-[#454745]">Minimum score</span>
                      <Input
                        type="number"
                        value={selectedMetric.min_score ?? 1}
                        onChange={(event) => updateSelectedMetricPatch({ min_score: scoreNumber(event.target.value, selectedMetric.min_score ?? 1) })}
                        className="h-11 rounded-[16px] bg-white font-black"
                      />
                    </label>
                    <label className="grid gap-2">
                      <span className="text-xs font-black uppercase tracking-[0.10em] text-[#454745]">Maximum score</span>
                      <Input
                        type="number"
                        value={selectedMetric.max_score ?? 10}
                        onChange={(event) => updateSelectedMetricPatch({ max_score: scoreNumber(event.target.value, selectedMetric.max_score ?? 10) })}
                        className="h-11 rounded-[16px] bg-white font-black"
                      />
                    </label>
                    <label className="grid gap-2">
                      <span className="text-xs font-black uppercase tracking-[0.10em] text-[#454745]">Step</span>
                      <Input
                        type="number"
                        step="0.1"
                        value={selectedMetric.score_step ?? 0.1}
                        onChange={(event) => updateSelectedMetricPatch({ score_step: scoreNumber(event.target.value, selectedMetric.score_step ?? 0.1) })}
                        className="h-11 rounded-[16px] bg-white font-black"
                      />
                    </label>
                  </div>

                  <section className="rounded-[20px] bg-[#fbfcf8] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h4 className="text-base font-black">Subcriteria</h4>
                        <p className="mt-1 text-xs font-semibold text-[#6b6f69]">
                          Smaller signals inside this criterion. Use them when the rubric needs more precision.
                        </p>
                      </div>
                      <Button type="button" variant="outline" size="sm" onClick={addSubcriterion} className="rounded-full font-black">
                        <Plus className="size-4" />
                        Add subcriterion
                      </Button>
                    </div>
                    <div className="mt-4 grid gap-3">
                      {(selectedMetric.subcriteria ?? []).length === 0 ? (
                        <div className="rounded-[16px] border border-dashed border-[rgba(14,15,12,0.14)] bg-white p-4 text-sm font-semibold text-[#5f645d]">
                          No subcriteria yet. The evaluator will score this criterion as one whole area.
                        </div>
                      ) : (
                        (selectedMetric.subcriteria ?? []).map((item, index) => (
                          <div key={item.id || index} className="grid gap-3 rounded-[16px] bg-white p-3 lg:grid-cols-[minmax(180px,0.8fr)_minmax(0,1.4fr)_120px_40px]">
                            <Input
                              value={item.name}
                              onChange={(event) => updateSubcriterion(index, { name: event.target.value })}
                              placeholder="Name"
                              className="h-11 rounded-[14px] font-semibold"
                            />
                            <Input
                              value={item.description ?? ''}
                              onChange={(event) => updateSubcriterion(index, { description: event.target.value })}
                              placeholder="Description"
                              className="h-11 rounded-[14px] font-semibold"
                            />
                            <Input
                              type="number"
                              value={item.weight ?? ''}
                              onChange={(event) => updateSubcriterion(index, {
                                weight: event.target.value === '' ? undefined : scoreNumber(event.target.value, item.weight ?? 0),
                              })}
                              placeholder="Weight"
                              className="h-11 rounded-[14px] font-semibold"
                            />
                            <Button type="button" variant="outline" size="icon" onClick={() => deleteSubcriterion(index)} className="h-11 w-11 rounded-full">
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        ))
                      )}
                    </div>
                  </section>

                  <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(260px,0.45fr)]">
                    <label className="grid gap-2 rounded-[20px] bg-[#fbfcf8] p-4">
                      <span className="flex items-center gap-2 text-base font-black">
                        <ListChecks className="size-4" />
                        Evidence requirements
                      </span>
                      <span className="text-xs font-semibold text-[#6b6f69]">
                        One requirement per line. These guide the evaluator toward visible proof.
                      </span>
                      <Textarea
                        value={listToLines(selectedMetric.evidence_requirements)}
                        onChange={(event) => updateSelectedMetricPatch({ evidence_requirements: linesToList(event.target.value) })}
                        rows={7}
                        className="min-h-[160px] rounded-[16px] bg-white text-sm font-semibold leading-6"
                        placeholder="Customer evidence&#10;Revenue proof&#10;Market sizing logic"
                      />
                    </label>

                    <div className="rounded-[20px] bg-[#fbfcf8] p-4">
                      <span className="flex items-center gap-2 text-base font-black">
                        <Braces className="size-4" />
                        Criterion ID
                      </span>
                      <p className="mt-2 break-all rounded-[14px] bg-white p-3 text-sm font-black text-[#454745]">
                        {selectedMetric.id}
                      </p>
                      <p className="mt-2 text-xs font-semibold leading-5 text-[#6b6f69]">
                        Used internally to connect scores and reports. It stays stable when the visible name changes.
                      </p>
                    </div>
                  </section>

                  <details className="rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
                    <summary className="cursor-pointer text-base font-black">Score anchors</summary>
                    <p className="mt-2 text-xs font-semibold text-[#6b6f69]">
                      Optional labels that explain what different score levels mean.
                    </p>
                    <div className="mt-4 grid gap-3">
                      {(selectedMetric.score_anchors ?? []).map((item, index) => (
                        <div key={`${item.score}-${index}`} className="grid gap-3 rounded-[16px] bg-[#fbfcf8] p-3 lg:grid-cols-[120px_minmax(150px,0.4fr)_minmax(0,1fr)_40px]">
                          <Input
                            type="number"
                            value={item.score}
                            onChange={(event) => updateScoreAnchor(index, { score: scoreNumber(event.target.value, item.score) })}
                            className="h-11 rounded-[14px] font-semibold"
                          />
                          <Input
                            value={item.label}
                            onChange={(event) => updateScoreAnchor(index, { label: event.target.value })}
                            placeholder="Label"
                            className="h-11 rounded-[14px] font-semibold"
                          />
                          <Input
                            value={item.description}
                            onChange={(event) => updateScoreAnchor(index, { description: event.target.value })}
                            placeholder="Description"
                            className="h-11 rounded-[14px] font-semibold"
                          />
                          <Button type="button" variant="outline" size="icon" onClick={() => deleteScoreAnchor(index)} className="h-11 w-11 rounded-full">
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      ))}
                      <Button type="button" variant="outline" onClick={addScoreAnchor} className="w-fit rounded-full font-black">
                        <Plus className="size-4" />
                        Add score anchor
                      </Button>
                    </div>
                  </details>

                  <details className="rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
                    <summary className="cursor-pointer text-base font-black">Calibration examples</summary>
                    <p className="mt-2 text-xs font-semibold text-[#6b6f69]">
                      Optional examples that help future AI agents understand scoring expectations.
                    </p>
                    <div className="mt-4 grid gap-3">
                      {(selectedMetric.calibration_examples ?? []).map((item, index) => (
                        <div key={item.id || index} className="grid gap-3 rounded-[16px] bg-[#fbfcf8] p-3">
                          <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_120px_40px]">
                            <Input
                              value={item.label}
                              onChange={(event) => updateCalibrationExample(index, { label: event.target.value })}
                              placeholder="Example label"
                              className="h-11 rounded-[14px] font-semibold"
                            />
                            <Input
                              type="number"
                              value={item.score}
                              onChange={(event) => updateCalibrationExample(index, { score: scoreNumber(event.target.value, item.score) })}
                              className="h-11 rounded-[14px] font-semibold"
                            />
                            <Button type="button" variant="outline" size="icon" onClick={() => deleteCalibrationExample(index)} className="h-11 w-11 rounded-full">
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                          <Textarea
                            value={item.summary}
                            onChange={(event) => updateCalibrationExample(index, { summary: event.target.value })}
                            rows={2}
                            placeholder="Summary"
                            className="rounded-[14px] text-sm font-semibold"
                          />
                          <Textarea
                            value={item.evidence ?? ''}
                            onChange={(event) => updateCalibrationExample(index, { evidence: event.target.value })}
                            rows={2}
                            placeholder="Evidence"
                            className="rounded-[14px] text-sm font-semibold"
                          />
                          <Textarea
                            value={item.notes ?? ''}
                            onChange={(event) => updateCalibrationExample(index, { notes: event.target.value })}
                            rows={2}
                            placeholder="Notes"
                            className="rounded-[14px] text-sm font-semibold"
                          />
                        </div>
                      ))}
                      <Button type="button" variant="outline" onClick={addCalibrationExample} className="w-fit rounded-full font-black">
                        <Plus className="size-4" />
                        Add calibration example
                      </Button>
                    </div>
                  </details>
                </div>
              ) : (
                <div className="flex min-h-[420px] items-center justify-center rounded-[20px] bg-[#fbfcf8] p-8 text-center">
                  <div>
                    <BookOpen className="mx-auto size-8 text-[#454745]" />
                    <h3 className="mt-3 text-lg font-black">No criterion selected</h3>
                    <p className="mt-1 text-sm font-semibold text-[#6b6f69]">
                      Add or select a criterion to edit this rubric.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="grid gap-4 rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4 xl:grid-cols-[minmax(0,1fr)_minmax(340px,0.6fr)]">
            <div className="grid gap-3">
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_220px]">
                <Select
                  value={activeRubricGroupId ?? 'system'}
                  onValueChange={(value) => {
                    if (value === 'system') {
                      void resetRubric()
                    } else {
                      void switchRubricGroup(value)
                    }
                  }}
                  disabled={saving || Boolean(switchingRubricGroup)}
                >
                  <SelectTrigger className="h-11 rounded-full bg-white font-black">
                    <SelectValue placeholder="Active rubric" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="system">System default rubric</SelectItem>
                    {rubricGroups.map((group) => (
                      <SelectItem key={group.group_id} value={group.group_id}>
                        {group.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetRubric}
                  disabled={saving}
                  className="rounded-full font-black"
                >
                  <RotateCcw className="size-4" />
                  Use system rubric
                </Button>
              </div>

              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
                <Input
                  value={newRubricName}
                  onChange={(event) => setNewRubricName(event.target.value)}
                  placeholder="New rubric name"
                  className="h-11 rounded-full bg-white font-semibold"
                  disabled={creatingRubricGroup}
                />
                <Button
                  type="button"
                  onClick={createRubricGroup}
                  disabled={creatingRubricGroup || !newRubricName.trim()}
                  className="rounded-full font-black"
                >
                  {creatingRubricGroup ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                  Create rubric
                </Button>
              </div>
            </div>

            <div className="grid gap-3">
              <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
                <Select
                  value={copySourceCohortId}
                  onValueChange={setCopySourceCohortId}
                  disabled={copyingRubric || rubricCopySources.length === 0}
                >
                  <SelectTrigger className="h-11 rounded-full bg-white font-black">
                    <SelectValue placeholder="Copy from team" />
                  </SelectTrigger>
                  <SelectContent>
                    {rubricCopySources.map((item) => (
                      <SelectItem key={item.cohort_id} value={item.cohort_id}>
                        {item.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="outline"
                  onClick={copyRubricFromTeam}
                  disabled={copyingRubric || !copySourceCohortId}
                  className="rounded-full font-black"
                >
                  {copyingRubric ? <Loader2 className="size-4 animate-spin" /> : <Copy className="size-4" />}
                  Copy
                </Button>
              </div>
              <details className="rounded-[18px] border border-dashed border-[rgba(14,15,12,0.14)] bg-white p-3">
                <summary className="cursor-pointer text-sm font-black">Advanced import</summary>
                <div className="mt-3">
                  <RubricJsonImporter
                    metrics={metrics}
                    onImport={(nextMetrics) => {
                      setMetrics(nextMetrics)
                      setSelectedMetricId(orderedMetrics(nextMetrics)[0]?.id ?? null)
                    }}
                  />
                </div>
              </details>
            </div>
          </section>

          <div className="flex flex-col gap-3 rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2 text-sm font-black">
              <CheckCircle2 className={`size-5 ${weightIsValid ? 'text-[#63b93e]' : 'text-[#9a7b22]'}`} />
              {weightIsValid ? 'Weights are ready to save.' : `Weights must total 100%. Current total is ${totalWeight.toFixed(1)}%.`}
            </div>
            <Button
              type="button"
              onClick={saveRubric}
              disabled={saving || !weightIsValid || metrics.length === 0}
              className="rounded-full font-black"
            >
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Save rubric
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
          <aside className="h-fit rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-2">
            {instructionSections.map((section) => (
              <button
                key={section.key}
                type="button"
                onClick={() => setInstructionSection(section.key)}
                className={`w-full rounded-[18px] p-4 text-left transition ${
                  instructionSection === section.key
                    ? 'bg-[#0e0f0c] text-white'
                    : 'bg-white text-[#0e0f0c] hover:bg-[#eef5e9]'
                }`}
              >
                <span className="block text-sm font-black">{section.title}</span>
                <span className={`mt-1 block text-xs font-semibold leading-5 ${
                  instructionSection === section.key ? 'text-[#cfd5cc]' : 'text-[#5f645d]'
                }`}>
                  {section.description}
                </span>
              </button>
            ))}
          </aside>

          <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
              <div>
                <h3 className="text-2xl font-black tracking-tight">{selectedInstruction.title}</h3>
                <p className="mt-1 max-w-2xl text-sm font-semibold leading-6 text-[#454745]">
                  {selectedInstruction.description}
                </p>
              </div>
              {selectedInstruction.required ? (
                <span className="w-fit rounded-full bg-[#eef5e9] px-3 py-1.5 text-xs font-black text-[#254414]">
                  Required: {selectedInstruction.required}
                </span>
              ) : (
                <span className="w-fit rounded-full bg-[#f3f5ef] px-3 py-1.5 text-xs font-black text-[#454745]">
                  Optional
                </span>
              )}
            </div>

            <Textarea
              value={selectedInstruction.value}
              onChange={(event) => selectedInstruction.onChange(event.target.value)}
              rows={selectedInstruction.rows}
              className="mt-5 min-h-[460px] rounded-[18px] bg-[#fbfcf8] text-sm font-semibold leading-6"
              placeholder="Write the instruction text for this team."
            />

            <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs font-semibold leading-5 text-[#6b6f69]">
                These instructions are saved at team level and reused for future evaluations.
              </p>
              <Button type="button" onClick={savePrompt} disabled={saving} className="rounded-full font-black">
                {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                Save AI instructions
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

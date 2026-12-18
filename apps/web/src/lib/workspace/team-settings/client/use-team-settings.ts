'use client'

import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import type { RubricGroup } from '@/lib/types'
import { SYSTEM_PROFILE_ID } from '@/lib/profiles/editor-contracts'
import type {
  TeamSettingsPanelProps,
  TeamSettingsTab,
  RubricCopySource,
  EvaluationProfileOption,
  InstructionSection,
} from '../contracts'
import {
  DEFAULT_PROFILE_OPTION,
  teamWorkflowDraft,
  loadedTeamRubricGroups,
  teamRubricCopySources,
} from '../draft'
import {
  teamWorkflowPayload,
  teamProfilePayload,
  teamRubricSaveError,
  teamPromptSaveError,
} from '../save-contracts'
import { createTeamSettingsClient } from '../client'
import { createTeamRubric, saveTeamRubric, copyTeamRubric } from '../commands'
import { useTeamRubricDraft } from './use-team-rubric-draft'

const client = createTeamSettingsClient(authFetch)

export function useTeamSettings({ cohort, onCohortUpdate, activeTab, onActiveTabChange }: TeamSettingsPanelProps) {
  const [tab, setTab] = useState<TeamSettingsTab>('workflow')
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [saving, setSaving] = useState(false)
  const [copyingRubric, setCopyingRubric] = useState(false)
  const [creatingRubricGroup, setCreatingRubricGroup] = useState(false)
  const [switchingRubricGroup, setSwitchingRubricGroup] = useState<string | null>(null)
  const [source, setSource] = useState<'cohort' | 'system'>('system')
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
  const [teamName, setTeamName] = useState('')
  const [savingName, setSavingName] = useState(false)
  const rubric = useTeamRubricDraft()
  const { metrics, setMetrics, setSelectedMetricId } = rubric
  const selectedTab = activeTab ?? tab

  const selectTab = (nextTab: TeamSettingsTab) => {
    if (!activeTab) setTab(nextTab)
    onActiveTabChange?.(nextTab)
  }

  useEffect(() => {
    if (!cohort) return
    setTeamName(cohort.name ?? '')
    const workflow = teamWorkflowDraft(cohort)
    setEvaluationModePolicy(workflow.evaluationModePolicy)
    setLockedEvaluationMode(workflow.lockedEvaluationMode)
    setSubmissionOpensAt(workflow.submissionOpensAt)
    setSubmissionClosesAt(workflow.submissionClosesAt)
  }, [cohort])

  useEffect(() => {
    if (!cohort) {
      setLoading(false)
      setLoadError(null)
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

    let cancelled = false
    const loadSettings = async () => {
      setLoading(true)
      setLoadError(null)
      try {
        await client.loadConfiguration(cohort.cohort_id, {
          settings(settings) {
            if (cancelled) return
            setSource(settings._source ?? 'system')
            setMetrics(settings.evaluation_metrics ?? [])
            setPromptTemplate(settings.evaluation_prompt_template ?? '')
            setGuidancePrompt(settings.guidance_prompt ?? '')
            setSelectedProfileId(settings.evaluation_profile_id || SYSTEM_PROFILE_ID)
          },
          groups(groups, requestedId) {
            if (cancelled) return
            const loaded = loadedTeamRubricGroups(groups, requestedId)
            setRubricGroups(loaded.rubricGroups)
            setActiveRubricGroupId(loaded.activeRubricGroupId)
          },
          copySources(cohorts) {
            if (cancelled) return
            const sources = teamRubricCopySources(cohorts, cohort.cohort_id)
            setRubricCopySources(sources)
            setCopySourceCohortId(current => sources.some(item => item.cohort_id === current) ? current : '')
          },
          profiles(nextProfiles) {
            if (cancelled) return
            setProfiles(nextProfiles.length ? nextProfiles : [DEFAULT_PROFILE_OPTION])
          },
        })
      } catch (error) {
        if (cancelled) return
        setLoadError(error instanceof Error ? error.message : 'Failed to load team settings')
        console.error(error)
        toast.error(error instanceof Error ? error.message : 'Failed to load team settings')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadSettings()
    return () => { cancelled = true }
  }, [cohort, setMetrics, setSelectedMetricId, reload])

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
      const nextWorkflow = teamWorkflowPayload({ evaluationModePolicy, lockedEvaluationMode, submissionOpensAt, submissionClosesAt })
      await client.saveWorkflow(cohort.cohort_id, nextWorkflow)
      onCohortUpdate?.({ ...cohort, ...nextWorkflow })
      toast.success('Submission rules saved')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to save submission rules')
    } finally {
      setSaving(false)
    }
  }

  const saveName = async () => {
    if (!cohort) return
    const name = teamName.trim()
    if (!name || name === cohort.name.trim()) return
    setSavingName(true)
    try {
      await client.saveName(cohort.cohort_id, name)
      onCohortUpdate?.({ ...cohort, name })
      toast.success('Team renamed')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to rename the team')
    } finally {
      setSavingName(false)
    }
  }

  const saveTeamProfile = async () => {
    if (!cohort) return
    setSavingProfile(true)
    try {
      const useSystemProfile = selectedProfileId === SYSTEM_PROFILE_ID
      await client.saveSettings(cohort.cohort_id, teamProfilePayload(selectedProfileId), 'Failed to save team profile')
      setSource(useSystemProfile ? 'system' : 'cohort')
      setMetrics([])
      setPromptTemplate('')
      setGuidancePrompt('')
      setActiveRubricGroupId(null)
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
      const group = await client.activateRubricGroup(cohort.cohort_id, groupId)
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
      const group = await createTeamRubric(client, cohort.cohort_id, name, metrics)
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
    const error = teamRubricSaveError(metrics)
    if (error) {
      toast.error(error)
      return
    }

    setSaving(true)
    try {
      const { rubricGroups: nextGroups, activeRubricGroupId: nextActiveGroupId } = await saveTeamRubric(
        client, cohort, metrics, rubricGroups, activeRubricGroupId,
      )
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
    const error = teamPromptSaveError(promptTemplate)
    if (error) {
      toast.error(error)
      return
    }
    setSaving(true)
    try {
      await client.saveSettings(cohort.cohort_id, {
        evaluation_prompt_template: promptTemplate,
        guidance_prompt: guidancePrompt,
      }, 'Failed to save AI instructions')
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
      await client.saveSettings(cohort.cohort_id, { evaluation_metrics: null, active_rubric_group_id: null }, 'Reset failed')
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
      const { group: copiedGroup, metrics: copiedMetrics } = await copyTeamRubric(
        client, cohort.cohort_id, copySourceCohortId, sourceTeam?.name,
      )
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

  return {
    ...rubric,
    selectedTab,
    selectTab,
    teamName,
    setTeamName,
    savingName,
    saveName,
    loading,
    loadError,
    retryLoadSettings: () => setReload(value => value + 1),
    saving,
    copyingRubric,
    creatingRubricGroup,
    switchingRubricGroup,
    source,
    rubricGroups,
    activeRubricGroupId,
    rubricCopySources,
    copySourceCohortId,
    setCopySourceCohortId,
    newRubricName,
    setNewRubricName,
    promptTemplate,
    setPromptTemplate,
    guidancePrompt,
    setGuidancePrompt,
    instructionSection,
    setInstructionSection,
    evaluationModePolicy,
    setEvaluationModePolicy,
    lockedEvaluationMode,
    setLockedEvaluationMode,
    submissionOpensAt,
    setSubmissionOpensAt,
    submissionClosesAt,
    setSubmissionClosesAt,
    profiles,
    selectedProfileId,
    setSelectedProfileId,
    savingProfile,
    activeRubricGroup,
    activeProfile,
    instructionSections,
    selectedInstruction,
    saveWorkflow,
    saveTeamProfile,
    switchRubricGroup,
    createRubricGroup,
    saveRubric,
    savePrompt,
    resetRubric,
    copyRubricFromTeam,
  }
}

export type TeamSettingsController = ReturnType<typeof useTeamSettings>

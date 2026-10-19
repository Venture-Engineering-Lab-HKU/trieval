'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '@/components/layout/auth-provider'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import type { EvaluationMetric } from '@/lib/types'
import type { ProfilePatch, ToolName } from '@/lib/assistant/runtime/state'
import { missingEvaluatorPromptPlaceholders } from '@/lib/evaluation/prompt-template'
import {
  SYSTEM_PROFILE_ID,
  NEW_PROFILE_ID,
  type EvaluationProfile,
  type ProfilesPayload,
  type ProfileDraft,
  type ProfileJudgeDraft,
  type RawSystemJudge,
  type EditorTab,
} from '../editor-contracts'
import {
  weightTotal,
  profileToDraft,
  newBlankDraft,
  copyDraftFromProfile,
  starterMetric,
  blankJudge,
  officialTemplateToJudge,
} from '../editor-draft'
import { applyApprovedScoutPatch, scoutPatchEditorTab } from '../editor-scout'
import { profileSaveError, profileSavePayload } from '../editor-save'
import { createProfileEditorClient } from './editor-client'

const client = createProfileEditorClient(authFetch)

// Owns editor state and explicit commands. Rendering and the Scout conversation
// stay in their existing presentation and assistant owners.
export function useProfileEditor(authorized: boolean) {
  const { user, loading: authLoading } = useAuth()
  const actor = authorized && !authLoading ? user?.id ?? null : null
  const scope = useRef({ actor })
  if (scope.current.actor !== actor) scope.current = { actor }
  const activation = scope.current
  const live = useRef(false), generation = useRef(0), writing = useRef(false)
  const draftEpoch = useRef({})
  const commandEpoch = draftEpoch.current
  const [loadedScope, setLoadedScope] = useState<typeof activation | null>(null)
  const current = () => !!actor && live.current && scope.current === activation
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
  const [readError, setReadError] = useState('')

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

  const loadProfiles = useCallback(async (preferredProfileId?: string, currentProfileId = SYSTEM_PROFILE_ID, retry = false) => {
    if (!actor || !live.current || scope.current !== activation) return
    const read = ++generation.current
    const active = () => live.current && scope.current === activation && generation.current === read
    draftEpoch.current = {}
    setLoading(true)
    setReadError('')
    try {
      const reader = retry ? createProfileEditorClient((url, init) => authFetch(url, { ...init, cache: 'no-store' })) : client
      const nextPayload = await reader.loadProfiles()
      if (!active()) return
      setPayload(nextPayload)

      const nextProfileId = preferredProfileId || currentProfileId
      const nextProfile =
        nextPayload.profiles.find((profile) => profile.profile_id === nextProfileId) ||
        nextPayload.profiles.find((profile) => profile.profile_id === SYSTEM_PROFILE_ID) ||
        nextPayload.profiles[0]

      if (nextProfile) {
        setSelectedProfileId(nextProfile.profile_id)
        setDraft(profileToDraft(nextProfile, nextPayload))
        setEditorTab('rubric')
        setScoutPanelKey((current) => current + 1)
      } else setDraft(null)
      setLoadedScope(activation)
    } catch (error) {
      if (!active()) return
      setReadError('Could not refresh profiles. Your displayed draft has been kept; retry the read when ready.')
      setLoadedScope(activation)
      toast.error(error instanceof Error ? error.message : 'Could not load profiles')
    } finally {
      if (active()) setLoading(false)
    }
  }, [actor, activation])

  useEffect(() => {
    const mounted = live, reads = generation, epochs = draftEpoch
    live.current = true
    writing.current = false
    setSaving(false)
    setPayload(null)
    setDraft(null)
    setLoadedScope(null)
    setScoutDrawerOpen(false)
    void loadProfiles(SYSTEM_PROFILE_ID)
    return () => { mounted.current = false; reads.current++; epochs.current = {} }
  }, [loadProfiles])

  const selectProfile = (profile: EvaluationProfile) => {
    if (!current() || !payload || writing.current) return
    generation.current++
    draftEpoch.current = {}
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

  const startBlank = (name?: string) => {
    if (!current() || writing.current) return
    generation.current++
    draftEpoch.current = {}
    setSelectedProfileId(NEW_PROFILE_ID)
    const next = newBlankDraft()
    setDraft(name?.trim() ? { ...next, name: name.trim() } : next)
    setScoutPanelKey((current) => current + 1)
    enterScoutEditMode()
  }

  const copyProfile = (profile: EvaluationProfile, name?: string) => {
    if (!current() || !payload || writing.current) return
    generation.current++
    draftEpoch.current = {}
    setSelectedProfileId(NEW_PROFILE_ID)
    const next = copyDraftFromProfile(profile, payload)
    setDraft(name?.trim() ? { ...next, name: name.trim() } : next)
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
    if (!current() || commandEpoch !== draftEpoch.current || writing.current || !draft || lockedSystem) return
    const error = profileSaveError(draft)
    if (error) {
      toast.error(error)
      return
    }

    writing.current = true
    setSaving(true)
    try {
      const data = await client.saveProfile(profileSavePayload(draft))
      if (!current() || commandEpoch !== draftEpoch.current) return
      toast.success('Profile saved')
      await loadProfiles(data.profile?.profile_id, selectedProfileId)
    } catch (error) {
      if (current() && commandEpoch === draftEpoch.current) toast.error(error instanceof Error ? error.message : 'Could not save profile')
    } finally {
      if (current()) { writing.current = false; setSaving(false) }
    }
  }

  const deleteProfile = async () => {
    if (!current() || commandEpoch !== draftEpoch.current || writing.current || !draft?.profile_id || lockedSystem) return
    writing.current = true
    setSaving(true)
    try {
      await client.deleteProfile(draft.profile_id)
      if (!current() || commandEpoch !== draftEpoch.current) return
      toast.success('Profile deleted')
      setDeleteModalOpen(false)
      await loadProfiles(SYSTEM_PROFILE_ID)
    } catch (error) {
      if (current() && commandEpoch === draftEpoch.current) toast.error(error instanceof Error ? error.message : 'Could not delete profile')
    } finally {
      if (current()) { writing.current = false; setSaving(false) }
    }
  }

  const applyScoutPatch = (patch: ProfilePatch, sourceTool?: ToolName | null) => {
    if (!current() || commandEpoch !== draftEpoch.current || writing.current) return
    if (lockedSystem) {
      toast.error('Make an editable copy before changing the default profile')
      return
    }

    setDraft((current) => current ? applyApprovedScoutPatch(current, patch) : current)
    const nextTab = scoutPatchEditorTab(sourceTool)
    if (nextTab) setEditorTab(nextTab)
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

  const visible = actor && loadedScope === activation
  const guard = <Args extends unknown[]>(command: (...args: Args) => void) => (...args: Args) => {
    if (current() && commandEpoch === draftEpoch.current && !writing.current) command(...args)
  }
  return {
    loading: !visible || loading,
    saving,
    readError: visible ? readError : '',
    retryProfiles: guard(() => { void loadProfiles(undefined, selectedProfileId, true) }),
    payload: visible ? payload : null,
    selectedProfileId,
    draft: visible ? draft : null,
    createModalOpen,
    scoutDrawerOpen,
    scoutPanelKey,
    deleteModalOpen,
    judgeModalOpen,
    editorTab,
    profileSearch,
    profiles: visible ? profiles : [],
    visibleProfiles: visible ? visibleProfiles : [],
    totalWeight,
    missingPromptPlaceholders,
    promptReady,
    lockedSystem,
    judgeGroupReady,
    selectedProfile: visible ? selectedProfile : undefined,
    systemProfile: visible ? systemProfile : undefined,
    editorTabs,
    setDraft: guard(setDraft),
    setCreateModalOpen,
    setScoutDrawerOpen,
    setDeleteModalOpen,
    setJudgeModalOpen,
    setEditorTab,
    setProfileSearch,
    selectProfile: guard(selectProfile),
    startBlank: guard(startBlank),
    copyProfile: guard(copyProfile),
    updateMetric: guard(updateMetric),
    addMetric: guard(addMetric),
    removeMetric: guard(removeMetric),
    addBlankJudge: guard(addBlankJudge),
    addTemplateJudge: guard(addTemplateJudge),
    addAllOfficialJudges: guard(addAllOfficialJudges),
    updateJudge: guard(updateJudge),
    removeJudge: guard(removeJudge),
    saveProfile,
    deleteProfile,
    applyScoutPatch,
  }
}

export type ProfileEditorController = ReturnType<typeof useProfileEditor>

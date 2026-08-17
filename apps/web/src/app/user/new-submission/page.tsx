'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { AlertTriangle, Check, CheckCircle2, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/components/layout/auth-provider'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { BranchLoaderIcon, PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import { formatEvaluationMode } from '@/lib/workspace/branches'
import { formatJudgeDisplayName, formatJudgeSubtitle } from '@/lib/evaluation/judge-utils'
import { resolveFileContentType } from '@/lib/workspace/materials'
import {
  SubmissionFormSection,
  SubmissionOptionCards,
  SubmissionWizardPage,
  SubmissionWizardSidebar,
  SubmissionWizardSurface,
} from '@/components/submissions/submission-wizard'
import { PitchInputShelf, getShelfItemName, type ShelfItem } from '@/components/submissions/pitch-input-shelf'
import { ControlledInputPreviewGroup, ControlledUsageEstimateGroup } from '@/components/evaluation/controlled-input-panel'
import { EvaluationRubricPreview } from '@/components/evaluation/evaluation-rubric-preview'
import type { EvaluationMode as StandardEvaluationMode, EvaluationProfile as StandardEvaluationProfile, ExecutionEngine, DocumentRepresentation } from '@trieval/evaluation-contracts'
import { EXECUTION_ENGINE_OPTIONS } from '@/lib/evaluation-agent/execution-engines'

type JudgeOption = {
  reviewer_id: string
  name: string
  role_label?: string | null
  source?: 'custom' | 'system'
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
  is_default_pool?: boolean | null
  display_order?: number | null
  persona_type?: string | null
}

type EvaluationJobEvent = {
  event_id: string
  step: string
  status: 'pending' | 'running' | 'completed' | 'failed'
  message: string
  created_at: string
}

type EvaluationJobPayload = {
  job_id: string
  status: 'queued' | 'running' | 'completed' | 'failed' | 'partial'
  current_step: string
  error_message?: string | null
  standard_run?: unknown
}

type Phase = 'form' | 'setup' | 'progress'
type EvaluationDepth = 'fast' | 'detailed'
type SetupExperience = 'quick' | 'advanced'
type ExecutionProviderOption = (typeof EXECUTION_ENGINE_OPTIONS)[number] & { configured: boolean }
const SYSTEM_PROFILE_ID = 'venture-pitch-review'

const REQUESTED_OUTPUT_OPTIONS = [
  {
    value: 'score',
    label: 'Score',
    description: 'A score for every selected rubric dimension. Always included.',
  },
  {
    value: 'reasoning',
    label: 'Reasoning',
    description: 'A concise explanation for each dimension score.',
  },
  {
    value: 'evidence',
    label: 'Evidence',
    description: 'Specific strengths and concerns found in the submission.',
  },
  {
    value: 'recommendations',
    label: 'Recommendations',
    description: 'Practical actions for improving the submission.',
  },
  {
    value: 'risks',
    label: 'Risks',
    description: 'Configured rejection reasons that apply to the submission.',
  },
] as const

type TeamContext = {
  team_id: string
  name: string
  evaluation_mode_policy: 'entrepreneur_choice' | 'locked'
  locked_evaluation_mode: 'ai' | 'human' | 'hybrid' | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
  access_role?: 'team_admin' | 'entrepreneur' | 'evaluator' | 'member'
  can_manage?: boolean
}

type EvaluationProfileOption = {
  profile_id: string
  name: string
  description?: string | null
  purpose?: string | null
  judge_selection: 'random' | 'manual'
  default_system_judge_ids: string[]
  default_custom_judge_ids: string[]
  source_type: 'system' | 'custom'
  rubric_version_id?: string | null
  prompt_version_id?: string | null
}

const DEFAULT_PROFILE_OPTION: EvaluationProfileOption = {
  profile_id: SYSTEM_PROFILE_ID,
  name: 'General Evaluation',
  description: 'A simple startup screening setup for event and program submissions.',
  purpose: 'Evaluate startup potential using stage-appropriate evidence and program fit.',
  judge_selection: 'random',
  default_system_judge_ids: [],
  default_custom_judge_ids: [],
  source_type: 'system',
}

function safeFilePart(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

function preferredJudgeIds(judges: JudgeOption[]): string[] {
  const custom = judges.filter((judge) => judge.source === 'custom')
  if (custom.length === 0) return []
  return [
    ...custom,
    ...judges.filter((judge) => judge.source !== 'custom'),
  ].slice(0, 3).map((judge) => judge.reviewer_id)
}

function profileJudgeIds(profile?: EvaluationProfileOption | null) {
  if (!profile) return []
  return [
    ...(profile.default_system_judge_ids || []),
    ...(profile.default_custom_judge_ids || []).map((id) => id.startsWith('custom:') ? id : `custom:${id}`),
  ]
}

export default function UserNewSubmissionPage() {
  const router = useRouter()
  const { loading: authLoading, user } = useAuth()
  const userId = user?.id ?? null

  const [phase, setPhase] = useState<Phase>('form')

  // Form state
  const [shelfItems, setShelfItems] = useState<ShelfItem[]>([])
  const [shelfPreparing, setShelfPreparing] = useState(false)
  const [shelfPersisting, setShelfPersisting] = useState(false)
  const [restoredShelf, setRestoredShelf] = useState(false)
  const [setupExperience, setSetupExperience] = useState<SetupExperience>('quick')
  const persistedByItemRef = useRef<Record<string, ShelfItem['persisted']>>({})
  const submissionGroupIdRef = useRef<string | null>(null)
  const submissionGroupPromiseRef = useRef<Promise<string> | null>(null)
  const persistingItemIds = useRef(new Set<string>())
  const removedShelfItemIdsRef = useRef(new Set<string>())
  const [submitting, setSubmitting] = useState(false)
  const [teamContexts, setTeamContexts] = useState<TeamContext[]>([])
  const [teamContextsLoading, setTeamContextsLoading] = useState(true)
  const [teamContextsError, setTeamContextsError] = useState<string | null>(null)
  const [selectedTeamId, setSelectedTeamId] = useState<string>('independent')
  const [profiles, setProfiles] = useState<EvaluationProfileOption[]>([DEFAULT_PROFILE_OPTION])
  const [standardProfiles, setStandardProfiles] = useState<StandardEvaluationProfile[]>([])
  const [selectedProfileId, setSelectedProfileId] = useState(SYSTEM_PROFILE_ID)

  // IDs from created submission(s)
  const [branchIds, setBranchIds] = useState<string[]>([])
  const [submissionId, setSubmissionId] = useState<string | null>(null)

  // Form — evaluation type
  const [evaluationType, setEvaluationType] = useState<'ai' | 'human' | 'hybrid'>('ai')

  // Setup state
  const [judges, setJudges] = useState<JudgeOption[]>([])
  const [judgeSelection, setJudgeSelection] = useState<'random' | 'manual' | 'none'>('random')
  const [selectedJudgeIds, setSelectedJudgeIds] = useState<string[]>([])
  const [evaluationDepth, setEvaluationDepth] = useState<EvaluationDepth>('fast')
  const [selectedDimensionIds, setSelectedDimensionIds] = useState<string[]>([])
  const [repetitions, setRepetitions] = useState(1)
  const [evaluationMode, setEvaluationMode] = useState<StandardEvaluationMode>('efficient')
  const [requestedOutputFields, setRequestedOutputFields] = useState<string[]>(['score'])
  const [customOutputInstruction, setCustomOutputInstruction] = useState('')
  const [concurrency, setConcurrency] = useState(1)
  const [documentRepresentation, setDocumentRepresentation] = useState<DocumentRepresentation>('hybrid_text_plus_images')
  const [executionEngine, setExecutionEngine] = useState<ExecutionEngine>('Codex')
  const [executionProviders, setExecutionProviders] = useState<ExecutionProviderOption[]>([])
  const [evaluationNotes, setEvaluationNotes] = useState('')
  const [starting, setStarting] = useState(false)

  // Progress state
  const [activeJobId, setActiveJobId] = useState<string | null>(null)
  const [activeJob, setActiveJob] = useState<EvaluationJobPayload | null>(null)
  const [jobEvents, setJobEvents] = useState<EvaluationJobEvent[]>([])
  const [retryingJob, setRetryingJob] = useState(false)
  const activeJobStatus = activeJob?.status
  const selectedTeam = teamContexts.find((team) => team.team_id === selectedTeamId) || null
  const lockedMode = selectedTeam?.evaluation_mode_policy === 'locked'
    ? selectedTeam.locked_evaluation_mode
    : null
  const selectedProfile = useMemo(
    () => profiles.find((profile) => profile.profile_id === selectedProfileId) || profiles[0] || DEFAULT_PROFILE_OPTION,
    [profiles, selectedProfileId]
  )
  const selectedStandardProfile = useMemo(
    () => standardProfiles.find((profile) => profile.profile_id === selectedProfile.profile_id) || null,
    [selectedProfile.profile_id, standardProfiles]
  )
  const branchPreviewItems = useMemo(() => branchIds.map((versionId, index) => {
    const item = shelfItems.find((shelfItem) => shelfItem.persisted?.versionId === versionId) || shelfItems[index]
    return {
      versionId,
      label: item ? getShelfItemName(item) : `Submission ${index + 1}`,
    }
  }), [branchIds, shelfItems])
  const hasImageOnlyMaterial = useMemo(() => shelfItems.some((item) => (
    item.kind === 'image-file' ||
    (item.kind === 'drive' && item.contentType === 'image') ||
    (item.kind === 'example' && item.contentType === 'image')
  )), [shelfItems])
  const shelfNotReady = useMemo(() => shelfItems.some((item) => (
    item.persisted?.status === 'saving' ||
    (item.kind === 'drive' && item.status !== 'ready')
  )), [shelfItems])
  const selectedProfileJudgeIds = useMemo(() => profileJudgeIds(selectedProfile), [selectedProfile])
  const independentJudgePool = useMemo(() => {
    if (selectedTeamId !== 'independent' || selectedProfileJudgeIds.length === 0) return judges
    const candidateIds = new Set(selectedProfileJudgeIds)
    return judges.filter((judge) => candidateIds.has(judge.reviewer_id))
  }, [judges, selectedProfileJudgeIds, selectedTeamId])

  useEffect(() => {
    if (phase !== 'setup' || !userId) return
    const reviewerUrl = selectedTeamId !== 'independent'
      ? `/api/user/reviewers?cohort_id=${encodeURIComponent(selectedTeamId)}`
      : selectedProfileId !== SYSTEM_PROFILE_ID
        ? `/api/user/reviewers?profile_id=${encodeURIComponent(selectedProfileId)}`
        : '/api/user/reviewers'
    authFetch(reviewerUrl)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((payload) => {
        const nextJudges = (payload.data || []) as JudgeOption[]
        const preferredIds = preferredJudgeIds(nextJudges)
        setJudges(nextJudges)
        if (selectedTeamId !== 'independent' && preferredIds.length > 0) {
          setJudgeSelection('manual')
          setSelectedJudgeIds(preferredIds)
        }
      })
      .catch(() => setJudges([]))
  }, [phase, selectedProfileId, selectedTeamId, userId])

  useEffect(() => {
    if (!userId) return
    authFetch('/api/user/evaluation-providers')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((payload) => setExecutionProviders(payload.data || []))
      .catch(() => setExecutionProviders([]))
  }, [userId])

  useEffect(() => {
    if (executionProviders.length === 0) return
    if (!executionProviders.some((provider) => provider.value === executionEngine && provider.configured)) {
      setExecutionEngine('Codex')
    }
  }, [executionEngine, executionProviders])

  useEffect(() => {
    if (!activeJobId || !activeJobStatus) return
    if (activeJobStatus === 'completed' || activeJobStatus === 'failed' || activeJobStatus === 'partial') return
    let cancelled = false

    const tick = async () => {
      try {
        const res = await authFetch(`/api/user/evaluation-jobs/${activeJobId}`)
        if (!res.ok || cancelled) return
        const payload = await res.json()
        setActiveJob(payload.job || null)
        setJobEvents(payload.events || [])
      } catch {
        // silently continue polling
      }
    }

    tick()
    const interval = window.setInterval(tick, 2500)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [activeJobId, activeJobStatus])

  useEffect(() => {
    if (authLoading) return
    if (!userId) {
      router.replace('/auth/login')
      return
    }

    authFetch('/api/user/team-contexts')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((payload) => {
        const teams = ((payload.teams || []) as TeamContext[]).filter((team) => (
          team.can_manage || team.access_role === 'entrepreneur'
        ))
        setTeamContexts(teams)
        const requestedTeamId = new URLSearchParams(window.location.search).get('team_id')
        const requestedTeam = teams.find((team) => team.team_id === requestedTeamId)
        const initialTeam = requestedTeam || (teams.length === 1 ? teams[0] : null)

        if (initialTeam) {
          setSelectedTeamId(initialTeam.team_id)
          if (initialTeam.evaluation_mode_policy === 'locked' && initialTeam.locked_evaluation_mode) {
            setEvaluationType(initialTeam.locked_evaluation_mode)
          }
        }
      })
      .catch(() => {
        setTeamContexts([])
        setTeamContextsError('Teams could not be loaded. You can still create an independent submission.')
      })
      .finally(() => setTeamContextsLoading(false))
  }, [authLoading, router, userId])

  useEffect(() => {
    if (authLoading || !userId) return
    authFetch('/api/user/evaluation-profiles')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((payload) => {
        const nextProfiles = (payload.profiles || []) as EvaluationProfileOption[]
        setProfiles(nextProfiles.length ? nextProfiles : [DEFAULT_PROFILE_OPTION])
        setStandardProfiles((payload.standardProfiles || []) as StandardEvaluationProfile[])
      })
      .catch(() => setProfiles([DEFAULT_PROFILE_OPTION]))
  }, [authLoading, userId])

  useEffect(() => {
    if (!selectedStandardProfile) return
    setSelectedDimensionIds(selectedStandardProfile.dimensions.map((dimension) => dimension.dimension_id))
    setRequestedOutputFields(Array.from(new Set([
      'score',
      ...(selectedStandardProfile.default_output_fields.length
        ? selectedStandardProfile.default_output_fields
        : []),
    ])))
    setEvaluationMode('efficient')
    setEvaluationDepth('fast')
    setRepetitions(1)
    setConcurrency(1)
  }, [selectedStandardProfile])

  const updateShelfPersistence = (itemId: string, persisted: NonNullable<ShelfItem['persisted']>) => {
    persistedByItemRef.current = { ...persistedByItemRef.current, [itemId]: persisted }
    setShelfItems((current) => current.map((item) => item.id === itemId ? { ...item, persisted } : item))
  }

  const rememberPersistedRecord = (record: { submissionId: string; branchId: string }) => {
    try {
      const key = `trieval:new-submission:${userId}`
      const existing = JSON.parse(window.localStorage.getItem(key) || '[]') as Array<{ submissionId: string; branchId: string }>
      const next = [...existing.filter((item) => item.branchId !== record.branchId), record].slice(-20)
      window.localStorage.setItem(key, JSON.stringify(next))
    } catch {
      // Browser storage is a convenience for resume; Supabase remains authoritative.
    }
  }

  const forgetPersistedRecord = (record: { submissionId: string; branchId: string }) => {
    try {
      const key = `trieval:new-submission:${userId}`
      const existing = JSON.parse(window.localStorage.getItem(key) || '[]') as Array<{ submissionId: string; branchId: string }>
      const next = existing.filter((item) => item.branchId !== record.branchId)
      if (next.length > 0) window.localStorage.setItem(key, JSON.stringify(next))
      else window.localStorage.removeItem(key)
    } catch {
      // Browser storage is a convenience for resume; Supabase remains authoritative.
    }
  }

  const handleShelfItemRemove = (item: ShelfItem) => {
    // Removing from this form should not destroy submission history. It should,
    // however, keep the item from being silently restored into a future form.
    removedShelfItemIdsRef.current.add(item.id)
    if (item.persisted?.versionId) {
      forgetPersistedRecord({
        submissionId: item.persisted.submissionId,
        branchId: item.persisted.versionId,
      })
    }
    setBranchIds((current) => current.filter((branchId) => branchId !== item.persisted?.versionId))
  }

  const handleShelfItemsChange = (items: ShelfItem[]) => {
    setShelfItems(items)
    const nextBranchIds = branchIds.filter((branchId) => (
      items.some((item) => item.persisted?.versionId === branchId)
    ))
    setBranchIds(nextBranchIds)
    if (nextBranchIds.length === 0) setSubmissionId(null)
  }

  const ensureSubmissionGroup = async (): Promise<string> => {
    if (submissionGroupIdRef.current) return submissionGroupIdRef.current
    if (submissionGroupPromiseRef.current) return submissionGroupPromiseRef.current

    const cohortId = selectedTeamId === 'independent' ? null : selectedTeamId
    const promise = authFetch('/api/user/submission-groups', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: `Submission batch · ${new Date().toLocaleDateString()}`,
        cohort_id: cohortId,
        submission_method: 'web_shelf',
      }),
    }).then(async (response) => {
      const payload = await response.json().catch(() => ({}))
      if (!response.ok || !payload.group?.submission_group_id) {
        throw new Error(payload.error || 'Could not create submission group')
      }
      submissionGroupIdRef.current = payload.group.submission_group_id as string
      return submissionGroupIdRef.current
    }).finally(() => {
      submissionGroupPromiseRef.current = null
    })

    submissionGroupPromiseRef.current = promise
    return promise
  }

  const persistShelfItem = async (item: ShelfItem) => {
    if (item.kind === 'saved' && item.persisted?.status === 'saved') return item.persisted

    const submissionGroupId = await ensureSubmissionGroup()

    const cohortId = selectedTeamId === 'independent' ? null : selectedTeamId
    const common = {
      team_name: getShelfItemName(item),
      branch_name: 'Initial version',
      cohort_id: cohortId,
      requested_evaluation_mode: lockedMode || evaluationType,
      request_notes: null,
      submission_group_id: submissionGroupId,
    }

    let submissionId: string | null = null
    let branchId: string | null = null
    let fileUrl = ''

    if (item.kind === 'pdf-file' || item.kind === 'image-file') {
      const contentType = resolveFileContentType(item.file)
      const ext = item.file.name.split('.').pop() || 'pdf'
      const base = item.file.name.replace(`.${ext}`, '')
      const fileName = `customer-submissions/${contentType}s/${Date.now()}-${safeFilePart(base)}.${ext}`
      const { error: uploadError } = await supabase.storage.from('pitch-decks').upload(fileName, item.file)
      if (uploadError) throw new Error(uploadError.message || 'Upload failed')
      fileUrl = supabase.storage.from('pitch-decks').getPublicUrl(fileName).data.publicUrl
      const res = await authFetch('/api/user/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...common, file_url: fileUrl, content_type: contentType }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Could not save submission')
      submissionId = payload.submission_id
      branchId = payload.branch_id || payload.version_id
    } else if (item.kind === 'drive') {
      if (item.status !== 'ready' || !item.fileUrl || !item.contentType) return null
      fileUrl = item.fileUrl
      const res = await authFetch('/api/user/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...common, file_url: fileUrl, content_type: item.contentType }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Could not save Drive submission')
      submissionId = payload.submission_id
      branchId = payload.branch_id || payload.version_id
    } else if (item.kind === 'example') {
      fileUrl = item.fileUrl.startsWith('http') ? item.fileUrl : `${window.location.origin}${item.fileUrl}`
      const res = await authFetch(item.contentType === 'video' ? '/api/user/submissions/video' : '/api/user/submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: item.contentType === 'video'
          ? JSON.stringify({ source: 'url', video_url: fileUrl, ...common })
          : JSON.stringify({ ...common, file_url: fileUrl, content_type: item.contentType }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Could not save example submission')
      submissionId = payload.submission_id
      branchId = payload.branch_id || payload.version_id
    } else if (item.kind === 'url') {
      const res = await authFetch('/api/user/submissions/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'url', video_url: item.url, ...common }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Could not save video submission')
      submissionId = payload.submission_id
      branchId = payload.branch_id || payload.version_id
      fileUrl = item.url
    } else if (item.kind === 'video-file') {
      const ext = item.file.name.split('.').pop()?.toLowerCase() || 'mp4'
      const videoPath = `customer-submissions/videos/${Date.now()}-${safeFilePart(item.file.name)}.${ext}`
      const { error: uploadError } = await supabase.storage.from('pitch-decks').upload(videoPath, item.file)
      if (uploadError) throw new Error(uploadError.message || 'Video upload failed')
      const res = await authFetch('/api/user/submissions/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'file', storage_path: videoPath, storage_bucket: 'pitch-decks', original_filename: item.file.name, mime_type: item.file.type || 'video/mp4', size_bytes: item.file.size, ...common }),
      })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Could not save video submission')
      submissionId = payload.submission_id
      branchId = payload.branch_id || payload.version_id
      fileUrl = videoPath
    }

    if (!submissionId || !branchId) throw new Error('The saved submission did not return a version ID')
    const persisted = {
      submissionId,
      versionId: branchId,
      fileUrl,
      savedAt: new Date().toISOString(),
      status: 'saved' as const,
    }
    if (!removedShelfItemIdsRef.current.has(item.id)) {
      rememberPersistedRecord({ submissionId, branchId })
      setSubmissionId((current) => current || submissionId)
      setBranchIds((current) => current.includes(branchId) ? current : [...current, branchId])
    }
    return persisted
  }

  useEffect(() => {
    if (phase !== 'form' || !userId || shelfItems.length === 0) return
    const pending = shelfItems.filter((item) => {
      const isReady = item.kind === 'drive' ? item.status === 'ready' : item.kind !== 'saved'
      return isReady && item.persisted?.status !== 'saved' && !persistingItemIds.current.has(item.id)
    })
    setShelfPersisting(pending.length > 0 || shelfItems.some((item) => item.persisted?.status === 'saving'))
    for (const item of pending) {
      persistingItemIds.current.add(item.id)
      updateShelfPersistence(item.id, { submissionId: '', versionId: '', fileUrl: '', savedAt: new Date().toISOString(), status: 'saving' })
      void persistShelfItem(item)
        .then((persisted) => {
          if (persisted) updateShelfPersistence(item.id, persisted)
        })
        .catch((error) => updateShelfPersistence(item.id, {
          submissionId: '', versionId: '', fileUrl: '', savedAt: new Date().toISOString(), status: 'error',
          error: error instanceof Error ? error.message : 'Could not save this item',
        }))
        .finally(() => {
          persistingItemIds.current.delete(item.id)
          setShelfPersisting(persistingItemIds.current.size > 0)
        })
    }
  }, [phase, shelfItems, userId, selectedTeamId, evaluationType, lockedMode])

  useEffect(() => {
    if (authLoading || !userId || phase !== 'form' || restoredShelf) return
    setRestoredShelf(true)
    try {
      const key = `trieval:new-submission:${userId}`
      const records = JSON.parse(window.localStorage.getItem(key) || '[]') as Array<{ submissionId: string; branchId: string }>
      if (records.length === 0) return
      void Promise.all(records.slice(-10).map(async (record) => {
        const response = await authFetch(`/api/user/submissions/${record.submissionId}`)
        if (!response.ok) return { record, item: null }
        const payload = await response.json() as { branches?: Array<{ branch_id?: string; file_url?: string; content_type?: 'pdf' | 'image' | 'video'; branch_name?: string }> }
        const branch = (payload.branches || []).find((candidate) => candidate.branch_id === record.branchId)
        if (!branch?.file_url || !branch.branch_id) return { record, item: null }
        return { record, item: {
          kind: 'saved' as const,
          id: branch.branch_id,
          name: branch.branch_name || 'Saved submission',
          fileUrl: branch.file_url,
          contentType: branch.content_type || 'pdf',
          submissionId: record.submissionId,
          versionId: branch.branch_id,
          persisted: {
            submissionId: record.submissionId,
            versionId: branch.branch_id,
            fileUrl: branch.file_url,
            savedAt: new Date().toISOString(),
            status: 'saved' as const,
          },
        } }
      })).then((groups) => {
        const validGroups = groups.filter((group) => group.item)
        const restored = validGroups.flatMap((group) => group.item ? [group.item] : [])
        const validKeys = new Set(validGroups.map((group) => `${group.record.submissionId}:${group.record.branchId}`))
        const checkedKeys = new Set(records.slice(-10).map((record) => `${record.submissionId}:${record.branchId}`))
        const validRecords = records.filter((record) => {
          const key = `${record.submissionId}:${record.branchId}`
          return !checkedKeys.has(key) || validKeys.has(key)
        })
        try {
          if (validRecords.length > 0) window.localStorage.setItem(key, JSON.stringify(validRecords.slice(-20)))
          else window.localStorage.removeItem(key)
        } catch {
          // Ignore malformed or unavailable browser storage.
        }
        if (restored.length === 0) return
        persistedByItemRef.current = Object.fromEntries(restored.map((item) => [item.id, item.persisted]))
        setShelfItems(restored)
        setSubmissionId(restored[0].submissionId)
        setBranchIds(restored.map((item) => item.versionId))
        toast.info('Restored your saved submission from this browser.')
      })
    } catch {
      // Ignore malformed local resume state.
    }
  }, [authLoading, phase, restoredShelf, userId])

  useEffect(() => {
    if (hasImageOnlyMaterial && (documentRepresentation === 'text_linear' || documentRepresentation === 'hybrid_text_plus_images')) {
      setDocumentRepresentation('page_images')
    }
  }, [documentRepresentation, hasImageOnlyMaterial])

  useEffect(() => {
    if (lockedMode) {
      setEvaluationType(lockedMode)
    }
    setSelectedJudgeIds([])
  }, [lockedMode, selectedTeamId])

  useEffect(() => {
    if (selectedTeamId !== 'independent') return

    if (selectedProfileJudgeIds.length > 0) {
      setJudgeSelection('manual')
      setSelectedJudgeIds(selectedProfileJudgeIds)
      return
    }

    setJudgeSelection('random')
    setSelectedJudgeIds([])
  }, [selectedProfileJudgeIds, selectedTeamId])

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (shelfItems.length === 0) { toast.error('Add at least one file or link'); return }

    setSubmitting(true)
    let firstSubmissionId: string | null = null
    const collectedBranchIds: string[] = []
    const requestedMode = lockedMode || evaluationType

    try {
      const submissionGroupId = await ensureSubmissionGroup()
      for (const item of shelfItems) {
        const persisted = persistedByItemRef.current[item.id]
        if (persisted?.status === 'saved' && persisted.versionId) {
          if (!firstSubmissionId) firstSubmissionId = persisted.submissionId
          collectedBranchIds.push(persisted.versionId)
          continue
        }
        const cohortId = selectedTeamId === 'independent' ? null : selectedTeamId
        const common = {
          team_name: getShelfItemName(item),
          branch_name: 'Initial version',
          cohort_id: cohortId,
          requested_evaluation_mode: requestedMode,
          request_notes: null,
          submission_group_id: submissionGroupId,
        }

        if (item.kind === 'pdf-file' || item.kind === 'image-file') {
          const contentType = resolveFileContentType(item.file)
          if (contentType !== 'pdf' && contentType !== 'image') {
            throw new Error('Unsupported file type')
          }
          const ext = item.file.name.split('.').pop() || 'pdf'
          const base = item.file.name.replace(`.${ext}`, '')
          const fileName = `customer-submissions/${contentType}s/${Date.now()}-${safeFilePart(base)}.${ext}`
          const { error: uploadError } = await supabase.storage.from('pitch-decks').upload(fileName, item.file)
          if (uploadError) throw new Error(uploadError.message || 'Upload failed')
          const { data: urlData } = supabase.storage.from('pitch-decks').getPublicUrl(fileName)
          const res = await authFetch('/api/user/submissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...common, file_url: urlData.publicUrl, content_type: contentType }),
          })
          if (!res.ok) { const p = await res.json().catch(() => ({})); throw new Error(p.error || 'Could not create submission') }
          const p = await res.json()
          if (!firstSubmissionId) firstSubmissionId = p.submission_id
          const deckId = p.branch_id || p.version_id
          if (deckId) collectedBranchIds.push(deckId)

        } else if (item.kind === 'drive') {
          if (
            item.status !== 'ready' ||
            !item.fileUrl ||
            (item.contentType !== 'pdf' && item.contentType !== 'image')
          ) {
            throw new Error(item.error || 'Wait for the Google Drive file to finish importing.')
          }
          const res = await authFetch('/api/user/submissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...common,
              file_url: item.fileUrl,
              content_type: item.contentType,
            }),
          })
          if (!res.ok) { const p = await res.json().catch(() => ({})); throw new Error(p.error || 'Could not create submission') }
          const p = await res.json()
          if (!firstSubmissionId) firstSubmissionId = p.submission_id
          const deckId = p.branch_id || p.version_id
          if (deckId) collectedBranchIds.push(deckId)

        } else if (item.kind === 'video-file') {
          const ext = item.file.name.split('.').pop()?.toLowerCase() || 'mp4'
          const videoPath = `customer-submissions/videos/${Date.now()}-${safeFilePart(item.file.name)}.${ext}`
          toast.info('Uploading video...')
          const { error: ve } = await supabase.storage.from('pitch-decks').upload(videoPath, item.file)
          if (ve) throw new Error(ve.message || 'Video upload failed')
          let audioStoragePath: string | null = null
          if (item.audioBlob) {
            const audioPath = `customer-submissions/audio/${Date.now()}-${safeFilePart(item.file.name)}.mp3`
            toast.info('Uploading audio...')
            const { error: ae } = await supabase.storage.from('pitch-decks').upload(audioPath, item.audioBlob, { contentType: 'audio/mpeg' })
            if (!ae) audioStoragePath = audioPath
          }
          const res = await authFetch('/api/user/submissions/video', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              source: 'file',
              storage_path: videoPath,
              storage_bucket: 'pitch-decks',
              audio_storage_path: audioStoragePath,
              audio_storage_bucket: audioStoragePath ? 'pitch-decks' : null,
              original_filename: item.file.name,
              mime_type: item.file.type || 'video/mp4',
              size_bytes: item.file.size,
              ...common,
            }),
          })
          if (!res.ok) { const p = await res.json().catch(() => ({})); throw new Error(p.error || 'Could not create submission') }
          const p = await res.json()
          if (!firstSubmissionId) firstSubmissionId = p.submission_id
          const deckId = p.branch_id || p.version_id
          if (deckId) { collectedBranchIds.push(deckId); authFetch(`/api/decks/${deckId}/analyze-video`, { method: 'POST' }).catch(() => {}) }

        } else if (item.kind === 'url') {
          const res = await authFetch('/api/user/submissions/video', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ source: 'url', video_url: item.url, ...common }),
          })
          if (!res.ok) { const p = await res.json().catch(() => ({})); throw new Error(p.error || 'Could not create submission') }
          const p = await res.json()
          if (!firstSubmissionId) firstSubmissionId = p.submission_id
          const deckId = p.branch_id || p.version_id
          if (deckId) { collectedBranchIds.push(deckId); authFetch(`/api/decks/${deckId}/analyze-video`, { method: 'POST' }).catch(() => {}) }

        } else if (item.kind === 'example') {
          // Resolve relative example paths to absolute so the server-side deck reader can fetch them
          const exampleUrl = item.fileUrl.startsWith('http')
            ? item.fileUrl
            : `${window.location.origin}${item.fileUrl}`
          if (item.contentType === 'pdf' || item.contentType === 'image') {
            const res = await authFetch('/api/user/submissions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...common, file_url: exampleUrl, content_type: item.contentType }),
            })
            if (!res.ok) { const p = await res.json().catch(() => ({})); throw new Error(p.error || 'Could not create submission') }
            const p = await res.json()
            if (!firstSubmissionId) firstSubmissionId = p.submission_id
            const deckId = p.branch_id || p.version_id
            if (deckId) collectedBranchIds.push(deckId)
          } else {
            const res = await authFetch('/api/user/submissions/video', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ source: 'url', video_url: exampleUrl, ...common }),
            })
            if (!res.ok) { const p = await res.json().catch(() => ({})); throw new Error(p.error || 'Could not create submission') }
            const p = await res.json()
            if (!firstSubmissionId) firstSubmissionId = p.submission_id
            const deckId = p.branch_id || p.version_id
            if (deckId) { collectedBranchIds.push(deckId); authFetch(`/api/decks/${deckId}/analyze-video`, { method: 'POST' }).catch(() => {}) }
          }
        }
      }

      // Browser-restored items may have been created before batch grouping was
      // introduced. Attach them to this submit action without duplicating rows.
      if (collectedBranchIds.length > 0) {
        const attachResponse = await authFetch(`/api/user/submission-groups/${submissionGroupId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ deck_ids: collectedBranchIds }),
        })
        if (!attachResponse.ok) {
          const payload = await attachResponse.json().catch(() => ({}))
          throw new Error(payload.error || 'Could not attach submissions to the batch')
        }
      }

      setSubmissionId(firstSubmissionId)
      setBranchIds(collectedBranchIds)
      if (requestedMode === 'human' && collectedBranchIds.length > 0) {
        const assignmentIds: string[] = []
        for (const deckId of collectedBranchIds) {
          const res = await authFetch('/api/human-assignments/self', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deck_id: deckId, panel_name: 'Self review' }),
          })
          const payload = await res.json().catch(() => ({}))
          if (!res.ok || !payload.assignment_id) {
            throw new Error(payload.error || 'Could not start human review')
          }
          assignmentIds.push(payload.assignment_id)
        }
        if (assignmentIds.length > 1) {
          toast.success(`Created ${assignmentIds.length} human reviews. Opening the first one.`)
        }
        router.push(`/user/reviews/${assignmentIds[0]}?return_to=${encodeURIComponent('/user')}`)
        return
      }
      setPhase('setup')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create submission')
    } finally {
      setSubmitting(false)
    }
  }

  const toggleJudge = (id: string) => {
    if (selectedJudgeIds.includes(id)) {
      setSelectedJudgeIds(selectedJudgeIds.filter((j) => j !== id))
    } else {
      setSelectedJudgeIds([...selectedJudgeIds, id])
    }
  }

  const evaluationRequestBody = () => {
    const effectiveJudgeSelection = setupExperience === 'advanced' ? judgeSelection : 'random'
    const noJudges = effectiveJudgeSelection === 'none'

    return {
      // "No judges" is an advanced-only mode. The API represents it as an
      // explicit manual selection with zero reviewers.
      reviewer_selection: noJudges ? 'manual' : effectiveJudgeSelection,
      mode: 'standard',
      evaluation_depth: evaluationDepth,
      judge_ids: effectiveJudgeSelection === 'manual' ? selectedJudgeIds : [],
      avoid_previous_judges: false,
      user_notes: evaluationNotes.trim() || null,
      evaluation_profile_id: selectedTeamId === 'independent' ? selectedProfile.profile_id : null,
      standard_run: {
        protocol_kind: 'standard',
        profile_version_id: selectedProfile.profile_id,
        execution_engine: executionEngine,
        selected_dimension_ids: selectedDimensionIds,
        selected_judge_ids: effectiveJudgeSelection === 'manual' ? selectedJudgeIds : [],
        reviewer_count: setupExperience === 'quick'
          ? 1
          : noJudges
            ? 0
            : effectiveJudgeSelection === 'manual'
              ? selectedJudgeIds.length
              : 3,
        repetitions,
        evaluation_mode: evaluationMode,
        requested_output_fields: requestedOutputFields,
        custom_output_instruction: customOutputInstruction.trim() || null,
        concurrency,
        document_representation: documentRepresentation,
      },
    }
  }

  const handleStartEvaluation = async () => {
    if (branchIds.length === 0) { toast.error('No version found'); return }
    if (judgeSelection === 'manual' && selectedJudgeIds.length === 0) {
      toast.error('Choose at least one judge')
      return
    }

    setStarting(true)
    try {
      const body = evaluationRequestBody()

      // Fire all deck evaluations in parallel
      const results = await Promise.allSettled(
        branchIds.map((id) =>
          authFetch(`/api/user/versions/${id}/evaluate`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }).then((res) => res.json().then((p: Record<string, unknown>) => ({ ok: res.ok, ...p })))
        )
      )

      type EvalResult = { ok: boolean; job_id: string; status: EvaluationJobPayload['status']; error?: string }
      const successes = results
        .filter((r): r is PromiseFulfilledResult<EvalResult> => r.status === 'fulfilled' && (r.value as EvalResult).ok)
        .map((r) => r.value)

      if (successes.length === 0) {
        const first = results[0]
        const msg = first.status === 'fulfilled'
          ? ((first.value as EvalResult).error || 'Could not start evaluation')
          : 'Could not start evaluation'
        throw new Error(msg)
      }

      if (successes.length < branchIds.length) {
        toast.warning(`${successes.length} of ${branchIds.length} evaluations started — some failed`)
      }

      const first = successes[0]
      setActiveJobId(first.job_id)
      setActiveJob({ job_id: first.job_id, status: first.status || 'queued', current_step: 'preparing' })
      setJobEvents([{
        event_id: `local-${first.job_id}`,
        step: 'preparing',
        status: 'running',
        message: branchIds.length > 1
          ? `Starting ${successes.length} evaluation${successes.length > 1 ? 's' : ''} in parallel`
          : 'Preparing your evaluation',
        created_at: new Date().toISOString(),
      }])
      setPhase('progress')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not start evaluation')
    } finally {
      setStarting(false)
    }
  }

  const handleRetry = async () => {
    if (!activeJobId) return
    setRetryingJob(true)
    try {
      const res = await authFetch(`/api/user/evaluation-jobs/${activeJobId}/retry`, { method: 'POST' })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Could not retry')
      setActiveJob({ job_id: activeJobId, status: 'queued', current_step: 'preparing' })
      setJobEvents([{
        event_id: `retry-${activeJobId}`,
        step: 'preparing',
        status: 'running',
        message: 'Preparing your evaluation',
        created_at: new Date().toISOString(),
      }])
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not retry')
    } finally {
      setRetryingJob(false)
    }
  }

  const goToSubmission = () => {
    if (branchIds.length > 1) {
      router.push('/user/submissions')
      return
    }
    if (submissionId) {
      router.push(`/user/submissions/${submissionId}`)
    } else {
      router.push('/user/submissions')
    }
  }

  const renderManualJudgePicker = (availableJudges: JudgeOption[], description: string, emptyMessage: string) => (
    <SubmissionFormSection
      title="Select judges"
      description={description}
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-bold text-[#454745]">
          {selectedJudgeIds.length} selected
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {availableJudges.length === 0 ? (
          <div className="col-span-2 rounded-[22px] bg-[#fbfcf8] p-5 text-sm font-semibold text-[#454745]">
            {emptyMessage}
          </div>
        ) : availableJudges.map((judge) => {
          const selected = selectedJudgeIds.includes(judge.reviewer_id)
          const disabled = false
          const expertiseTags = judge.expertise
            ? judge.expertise.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 3)
            : []
          return (
            <button
              key={judge.reviewer_id}
              type="button"
              onClick={() => toggleJudge(judge.reviewer_id)}
              disabled={disabled}
              className={`rounded-[22px] border p-4 text-left transition ${selected
                ? 'border-[#163300] bg-[#9fe870] text-[#163300]'
                : disabled
                  ? 'cursor-not-allowed border-[rgba(14,15,12,0.08)] bg-[#fbfcf8] opacity-40'
                  : 'border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate text-base font-black">{formatJudgeDisplayName(judge)}</div>
                  <div className={`mt-0.5 truncate text-sm font-bold ${selected ? 'text-[#163300]/70' : 'text-[#454745]'}`}>
                    {formatJudgeSubtitle(judge)}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {judge.source === 'custom' ? (
                    <span className={`rounded-full px-2 py-1 text-[10px] font-black uppercase ${selected ? 'bg-[#163300]/15 text-[#163300]' : 'bg-[#e2f6d5] text-[#163300]'}`}>
                      Custom
                    </span>
                  ) : null}
                  {selected && (
                    <div className="grid size-6 place-items-center rounded-full bg-[#163300]">
                      <CheckCircle2 className="size-4 text-[#9fe870]" />
                    </div>
                  )}
                </div>
              </div>
              {judge.personality && (
                <div className={`mt-2 text-xs font-semibold ${selected ? 'text-[#163300]/70' : 'text-[#454745]'}`}>
                  {judge.personality}
                  {judge.years_in_vc ? ` · ${judge.years_in_vc}yr VC` : ''}
                </div>
              )}
              {judge.investment_strategy && (
                <div className={`mt-1 text-xs font-semibold italic ${selected ? 'text-[#163300]/60' : 'text-[#454745]/70'}`}>
                  {judge.investment_strategy}
                </div>
              )}
              {expertiseTags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {expertiseTags.map((tag) => (
                    <span
                      key={tag}
                      className={`rounded-full px-2.5 py-1 text-xs font-black ${selected
                        ? 'bg-[#163300]/15 text-[#163300]'
                        : 'bg-white text-[#454745]'
                        }`}
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </button>
          )
        })}
      </div>
    </SubmissionFormSection>
  )

  if (authLoading) return <PageLoader label="Opening form" />
  if (!user) return null
  if (teamContextsLoading) {
    return (
      <PageLoadingSkeleton label="Preparing submission form" maxWidthClassName="max-w-[1720px]" statCount={0} actionCount={0}>
        <SkeletonPanel rows={4} />
      </PageLoadingSkeleton>
    )
  }

  // ─── PHASE: FORM ────────────────────────────────────────────────────────────
  if (phase === 'form') {
    return (
      <SubmissionWizardPage
        sidebar={
          <SubmissionWizardSidebar
            eyebrow="New submission"
            title="Add material to evaluate."
            description="Upload documents, images, or videos; paste a supported link; or try an example. Each item becomes its own submission."
            currentStep={1}
            stepCount={3}
            compactOnMobile
            steps={[
              { label: 'Add material', detail: 'Upload files, import a shared Google Drive file, paste a link, or choose an example.' },
              { label: 'Choose profile and settings', detail: 'Independent submissions choose a profile after upload; team submissions use the team profile.' },
              { label: 'Get your evaluation report', detail: 'Review scores, pass rate, and judge feedback in one place.' },
            ]}
          />
        }
      >
        <SubmissionWizardSurface
          eyebrow="Submission material"
          title="Create the submission"
        >
          <form className="space-y-4 sm:space-y-6" onSubmit={handleSubmit}>
            {teamContextsError ? (
              <div className="flex items-start gap-3 rounded-[18px] border border-[#e4c86a] bg-[#fff8d9] p-4 text-sm font-semibold text-[#4d3d00]" role="alert">
                <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                <p>{teamContextsError}</p>
              </div>
            ) : null}
            <SubmissionFormSection title="Team (optional)">
              <select
                value={selectedTeamId}
                onChange={(event) => setSelectedTeamId(event.target.value)}
                className="h-11 w-full rounded-2xl border border-[rgba(14,15,12,0.14)] bg-white px-4 text-sm font-black text-[#0e0f0c] sm:h-14 sm:px-5 sm:text-base"
                aria-label="Select team"
              >
                <option value="independent">No team — submit independently</option>
                {teamContexts.map((team) => (
                  <option key={team.team_id} value={team.team_id}>
                    {team.name}
                  </option>
                ))}
              </select>
              {selectedTeam ? (
                <p className="hidden text-sm font-semibold text-[#454745] sm:block">
                  {selectedTeam.evaluation_mode_policy === 'locked' && selectedTeam.locked_evaluation_mode
                    ? `Locked to ${formatEvaluationMode(selectedTeam.locked_evaluation_mode)} evaluation.`
                    : 'You can choose AI, human, or hybrid evaluation.'}
                </p>
              ) : null}
            </SubmissionFormSection>

            <SubmissionFormSection
              title="Evaluation type"
              description={lockedMode ? `Locked to ${formatEvaluationMode(lockedMode)} by your team.` : undefined}
            >
              <SubmissionOptionCards
                value={evaluationType}
                onChange={(mode) => {
                  if (!lockedMode) setEvaluationType(mode)
                }}
                compactMobile
                options={(lockedMode ? [lockedMode] : ['ai', 'human', 'hybrid'] as const).map((item) => ({
                  value: item,
                  label: formatEvaluationMode(item),
                  description:
                    item === 'ai'
                      ? 'Automated panel evaluation.'
                      : item === 'human'
                        ? 'Queue this submission for human review.'
                        : 'Blend automated scoring with human review.',
                }))}
              />
            </SubmissionFormSection>

            <div className="space-y-2 sm:space-y-3">
              <div className="flex items-center gap-2">
                <div className="text-sm font-black sm:text-base">Material</div>
                {shelfItems.length > 0 ? (
                  <span className="text-xs font-semibold text-[#454745]">
                    · {shelfItems.length} added
                  </span>
                ) : null}
              </div>
              <PitchInputShelf
                items={shelfItems}
                onChange={handleShelfItemsChange}
                onRemove={handleShelfItemRemove}
                onExtractingChange={setShelfPreparing}
                enableGoogleDrive
              />
            </div>

            <div className="sticky bottom-0 z-10 -mx-4 -mb-4 mt-1 flex flex-nowrap items-center gap-2 border-t border-[rgba(14,15,12,0.10)] bg-white/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:-mb-6 sm:mt-2 sm:flex-wrap sm:gap-3 sm:px-6 sm:py-4 md:-mx-7 md:-mb-7 md:px-7 md:py-5 xl:-mx-8 xl:-mb-8 xl:px-8">
              <Button
                type="submit"
                disabled={submitting || shelfPreparing || shelfPersisting || shelfNotReady}
                className="h-11 min-w-0 flex-1 px-4 text-sm sm:h-12 sm:flex-none sm:px-8 sm:text-base"
              >
                {submitting ? 'Saving...' : shelfPreparing || shelfPersisting ? 'Saving material...' : shelfNotReady ? 'Resolve item issue' : (
                  <>
                    <span className="sm:hidden">Continue</span>
                    <span className="hidden sm:inline">Continue to evaluation setup</span>
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push('/user/submissions')}
                className="h-11 px-4 text-sm sm:h-12 sm:px-8 sm:text-base"
              >
                Cancel
              </Button>
            </div>
          </form>
        </SubmissionWizardSurface>
      </SubmissionWizardPage>
    )
  }

  // ─── PHASE: SETUP (human review — no AI runs) ──────────────────────────────
  if (phase === 'setup' && evaluationType === 'human') {
    return (
      <SubmissionWizardPage
        sidebar={
          <SubmissionWizardSidebar
            eyebrow="Human review"
            title="Your submission is in the queue."
            description="Human reviewers will be assigned to evaluate the submitted material. You will be notified when their assessment is ready."
            currentStep={3}
            stepCount={3}
            tone="green"
            steps={[
              { label: 'Submitted', detail: 'Your material has been received and queued for review.' },
              { label: 'Assignment', detail: 'A reviewer panel will be assigned by the program team.' },
              { label: 'Review', detail: 'Human reviewers evaluate the material using the active rubric.' },
              { label: 'Report ready', detail: 'You will see scores and feedback on your submission page.' },
            ]}
          />
        }
      >
        <SubmissionWizardSurface
          eyebrow="Submitted"
          title="Submission received"
          description="Your material has been submitted for human review. There is nothing else you need to do right now."
        >
          <div className="flex min-h-[340px] flex-col items-center justify-center p-4 text-center sm:min-h-[460px]">
              <div className="grid size-20 place-items-center rounded-full bg-[#e2f6d5]">
                <CheckCircle2 className="size-10 text-[#163300]" />
              </div>
              <Button type="button" onClick={goToSubmission} className="mt-8 h-12 px-8 text-base">
                Go to submission
              </Button>
          </div>
        </SubmissionWizardSurface>
      </SubmissionWizardPage>
    )
  }

  // ─── PHASE: SETUP ───────────────────────────────────────────────────────────
  if (phase === 'setup') {
    return (
      <SubmissionWizardPage
        sidebar={
          <SubmissionWizardSidebar
            eyebrow="Evaluation setup"
            title="Choose profile and evaluation settings."
            description="Independent submissions choose the reusable review setup here; team submissions use the team profile."
            currentStep={2}
            stepCount={3}
            steps={[
              { label: 'Read material', detail: 'The system extracts text, visuals, evidence, and missing information.' },
              {
                label: evaluationDepth === 'detailed' ? 'Detailed review' : 'Fast review',
                detail: evaluationDepth === 'detailed'
                  ? 'Judges return fuller reasoning and more specific recommendations.'
                  : 'Judges return the required scores and concise report text quickly.',
              },
              { label: 'Judge panel', detail: 'Three judges score the same evidence using your active rubric.' },
              { label: 'Report ready', detail: 'You get panel average, pass rate, criteria scores, and judge notes.' },
            ]}
          />
        }
      >
        <SubmissionWizardSurface
          eyebrow="Judge panel"
          title="Set up evaluation"
          description={`Evaluating ${shelfItems.length} submission${shelfItems.length !== 1 ? 's' : ''}`}
        >
              <div className="space-y-8">
                <SubmissionFormSection
                  title="How much do you want to configure?"
                  description="Quick evaluation is the recommended path. Advanced setup is available when you need to reproduce a specific desktop experiment."
                >
                  <SubmissionOptionCards
                    value={setupExperience}
                    onChange={(value) => setSetupExperience(value as SetupExperience)}
                    columnsClassName="md:grid-cols-2"
                    options={[
                      {
                        value: 'quick',
                        label: 'Quick evaluation',
                        description: 'Use the standard profile and sensible defaults. Best for most submissions.',
                      },
                      {
                        value: 'advanced',
                        label: 'Advanced setup',
                        description: 'Choose profiles, dimensions, representations, judges, and run shape.',
                      },
                    ]}
                  />
                </SubmissionFormSection>

                {setupExperience === 'quick' ? (
                  <SubmissionFormSection
                    title="Ready to review"
                    description="Trieval will use the standard rubric, all available dimensions, one canonical Codex evaluator, and controlled text + page images. Nothing else needs to be configured."
                  >
                    <div className="grid gap-3 sm:grid-cols-2">
                      {[
                        ['Rubric', selectedProfile.name],
                        ['Review style', 'Fast, concise evaluation'],
                        ['Input', 'Text + page images'],
                        ['Runs', '1 evaluation · one evaluator'],
                      ].map(([label, value]) => (
                        <div key={label} className="rounded-[18px] bg-[#f2fde8] p-4">
                          <div className="text-xs font-black uppercase tracking-wide text-[#6b6f69]">{label}</div>
                          <div className="mt-1 text-sm font-black text-[#163300]">{value}</div>
                        </div>
                      ))}
                    </div>
                    <EvaluationRubricPreview profile={selectedStandardProfile} />
                  </SubmissionFormSection>
                ) : null}

                <SubmissionFormSection
                  title="What should the evaluator return?"
                  description="Scores are always included. Select any additional feedback you want in the report; selecting more fields uses more tokens."
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    {REQUESTED_OUTPUT_OPTIONS.map((option) => {
                      const selected = requestedOutputFields.includes(option.value)
                      const locked = option.value === 'score'
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => {
                            if (locked) return
                            setRequestedOutputFields((current) => selected
                              ? current.filter((item) => item !== option.value)
                              : [...current, option.value])
                          }}
                          aria-pressed={selected}
                          className={`rounded-[20px] border p-4 text-left transition ${selected
                            ? 'border-[#79ad68] bg-[#e2f6d5] text-[#163300]'
                            : 'border-[rgba(14,15,12,0.12)] bg-white text-[#454745] hover:border-[#9bc58b]'} ${locked ? 'cursor-default' : ''}`}
                        >
                          <div className="flex items-start gap-3">
                            <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border ${selected
                              ? 'border-[#163300] bg-[#163300] text-white'
                              : 'border-[#9ba29a] bg-white'}`}>
                              {selected ? <Check className="size-3.5" strokeWidth={3} /> : null}
                            </span>
                            <span>
                              <span className="block text-sm font-black">{option.label}{locked ? ' · required' : ''}</span>
                              <span className="mt-1 block text-xs font-semibold leading-5 text-[#6b6f69]">{option.description}</span>
                            </span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                  <div className="mt-3 rounded-[16px] bg-[#f2fde8] px-4 py-3 text-xs font-bold text-[#454745]">
                    Selected: {REQUESTED_OUTPUT_OPTIONS.filter((option) => requestedOutputFields.includes(option.value)).map((option) => option.label).join(', ')}
                  </div>
                  <Textarea
                    value={customOutputInstruction}
                    onChange={(event) => setCustomOutputInstruction(event.target.value)}
                    placeholder="Optional instruction for the selected feedback fields."
                    rows={3}
                    className="mt-3 rounded-[18px] px-4 py-3 text-sm font-semibold"
                  />
                </SubmissionFormSection>

                <div className={setupExperience === 'advanced' ? 'space-y-8' : 'hidden'}>
                {selectedTeamId === 'independent' ? (
                  <>
                    <SubmissionFormSection
                      title="Evaluation profile"
                      description="Choose the reusable review setup for this submission."
                    >
                      <div className="grid gap-3 rounded-[22px] bg-[#fbfcf8] p-5">
                        <select
                          value={selectedProfileId}
                          onChange={(event) => setSelectedProfileId(event.target.value)}
                          className="h-14 w-full rounded-2xl border border-[rgba(14,15,12,0.14)] bg-white px-5 text-base font-black text-[#0e0f0c]"
                          aria-label="Select evaluation profile"
                        >
                          {profiles.map((profile) => (
                            <option key={profile.profile_id} value={profile.profile_id}>
                              {profile.name}
                            </option>
                          ))}
                        </select>
                        <div className="rounded-[18px] bg-white p-4">
                          <div className="text-xl font-black">{selectedProfile.name}</div>
                          <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
                            {selectedProfile.description || selectedProfile.purpose || 'This profile controls the rubric, evaluator instructions, and judge group.'}
                          </p>
                          <p className="mt-2 text-xs font-black uppercase tracking-wide text-[#6b6f69]">
                            {selectedProfileJudgeIds.length > 0
                              ? `Profile pool: ${selectedProfileJudgeIds.length} judge${selectedProfileJudgeIds.length === 1 ? '' : 's'} available for this submission.`
                              : 'No fixed profile pool; use the available evaluator pool.'}
                          </p>
                        </div>
                        <EvaluationRubricPreview profile={selectedStandardProfile} />
                        <Button asChild variant="outline" className="w-fit rounded-full font-black">
                          <Link href="/user/evaluation-profiles">Manage profiles</Link>
                        </Button>
                      </div>
                    </SubmissionFormSection>

                    <SubmissionFormSection
                      title="Dimensions"
                      description="Select the scored dimensions exactly as in the desktop standard experiment."
                    >
                      <div className="grid gap-3 sm:grid-cols-2">
                        {(selectedStandardProfile?.dimensions || []).map((dimension) => {
                          const selected = selectedDimensionIds.includes(dimension.dimension_id)
                          return (
                            <button
                              key={dimension.dimension_id}
                              type="button"
                              onClick={() => setSelectedDimensionIds((current) => selected
                                ? current.filter((id) => id !== dimension.dimension_id)
                                : [...current, dimension.dimension_id])}
                              className={`rounded-[18px] border p-4 text-left transition ${selected
                                ? 'border-[#163300] bg-[#e2f6d5]'
                                : 'border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] hover:border-[#9fe870]'}`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <span className="font-black">{dimension.name}</span>
                                <span className="text-xs font-black text-[#454745]">{dimension.weight}%</span>
                              </div>
                              <p className="mt-2 text-xs font-semibold leading-5 text-[#454745]">{dimension.description}</p>
                            </button>
                          )
                        })}
                      </div>
                      {selectedStandardProfile?.dimensions.length ? (
                        <p className="mt-3 text-xs font-black uppercase tracking-wide text-[#6b6f69]">
                          {selectedDimensionIds.length} of {selectedStandardProfile.dimensions.length} dimensions selected
                        </p>
                      ) : null}
                    </SubmissionFormSection>

                    <SubmissionFormSection
                      title="Experiment defaults"
                      description="These settings are saved with the run so the hosted evaluation has the same reproducible configuration as desktop."
                    >
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        <label className="grid gap-1.5">
                          <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Execution engine</span>
                          <select value={executionEngine} onChange={(event) => setExecutionEngine(event.target.value as ExecutionEngine)} className="h-11 rounded-xl border border-[rgba(14,15,12,0.14)] bg-white px-3 text-sm font-black">
                            {(executionProviders.length > 0
                              ? executionProviders
                              : EXECUTION_ENGINE_OPTIONS.filter((option) => option.value === 'Codex').map((option) => ({ ...option, configured: true }))
                            ).map((provider) => (
                              <option key={provider.value} value={provider.value} disabled={!provider.configured}>
                                {provider.label}{provider.configured ? '' : ' · not configured'}
                              </option>
                            ))}
                          </select>
                        </label>
                        <label className="grid gap-1.5">
                          <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Represent documents as</span>
                          <select value={documentRepresentation} onChange={(event) => setDocumentRepresentation(event.target.value as DocumentRepresentation)} className="h-11 rounded-xl border border-[rgba(14,15,12,0.14)] bg-white px-3 text-sm font-black">
                            <option value="hybrid_text_plus_images" disabled={hasImageOnlyMaterial}>Text + page images</option>
                            <option value="text_linear" disabled={hasImageOnlyMaterial}>Linear text</option>
                            <option value="page_images">Page images</option>
                            <option value="ocr_text_plus_images">OCR text + page images</option>
                          </select>
                          <span className="text-xs font-semibold leading-5 text-[#6b6f69]">
                            {hasImageOnlyMaterial
                              ? 'Image-only uploads expose page images and OCR text + page images; native text modes are unavailable.'
                              : 'The selected text and ordered page images are prepared and hashed before the evaluation starts. OCR may take longer and fails the run if preparation fails.'}
                          </span>
                        </label>
                        <label className="grid gap-1.5">
                          <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Repetitions</span>
                          <input type="number" min={1} max={20} value={repetitions} onChange={(event) => setRepetitions(Math.min(20, Math.max(1, Number(event.target.value) || 1)))} className="h-11 rounded-xl border border-[rgba(14,15,12,0.14)] bg-white px-3 text-sm font-black" />
                        </label>
                        <label className="grid gap-1.5">
                          <span className="text-xs font-black uppercase tracking-wide text-[#454745]">Concurrency</span>
                          <input type="number" min={1} max={20} value={concurrency} onChange={(event) => setConcurrency(Math.min(20, Math.max(1, Number(event.target.value) || 1)))} className="h-11 rounded-xl border border-[rgba(14,15,12,0.14)] bg-white px-3 text-sm font-black" />
                        </label>
                      </div>
                    </SubmissionFormSection>

                    <SubmissionFormSection
                      title="Judge selection"
                      description={selectedProfileJudgeIds.length > 0
                        ? 'Choose whether to auto-select from the profile pool or pick the exact panel yourself.'
                        : 'Choose whether the system should balance the panel automatically or let you pick the reviewers.'}
                    >
                      <SubmissionOptionCards
                        value={judgeSelection}
                        onChange={setJudgeSelection}
                        columnsClassName="md:grid-cols-2"
                        options={[
                          {
                            value: 'random',
                            label: selectedProfileJudgeIds.length > 0 ? 'Auto-select panel from profile' : 'Auto-select panel',
                            description: selectedProfileJudgeIds.length > 0
                              ? 'Balanced selection from the judges saved in this profile.'
                              : 'Balanced selection with workload awareness.',
                          },
                          {
                            value: 'manual',
                            label: 'Choose judges',
                            description: selectedProfileJudgeIds.length > 0
                              ? 'Pick the judges from the profile pool.'
                              : 'Pick the judges from the available panel.',
                          },
                          {
                            value: 'none',
                            label: 'No judges',
                            description: 'Run the advanced evaluation without a reviewer panel.',
                          },
                        ]}
                      />
                    </SubmissionFormSection>

                    {judgeSelection === 'manual' ? renderManualJudgePicker(
                      independentJudgePool,
                      selectedProfileJudgeIds.length > 0
                        ? 'Pick the panel from the selected profile.'
                        : 'Pick the panel from the available reviewers.',
                      selectedProfileJudgeIds.length > 0
                        ? 'This profile does not have any available judges right now. Update the profile or choose another profile.'
                        : 'Judges are not available right now. Use auto-select or try again.'
                    ) : null}
                  </>
                ) : (
                  <>
                    <SubmissionFormSection
                      title="Judge selection"
                      description="Choose whether the system should balance the panel automatically or let you pick the reviewers."
                    >
                      <SubmissionOptionCards
                        value={judgeSelection}
                        onChange={setJudgeSelection}
                        columnsClassName="md:grid-cols-2"
                        options={[
                          {
                            value: 'random',
                            label: 'Auto-select panel',
                            description: 'Balanced selection with workload awareness.',
                          },
                          {
                            value: 'manual',
                            label: 'Choose judges',
                            description: 'Pick the panel from the available reviewers.',
                          },
                          {
                            value: 'none',
                            label: 'No judges',
                            description: 'Run the advanced evaluation without a reviewer panel.',
                          },
                        ]}
                      />
                    </SubmissionFormSection>

                    {judgeSelection === 'manual' ? renderManualJudgePicker(
                      judges,
                      'Pick the panel from the available reviewers.',
                      'Judges are not available right now. Use auto-select or try again.'
                    ) : null}
                  </>
                )}

                {/* Evaluation mode */}
                <SubmissionFormSection
                  title="Evaluation mode"
                  description="The mode is part of the standard run snapshot and controls the amount of reasoning requested from each judge."
                >
                  <SubmissionOptionCards
                    value={evaluationDepth}
                    onChange={(value) => {
                      const next = value as EvaluationDepth
                      setEvaluationDepth(next)
                      setEvaluationMode(next === 'detailed' ? 'detailed' : 'efficient')
                    }}
                    columnsClassName="md:grid-cols-2"
                    options={[
                      {
                        value: 'fast',
                        label: 'Fast',
                        description: 'Required scores, short judge reasoning, faster completion.',
                      },
                      {
                        value: 'detailed',
                        label: 'Detailed',
                        description: 'Same scores with fuller judge reasoning and recommendations.',
                      },
                    ]}
                  />
                </SubmissionFormSection>

                {/* Context notes */}
                <SubmissionFormSection
                  title="Context notes (optional)"
                  description="Add anything the judges should know about the submitted material."
                >
                  <Textarea
                    id="evaluationNotes"
                    value={evaluationNotes}
                    onChange={(e) => setEvaluationNotes(e.target.value)}
                    placeholder="Add context, instructions, or areas the judges should focus on."
                    rows={4}
                    className="rounded-[24px] px-5 py-4 text-base font-semibold"
                  />
                </SubmissionFormSection>
                </div>

                {/* Actions */}
                <div className="space-y-4 border-t border-[rgba(14,15,12,0.12)] pt-8">
                  {branchPreviewItems.length > 0 ? (
                    <>
                      <ControlledUsageEstimateGroup versionIds={branchPreviewItems.map((item) => item.versionId)} requestBody={evaluationRequestBody()} />
                      <ControlledInputPreviewGroup targets={branchPreviewItems} requestBody={evaluationRequestBody()} />
                    </>
                  ) : null}
                  <div className="flex flex-wrap gap-4">
                    <Button
                      type="button"
                      onClick={handleStartEvaluation}
                      disabled={starting || selectedDimensionIds.length === 0 || (judgeSelection === 'manual' && selectedJudgeIds.length === 0)}
                      className="h-14 px-8 text-base"
                    >
                      {starting ? 'Starting...' : 'Start evaluation'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={goToSubmission}
                      className="h-14 px-8 text-base"
                    >
                      Skip for now
                    </Button>
                  </div>
                </div>
              </div>
        </SubmissionWizardSurface>
      </SubmissionWizardPage>
    )
  }

  // ─── PHASE: PROGRESS ────────────────────────────────────────────────────────
  const done = activeJob?.status === 'completed' || activeJob?.status === 'partial'
  const failed = activeJob?.status === 'failed'

  return (
    <SubmissionWizardPage
      sidebar={
        <SubmissionWizardSidebar
          eyebrow={failed ? 'Needs attention' : done ? 'Complete' : 'Evaluating'}
          title={
            failed
              ? 'Evaluation could not complete.'
              : done
                ? 'Your report is ready.'
                : 'Judges are reviewing your submission.'
          }
          description={
            failed
              ? activeJob?.error_message || 'Something went wrong. You can retry below.'
              : done
                ? branchIds.length > 1
                  ? 'The first report is ready. Open Submissions to follow every evaluation.'
                  : 'The panel has finished scoring. View your full report on the submission page.'
                : 'This usually takes about a minute. You can wait here or come back later.'
          }
          currentStep={3}
          stepCount={3}
          tone={done ? 'green' : 'dark'}
          steps={jobEvents.length > 0
            ? jobEvents.slice(0, 4).map((event) => ({
                label: event.step.replace(/_/g, ' '),
                detail: event.message,
              }))
            : [
                { label: 'Preparing', detail: 'The system is preparing the evaluation run.' },
                { label: 'Evidence', detail: 'Submitted material is being organized for the panel.' },
                { label: 'Scoring', detail: 'Judges score the same evidence using the active rubric.' },
                { label: 'Report', detail: 'The report becomes available on your submission page.' },
              ]}
        />
      }
    >
      <SubmissionWizardSurface
        eyebrow={failed ? 'Failed' : done ? 'Complete' : 'Running'}
        title={done ? 'Report ready' : failed ? 'Evaluation stopped' : activeJob?.current_step?.replace(/_/g, ' ') || 'Preparing'}
        description={failed ? 'Retry the evaluation or return to the submission page.' : 'Track the live progress of the evaluation run.'}
        actions={
          <div className="flex flex-wrap gap-3">
            {failed ? (
              <>
                <Button type="button" onClick={handleRetry} disabled={retryingJob}>
                  <RotateCcw className="size-4" />
                  {retryingJob ? 'Retrying...' : 'Try again'}
                </Button>
                <Button type="button" variant="outline" onClick={goToSubmission}>
                  View submission
                </Button>
              </>
            ) : done ? (
              <Button type="button" onClick={goToSubmission} className="h-12 px-8">
                {branchIds.length > 1 ? 'View submissions' : 'View report'}
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={goToSubmission}>
                View submission
              </Button>
            )}
          </div>
        }
      >
        <div className="flex min-h-[400px] flex-col items-center justify-center p-4 sm:min-h-[540px] xl:min-h-[600px] xl:p-6">
            {/* Spinner or done state */}
            {failed ? (
              <div className="grid size-24 place-items-center rounded-full bg-red-50 sm:size-28">
                <span className="text-5xl">✕</span>
              </div>
            ) : done ? (
              <div className="grid size-24 place-items-center rounded-full bg-[#e2f6d5] sm:size-28">
                <CheckCircle2 className="size-12 text-[#163300] sm:size-14" />
              </div>
            ) : (
              <BranchLoaderIcon sizeClassName="size-24 sm:size-28" />
            )}

            {/* Current step */}
            <p className="mt-8 text-xs font-black uppercase tracking-widest text-[#454745]">
              {failed ? 'Failed' : done ? 'Complete' : 'Running'}
            </p>
            <p className="mt-2 text-center text-2xl font-black text-[#0e0f0c]">
              {done
                ? 'Report ready'
                : failed
                  ? 'Evaluation stopped'
                  : (activeJob?.current_step?.replace(/_/g, ' ') || 'Preparing')}
            </p>

            {/* Step log */}
            {jobEvents.length > 0 && (
              <div className="mt-10 w-full max-w-md space-y-2">
                {jobEvents.map((event) => (
                  <div key={event.event_id} className="flex items-center gap-3">
                    <span
                      className={`size-2.5 shrink-0 rounded-full ${event.status === 'failed'
                        ? 'bg-red-500'
                        : event.status === 'completed'
                          ? 'bg-[#9fe870]'
                          : 'animate-pulse bg-[#454745]'
                        }`}
                    />
                    <span className={`flex-1 text-sm font-semibold ${event.status === 'failed' ? 'text-red-600' : event.status === 'completed' ? 'text-[#163300]' : 'text-[#0e0f0c]'
                      }`}>
                      {event.message}
                    </span>
                    <span className={`shrink-0 text-xs font-black uppercase ${event.status === 'failed' ? 'text-red-400' : event.status === 'completed' ? 'text-[#9fe870]' : 'text-[#454745]'
                      }`}>
                      {event.status === 'completed' ? 'Done' : event.status === 'failed' ? 'Error' : 'Working'}
                    </span>
                  </div>
                ))}
              </div>
            )}
        </div>
      </SubmissionWizardSurface>
    </SubmissionWizardPage>
  )
}

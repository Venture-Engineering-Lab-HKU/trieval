'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { AlertTriangle, CheckCircle2, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { SubmissionJudgeCard } from '@/components/submissions/submission-judge-card'
import { SubmissionCreationProgress } from '@/components/submissions/submission-creation-progress'
import { useAuth } from '@/components/layout/auth-provider'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { createUploadAttempt } from '@/lib/workspace/uploads'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import { formatEvaluationMode } from '@/lib/workspace/branches'
import { resolveFileContentType } from '@/lib/workspace/materials'
import {
  SubmissionFormSection,
  SubmissionOptionCards,
  SubmissionWizardPage,
  SubmissionWizardSidebar,
  SubmissionWizardSurface,
} from '@/components/submissions/submission-wizard'
import { PitchInputShelf, getShelfItemName, type ShelfItem } from '@/components/submissions/pitch-input-shelf'
import { DEFAULT_PITCH_DECK_JUDGE_IDS } from '@/lib/profiles/default-pitch-judges'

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
}

type Phase = 'form' | 'setup' | 'progress'
const SYSTEM_PROFILE_ID = 'venture-pitch-review'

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
}

const DEFAULT_PROFILE_OPTION: EvaluationProfileOption = {
  profile_id: SYSTEM_PROFILE_ID,
  name: 'Venture Pitch Review',
  description: 'Default review setup for startup pitch decks.',
  purpose: 'Evaluate investor readiness, evidence, narrative, execution risk, and deck quality.',
  judge_selection: 'random',
  default_system_judge_ids: [...DEFAULT_PITCH_DECK_JUDGE_IDS],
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
  const [submitting, setSubmitting] = useState(false)
  const [teamContexts, setTeamContexts] = useState<TeamContext[]>([])
  const [teamContextsLoading, setTeamContextsLoading] = useState(true)
  const [teamContextsError, setTeamContextsError] = useState<string | null>(null)
  const [selectedTeamId, setSelectedTeamId] = useState<string>('independent')
  const [profileError, setProfileError] = useState(false)
  const [profiles, setProfiles] = useState<EvaluationProfileOption[]>([DEFAULT_PROFILE_OPTION])
  const [selectedProfileId, setSelectedProfileId] = useState(SYSTEM_PROFILE_ID)

  // IDs from created submission(s)
  const [branchIds, setBranchIds] = useState<string[]>([])
  const [submissionId, setSubmissionId] = useState<string | null>(null)

  // Form — evaluation type
  const [evaluationType, setEvaluationType] = useState<'ai' | 'human' | 'hybrid'>('ai')

  // Setup state
  const [judges, setJudges] = useState<JudgeOption[]>([])
  const [reviewerState, setReviewerState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [reviewerReload, setReviewerReload] = useState(0)
  const [judgeSelection, setJudgeSelection] = useState<'random' | 'manual'>('random')
  const [selectedJudgeIds, setSelectedJudgeIds] = useState<string[]>([])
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
  const selectedProfileJudgeIds = useMemo(() => profileJudgeIds(selectedProfile), [selectedProfile])
  const usesDefaultPitchTemplate = selectedTeamId === 'independent' && selectedProfile.profile_id === SYSTEM_PROFILE_ID
  const independentJudgePool = useMemo(() => {
    if (selectedTeamId !== 'independent' || selectedProfileJudgeIds.length === 0) return judges
    const candidateIds = new Set(selectedProfileJudgeIds)
    return judges.filter((judge) => candidateIds.has(judge.reviewer_id))
  }, [judges, selectedProfileJudgeIds, selectedTeamId])

  useEffect(() => {
    if (phase !== 'setup' || !userId) return
    let cancelled = false
    setReviewerState('loading')
    const reviewerUrl = selectedTeamId !== 'independent'
      ? `/api/user/reviewers?cohort_id=${encodeURIComponent(selectedTeamId)}`
      : selectedProfileId !== SYSTEM_PROFILE_ID
        ? `/api/user/reviewers?profile_id=${encodeURIComponent(selectedProfileId)}`
        : '/api/user/reviewers'
    authFetch(reviewerUrl)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((payload) => {
        if (!Array.isArray(payload.data)) throw new Error('Invalid reviewer response')
        if (cancelled) return
        setReviewerState('ready')
        const nextJudges = payload.data as JudgeOption[]
        const preferredIds = preferredJudgeIds(nextJudges)
        setJudges(nextJudges)
        if (usesDefaultPitchTemplate) {
          const availableIds = new Set(nextJudges.map((judge) => judge.reviewer_id))
          setJudgeSelection('manual')
          setSelectedJudgeIds(DEFAULT_PITCH_DECK_JUDGE_IDS.filter((id) => availableIds.has(id)).slice(0, 3))
        } else if (selectedTeamId !== 'independent' && preferredIds.length > 0) {
          setJudgeSelection('manual')
          setSelectedJudgeIds(preferredIds)
        }
      })
      .catch(() => {
        if (cancelled) return
        setJudges([])
        setReviewerState('unavailable')
      })
    return () => { cancelled = true }
  }, [phase, selectedProfileId, selectedTeamId, userId, reviewerReload, usesDefaultPitchTemplate])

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
        setProfileError(false)
      })
      .catch(() => {
        setProfiles([DEFAULT_PROFILE_OPTION])
        setProfileError(true)
      })
  }, [authLoading, userId])

  useEffect(() => {
    if (lockedMode) {
      setEvaluationType(lockedMode)
    }
    setSelectedJudgeIds([])
  }, [lockedMode, selectedTeamId])

  useEffect(() => {
    if (selectedTeamId !== 'independent') return

    if (usesDefaultPitchTemplate) {
      setJudgeSelection('manual')
      setSelectedJudgeIds(selectedProfileJudgeIds.slice(0, 3))
      return
    }

    if (selectedProfile.judge_selection === 'manual' && selectedProfileJudgeIds.length > 0) {
      setJudgeSelection('manual')
      setSelectedJudgeIds(selectedProfileJudgeIds.slice(0, 3))
      return
    }

    setJudgeSelection('random')
    setSelectedJudgeIds([])
  }, [selectedProfile.judge_selection, selectedProfileJudgeIds, selectedTeamId, usesDefaultPitchTemplate])

  const completedShelfItems = useRef(new Map<string, { submissionId: string; deckId: string }>())
  const submissionInFlight = useRef(false)

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (shelfItems.length === 0) { toast.error('Add at least one file or link'); return }
    if (submissionInFlight.current) return
    submissionInFlight.current = true
    setSubmitting(true)
    let firstSubmissionId: string | null = null
    const collectedBranchIds: string[] = []
    let activeUploads: ReturnType<typeof createUploadAttempt> | undefined
    const requestedMode = lockedMode || evaluationType

    try {
      for (const item of shelfItems) {
        const completed = completedShelfItems.current.get(item.id)
        if (completed) {
          firstSubmissionId ||= completed.submissionId
          collectedBranchIds.push(completed.deckId)
          continue
        }
        const uploads = createUploadAttempt(supabase.storage.from('pitch-decks'))
        activeUploads = uploads
        const cohortId = selectedTeamId === 'independent' ? null : selectedTeamId
        const common = {
          team_name: getShelfItemName(item),
          branch_name: 'Initial version',
          cohort_id: cohortId,
          requested_evaluation_mode: requestedMode,
          request_notes: null,
        }

        if (item.kind === 'pdf-file' || item.kind === 'image-file') {
          const contentType = resolveFileContentType(item.file)
          if (contentType !== 'pdf' && contentType !== 'image') {
            throw new Error('Unsupported file type')
          }
          const ext = item.file.name.split('.').pop() || 'pdf'
          const base = item.file.name.replace(`.${ext}`, '')
          const fileName = await uploads.upload(`customer-submissions/${contentType}s/${Date.now()}-${safeFilePart(base)}.${ext}`, item.file)
          const { data: urlData } = supabase.storage.from('pitch-decks').getPublicUrl(fileName)
          const p = await uploads.persist<{ submission_id: string; branch_id: string; version_id: string }>(() => authFetch('/api/user/submissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...common, file_url: urlData.publicUrl, content_type: contentType }),
          }), 'branch_id', 'Could not create submission')
          if (!firstSubmissionId) firstSubmissionId = p.submission_id
          const deckId = p.branch_id || p.version_id
          if (p.submission_id && deckId) completedShelfItems.current.set(item.id, { submissionId: p.submission_id, deckId })
          if (deckId) collectedBranchIds.push(deckId)

        } else if (item.kind === 'drive') {
          if (
            item.status !== 'ready' ||
            !item.fileUrl ||
            (item.contentType !== 'pdf' && item.contentType !== 'image')
          ) {
            throw new Error(item.error || 'Wait for the Google Drive file to finish importing.')
          }
          const p = await uploads.persist<{ submission_id: string; branch_id: string; version_id: string }>(() => authFetch('/api/user/submissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...common,
              file_url: item.fileUrl,
              content_type: item.contentType,
            }),
          }), 'branch_id', 'Could not create submission')
          if (!firstSubmissionId) firstSubmissionId = p.submission_id
          const deckId = p.branch_id || p.version_id
          if (p.submission_id && deckId) completedShelfItems.current.set(item.id, { submissionId: p.submission_id, deckId })
          if (deckId) collectedBranchIds.push(deckId)

        } else if (item.kind === 'video-file') {
          const ext = item.file.name.split('.').pop()?.toLowerCase() || 'mp4'
          toast.info('Uploading video...')
          const videoPath = await uploads.upload(`customer-submissions/videos/${Date.now()}-${safeFilePart(item.file.name)}.${ext}`, item.file)
          let audioStoragePath: string | null = null
          if (item.audioBlob) {
            toast.info('Uploading audio...')
            try {
              audioStoragePath = await uploads.upload(`customer-submissions/audio/${Date.now()}-${safeFilePart(item.file.name)}.mp3`, item.audioBlob, { contentType: 'audio/mpeg' }, false)
            } catch {
              toast.warning('Audio upload unavailable; continuing with the video only.')
            }
          }
          const p = await uploads.persist<{ submission_id: string; branch_id: string; version_id: string }>(() => authFetch('/api/user/submissions/video', {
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
          }), 'branch_id', 'Could not create submission')
          if (!firstSubmissionId) firstSubmissionId = p.submission_id
          const deckId = p.branch_id || p.version_id
          if (p.submission_id && deckId) completedShelfItems.current.set(item.id, { submissionId: p.submission_id, deckId })
          if (deckId) { collectedBranchIds.push(deckId); authFetch(`/api/decks/${deckId}/analyze-video`, { method: 'POST' }).catch(() => {}) }

        } else if (item.kind === 'url') {
          const p = await uploads.persist<{ submission_id: string; branch_id: string; version_id: string }>(() => authFetch('/api/user/submissions/video', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ source: 'url', video_url: item.url, ...common }),
          }), 'branch_id', 'Could not create submission')
          if (!firstSubmissionId) firstSubmissionId = p.submission_id
          const deckId = p.branch_id || p.version_id
          if (p.submission_id && deckId) completedShelfItems.current.set(item.id, { submissionId: p.submission_id, deckId })
          if (deckId) { collectedBranchIds.push(deckId); authFetch(`/api/decks/${deckId}/analyze-video`, { method: 'POST' }).catch(() => {}) }

        } else if (item.kind === 'example') {
          // Resolve relative example paths to absolute so the server-side deck reader can fetch them
          const exampleUrl = item.fileUrl.startsWith('http')
            ? item.fileUrl
            : `${window.location.origin}${item.fileUrl}`
          if (item.contentType === 'pdf' || item.contentType === 'image') {
            const p = await uploads.persist<{ submission_id: string; branch_id: string; version_id: string }>(() => authFetch('/api/user/submissions', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ ...common, file_url: exampleUrl, content_type: item.contentType }),
            }), 'branch_id', 'Could not create submission')
            if (!firstSubmissionId) firstSubmissionId = p.submission_id
            const deckId = p.branch_id || p.version_id
          if (p.submission_id && deckId) completedShelfItems.current.set(item.id, { submissionId: p.submission_id, deckId })
            if (deckId) collectedBranchIds.push(deckId)
          } else {
            const p = await uploads.persist<{ submission_id: string; branch_id: string; version_id: string }>(() => authFetch('/api/user/submissions/video', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ source: 'url', video_url: exampleUrl, ...common }),
            }), 'branch_id', 'Could not create submission')
            if (!firstSubmissionId) firstSubmissionId = p.submission_id
            const deckId = p.branch_id || p.version_id
          if (p.submission_id && deckId) completedShelfItems.current.set(item.id, { submissionId: p.submission_id, deckId })
            if (deckId) { collectedBranchIds.push(deckId); authFetch(`/api/decks/${deckId}/analyze-video`, { method: 'POST' }).catch(() => {}) }
          }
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
          toast.success(`Created ${assignmentIds.length} human reviews.`)
        }
        setPhase('setup')
        return
      }
      setPhase('setup')
    } catch (error) {
      let failure = error
      try { await activeUploads?.fail(error) } catch (cleanupError) { failure = cleanupError }
      toast.error(failure instanceof Error ? failure.message : 'Could not create submission')
    } finally {
      submissionInFlight.current = false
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

  const handleStartEvaluation = async () => {
    if (branchIds.length === 0) { toast.error('No version found'); return }
    const effectiveJudgeSelection = judgeSelection
    if (effectiveJudgeSelection === 'manual' && selectedJudgeIds.length < 3) {
      toast.error('Choose at least 3 judges')
      return
    }

    setStarting(true)
    try {
      const body = {
        mode: 'standard',
        evaluation_depth: 'detailed',
        reviewer_selection: effectiveJudgeSelection,
        judge_ids: effectiveJudgeSelection === 'manual' ? selectedJudgeIds : [],
        avoid_previous_judges: false,
        user_notes: evaluationNotes.trim() || null,
        evaluation_profile_id: selectedTeamId === 'independent' ? selectedProfile.profile_id : null,
      }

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
        <span className="text-sm font-semibold text-muted-foreground">
          {selectedJudgeIds.length} selected · minimum 3
        </span>
      </div>
      <div className="grid gap-3 @sm:grid-cols-2">
        {reviewerState === 'loading' ? (
          <p role="status" className="col-span-full text-sm text-muted-foreground">Loading reviewers…</p>
        ) : reviewerState === 'unavailable' ? (
          <div role="alert" className="col-span-full space-y-3 rounded-[var(--radius-control)] border border-border p-4">
            <p className="text-sm text-destructive">Reviewers could not be loaded.</p>
            <Button type="button" variant="outline" onClick={() => setReviewerReload((value) => value + 1)}>Retry reviewers</Button>
          </div>
        ) : availableJudges.length === 0 ? (
          <p className="col-span-full rounded-[var(--radius-control)] bg-muted/40 p-4 text-sm text-muted-foreground">{emptyMessage}</p>
        ) : availableJudges.map((judge) => (
          <SubmissionJudgeCard
            key={judge.reviewer_id}
            judge={judge}
            selected={selectedJudgeIds.includes(judge.reviewer_id)}
            disabled={false}
            onToggle={() => toggleJudge(judge.reviewer_id)}
            showCustomBadge
          />
        ))}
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
              { label: 'Set up evaluation', detail: 'Choose a template, evaluation type, and judge panel.' },
              { label: 'Report', detail: 'Follow progress and open the completed report.' },
            ]}
          />
        }
      >
        <SubmissionWizardSurface
          eyebrow="Submission material"
          title="Create the submission"
        >
          <form className="space-y-4 sm:space-y-6" onSubmit={handleSubmit} aria-busy={submitting}>
            {teamContextsError ? (
              <div className="flex items-start gap-3 rounded-[var(--radius-control)] border border-border bg-muted/40 p-4 text-sm text-muted-foreground" role="alert">
                <AlertTriangle className="mt-0.5 size-5 shrink-0" />
                <p>{teamContextsError}</p>
              </div>
            ) : null}
            <div className="grid min-w-0 items-start gap-5 @4xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.6fr)]">
              <section className="min-w-0 space-y-4">
                <div><h2 className="text-lg font-bold">Material</h2><p className="mt-1 text-sm font-medium text-muted-foreground">Add one or more pitch files, Drive items, video links, or examples.</p></div>
                <PitchInputShelf
                  items={shelfItems}
                  onChange={setShelfItems}
                  onExtractingChange={setShelfPreparing}
                  enableGoogleDrive
                />
                {shelfItems.length > 0 ? <p className="text-xs font-semibold text-muted-foreground">{shelfItems.length} material {shelfItems.length === 1 ? 'item' : 'items'} added</p> : null}
              </section>
              <aside className="min-w-0 space-y-6 rounded-[var(--radius-panel)] bg-muted/40 p-5">
                <h2 className="text-lg font-bold">Settings</h2>
                <SubmissionFormSection title="Team">
                  <Field label="Team (optional)">
                    {(control) => <NativeSelect {...control} value={selectedTeamId} onChange={(event) => setSelectedTeamId(event.target.value)}>
                      <option value="independent">No team — submit independently</option>
                      {teamContexts.map((team) => <option key={team.team_id} value={team.team_id}>{team.name}</option>)}
                    </NativeSelect>}
                  </Field>
                  {selectedTeam ? <p className="text-xs font-medium text-muted-foreground">{selectedTeam.evaluation_mode_policy === 'locked' && selectedTeam.locked_evaluation_mode ? `Locked to ${formatEvaluationMode(selectedTeam.locked_evaluation_mode)} evaluation.` : 'You can choose AI, human, or hybrid evaluation.'}</p> : null}
                </SubmissionFormSection>
                <SubmissionFormSection title="Evaluation type" description={lockedMode ? `Locked to ${formatEvaluationMode(lockedMode)} by your team.` : undefined}>
                  <SubmissionOptionCards
                    label="Evaluation type"
                    value={evaluationType}
                    onChange={(mode) => { if (!lockedMode) setEvaluationType(mode) }}
                    compactMobile
                    options={(lockedMode ? [lockedMode] : ['ai', 'human', 'hybrid'] as const).map((item) => ({
                      value: item,
                      label: formatEvaluationMode(item),
                      description: item === 'ai' ? 'Automated panel evaluation.' : item === 'human' ? 'Queue for human review.' : 'Blend automated and human review.',
                    }))}
                  />
                </SubmissionFormSection>
              </aside>
            </div>

            <div className="flex min-w-0 flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
              <Button
                type="submit"
                disabled={submitting || shelfPreparing}
                className="min-w-0 max-w-full whitespace-normal"
              >
                {submitting ? 'Uploading...' : shelfPreparing ? 'Preparing...' : (
                  'Continue to evaluation setup'
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push('/user/submissions')}
                className="max-w-full whitespace-normal"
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
            eyebrow="Submitted for human review"
            title="Your material is in the queue"
            description="Human reviewers will be assigned to evaluate the submitted material. You will be notified when their assessment is ready."
            currentStep={3}
            stepCount={3}
            tone="green"
            steps={[
              { label: 'Add material', detail: 'Material received' },
              { label: 'Set up evaluation', detail: 'Human review selected' },
              { label: 'Review', detail: 'In the queue' },
            ]}
          />
        }
      >
        <SubmissionWizardSurface
          eyebrow="Submitted"
          title="Submission received"
          description="Your material has been submitted for human review. There is nothing else you need to do right now."
        >
          <div className="grid min-h-[32rem] gap-5 @4xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.6fr)]">
            <div className="flex min-w-0 flex-col justify-center p-4 sm:p-8">
              <div className="grid size-14 place-items-center rounded-full bg-success-surface"><CheckCircle2 className="size-7 text-success" /></div>
              <h3 className="mt-5 text-2xl font-bold">Submission received</h3>
              <p className="mt-2 max-w-xl text-base font-medium leading-6 text-muted-foreground">Your material is in the human review queue. There is nothing else to do right now. We&apos;ll let you know when the reviewers&apos; assessment is ready.</p>
              <ol className="mt-8 divide-y divide-border">{[
                ['Submitted', 'Your material has been received and queued', 'Done'],
                ['Assignment', 'The program team assigns a reviewer panel', 'Next'],
                ['Review', 'Reviewers evaluate the material with the active rubric', 'Waiting'],
                ['Report ready', 'Scores and feedback appear on your submission page', 'Waiting'],
              ].map(([label, detail, status], index) => <li key={label} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-3 py-3"><span className={`grid size-7 place-items-center rounded-full text-xs font-bold ${index === 0 ? 'bg-primary text-primary-foreground' : index === 1 ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground'}`}>{index + 1}</span><span><strong className="block text-sm">{label}</strong><span className="block text-xs font-medium text-muted-foreground">{detail}</span></span><strong className="text-xs">{status}</strong></li>)}</ol>
            </div>
            <aside className="min-w-0 rounded-[var(--radius-panel)] border border-border p-5"><div className="flex items-center justify-between"><h3 className="text-lg font-bold">Submissions</h3><span className="text-xs font-semibold text-muted-foreground">{shelfItems.length} {shelfItems.length === 1 ? 'submission' : 'submissions'}</span></div><ul className="mt-4 divide-y divide-border">{shelfItems.map(item => <li key={item.id} className="flex items-center gap-3 py-3"><span className="grid size-9 place-items-center rounded-[var(--radius-control)] bg-muted text-[0.65rem] font-bold">{item.kind === 'video-file' || item.kind === 'url' ? 'MP4' : item.kind === 'image-file' ? 'IMG' : 'PDF'}</span><span className="min-w-0 flex-1"><strong className="block truncate text-xs">{getShelfItemName(item)}</strong><span className="mt-0.5 block text-xs font-medium text-muted-foreground">Ready for review</span></span><span className="text-xs font-semibold text-muted-foreground">In queue</span></li>)}</ul></aside>
          </div>
          <footer className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"><span className="text-xs font-semibold text-muted-foreground">Human review · usually takes a few days</span><div className="flex gap-2"><Button type="button" variant="outline" onClick={() => router.push('/user/submissions')}>Back to submissions</Button><Button type="button" onClick={goToSubmission}>Go to submission</Button></div></footer>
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
            eyebrow="New submission"
            title="Choose who judges it"
            description="Independent submissions choose the reusable review setup here; team submissions use the team profile."
            currentStep={2}
            stepCount={3}
            steps={[
              { label: 'Add material', detail: 'The system extracts text, visuals, evidence, and missing information.' },
              {
                label: 'Set up evaluation',
                detail: usesDefaultPitchTemplate
                  ? 'Your selected judges score the same shared evidence through their own review profiles.'
                  : 'The configured judges score the same evidence using your active rubric.',
              },
              {
                label: 'Report',
                detail: usesDefaultPitchTemplate
                  ? 'You get judge-owned category scores, evidence, reasoning, concerns, and actions without a panel aggregate.'
                  : 'You get the report defined by the active evaluation profile.',
              },
            ]}
          />
        }
      >
        <SubmissionWizardSurface
          eyebrow="Judge panel"
          title="Set up evaluation"
          description={`Evaluating ${shelfItems.length} submission${shelfItems.length !== 1 ? 's' : ''}`}
        >
          <div className="grid min-w-0 items-start gap-5 @4xl:grid-cols-[minmax(0,1.35fr)_minmax(18rem,0.65fr)]">
            <aside className="min-w-0 rounded-[var(--radius-panel)] bg-muted/40 p-5 @4xl:order-2">
              <h3 className="text-lg font-bold">Material</h3>
              <p className="mt-1 text-xs font-medium text-muted-foreground">Ready for evaluation</p>
              <ul className="mt-4 divide-y divide-border">{shelfItems.map(item => <li key={item.id} className="py-3 first:pt-0"><p className="break-words text-sm font-bold">{getShelfItemName(item)}</p><p className="mt-1 text-xs font-medium text-muted-foreground">{item.kind === 'url' ? 'Linked video' : item.kind === 'drive' ? 'Google Drive' : item.kind === 'example' ? 'Example material' : item.file.type || 'Uploaded file'}</p></li>)}</ul>
            </aside>
            <div className="min-w-0 space-y-8 @4xl:order-1">
            {selectedTeamId === 'independent' ? (
              <>
                {profileError ? <p role="alert" className="rounded-[var(--radius-control)] border border-border p-4 text-sm text-destructive">Evaluation profiles could not be loaded. Venture Pitch Review remains available.</p> : null}
                <SubmissionFormSection
                  title="Evaluation profile"
                  description="Choose the reusable review setup for this submission."
                >
                  <div className="grid gap-3 rounded-[var(--radius-panel)] bg-muted/40 p-5">
                    <Field label="Evaluation profile">
                      {(control) => <NativeSelect {...control}
                        value={selectedProfileId}
                        onChange={(event) => setSelectedProfileId(event.target.value)}
                      >
                        {profiles.map((profile) => (
                          <option key={profile.profile_id} value={profile.profile_id}>
                            {profile.name}
                          </option>
                        ))}
                      </NativeSelect>}
                    </Field>
                    <div className="rounded-[var(--radius-control)] bg-card p-4">
                      <div className="text-xl font-semibold">{selectedProfile.name}</div>
                      <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
                        {selectedProfile.description || selectedProfile.purpose || 'This profile controls the rubric, evaluator instructions, and judge group.'}
                      </p>
                      <p className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        {selectedProfileJudgeIds.length > 0
                          ? `Profile pool: ${selectedProfileJudgeIds.length} judge${selectedProfileJudgeIds.length === 1 ? '' : 's'} available for this submission.`
                          : 'No fixed profile pool; use the available evaluator pool.'}
                      </p>
                    </div>
                    <Button asChild variant="outline" className="w-fit rounded-full font-semibold">
                      <Link href="/user/evaluation-profiles">Manage profiles</Link>
                    </Button>
                  </div>
                </SubmissionFormSection>

                {usesDefaultPitchTemplate ? (
                  renderManualJudgePicker(
                    independentJudgePool,
                    'Select at least 3 judges. Add more when you want a broader range of opinions.',
                    'The default judges are not available right now. Try loading them again.'
                  )
                ) : (
                  <>
                    <SubmissionFormSection
                      title="Judge selection"
                      description={selectedProfileJudgeIds.length > 0
                        ? 'Use the judge panel saved in this profile or choose at least three judges yourself.'
                        : 'Use the available evaluator pool or choose at least three reviewers.'}
                    >
                      <SubmissionOptionCards
                        label="Judge selection"
                        value={judgeSelection}
                        onChange={setJudgeSelection}
                        columnsClassName="md:grid-cols-2"
                        options={[
                          {
                            value: 'random',
                            label: selectedProfileJudgeIds.length > 0 ? 'Use profile judge panel' : 'Use available judge panel',
                            description: selectedProfileJudgeIds.length > 0
                              ? 'Apply the judge configuration saved in this profile.'
                              : 'Let the active evaluation setup choose the panel.',
                          },
                          {
                            value: 'manual',
                            label: 'Choose judges',
                            description: selectedProfileJudgeIds.length > 0
                              ? 'Pick at least 3 judges from the profile pool.'
                              : 'Pick at least 3 judges from the available panel.',
                          },
                        ]}
                      />
                    </SubmissionFormSection>

                    {judgeSelection === 'manual' ? renderManualJudgePicker(
                      independentJudgePool,
                      selectedProfileJudgeIds.length > 0
                        ? 'Pick at least three judges from the selected profile.'
                        : 'Pick at least three judges from the available panel.',
                      selectedProfileJudgeIds.length > 0
                        ? 'This profile does not have any available judges right now. Update the profile or choose another profile.'
                        : 'Judges are not available right now. Use the configured panel or try again.'
                    ) : null}
                  </>
                )}
              </>
            ) : (
              <>
                <SubmissionFormSection
                  title="Judge selection"
                  description="Choose whether the system should balance the panel automatically or let you pick the reviewers."
                >
                  <SubmissionOptionCards
                    label="Judge selection"
                    value={judgeSelection}
                    onChange={setJudgeSelection}
                    columnsClassName="md:grid-cols-2"
                    options={[
                      {
                        value: 'random',
                        label: 'Use configured judge panel',
                        description: 'Apply the judge configuration saved for this team.',
                      },
                      {
                        value: 'manual',
                        label: 'Choose judges',
                        description: 'Pick at least 3 judges from the panel.',
                      },
                    ]}
                  />
                </SubmissionFormSection>

                {judgeSelection === 'manual' ? renderManualJudgePicker(
                  judges,
                  'Pick at least three judges from the available panel.',
                  'Judges are not available right now. Use auto-select or try again.'
                ) : null}
              </>
            )}

            {/* Context notes */}
            <SubmissionFormSection
              title="Context notes (optional)"
              description="Add anything the judges should know about the submitted material."
            >
              <Field id="evaluationNotes" label="Context notes (optional)">
                {(control) => <Textarea {...control}
                  value={evaluationNotes}
                  onChange={(e) => setEvaluationNotes(e.target.value)}
                  placeholder="Add context, instructions, or areas the judges should focus on."
                  rows={4}
                />}
              </Field>
            </SubmissionFormSection>

            {/* Actions */}
            <div className="flex flex-wrap gap-4 border-t border-border pt-8">
              <Button
                type="button"
                onClick={handleStartEvaluation}
                disabled={starting || (judgeSelection === 'manual' && selectedJudgeIds.length < 3)}
              >
                {starting ? 'Starting...' : 'Start evaluation'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={goToSubmission}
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
          eyebrow="New submission"
          title={
            failed
              ? 'Evaluation could not complete.'
              : done
                ? 'Your report is ready.'
                : 'Your report is being prepared'
          }
          description={
            failed
              ? activeJob?.error_message || 'Something went wrong. You can retry below.'
              : done
                ? branchIds.length > 1
                  ? 'The first report is ready. Open Submissions to follow every evaluation.'
                  : 'The panel has finished scoring. View your full report on the submission page.'
                : 'You can wait here or follow evaluation progress from Submissions.'
          }
          currentStep={3}
          stepCount={3}
          tone={done ? 'green' : 'dark'}
          steps={[
            { label: 'Add material', detail: 'Material received and prepared.' },
            { label: 'Set up evaluation', detail: 'Template and judge panel configured.' },
            { label: 'Report', detail: jobEvents.at(-1)?.message || 'The evaluation report is being prepared.' },
          ]}
        />
      }
    >
      <SubmissionWizardSurface
        eyebrow={failed ? 'Failed' : done ? 'Complete' : 'Running'}
        title={done ? 'Report ready' : failed ? 'Evaluation stopped' : activeJob?.current_step?.replace(/_/g, ' ') || 'Preparing'}
        description={failed ? 'Retry the evaluation or return to the submission page.' : 'Track the live progress of the evaluation run.'}
      >
        <div className="grid min-h-[30rem] gap-5 @4xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.6fr)]">
          <SubmissionCreationProgress job={activeJob} events={jobEvents} />
          <aside className="min-w-0 rounded-[var(--radius-panel)] border border-border p-5"><div className="flex items-center justify-between"><h3 className="text-lg font-bold">Submissions</h3><span className="text-xs font-semibold text-muted-foreground">{shelfItems.length} total</span></div><ul className="mt-4 divide-y divide-border">{shelfItems.map((item, index) => <li key={item.id} className="flex items-center gap-3 py-3"><span className="grid size-9 place-items-center rounded-[var(--radius-control)] bg-muted text-[0.65rem] font-bold">{item.kind === 'video-file' || item.kind === 'url' ? 'MP4' : item.kind === 'image-file' ? 'IMG' : 'PDF'}</span><span className="min-w-0 flex-1"><strong className="block truncate text-xs">{getShelfItemName(item)}</strong><span className="mt-0.5 block text-xs font-medium text-muted-foreground">{index === 0 && !done && !failed ? 'Evaluating' : done ? 'Ready' : failed ? 'Needs attention' : 'Queued'}</span></span></li>)}</ul></aside>
        </div>
        <footer className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4"><span className="text-xs font-semibold text-muted-foreground">{done ? 'Your report is ready' : failed ? 'Evaluation needs attention' : 'The first report usually takes a few minutes'}</span><div className="flex flex-wrap gap-3">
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
              <Button type="button" onClick={goToSubmission}>
                {branchIds.length > 1 ? 'View submissions' : 'View report'}
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={goToSubmission}>
                View submission
              </Button>
            )}
          </div></footer>
      </SubmissionWizardSurface>
    </SubmissionWizardPage>
  )
}

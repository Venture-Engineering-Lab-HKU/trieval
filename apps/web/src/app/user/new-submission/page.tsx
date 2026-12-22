'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { ArrowRight, Plus } from 'lucide-react'
import { useAuth } from '@/components/layout/auth-provider'
import { PageFrame } from '@/components/layout/page-frame'
import { Button } from '@/components/ui/button'
import { NativeSelect } from '@/components/ui/native-select'
import { ProgressBar } from '@/components/ui/score'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { createUploadAttempt } from '@/lib/workspace/uploads'
import { PPTX_FILE_MIME, isPptxFile, resolveFileContentType } from '@/lib/workspace/materials'
import { storedDeckUrl } from '@/lib/workspace/presentation-convert'
import { PitchInputShelf, getShelfItemName, type ShelfItem } from '@/components/submissions/pitch-input-shelf'
import { evaluationModeLabel, JudgeNames, JudgePickerDialog, ModeSwitch, runDone, runFailed, ScoringOption, ScoringRunList, type ScoringRun } from '@/components/submissions/new-submission-parts'
import { DEFAULT_PITCH_DECK_JUDGE_IDS } from '@/lib/profiles/default-pitch-judges'

// New submission on one page (owner-approved redesign, 21 December 2026): add
// decks, check who scores them, press one button. The button creates each
// submission and starts its scoring; progress then shows per deck.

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

type EvaluationJobPayload = {
  job_id: string
  status: 'queued' | 'running' | 'completed' | 'failed' | 'partial'
  current_step: string
  error_message?: string | null
}

type Phase = 'form' | 'queued' | 'progress'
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

  // What is being submitted
  const [shelfItems, setShelfItems] = useState<ShelfItem[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [shelfPreparing, setShelfPreparing] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  // Where it goes and who scores it
  const [teamContexts, setTeamContexts] = useState<TeamContext[]>([])
  const [teamContextsLoading, setTeamContextsLoading] = useState(true)
  const [teamContextsError, setTeamContextsError] = useState<string | null>(null)
  const [selectedTeamId, setSelectedTeamId] = useState<string>('independent')
  const [profileError, setProfileError] = useState(false)
  const [profiles, setProfiles] = useState<EvaluationProfileOption[]>([DEFAULT_PROFILE_OPTION])
  const [selectedProfileId, setSelectedProfileId] = useState(SYSTEM_PROFILE_ID)
  const [evaluationType, setEvaluationType] = useState<'ai' | 'human' | 'hybrid'>('ai')
  const [judges, setJudges] = useState<JudgeOption[]>([])
  const [reviewerState, setReviewerState] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const [reviewerReload, setReviewerReload] = useState(0)
  // Null until the person changes the panel: the template's own judges apply.
  const [customJudgeIds, setCustomJudgeIds] = useState<string[] | null>(null)
  const [judgeDialogOpen, setJudgeDialogOpen] = useState(false)
  const [evaluationNotes, setEvaluationNotes] = useState('')

  // Scoring progress, one entry per deck
  const [runs, setRuns] = useState<ScoringRun[]>([])
  const [retryingId, setRetryingId] = useState<string | null>(null)

  const selectedTeam = teamContexts.find((team) => team.team_id === selectedTeamId) || null
  const independent = selectedTeamId === 'independent'
  const lockedMode = selectedTeam?.evaluation_mode_policy === 'locked'
    ? selectedTeam.locked_evaluation_mode
    : null
  const requestedMode = lockedMode || evaluationType
  const selectedProfile = useMemo(
    () => profiles.find((profile) => profile.profile_id === selectedProfileId) || profiles[0] || DEFAULT_PROFILE_OPTION,
    [profiles, selectedProfileId]
  )
  const selectedProfileJudgeIds = useMemo(() => profileJudgeIds(selectedProfile), [selectedProfile])
  // The default template runs the tested panel: its judges are sent by id.
  const usesDefaultPitchTemplate = independent && selectedProfile.profile_id === SYSTEM_PROFILE_ID
  const judgePool = useMemo(() => {
    if (!independent || selectedProfileJudgeIds.length === 0) return judges
    const candidateIds = new Set(selectedProfileJudgeIds)
    return judges.filter((judge) => candidateIds.has(judge.reviewer_id))
  }, [judges, selectedProfileJudgeIds, independent])
  // A template that names its judges sends them by id, as does a panel the person changed.
  const templateSendsJudges = usesDefaultPitchTemplate || (selectedProfile.judge_selection === 'manual' && selectedProfileJudgeIds.length > 0)
  const judgeSelection: 'random' | 'manual' = independent && (templateSendsJudges || customJudgeIds) ? 'manual' : 'random'
  const selectedJudgeIds = useMemo(() => {
    const available = new Set(judgePool.map((judge) => judge.reviewer_id))
    if (customJudgeIds) return customJudgeIds.filter((id) => available.has(id))
    return judgeSelection === 'manual' ? judgePool.map((judge) => judge.reviewer_id) : []
  }, [customJudgeIds, judgePool, judgeSelection])
  const panelJudges = judgeSelection === 'manual' ? judgePool.filter((judge) => selectedJudgeIds.includes(judge.reviewer_id)) : judgePool
  const itemName = (item: ShelfItem) => names[item.id]?.trim() || getShelfItemName(item)

  useEffect(() => {
    if (phase !== 'form' || !userId || teamContextsLoading || requestedMode === 'human') return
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
        setJudges(payload.data as JudgeOption[])
        setReviewerState('ready')
      })
      .catch(() => {
        if (cancelled) return
        setJudges([])
        setReviewerState('unavailable')
      })
    return () => { cancelled = true }
  }, [phase, selectedProfileId, selectedTeamId, userId, reviewerReload, teamContextsLoading, requestedMode])

  // Poll every deck that is still being scored.
  const pendingJobs = runs.filter((run) => run.jobId && !runDone(run) && !runFailed(run)).map((run) => run.jobId).join(',')
  useEffect(() => {
    if (!pendingJobs) return
    let cancelled = false
    const jobIds = pendingJobs.split(',')
    const tick = async () => {
      await Promise.all(jobIds.map(async (jobId) => {
        try {
          const res = await authFetch(`/api/user/evaluation-jobs/${jobId}`)
          if (!res.ok || cancelled) return
          const payload = await res.json() as { job?: EvaluationJobPayload | null; events?: Array<{ message: string }> }
          const job = payload.job
          if (!job || cancelled) return
          setRuns((current) => current.map((run) => run.jobId === jobId
            ? { ...run, status: job.status, currentStep: job.current_step, messages: (payload.events || []).map((event) => event.message), error: job.error_message || null }
            : run))
        } catch {
          // keep polling
        }
      }))
    }
    void tick()
    const interval = window.setInterval(tick, 2500)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [pendingJobs])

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
        setTeamContextsError('Your teams could not be loaded. You can still score a deck of your own.')
      })
      .finally(() => setTeamContextsLoading(false))
  }, [authLoading, router, userId])

  // A reload of the progress address picks the tracked deck up again.
  useEffect(() => {
    if (!userId) return
    const params = new URLSearchParams(window.location.search)
    const jobId = params.get('job_id')
    if (!jobId) return
    setRuns([{
      deckId: params.get('branch_id') || jobId, name: params.get('title')?.trim() || 'Submission',
      submissionId: params.get('submission_id'), jobId, status: 'queued', currentStep: 'preparing', messages: [], error: null,
    }])
    setPhase('progress')
  }, [userId])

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
    if (lockedMode) setEvaluationType(lockedMode)
  }, [lockedMode])

  // A different team or template brings its own judges.
  useEffect(() => { setCustomJudgeIds(null) }, [selectedTeamId, selectedProfileId])

  const completedShelfItems = useRef(new Map<string, { submissionId: string; deckId: string }>())
  const submissionInFlight = useRef(false)

  const startScoring = async (decks: Array<{ deckId: string; name: string; submissionId: string | null }>) => {
    const body = {
      mode: 'standard',
      evaluation_depth: 'detailed',
      reviewer_selection: judgeSelection,
      judge_ids: judgeSelection === 'manual' ? selectedJudgeIds : [],
      avoid_previous_judges: false,
      user_notes: evaluationNotes.trim() || null,
      evaluation_profile_id: independent ? selectedProfile.profile_id : null,
    }
    type EvalResult = { ok: boolean; job_id?: string; status?: EvaluationJobPayload['status']; error?: string }
    // Every deck starts at once; one failing to start does not stop the others.
    const results = await Promise.allSettled(decks.map((deck) =>
      authFetch(`/api/user/versions/${deck.deckId}/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).then((res) => res.json().catch(() => ({})).then((payload: Record<string, unknown>) => ({ ok: res.ok, ...payload }) as EvalResult))
    ))
    const nextRuns: ScoringRun[] = decks.map((deck, index) => {
      const result = results[index]
      const started = result.status === 'fulfilled' && result.value.ok && result.value.job_id ? result.value : null
      return {
        ...deck,
        jobId: started?.job_id || null,
        status: started ? started.status || 'queued' : 'failed',
        currentStep: started ? 'preparing' : null,
        messages: [],
        error: started ? null : (result.status === 'fulfilled' && result.value.error) || 'Scoring could not start for this deck.',
      }
    })
    const first = nextRuns.find((run) => run.jobId)
    if (!first) throw new Error(nextRuns[0]?.error || 'Could not start scoring')
    setRuns(nextRuns)
    setPhase('progress')
    const params = new URLSearchParams({ job_id: first.jobId!, title: first.name, branch_id: first.deckId })
    if (first.submissionId) params.set('submission_id', first.submissionId)
    router.replace(`/user/new-submission?${params.toString()}`, { scroll: false })
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (shelfItems.length === 0) { toast.error('Add at least one deck'); return }
    if (requestedMode !== 'human' && judgeSelection === 'manual' && selectedJudgeIds.length < 3) {
      toast.error(reviewerState === 'ready' ? 'Choose at least 3 judges' : 'The judges are not loaded yet')
      return
    }
    if (submissionInFlight.current) return
    submissionInFlight.current = true
    setSubmitting(true)
    const created: Array<{ deckId: string; name: string; submissionId: string | null }> = []
    let firstSubmissionId: string | null = null
    const collectedBranchIds: string[] = []
    let activeUploads: ReturnType<typeof createUploadAttempt> | undefined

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
          team_name: itemName(item),
          branch_name: 'Initial version',
          cohort_id: cohortId,
          requested_evaluation_mode: requestedMode,
          request_notes: null,
        }

        if (item.kind === 'pdf-file' || item.kind === 'pptx-file' || item.kind === 'image-file') {
          const contentType = resolveFileContentType(item.file)
          if (contentType !== 'pdf' && contentType !== 'image') {
            throw new Error('Unsupported file type')
          }
          const ext = item.file.name.split('.').pop() || 'pdf'
          const base = item.file.name.replace(`.${ext}`, '')
          const fileName = await uploads.upload(`customer-submissions/${contentType}s/${Date.now()}-${safeFilePart(base)}.${ext}`, item.file, isPptxFile(item.file) ? { contentType: PPTX_FILE_MIME } : undefined)
          const { data: urlData } = supabase.storage.from('pitch-decks').getPublicUrl(fileName)
          // A PowerPoint deck is converted to PDF on the site; the submission then points at the PDF.
          const fileUrl = await storedDeckUrl(authFetch, { path: fileName, url: urlData.publicUrl, name: item.file.name })
          const p = await uploads.persist<{ submission_id: string; branch_id: string; version_id: string }>(() => authFetch('/api/user/submissions', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...common, file_url: fileUrl, content_type: contentType }),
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

      for (const item of shelfItems) {
        const done = completedShelfItems.current.get(item.id)
        if (done) created.push({ deckId: done.deckId, name: itemName(item), submissionId: done.submissionId })
      }
      if (created.length === 0 || collectedBranchIds.length === 0) throw new Error('Could not create submission')

      if (requestedMode === 'human') {
        for (const deck of created) {
          const res = await authFetch('/api/human-assignments/self', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ deck_id: deck.deckId, panel_name: 'Self review' }),
          })
          const payload = await res.json().catch(() => ({}))
          if (!res.ok || !payload.assignment_id) {
            throw new Error(payload.error || 'Could not start human review')
          }
        }
        setRuns(created.map((deck) => ({ ...deck, jobId: null, status: 'queued', currentStep: null, messages: [], error: null })))
        setPhase('queued')
        return
      }
      await startScoring(created)
    } catch (error) {
      let failure = error
      try { await activeUploads?.fail(error) } catch (cleanupError) { failure = cleanupError }
      toast.error(failure instanceof Error ? failure.message : 'Could not create submission')
    } finally {
      submissionInFlight.current = false
      setSubmitting(false)
    }
  }

  const handleRetry = async (run: ScoringRun) => {
    if (!run.jobId) return
    setRetryingId(run.jobId)
    try {
      const res = await authFetch(`/api/user/evaluation-jobs/${run.jobId}/retry`, { method: 'POST' })
      const payload = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(payload.error || 'Could not retry')
      setRuns((current) => current.map((item) => item.jobId === run.jobId ? { ...item, status: 'queued', currentStep: 'preparing', messages: [], error: null } : item))
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not retry')
    } finally {
      setRetryingId(null)
    }
  }

  const toggleJudge = (id: string) => {
    setCustomJudgeIds(selectedJudgeIds.includes(id) ? selectedJudgeIds.filter((judgeId) => judgeId !== id) : [...selectedJudgeIds, id])
  }

  if (!authLoading && !user) return null
  const loading = authLoading || teamContextsLoading
  const deckCount = shelfItems.length
  const decksLabel = `${deckCount} ${deckCount === 1 ? 'deck' : 'decks'}`
  const header = (title: string, detail: string) => (
    <header>
      <h1 className="break-words text-[1.875rem] font-black leading-[1.15] tracking-[-0.035em]">{title}</h1>
      <p className="mt-1.5 text-[0.8125rem] font-semibold leading-5 text-muted-foreground">{detail}</p>
    </header>
  )

  // ─── Sent to people: nothing runs now ──────────────────────────────────────
  if (phase === 'queued') {
    return (
      <PageFrame width="standard" contentClassName="space-y-6">
        {header(`${runs.length === 1 ? 'Deck' : `${runs.length} decks`} sent for review`, 'People will score them. You will see each report on Submissions when it is ready.')}
        <ul aria-label="Decks sent for review" className="min-w-0 rounded-[1.25rem] border border-border bg-card px-6 py-1.5">
          {runs.map((run) => (
            <li key={run.deckId} className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-border py-4.5 last:border-b-0">
              <strong className="min-w-0 break-words text-base font-extrabold">{run.name}</strong>
              <span className="text-[0.8125rem] font-bold text-muted-foreground">Waiting for a reviewer</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap justify-end gap-2">
          <Button asChild variant="outline" className="h-10 font-bold"><a href="/user/new-submission"><Plus className="size-4" />Score more decks</a></Button>
          <Button asChild variant="outline" className="h-10 font-bold"><Link href="/user/submissions"><ArrowRight className="size-4" />All submissions</Link></Button>
        </div>
      </PageFrame>
    )
  }

  // ─── Scoring: one row per deck ─────────────────────────────────────────────
  if (phase === 'progress') {
    const ready = runs.filter(runDone).length
    const stopped = runs.filter(runFailed).length
    const finished = ready + stopped === runs.length
    return (
      <PageFrame width="standard" contentClassName="space-y-6">
        {header(finished ? (stopped ? 'Scoring finished' : runs.length === 1 ? 'Report ready' : 'Reports ready') : `Scoring ${runs.length === 1 ? 'your deck' : `${runs.length} decks`}`,
          finished ? 'Every report is also on Submissions.' : 'You can leave this page. Scoring carries on, and reports show up on Home.')}
        <section className="min-w-0 rounded-[1.25rem] border border-border bg-card px-6 py-5.5">
          <p role="status" className="mb-3.5 text-[1.625rem] font-black leading-[1.1] tracking-[-0.035em]">{ready} of {runs.length} {runs.length === 1 ? 'report' : 'reports'} ready{stopped ? <span className="ml-3 text-sm font-bold tracking-normal text-destructive">{stopped} failed</span> : null}</p>
          <ProgressBar value={ready} max={runs.length} label={`${ready} of ${runs.length} reports ready`} />
        </section>
        <ScoringRunList runs={runs} retryingId={retryingId} onRetry={(run) => { void handleRetry(run) }} />
        <div className="flex flex-wrap justify-end gap-2">
          <Button asChild variant="outline" className="h-10 font-bold"><a href="/user/new-submission"><Plus className="size-4" />Score more decks</a></Button>
          {selectedTeam?.can_manage
            ? <Button asChild variant="outline" className="h-10 font-bold"><Link href={`/user/teams/${selectedTeam.team_id}/leaderboard`}><ArrowRight className="size-4" />Go to leaderboard</Link></Button>
            : <Button asChild variant="outline" className="h-10 font-bold"><Link href="/user/submissions"><ArrowRight className="size-4" />All submissions</Link></Button>}
        </div>
      </PageFrame>
    )
  }

  // ─── The form ──────────────────────────────────────────────────────────────
  const judgeCount = panelJudges.length
  const whoScores = requestedMode === 'human' ? 'people will score them' : reviewerState === 'ready' && judgeCount ? `${judgeCount} AI ${judgeCount === 1 ? 'judge' : 'judges'}${requestedMode === 'hybrid' ? ', then people' : ''}` : 'AI judges'
  const status = deckCount === 0 ? 'Add a deck to start.' : `${decksLabel} · ${whoScores}${shelfPreparing ? ' · preparing files' : ''}`
  const judgesBlock = reviewerState === 'loading' ? <div role="status" aria-label="Loading judges" className="space-y-2"><Skeleton className="h-4 w-48" /><Skeleton className="h-6 w-64 rounded-full" /></div>
    : reviewerState === 'unavailable' ? (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-muted-foreground">Could not load the judges.</p>
        <Button type="button" variant="outline" size="sm" className="h-9 font-bold" onClick={() => setReviewerReload((value) => value + 1)}>Try again</Button>
      </div>
    ) : judgeSelection === 'manual' && judgePool.length === 0 ? (
      <div role="alert" className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-muted-foreground">This template&apos;s judges are not available right now.</p>
        <Button type="button" variant="outline" size="sm" className="h-9 font-bold" onClick={() => setReviewerReload((value) => value + 1)}>Try again</Button>
      </div>
    ) : null

  return (
    <PageFrame width="standard" contentClassName="space-y-6">
      {header('New submission', 'Add your decks, check who scores them, press one button.')}
      <form className="grid gap-5" onSubmit={handleSubmit} aria-busy={submitting}>
        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(20rem,2fr)]">
          <div className="min-w-0">
            <PitchInputShelf layout="open" items={shelfItems} onChange={setShelfItems} onExtractingChange={setShelfPreparing} enableGoogleDrive
              names={names} onNameChange={(id, value) => setNames((current) => ({ ...current, [id]: value }))} />
          </div>

          <section aria-labelledby="how-to-score" className="min-w-0 rounded-[1.25rem] border border-border bg-card px-6 pb-2 pt-5.5">
            <h2 id="how-to-score" className="mb-0.5 text-lg font-black leading-6 tracking-[-0.02em]">How to score</h2>
            {loading ? (
              <div role="status" aria-label="Loading your teams" className="space-y-4 py-4.5"><Skeleton className="h-11 w-full" /><Skeleton className="h-11 w-3/4" /><Skeleton className="h-20 w-full" /></div>
            ) : (
              <>
                <ScoringOption title="Add to">
                  <NativeSelect aria-label="Add to" value={selectedTeamId} onChange={(event) => setSelectedTeamId(event.target.value)} className="font-semibold">
                    <option value="independent">Just me, no team</option>
                    {teamContexts.map((team) => <option key={team.team_id} value={team.team_id}>{team.name}</option>)}
                  </NativeSelect>
                  {teamContextsError ? <p role="alert" className="text-xs font-semibold text-muted-foreground">{teamContextsError}</p> : null}
                </ScoringOption>

                <ScoringOption title="Who scores" last={requestedMode === 'human'}>
                  {lockedMode
                    ? <p className="text-sm font-semibold">{evaluationModeLabel(lockedMode)} <span className="text-muted-foreground">· set by the team</span></p>
                    : <ModeSwitch value={evaluationType} onChange={setEvaluationType} />}
                  {requestedMode === 'human' ? <p className="text-xs font-semibold text-muted-foreground">No AI judges run. People score each deck when they are assigned.</p> : null}
                </ScoringOption>

                {requestedMode === 'human' ? null : independent ? (
                  <ScoringOption title="Judges">
                    <NativeSelect aria-label="Template" value={selectedProfileId} onChange={(event) => setSelectedProfileId(event.target.value)} className="font-semibold">
                      {profiles.map((profile) => <option key={profile.profile_id} value={profile.profile_id}>{profile.profile_id === SYSTEM_PROFILE_ID ? 'Pitch deck' : profile.name} template</option>)}
                    </NativeSelect>
                    {profileError ? <p role="alert" className="text-xs font-semibold text-muted-foreground">Your templates could not be loaded. The Pitch deck template still works.</p> : null}
                    {judgesBlock || (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2.5">
                          <span className="text-sm font-semibold">{judgeCount ? `${judgeCount} ${judgeCount === 1 ? 'judge' : 'judges'}` : 'Judges picked by the template'}</span>
                          {judgePool.length >= 3 ? <Button type="button" variant="outline" size="sm" className="h-9 px-4 font-bold" onClick={() => { if (!customJudgeIds) setCustomJudgeIds(judgePool.map((judge) => judge.reviewer_id)); setJudgeDialogOpen(true) }}>Change</Button> : null}
                        </div>
                        <JudgeNames names={panelJudges.map((judge) => judge.name)} />
                        {judgeSelection === 'manual' && selectedJudgeIds.length < 3 ? <p role="alert" className="text-xs font-bold text-destructive">Choose at least 3 judges.</p> : null}
                      </>
                    )}
                  </ScoringOption>
                ) : (
                  <ScoringOption title="Judges">
                    {judgesBlock || (
                      <>
                        {judgeCount ? <span className="text-sm font-semibold">{judgeCount} {judgeCount === 1 ? 'judge' : 'judges'}</span> : null}
                        <JudgeNames names={panelJudges.map((judge) => judge.name)} />
                      </>
                    )}
                    <p className="text-xs font-semibold text-muted-foreground">Set by the team, so every deck is scored the same way.</p>
                  </ScoringOption>
                )}

                {requestedMode === 'human' ? null : (
                  <ScoringOption title="Note for the judges" last>
                    <Textarea aria-label="Note for the judges" value={evaluationNotes} onChange={(event) => setEvaluationNotes(event.target.value)} rows={2} placeholder="Anything the judges should know. Optional." />
                  </ScoringOption>
                )}
              </>
            )}
          </section>
        </div>

        <div className="flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-[1.25rem] border border-border bg-card py-4 pl-6 pr-5">
          <span role="status" className="text-sm font-bold leading-5">{status}</span>
          <Button type="submit" disabled={loading || submitting || shelfPreparing || deckCount === 0} className="h-12 rounded-[0.875rem] px-6.5 text-base">
            {submitting ? (requestedMode === 'human' ? 'Sending' : 'Starting') : shelfPreparing ? 'Preparing files' : requestedMode === 'human' ? `Send ${deckCount ? decksLabel : 'decks'} for review` : `Score ${deckCount ? decksLabel : 'decks'}`}
          </Button>
        </div>
      </form>

      {judgeDialogOpen ? <JudgePickerDialog judges={judgePool} selectedIds={selectedJudgeIds} onToggle={toggleJudge} onClose={() => setJudgeDialogOpen(false)} /> : null}
    </PageFrame>
  )
}

'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { CheckCircle2, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { SubmissionJudgeCard } from '@/components/submissions/submission-judge-card'
import { SubmissionCreationProgress } from '@/components/submissions/submission-creation-progress'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { createUploadAttempt } from '@/lib/workspace/uploads'
import { PageLoader } from '@/components/layout/page-loader'
import { formatEvaluationMode } from '@/lib/workspace/branches'
import { PPTX_FILE_MIME, isPptxFile, resolveFileContentType } from '@/lib/workspace/materials'
import { storedDeckUrl } from '@/lib/workspace/presentation-convert'
import {
  SubmissionFormSection,
  SubmissionOptionCards,
  SubmissionWizardFooter,
  SubmissionWizardPage,
  SubmissionWizardPanel,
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

type CohortOption = {
  cohort_id: string
  name: string
  evaluation_mode_policy: 'entrepreneur_choice' | 'locked' | null
  locked_evaluation_mode: 'ai' | 'human' | 'hybrid' | null
}

function safeFilePart(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

export default function AdminNewSubmissionPage() {
  const router = useRouter()
  const { checking, authorized } = useRequireRole(['super_admin', 'admin'])

  const [phase, setPhase] = useState<Phase>('form')

  // Form state
  const [shelfItems, setShelfItems] = useState<ShelfItem[]>([])
  const [shelfExtracting, setShelfExtracting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [cohortError, setCohortError] = useState(false)
  const [cohorts, setCohorts] = useState<CohortOption[]>([])
  const [selectedCohortId, setSelectedCohortId] = useState<string | null>(null)

  // IDs from created submission(s)
  const [branchIds, setBranchIds] = useState<string[]>([])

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
  const selectedCohort = cohorts.find((c) => c.cohort_id === selectedCohortId) || null
  const lockedMode = selectedCohort?.evaluation_mode_policy === 'locked'
    ? selectedCohort.locked_evaluation_mode
    : null
  const usesDefaultPitchTemplate = !selectedCohortId

  useEffect(() => {
    if (phase !== 'setup' || !authorized) return
    let cancelled = false
    setReviewerState('loading')
    const reviewerUrl = selectedCohortId
      ? `/api/user/reviewers?cohort_id=${encodeURIComponent(selectedCohortId)}`
      : '/api/user/reviewers'
    authFetch(reviewerUrl)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((payload) => {
        if (!Array.isArray(payload.data)) throw new Error('Invalid reviewer response')
        if (cancelled) return
        const nextJudges = payload.data as JudgeOption[]
        setJudges(nextJudges)
        if (!selectedCohortId) {
          const availableIds = new Set(nextJudges.map((judge) => judge.reviewer_id))
          setJudgeSelection('manual')
          setSelectedJudgeIds(DEFAULT_PITCH_DECK_JUDGE_IDS.filter((id) => availableIds.has(id)).slice(0, 3))
        }
        setReviewerState('ready')
      })
      .catch(() => {
        if (cancelled) return
        setJudges([])
        setReviewerState('unavailable')
      })
    return () => { cancelled = true }
  }, [phase, authorized, selectedCohortId, reviewerReload])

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
    if (!authorized) return
    authFetch('/api/cohorts?status=active')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((payload) => {
        setCohorts(payload.cohorts || [])
        setCohortError(false)
      })
      .catch(() => {
        setCohorts([])
        setCohortError(true)
      })
  }, [authorized])

  useEffect(() => {
    if (lockedMode) {
      setEvaluationType(lockedMode)
    }
    if (!selectedCohortId) {
      setJudgeSelection('manual')
    }
    setSelectedJudgeIds([])
  }, [lockedMode, selectedCohortId])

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
        const common = {
          team_name: getShelfItemName(item),
          branch_name: 'Initial pitch',
          cohort_id: selectedCohortId,
          requested_evaluation_mode: lockedMode || evaluationType,
          request_notes: null,
        }

        if (item.kind === 'pdf-file' || item.kind === 'pptx-file' || item.kind === 'image-file') {
          const contentType = resolveFileContentType(item.file)
          if (contentType !== 'pdf' && contentType !== 'image') {
            throw new Error('Unsupported file type')
          }
          const ext = item.file.name.split('.').pop() || 'pdf'
          const base = item.file.name.replace(`.${ext}`, '')
          const fileName = await uploads.upload(`admin-submissions/${contentType}s/${Date.now()}-${safeFilePart(base)}.${ext}`, item.file, isPptxFile(item.file) ? { contentType: PPTX_FILE_MIME } : undefined)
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

        } else if (item.kind === 'video-file') {
          const ext = item.file.name.split('.').pop()?.toLowerCase() || 'mp4'
          toast.info('Uploading video...')
          const videoPath = await uploads.upload(`admin-submissions/videos/${Date.now()}-${safeFilePart(item.file.name)}.${ext}`, item.file)
          let audioStoragePath: string | null = null
          if (item.audioBlob) {
            toast.info('Uploading audio...')
            try {
              audioStoragePath = await uploads.upload(`admin-submissions/audio/${Date.now()}-${safeFilePart(item.file.name)}.mp3`, item.audioBlob, { contentType: 'audio/mpeg' }, false)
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
          if (deckId) { collectedBranchIds.push(deckId); authFetch(`/api/decks/${deckId}/analyze-video`, { method: 'POST' }).catch(() => { }) }

        } else if (item.kind === 'url') {
          const p = await uploads.persist<{ submission_id: string; branch_id: string; version_id: string }>(() => authFetch('/api/user/submissions/video', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ source: 'url', video_url: item.url, ...common }),
          }), 'branch_id', 'Could not create submission')
          if (!firstSubmissionId) firstSubmissionId = p.submission_id
          const deckId = p.branch_id || p.version_id
          if (p.submission_id && deckId) completedShelfItems.current.set(item.id, { submissionId: p.submission_id, deckId })
          if (deckId) { collectedBranchIds.push(deckId); authFetch(`/api/decks/${deckId}/analyze-video`, { method: 'POST' }).catch(() => { }) }

        } else if (item.kind === 'example') {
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
            if (deckId) { collectedBranchIds.push(deckId); authFetch(`/api/decks/${deckId}/analyze-video`, { method: 'POST' }).catch(() => { }) }
          }
        }
      }

      setBranchIds(collectedBranchIds)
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
      }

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
          : 'Preparing evaluation',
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
        message: 'Preparing evaluation',
        created_at: new Date().toISOString(),
      }])
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not retry')
    } finally {
      setRetryingJob(false)
    }
  }

  const goToSubmissions = () => router.push('/admin/submissions')

  if (checking) return <PageLoader label="Opening form" />
  if (!authorized) return null

  // ─── PHASE: FORM ────────────────────────────────────────────────────────────
  if (phase === 'form') {
    return (
      <SubmissionWizardPage
        sidebar={
          <SubmissionWizardSidebar
            eyebrow="New submission"
            title="Add the material you want judged"
            description="Upload a pitch deck, add a video link, or pick an example. Each item becomes a scored version."
            currentStep={1}
            stepCount={3}
            backHref="/admin/submissions"
            steps={[
              { label: 'Add pitch materials', detail: 'Upload a PDF deck, video, or choose an example.' },
              { label: 'Select judges and settings', detail: 'Choose how the evaluation should run.' },
              { label: 'Get the evaluation report', detail: 'Review scores, pass rate, and judge feedback in one place.' },
            ]}
          />
        }
      >
        <SubmissionWizardSurface
          eyebrow="Pitch material"
          title="Create the submission"
          variant="plain"
        >
          <form className="grid gap-4" onSubmit={handleSubmit} aria-busy={submitting}>
            {cohortError ? <p role="alert" className="rounded-[var(--radius-control)] border border-border p-4 text-sm text-destructive">Teams could not be loaded. You can continue without assigning a team.</p> : null}
            <div className="grid min-w-0 items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_25rem]">
              <SubmissionWizardPanel title="Material" meta="Each item becomes its own submission" className="@4xl:min-h-[42.5rem]">
                <PitchInputShelf
                  items={shelfItems}
                  onChange={setShelfItems}
                  onExtractingChange={setShelfExtracting}
                />
                {shelfItems.length > 0 ? <p className="mt-3 text-xs font-semibold text-muted-foreground">{shelfItems.length} material {shelfItems.length === 1 ? 'item' : 'items'} added</p> : null}
              </SubmissionWizardPanel>
              <SubmissionWizardPanel title="Settings" className="@4xl:sticky @4xl:top-6 @4xl:min-h-[42.5rem]">
                <div className="space-y-6">
            <SubmissionFormSection title="Assign to team (optional)">
              <Field label="Team (optional)">
                {(control) => <NativeSelect {...control}
                  value={selectedCohortId ?? ''}
                  onChange={(event) => setSelectedCohortId(event.target.value || null)}
                >
                  <option value="">No team assignment</option>
                  {cohorts.map((cohort) => (
                    <option key={cohort.cohort_id} value={cohort.cohort_id}>
                      {cohort.name}
                    </option>
                  ))}
                </NativeSelect>}
              </Field>
              {selectedCohort ? (
                <p className="text-sm font-semibold text-muted-foreground">
                  {selectedCohort.evaluation_mode_policy === 'locked' && selectedCohort.locked_evaluation_mode
                    ? `Locked to ${formatEvaluationMode(selectedCohort.locked_evaluation_mode)} evaluation.`
                    : 'You can choose AI, human, or hybrid evaluation.'}
                </p>
              ) : null}
            </SubmissionFormSection>
            <SubmissionFormSection
              title="Evaluation type"
              description={lockedMode ? `Locked to ${formatEvaluationMode(lockedMode)} by the team.` : undefined}
            >
              <SubmissionOptionCards
                label="Evaluation type"
                value={evaluationType}
                onChange={(mode) => {
                  if (!lockedMode) setEvaluationType(mode)
                }}
                columnsClassName="grid-cols-1"
                options={(lockedMode ? [lockedMode] : ['ai', 'human', 'hybrid'] as const).map((item) => ({
                  value: item,
                  label: item === 'ai' ? 'AI judges' : item === 'human' ? 'Human review' : 'Hybrid',
                  description:
                    item === 'ai'
                      ? 'A panel of AI judges scores in minutes.'
                      : item === 'human'
                        ? 'Queue it for human reviewers.'
                        : 'AI scores first, then human reviewers.',
                }))}
              />
            </SubmissionFormSection>
                <section className="border-t border-border pt-5"><h3 className="text-sm font-extrabold">What happens next</h3><ol className="mt-3 grid gap-3 text-xs font-semibold text-muted-foreground">{['Confirm the evaluation setup.', 'Choose the judge panel.', 'Follow progress and open the report.'].map((item, index) => <li key={item} className="flex gap-2.5"><span className="grid size-5 shrink-0 place-items-center rounded-full bg-neutral-surface text-[0.625rem] font-extrabold text-foreground">{index + 1}</span><span className="pt-0.5">{item}</span></li>)}</ol></section>
                </div>
              </SubmissionWizardPanel>
            </div>
            <SubmissionWizardFooter status={`${shelfItems.length} ${shelfItems.length === 1 ? 'submission' : 'submissions'}${shelfExtracting ? ' · preparing material' : ''}`}>
              <Button type="button" variant="outline" onClick={goToSubmissions}>Cancel</Button>
              <Button
                type="submit"
                disabled={submitting || shelfExtracting}
              >
                {submitting ? 'Uploading...' : shelfExtracting ? 'Extracting audio...' : 'Continue to evaluation setup'}
              </Button>
            </SubmissionWizardFooter>
          </form>
        </SubmissionWizardSurface>
      </SubmissionWizardPage>
    )
  }

  // ─── PHASE: SETUP (human review) ────────────────────────────────────────────
  if (phase === 'setup' && evaluationType === 'human') {
    return (
      <SubmissionWizardPage
        sidebar={
          <SubmissionWizardSidebar
            eyebrow="Human review"
            title="Pitch is in the queue."
            description="Human reviewers will be assigned to evaluate this pitch. The entrepreneur will be notified when assessment is ready."
            tone="green"
            steps={[
              { label: 'Submitted', detail: 'The pitch deck has been received and queued for review.' },
              { label: 'Assignment', detail: 'A reviewer panel will be assigned by the program team.' },
              { label: 'Review', detail: 'Human reviewers evaluate the pitch using the active rubric.' },
              { label: 'Report ready', detail: 'Scores and feedback appear on the submission page.' },
            ]}
          />
        }
      >
        <SubmissionWizardSurface
          eyebrow="Submitted"
          title="Pitch received"
          description="The pitch deck has been submitted for human review."
        >
          <div className="flex min-h-[540px] flex-col items-center justify-center p-4 text-center">
            <div className="grid size-20 place-items-center rounded-full bg-success-surface">
              <CheckCircle2 className="size-10 text-success" />
            </div>
            <Button type="button" onClick={goToSubmissions} className="mt-6">
              Go to submissions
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
            title="Configure the judge panel."
            description="Choose which judges evaluate this pitch."
            steps={[
              { label: 'Read deck', detail: 'The system extracts pitch facts, visuals, charts, and missing information.' },
              {
                label: 'Judge panel',
                detail: usesDefaultPitchTemplate
                  ? 'Your selected judges score the same shared evidence through their own review profiles.'
                  : 'The configured judges score the same evidence using the active team rubric.',
              },
              {
                label: 'Report ready',
                detail: usesDefaultPitchTemplate
                  ? 'Judge-owned category scores, evidence, reasoning, concerns, and actions without a panel aggregate.'
                  : 'The report defined by the active team evaluation profile.',
              },
            ]}
          />
        }
      >
        <SubmissionWizardSurface
          eyebrow="Judge panel"
          title="Set up evaluation"
          description={`Evaluating ${shelfItems.length} pitch${shelfItems.length !== 1 ? 'es' : ''}`}
        >
          <div className="space-y-8">
            {usesDefaultPitchTemplate ? (
              <SubmissionFormSection
                title="Select judges"
                description="Select at least 3 judges. Add more when you want a broader range of opinions."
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
                  ) : judges.length === 0 ? (
                    <p className="col-span-full rounded-[var(--radius-control)] bg-muted/40 p-4 text-sm text-muted-foreground">The default judges are not available right now.</p>
                  ) : judges.filter((judge) => DEFAULT_PITCH_DECK_JUDGE_IDS.includes(judge.reviewer_id as typeof DEFAULT_PITCH_DECK_JUDGE_IDS[number])).map((judge) => (
                    <SubmissionJudgeCard
                      key={judge.reviewer_id}
                      judge={judge}
                      selected={selectedJudgeIds.includes(judge.reviewer_id)}
                      disabled={false}
                      onToggle={() => toggleJudge(judge.reviewer_id)}
                    />
                  ))}
                </div>
              </SubmissionFormSection>
            ) : (
              <>
                <SubmissionFormSection
                  title="Judge selection"
                  description="Use the configured team panel or choose at least three reviewers."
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

                {judgeSelection === 'manual' && (
                  <SubmissionFormSection
                    title="Select judges"
                    description="Pick at least three judges from the available panel."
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
                      ) : judges.length === 0 ? (
                        <p className="col-span-full rounded-[var(--radius-control)] bg-muted/40 p-4 text-sm text-muted-foreground">Judges are not available right now. Use the configured panel or try again.</p>
                      ) : judges.map((judge) => (
                        <SubmissionJudgeCard
                          key={judge.reviewer_id}
                          judge={judge}
                          selected={selectedJudgeIds.includes(judge.reviewer_id)}
                          disabled={false}
                          onToggle={() => toggleJudge(judge.reviewer_id)}
                        />
                      ))}
                    </div>
                  </SubmissionFormSection>
                )}
              </>
            )}

            <SubmissionFormSection
              title="Context notes (optional)"
              description="Add anything the judges should know about this pitch."
            >
              <Field id="evaluationNotes" label="Context notes (optional)">
                {(control) => <Textarea {...control}
                  value={evaluationNotes}
                  onChange={(e) => setEvaluationNotes(e.target.value)}
                  placeholder="Add anything the judges should know about this pitch."
                  rows={4}
                />}
              </Field>
            </SubmissionFormSection>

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
                onClick={goToSubmissions}
              >
                Skip for now
              </Button>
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
                ? 'Report is ready.'
                : 'Judges are reviewing the pitch.'
          }
          description={
            failed
              ? activeJob?.error_message || 'Something went wrong. You can retry below.'
              : done
                ? branchIds.length > 1
                  ? 'The first report is ready. Open Submissions to follow every evaluation.'
                  : 'The panel has finished scoring. View the full report on the submission page.'
                : 'You can wait here or follow evaluation progress from Submissions.'
          }
          tone={done ? 'green' : 'dark'}
          steps={jobEvents.length > 0
            ? jobEvents.slice(0, 4).map((event) => ({
              label: event.step.replace(/_/g, ' '),
              detail: event.message,
            }))
            : [
              { label: 'Preparing', detail: 'The system is preparing the evaluation run.' },
              { label: 'Evidence', detail: 'Pitch material is being organized for the panel.' },
              { label: 'Scoring', detail: 'Judges score the same evidence using the active rubric.' },
              { label: 'Report', detail: 'The report becomes available on the submission page.' },
            ]}
        />
      }
    >
      <SubmissionWizardSurface
        eyebrow={failed ? 'Failed' : done ? 'Complete' : 'Running'}
        title={done ? 'Report ready' : failed ? 'Evaluation stopped' : activeJob?.current_step?.replace(/_/g, ' ') || 'Preparing'}
        description={failed ? 'Retry the evaluation or return to submissions.' : 'Track the live progress of the evaluation run.'}
        actions={
          <div className="flex flex-wrap gap-3">
            {failed ? (
              <>
                <Button type="button" onClick={handleRetry} disabled={retryingJob}>
                  <RotateCcw className="size-4" />
                  {retryingJob ? 'Retrying...' : 'Try again'}
                </Button>
                <Button type="button" variant="outline" onClick={goToSubmissions}>
                  View submissions
                </Button>
              </>
            ) : done ? (
              <Button type="button" onClick={goToSubmissions}>
                View submissions
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={goToSubmissions}>
                View submissions
              </Button>
            )}
          </div>
        }
      >
        <SubmissionCreationProgress job={activeJob} events={jobEvents} workingLabel="..." />
      </SubmissionWizardSurface>
    </SubmissionWizardPage>
  )
}

'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { CheckCircle2, RotateCcw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { BranchLoaderIcon, PageLoader } from '@/components/page-loader'
import { formatEvaluationMode } from '@/lib/branches'
import {
  SubmissionFormSection,
  PitchSourceSelector,
  SubmissionOptionCards,
  SubmissionWizardPage,
  SubmissionWizardSidebar,
  SubmissionWizardStats,
  SubmissionWizardSurface,
  VideoSourceSelector,
  type VideoSource,
} from '@/components/submission-wizard'

type JudgeOption = {
  reviewer_id: string
  name: string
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

type TeamContext = {
  team_id: string
  name: string
  evaluation_mode_policy: 'entrepreneur_choice' | 'locked'
  locked_evaluation_mode: 'ai' | 'human' | 'hybrid' | null
  submission_opens_at?: string | null
  submission_closes_at?: string | null
}

function safeFilePart(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

function isPdf(file: File | null) {
  if (!file) return false
  return file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')
}

export default function EntrepreneurNewRequestPage() {
  const router = useRouter()
  const { checking, authorized } = useRequireRole(['entrepreneur'])
  const inputRef = useRef<HTMLInputElement>(null)

  const [phase, setPhase] = useState<Phase>('form')

  // Form state
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [contentType, setContentType] = useState<'pdf' | 'video'>('pdf')
  const [file, setFile] = useState<File | null>(null)
  const [videoSource, setVideoSource] = useState<VideoSource>(null)
  const [videoExtracting, setVideoExtracting] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [teamContexts, setTeamContexts] = useState<TeamContext[]>([])
  const [selectedTeamId, setSelectedTeamId] = useState<string>('independent')

  // IDs from created submission
  const [branchId, setBranchId] = useState<string | null>(null)
  const [submissionId, setSubmissionId] = useState<string | null>(null)

  // Form — evaluation type
  const [evaluationType, setEvaluationType] = useState<'ai' | 'human' | 'hybrid'>('ai')

  // Setup state
  const [judges, setJudges] = useState<JudgeOption[]>([])
  const [judgeSelection, setJudgeSelection] = useState<'random' | 'manual'>('random')
  const [selectedJudgeIds, setSelectedJudgeIds] = useState<string[]>([])
  const [advancedResearch, setAdvancedResearch] = useState(false)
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

  useEffect(() => {
    if (phase !== 'setup' || !authorized) return
    authFetch('/api/entrepreneur/reviewers')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((payload) => setJudges(payload.data || []))
      .catch(() => setJudges([]))
  }, [phase, authorized])

  useEffect(() => {
    if (!activeJobId || !activeJobStatus) return
    if (activeJobStatus === 'completed' || activeJobStatus === 'failed' || activeJobStatus === 'partial') return
    let cancelled = false

    const tick = async () => {
      try {
        const res = await authFetch(`/api/entrepreneur/evaluation-jobs/${activeJobId}`)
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

    authFetch('/api/entrepreneur/team-contexts')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((payload) => {
        const teams = (payload.teams || []) as TeamContext[]
        setTeamContexts(teams)
        if (teams.length === 1) {
          setSelectedTeamId(teams[0].team_id)
          if (teams[0].evaluation_mode_policy === 'locked' && teams[0].locked_evaluation_mode) {
            setEvaluationType(teams[0].locked_evaluation_mode)
          }
        }
      })
      .catch(() => setTeamContexts([]))
  }, [authorized])

  useEffect(() => {
    if (lockedMode) {
      setEvaluationType(lockedMode)
    }
  }, [lockedMode])

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!title.trim()) { toast.error('Add a submission title'); return }

    if (contentType === 'pdf') {
      if (!file) { toast.error('Choose a pitch PDF'); return }
      if (!isPdf(file)) { toast.error('Choose a PDF file'); return }

      setSubmitting(true)
      try {
        const extension = file.name.split('.').pop() || 'pdf'
        const baseName = file.name.replace(`.${extension}`, '')
        const fileName = `customer-submissions/${Date.now()}-${safeFilePart(baseName)}.${extension}`

        const { error: uploadError } = await supabase.storage.from('pitch-decks').upload(fileName, file)
        if (uploadError) throw new Error(uploadError.message || 'Upload failed')

        const { data: urlData } = supabase.storage.from('pitch-decks').getPublicUrl(fileName)

        const response = await authFetch('/api/entrepreneur/submissions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            team_name: title.trim(),
            branch_name: 'Initial pitch',
            cohort_id: selectedTeamId === 'independent' ? null : selectedTeamId,
            file_url: urlData.publicUrl,
            requested_evaluation_mode: lockedMode || evaluationType,
            request_notes: notes.trim() || null,
          }),
        })

        if (!response.ok) {
          const payload = await response.json().catch(() => ({}))
          throw new Error(payload.error || 'Could not create submission')
        }

        const payload = await response.json()
        setSubmissionId(payload.submission_id)
        setBranchId(payload.branch_id || payload.version_id || null)
        setPhase('setup')
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Could not create submission')
      } finally {
        setSubmitting(false)
      }
      return
    }

    // ── Video path ────────────────────────────────────────────────────────────
    if (!videoSource) { toast.error('Add a video link or upload a file'); return }

    setSubmitting(true)
    try {
      const cohortId = selectedTeamId === 'independent' ? null : selectedTeamId
      const commonFields = {
        team_name: title.trim(),
        branch_name: 'Initial pitch',
        cohort_id: cohortId,
        requested_evaluation_mode: lockedMode || evaluationType,
        request_notes: notes.trim() || null,
      }

      let body: Record<string, unknown>

      if (videoSource.kind === 'url') {
        body = { source: 'url', video_url: videoSource.url, ...commonFields }
      } else {
        const ext = videoSource.file.name.split('.').pop()?.toLowerCase() || 'mp4'
        const videoPath = `customer-submissions/videos/${Date.now()}-${safeFilePart(videoSource.file.name)}.${ext}`

        toast.info('Uploading video...')
        const { error: videoUploadError } = await supabase.storage
          .from('pitch-decks')
          .upload(videoPath, videoSource.file)
        if (videoUploadError) throw new Error(videoUploadError.message || 'Video upload failed')

        let audioStoragePath: string | null = null
        if (videoSource.audioBlob) {
          const audioPath = `customer-submissions/audio/${Date.now()}-${safeFilePart(videoSource.file.name)}.mp3`
          toast.info('Uploading audio for transcription...')
          const { error: audioUploadError } = await supabase.storage
            .from('pitch-decks')
            .upload(audioPath, videoSource.audioBlob, { contentType: 'audio/mpeg' })
          if (!audioUploadError) audioStoragePath = audioPath
        }

        body = {
          source: 'file',
          storage_path: videoPath,
          storage_bucket: 'pitch-decks',
          audio_storage_path: audioStoragePath,
          audio_storage_bucket: audioStoragePath ? 'pitch-decks' : null,
          original_filename: videoSource.file.name,
          mime_type: videoSource.file.type || 'video/mp4',
          size_bytes: videoSource.file.size,
          ...commonFields,
        }
      }

      const response = await authFetch('/api/entrepreneur/submissions/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || 'Could not create submission')
      }

      const payload = await response.json()
      const deckId = payload.branch_id || payload.version_id
      setSubmissionId(payload.submission_id)
      setBranchId(deckId || null)

      // Kick off video analysis pipeline in background
      if (deckId) {
        authFetch(`/api/decks/${deckId}/analyze-video`, { method: 'POST' }).catch(() => {})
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
    } else if (selectedJudgeIds.length < 3) {
      setSelectedJudgeIds([...selectedJudgeIds, id])
    }
  }

  const handleStartEvaluation = async () => {
    if (!branchId) { toast.error('No version found'); return }
    if (judgeSelection === 'manual' && selectedJudgeIds.length !== 3) {
      toast.error('Choose exactly 3 judges')
      return
    }

    setStarting(true)
    try {
      const response = await authFetch(`/api/entrepreneur/versions/${branchId}/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: advancedResearch ? 'research' : 'standard',
          reviewer_selection: judgeSelection,
          judge_ids: judgeSelection === 'manual' ? selectedJudgeIds : [],
          avoid_previous_judges: false,
          user_notes: evaluationNotes.trim() || null,
        }),
      })

      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Could not start evaluation')

      setActiveJobId(payload.job_id)
      setActiveJob({ job_id: payload.job_id, status: payload.status || 'queued', current_step: 'preparing' })
      setJobEvents([{
        event_id: `local-${payload.job_id}`,
        step: 'preparing',
        status: 'running',
        message: 'Preparing your evaluation',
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
      const res = await authFetch(`/api/entrepreneur/evaluation-jobs/${activeJobId}/retry`, { method: 'POST' })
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
    if (submissionId) {
      router.push(`/entrepreneur/submissions/${submissionId}`)
    } else {
      router.push('/entrepreneur/submissions')
    }
  }

  if (checking) return <PageLoader label="Opening form" />
  if (!authorized) return null

  // ─── PHASE: FORM ────────────────────────────────────────────────────────────
  if (phase === 'form') {
    return (
      <SubmissionWizardPage
        sidebar={
          <SubmissionWizardSidebar
            eyebrow="New submission"
            title="Start with one clear pitch file."
            description="Upload the material you want reviewed. This first file becomes the source for the initial evaluation."
            steps={[
              { label: 'Upload your pitch deck', detail: 'Start with one clear PDF as the source material.' },
              { label: 'Select judges and settings', detail: 'Choose how the evaluation should run after upload.' },
              { label: 'Get your evaluation report', detail: 'Review scores, pass rate, and judge feedback in one place.' },
            ]}
          />
        }
      >
        <SubmissionWizardSurface
          eyebrow="Pitch material"
          title="Create the submission"
        >
          <form className="space-y-6" onSubmit={handleSubmit}>
            <SubmissionFormSection title="Submission title">
              <Input
                id="title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Company or project name"
                aria-label="Submission title"
                required
                className="h-14 rounded-2xl px-5 text-base font-semibold"
              />
            </SubmissionFormSection>

            <SubmissionFormSection title="Team (optional)">
              <select
                value={selectedTeamId}
                onChange={(event) => setSelectedTeamId(event.target.value)}
                className="h-14 w-full rounded-2xl border border-[rgba(14,15,12,0.14)] bg-white px-5 text-base font-black text-[#0e0f0c]"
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
                <p className="text-sm font-semibold text-[#454745]">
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
                options={(['ai', 'human', 'hybrid'] as const).map((item) => ({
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

            <SubmissionFormSection title="Pitch input">
              {/* Compact format toggle */}
              <div className="grid grid-cols-2 gap-2">
                {(['pdf', 'video'] as const).map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setContentType(opt)}
                    className={`rounded-[16px] border px-4 py-2.5 text-sm font-black transition ${
                      contentType === opt
                        ? 'border-[#163300] bg-[#9fe870] text-[#163300]'
                        : 'border-[rgba(14,15,12,0.13)] bg-white text-[#454745] hover:border-[#9fe870] hover:bg-[#f2fde8] hover:text-[#0e0f0c]'
                    }`}
                  >
                    {opt === 'pdf' ? 'PDF deck' : 'Video pitch'}
                  </button>
                ))}
              </div>

              {contentType === 'pdf' ? (
                <>
                  <input
                    ref={inputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                  <PitchSourceSelector
                    file={file}
                    onSelect={setFile}
                    onUploadClick={() => inputRef.current?.click()}
                  />
                </>
              ) : (
                <VideoSourceSelector
                  value={videoSource}
                  onChange={setVideoSource}
                  onExtractingChange={setVideoExtracting}
                />
              )}
            </SubmissionFormSection>

            <SubmissionFormSection title="Context notes (optional)">
              <Textarea
                id="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Add anything the judges should know about your pitch."
                aria-label="Context notes"
                rows={3}
                className="rounded-[24px] px-5 py-4 text-base font-semibold"
              />
            </SubmissionFormSection>

            <div className="sticky bottom-0 z-10 -mx-7 -mb-7 mt-2 flex flex-wrap items-center gap-3 border-t border-[rgba(14,15,12,0.10)] bg-white px-7 py-5 md:-mx-10 md:-mb-10 md:px-10 xl:-mx-12 xl:-mb-12 xl:px-12">
              <Button
                type="submit"
                disabled={submitting || videoExtracting}
                className="h-12 px-8 text-base"
              >
                {submitting ? 'Uploading...' : videoExtracting ? 'Extracting audio...' : 'Continue to evaluation setup'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push('/entrepreneur/submissions')}
                className="h-12 px-8 text-base"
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
            title="Your pitch is in the queue."
            description="Human reviewers will be assigned to evaluate your pitch. You will be notified when their assessment is ready."
            tone="green"
            steps={[
              { label: 'Submitted', detail: 'Your pitch deck has been received and queued for review.' },
              { label: 'Assignment', detail: 'A reviewer panel will be assigned by the program team.' },
              { label: 'Review', detail: 'Human reviewers evaluate your pitch using the active rubric.' },
              { label: 'Report ready', detail: 'You will see scores and feedback on your submission page.' },
            ]}
          />
        }
      >
        <SubmissionWizardSurface
          eyebrow="Submitted"
          title="Pitch received"
          description="Your pitch deck has been submitted for human review. There is nothing else you need to do right now."
        >
          <div className="flex min-h-[540px] flex-col items-center justify-center p-4 text-center">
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
            title="Configure your judge panel."
            description="Choose which judges evaluate your pitch and how deep the analysis should go."
            steps={[
              { label: 'Read deck', detail: 'The system extracts pitch facts, visuals, charts, and missing information.' },
              {
                label: advancedResearch ? 'Research context' : 'Score directly',
                detail: advancedResearch
                  ? 'Market and competitor context is checked before scoring.'
                  : 'The run focuses only on the uploaded deck and your notes.',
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
          description={`Evaluating ${title} · Initial pitch`}
        actions={
          <SubmissionWizardStats
            items={[
              { label: 'Mode', value: formatEvaluationMode(evaluationType), tone: 'success' },
              { label: 'Team', value: selectedTeam?.name || 'Independent' },
              { label: 'Judges', value: judgeSelection === 'manual' ? `${selectedJudgeIds.length}/3` : 'Auto' },
              { label: 'Research', value: advancedResearch ? 'On' : 'Off' },
            ]}
            />
          }
        >
              <div className="space-y-8">
                {/* Judge selection toggle */}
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
                        label: 'Auto-select 3 judges',
                        description: 'Balanced selection with workload awareness.',
                      },
                      {
                        value: 'manual',
                        label: 'Choose judges',
                        description: 'Pick exactly 3 judges from the panel.',
                      },
                    ]}
                  />
                </SubmissionFormSection>

                {/* Judge cards — only when manual */}
                {judgeSelection === 'manual' && (
                  <SubmissionFormSection
                    title="Select judges"
                    description="Pick exactly three judges from the available panel."
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[#454745]">
                        {selectedJudgeIds.length}/3 selected
                      </span>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {judges.length === 0 ? (
                        <div className="col-span-2 rounded-[22px] bg-[#fbfcf8] p-5 text-sm font-semibold text-[#454745]">
                          Judges are not available right now. Use auto-select or try again.
                        </div>
                      ) : judges.map((judge) => {
                        const selected = selectedJudgeIds.includes(judge.reviewer_id)
                        const disabled = !selected && selectedJudgeIds.length >= 3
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
                                <div className="truncate text-base font-black">{judge.name}</div>
                                <div className={`mt-0.5 truncate text-sm font-bold ${selected ? 'text-[#163300]/70' : 'text-[#454745]'}`}>
                                  {[judge.title, judge.firm].filter(Boolean).join(' · ') || 'Judge'}
                                </div>
                              </div>
                              {selected && (
                                <div className="grid size-6 shrink-0 place-items-center rounded-full bg-[#163300]">
                                  <CheckCircle2 className="size-4 text-[#9fe870]" />
                                </div>
                              )}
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
                )}

                {/* Advanced research checkbox */}
                <SubmissionFormSection
                  title="Advanced research"
                  description="Add external market and competitor context before the judges score the pitch."
                >
                  <label className="flex cursor-pointer items-start gap-4 rounded-[22px] border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] p-5 transition hover:border-[#9fe870] hover:bg-[#f2fde8]">
                    <input
                      type="checkbox"
                      checked={advancedResearch}
                      onChange={(e) => setAdvancedResearch(e.target.checked)}
                      className="mt-0.5 size-5 accent-[#9fe870]"
                    />
                    <div>
                      <div className="text-base font-black text-[#0e0f0c]">Advanced research</div>
                      <p className="mt-1 text-sm font-semibold text-[#454745]">
                        Checks market conditions, competitors, and external context before judges score the pitch. Takes a bit longer.
                      </p>
                    </div>
                  </label>
                </SubmissionFormSection>

                {/* Notes for judges */}
                <SubmissionFormSection
                  title="Notes for judges"
                  description="Add context, specific instructions, or areas you want judges to focus on."
                >
                  <Textarea
                    id="evaluationNotes"
                    value={evaluationNotes}
                    onChange={(e) => setEvaluationNotes(e.target.value)}
                    placeholder="Add context, specific instructions, or areas you want judges to focus on."
                    rows={4}
                    className="rounded-[24px] px-5 py-4 text-base font-semibold"
                  />
                </SubmissionFormSection>

                {/* Actions */}
                <div className="flex flex-wrap gap-4 border-t border-[rgba(14,15,12,0.12)] pt-8">
                  <Button
                    type="button"
                    onClick={handleStartEvaluation}
                    disabled={starting || (judgeSelection === 'manual' && selectedJudgeIds.length !== 3)}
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
                : 'Judges are reviewing your pitch.'
          }
          description={
            failed
              ? activeJob?.error_message || 'Something went wrong. You can retry below.'
              : done
                ? 'The panel has finished scoring. View your full report on the submission page.'
                : 'This usually takes about a minute. You can wait here or come back later.'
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
                View report
              </Button>
            ) : (
              <Button type="button" variant="outline" onClick={goToSubmission}>
                View submission
              </Button>
            )}
          </div>
        }
      >
        <div className="flex min-h-[600px] flex-col items-center justify-center p-4 xl:p-6">
            {/* Spinner or done state */}
            {failed ? (
              <div className="grid size-28 place-items-center rounded-full bg-red-50">
                <span className="text-5xl">✕</span>
              </div>
            ) : done ? (
              <div className="grid size-28 place-items-center rounded-full bg-[#e2f6d5]">
                <CheckCircle2 className="size-14 text-[#163300]" />
              </div>
            ) : (
              <BranchLoaderIcon sizeClassName="size-28" />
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
                      {event.status === 'completed' ? 'Done' : event.status === 'failed' ? 'Error' : '...'}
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

'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { CheckCircle2, RotateCcw, UploadCloud } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { BranchLoaderIcon, PageLoader } from '@/components/page-loader'
import { formatEvaluationMode } from '@/lib/branches'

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

function safeFilePart(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

export default function EntrepreneurNewRequestPage() {
  const router = useRouter()
  const { checking, authorized } = useRequireRole(['entrepreneur'])
  const inputRef = useRef<HTMLInputElement>(null)

  const [phase, setPhase] = useState<Phase>('form')

  // Form state
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [submitting, setSubmitting] = useState(false)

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

  useEffect(() => {
    if (phase !== 'setup' || !authorized) return
    authFetch('/api/entrepreneur/reviewers')
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error('Failed'))))
      .then((payload) => setJudges(payload.data || []))
      .catch(() => setJudges([]))
  }, [phase, authorized])

  useEffect(() => {
    if (!activeJobId || !activeJob) return
    if (activeJob.status === 'completed' || activeJob.status === 'failed' || activeJob.status === 'partial') return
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
  }, [activeJobId, activeJob?.status])

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!title.trim()) { toast.error('Add a submission title'); return }
    if (!file) { toast.error('Choose a pitch PDF'); return }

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
          file_url: urlData.publicUrl,
          requested_evaluation_mode: evaluationType,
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
      <div className="min-h-screen bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c] sm:px-8 lg:px-12">
        <div className="mx-auto grid w-full max-w-[1720px] gap-8 xl:grid-cols-[minmax(420px,0.88fr)_minmax(680px,1.12fr)]">
          <section className="flex min-h-[700px] flex-col justify-between rounded-[36px] bg-[#0e0f0c] p-8 text-white md:p-10 xl:sticky xl:top-28 xl:h-[calc(100vh-144px)]">
            <div>
              <p className="text-sm font-black text-[#9fe870]">New submission</p>
              <h1 className="mt-8 max-w-[760px] text-6xl font-black leading-[0.9] tracking-normal md:text-7xl">
                Start with one clear pitch file.
              </h1>
              <p className="mt-8 max-w-[620px] text-lg font-bold leading-8 text-white/70">
                Upload the material you want reviewed. This first file becomes the source for the initial evaluation.
              </p>
            </div>
            <div className="space-y-3">
              {[
                ['1', 'Upload your pitch deck'],
                ['2', 'Select judges and settings'],
                ['3', 'Get your evaluation report'],
              ].map(([number, text]) => (
                <div
                  key={number}
                  className="flex items-center gap-4 rounded-[20px] border border-white/10 bg-white/[0.02] px-5 py-5 text-base font-black text-white/75"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#9fe870] text-sm text-[#163300]">
                    {number}
                  </span>
                  <span>{text}</span>
                </div>
              ))}
            </div>
          </section>

          <Card className="rounded-[36px] bg-white">
            <CardContent className="p-7 md:p-10 xl:p-12">
              <div className="mb-9">
                <p className="text-sm font-black uppercase text-[#454745]">Pitch material</p>
                <h2 className="mt-3 text-4xl font-black leading-none tracking-normal md:text-5xl">
                  Create the submission
                </h2>
              </div>

              <form className="space-y-8" onSubmit={handleSubmit}>
                <div className="space-y-3">
                  <Label htmlFor="title" className="text-base font-black">
                    Submission title
                  </Label>
                  <Input
                    id="title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Company or project name"
                    required
                    className="h-14 rounded-2xl px-5 text-base font-semibold"
                  />
                </div>

                <div className="space-y-3">
                  <Label className="text-base font-black">Evaluation type</Label>
                  <div className="grid gap-3 lg:grid-cols-3">
                    {(['ai', 'human', 'hybrid'] as const).map((item) => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setEvaluationType(item)}
                        className={`min-h-[72px] rounded-[22px] border px-5 py-4 text-left text-base font-black transition ${evaluationType === item
                          ? 'border-[#163300] bg-[#9fe870] text-[#163300] shadow-[rgba(22,51,0,0.14)_0_14px_30px]'
                          : 'border-[rgba(14,15,12,0.13)] bg-white text-[#454745] hover:border-[#9fe870] hover:bg-[#f2fde8] hover:text-[#0e0f0c]'
                        }`}
                      >
                        {formatEvaluationMode(item)}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <Label className="text-base font-black">Pitch PDF</Label>
                  <input
                    ref={inputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    className="hidden"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                  <button
                    type="button"
                    onClick={() => inputRef.current?.click()}
                    className="flex min-h-[128px] w-full items-center justify-between gap-6 rounded-[28px] border border-dashed border-[rgba(14,15,12,0.24)] bg-[#fbfcf8] p-6 text-left transition hover:border-[#9fe870] hover:bg-[#f2fde8]"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xl font-black text-[#0e0f0c]">
                        {file ? file.name : 'Choose a PDF'}
                      </div>
                      <div className="mt-2 text-sm font-bold text-[#454745]">
                        {file
                          ? `${(file.size / 1024 / 1024).toFixed(2)} MB`
                          : 'The first file becomes the initial pitch material'}
                      </div>
                    </div>
                    <div className="grid size-14 shrink-0 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
                      <UploadCloud className="size-6" />
                    </div>
                  </button>
                </div>

                <div className="space-y-3">
                  <Label htmlFor="notes" className="text-base font-black">
                    Context notes
                  </Label>
                  <Textarea
                    id="notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add anything the judges should know about your pitch."
                    rows={4}
                    className="rounded-[24px] px-5 py-4 text-base font-semibold"
                  />
                </div>

                <div className="flex flex-wrap gap-4 border-t border-[rgba(14,15,12,0.12)] pt-8">
                  <Button type="submit" disabled={submitting} className="h-14 px-8 text-base">
                    {submitting ? 'Uploading...' : 'Continue to evaluation setup'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => router.push('/entrepreneur/submissions')}
                    className="h-14 px-8 text-base"
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  // ─── PHASE: SETUP (human review — no AI runs) ──────────────────────────────
  if (phase === 'setup' && evaluationType === 'human') {
    return (
      <div className="min-h-screen bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c] sm:px-8 lg:px-12">
        <div className="mx-auto grid w-full max-w-[1720px] gap-8 xl:grid-cols-[minmax(420px,0.88fr)_minmax(680px,1.12fr)]">
          <section className="flex min-h-[700px] flex-col justify-between rounded-[36px] bg-[#163300] p-8 text-white md:p-10 xl:sticky xl:top-28 xl:h-[calc(100vh-144px)]">
            <div>
              <p className="text-sm font-black text-[#9fe870]">Human review</p>
              <h1 className="mt-8 max-w-[760px] text-5xl font-black leading-[0.95] tracking-normal md:text-6xl">
                Your pitch is in the queue.
              </h1>
              <p className="mt-8 max-w-[620px] text-lg font-bold leading-8 text-white/70">
                Human reviewers will be assigned to evaluate your pitch. You will be notified when their assessment is ready.
              </p>
            </div>
            <div className="space-y-3">
              <p className="mb-1 text-xs font-black uppercase text-white/40">What happens next</p>
              {[
                ['Submitted', 'Your pitch deck has been received and queued for review.'],
                ['Assignment', 'A reviewer panel will be assigned by the program team.'],
                ['Review', 'Human reviewers evaluate your pitch using the active rubric.'],
                ['Report ready', 'You will see scores and feedback on your submission page.'],
              ].map(([stepTitle, detail], index) => (
                <div key={stepTitle} className="rounded-[18px] bg-white/8 p-3">
                  <div className="text-sm font-black">{index + 1}. {stepTitle}</div>
                  <p className="mt-1 text-xs font-semibold leading-5 text-white/60">{detail}</p>
                </div>
              ))}
            </div>
          </section>

          <Card className="rounded-[36px] bg-white">
            <CardContent className="flex min-h-[700px] flex-col items-center justify-center p-10 text-center">
              <div className="grid size-20 place-items-center rounded-full bg-[#e2f6d5]">
                <CheckCircle2 className="size-10 text-[#163300]" />
              </div>
              <p className="mt-6 text-xs font-black uppercase tracking-widest text-[#454745]">Submitted</p>
              <h2 className="mt-2 text-3xl font-black text-[#0e0f0c]">Pitch received</h2>
              <p className="mt-3 max-w-sm text-sm font-semibold text-[#454745]">
                Your pitch deck has been submitted for human review. There is nothing else you need to do right now.
              </p>
              <Button type="button" onClick={goToSubmission} className="mt-8 h-12 px-8 text-base">
                Go to submission
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  // ─── PHASE: SETUP ───────────────────────────────────────────────────────────
  if (phase === 'setup') {
    return (
      <div className="min-h-screen bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c] sm:px-8 lg:px-12">
        <div className="mx-auto grid w-full max-w-[1720px] gap-8 xl:grid-cols-[minmax(420px,0.88fr)_minmax(680px,1.12fr)]">
          <section className="flex min-h-[700px] flex-col justify-between rounded-[36px] bg-[#0e0f0c] p-8 text-white md:p-10 xl:sticky xl:top-28 xl:h-[calc(100vh-144px)]">
            <div>
              <p className="text-sm font-black text-[#9fe870]">Evaluation setup</p>
              <h1 className="mt-8 max-w-[760px] text-5xl font-black leading-[0.95] tracking-normal md:text-6xl">
                Configure your judge panel.
              </h1>
              <p className="mt-8 max-w-[620px] text-lg font-bold leading-8 text-white/70">
                Choose which judges evaluate your pitch and how deep the analysis should go.
              </p>
            </div>

            <div className="space-y-3">
              <p className="mb-1 text-xs font-black uppercase text-white/40">What happens next</p>
              {[
                ['Read deck', 'The system extracts pitch facts, visuals, charts, and missing information.'],
                advancedResearch
                  ? ['Research context', 'Market and competitor context is checked before scoring.']
                  : ['Score directly', 'The run focuses only on the uploaded deck and your notes.'],
                ['Judge panel', 'Three judges score the same evidence using your active rubric.'],
                ['Report ready', 'You get panel average, pass rate, criteria scores, and judge notes.'],
              ].map(([stepTitle, detail], index) => (
                <div key={stepTitle} className="rounded-[18px] bg-white/8 p-3">
                  <div className="text-sm font-black">
                    {index + 1}. {stepTitle}
                  </div>
                  <p className="mt-1 text-xs font-semibold leading-5 text-white/60">{detail}</p>
                </div>
              ))}
            </div>
          </section>

          <Card className="rounded-[36px] bg-white">
            <CardContent className="p-7 md:p-10 xl:p-12">
              <div className="mb-9">
                <p className="text-sm font-black uppercase text-[#454745]">Judge panel</p>
                <h2 className="mt-3 text-4xl font-black leading-none tracking-normal md:text-5xl">
                  Set up evaluation
                </h2>
                <p className="mt-3 text-sm font-semibold text-[#454745]">
                  Evaluating{' '}
                  <span className="font-black text-[#0e0f0c]">{title}</span>
                  {' '}· Initial pitch
                </p>
              </div>

              <div className="space-y-8">
                {/* Judge selection toggle */}
                <div className="space-y-3">
                  <Label className="text-base font-black">Judge selection</Label>
                  <div className="grid gap-3 md:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setJudgeSelection('random')}
                      className={`min-h-[80px] rounded-[22px] border px-5 py-4 text-left transition ${judgeSelection === 'random'
                        ? 'border-[#163300] bg-[#0e0f0c] text-white'
                        : 'border-[rgba(14,15,12,0.13)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                        }`}
                    >
                      <div className="text-base font-black">Auto-select 3 judges</div>
                      <p className={`mt-1 text-sm font-semibold ${judgeSelection === 'random' ? 'text-white/65' : 'text-[#454745]'}`}>
                        Balanced selection with workload awareness.
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => setJudgeSelection('manual')}
                      className={`min-h-[80px] rounded-[22px] border px-5 py-4 text-left transition ${judgeSelection === 'manual'
                        ? 'border-[#163300] bg-[#0e0f0c] text-white'
                        : 'border-[rgba(14,15,12,0.13)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                        }`}
                    >
                      <div className="text-base font-black">Choose judges</div>
                      <p className={`mt-1 text-sm font-semibold ${judgeSelection === 'manual' ? 'text-white/65' : 'text-[#454745]'}`}>
                        Pick exactly 3 judges from the panel.
                      </p>
                    </button>
                  </div>
                </div>

                {/* Judge cards — only when manual */}
                {judgeSelection === 'manual' && (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <Label className="text-base font-black">Select judges</Label>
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
                  </div>
                )}

                {/* Advanced research checkbox */}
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

                {/* Notes for judges */}
                <div className="space-y-3">
                  <Label htmlFor="evaluationNotes" className="text-base font-black">
                    Notes for judges
                  </Label>
                  <Textarea
                    id="evaluationNotes"
                    value={evaluationNotes}
                    onChange={(e) => setEvaluationNotes(e.target.value)}
                    placeholder="Add context, specific instructions, or areas you want judges to focus on."
                    rows={4}
                    className="rounded-[24px] px-5 py-4 text-base font-semibold"
                  />
                </div>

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
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  // ─── PHASE: PROGRESS ────────────────────────────────────────────────────────
  const done = activeJob?.status === 'completed' || activeJob?.status === 'partial'
  const failed = activeJob?.status === 'failed'

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-8 text-[#0e0f0c] sm:px-8 lg:px-12">
      <div className="mx-auto grid w-full max-w-[1720px] gap-8 xl:grid-cols-[minmax(420px,0.88fr)_minmax(680px,1.12fr)]">
        <section
          className={`flex min-h-[700px] flex-col justify-between rounded-[36px] p-8 text-white md:p-10 xl:sticky xl:top-28 xl:h-[calc(100vh-144px)] ${failed ? 'bg-red-900' : done ? 'bg-[#163300]' : 'bg-[#0e0f0c]'
            }`}
        >
          <div>
            <p className={`text-sm font-black ${failed ? 'text-red-300' : 'text-[#9fe870]'}`}>
              {failed ? 'Needs attention' : done ? 'Complete' : 'Evaluating'}
            </p>
            <h1 className="mt-8 max-w-[760px] text-5xl font-black leading-[0.95] tracking-normal md:text-6xl">
              {failed
                ? 'Evaluation could not complete.'
                : done
                  ? 'Your report is ready.'
                  : 'Judges are reviewing your pitch.'}
            </h1>
            <p className="mt-8 max-w-[620px] text-lg font-bold leading-8 text-white/70">
              {failed
                ? activeJob?.error_message || 'Something went wrong. You can retry below.'
                : done
                  ? 'The panel has finished scoring. View your full report on the submission page.'
                  : 'This usually takes about a minute. You can wait here or come back later.'}
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            {failed ? (
              <>
                <Button type="button" onClick={handleRetry} disabled={retryingJob}>
                  <RotateCcw className="size-4" />
                  {retryingJob ? 'Retrying...' : 'Try again'}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={goToSubmission}
                  className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
                >
                  View submission
                </Button>
              </>
            ) : done ? (
              <Button type="button" onClick={goToSubmission} className="h-12 px-8">
                View report
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={goToSubmission}
                className="border-white/20 bg-transparent text-white hover:bg-white/10 hover:text-white"
              >
                View submission
              </Button>
            )}
          </div>
        </section>

        <Card className="rounded-[36px] bg-white">
          <CardContent className="flex min-h-[600px] flex-col items-center justify-center p-10 xl:p-16">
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
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

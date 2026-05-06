'use client'

import { use, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactNode, RefObject } from 'react'
import Link from 'next/link'
import { ArrowUpRight, CheckCircle2, ChevronLeft, ChevronRight, FileText, Layers3, Plus, RotateCcw, UploadCloud, UsersRound, X } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import type { CustomerEvaluationMode } from '@/lib/branches'
import { formatBranchStatus, formatEvaluationMode } from '@/lib/branches'
import { BranchLoaderIcon, PageLoader } from '@/components/page-loader'

type EvaluationReport = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  created_at: string
  criterion_scores?: Record<string, number> | null
  assignment_type?: 'ai' | 'human' | null
  panel_name?: string | null
  judge_name?: string | null
}

type BranchPayload = {
  branch_id: string
  branch_name: string
  branch_notes?: string | null
  branch_order: number
  branch_created_from_deck_id?: string | null
  status: string
  file_url?: string | null
  requested_evaluation_mode: CustomerEvaluationMode
  request_notes?: string | null
  created_at: string
  latest_report: EvaluationReport | null
  reports: EvaluationReport[]
}

type ReviewerOption = {
  reviewer_id: string
  name: string
  title?: string | null
  firm?: string | null
  expertise?: string | null
  personality?: string | null
  investment_strategy?: string | null
  years_in_vc?: number | null
}

type ReviewerSelection = 'random' | 'manual'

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

type SubmissionPayload = {
  submission_id: string
  title: string
  track?: string | null
  created_at: string
}

function safeFilePart(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

function formatScore(score?: number | null) {
  return score === null || score === undefined ? '-' : score.toFixed(1)
}

function getReportReviewer(report: EvaluationReport) {
  if (report.judge_name) return report.judge_name
  if (report.assignment_type === 'human') return 'Human reviewer'
  if (report.assignment_type === 'ai') return 'AI evaluator'
  return 'Evaluator'
}

function pdfPreviewUrl(url?: string | null, page = 1) {
  if (!url) return null
  const separator = url.includes('#') ? '&' : '#'
  return `${url}${separator}page=${page}&view=FitH&toolbar=0&navpanes=0&scrollbar=0`
}

export default function EntrepreneurSubmissionDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const resolvedParams = use(params)
  const inputRef = useRef<HTMLInputElement>(null)
  const { checking, authorized } = useRequireRole(['entrepreneur'])

  const [submission, setSubmission] = useState<SubmissionPayload | null>(null)
  const [branches, setBranches] = useState<BranchPayload[]>([])
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null)
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showAddBranch, setShowAddBranch] = useState(false)
  const [branchName, setBranchName] = useState('')
  const [branchNotes, setBranchNotes] = useState('')
  const [branchFile, setBranchFile] = useState<File | null>(null)
  const [addingBranch, setAddingBranch] = useState(false)
  const [runningBranchId, setRunningBranchId] = useState<string | null>(null)
  const [showDeckPanel, setShowDeckPanel] = useState(false)
  const [showBranchesPanel, setShowBranchesPanel] = useState(false)
  const [showEvaluationPanel, setShowEvaluationPanel] = useState(false)
  const [reviewers, setReviewers] = useState<ReviewerOption[]>([])
  const [advancedResearch, setAdvancedResearch] = useState(false)
  const [reviewerSelection, setReviewerSelection] = useState<ReviewerSelection>('random')
  const [selectedReviewerIds, setSelectedReviewerIds] = useState<string[]>([])
  const [useDifferentJudges, setUseDifferentJudges] = useState(false)
  const [evaluationNotes, setEvaluationNotes] = useState('')
  const [activeJobId, setActiveJobId] = useState<string | null>(null)
  const [activeJob, setActiveJob] = useState<EvaluationJobPayload | null>(null)
  const [jobEvents, setJobEvents] = useState<EvaluationJobEvent[]>([])
  const [retryingJob, setRetryingJob] = useState(false)

  const loadSubmission = async () => {
    try {
      const response = await authFetch(`/api/entrepreneur/submissions/${resolvedParams.id}`)
      if (!response.ok) throw new Error('Failed to load submission')
      const payload = await response.json()
      const nextBranches = payload.branches || []
      setSubmission(payload.submission || null)
      setBranches(nextBranches)
      setSelectedBranchId((current) => current || nextBranches[nextBranches.length - 1]?.branch_id || null)
    } catch {
      setSubmission(null)
      setBranches([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!authorized) return
    loadSubmission()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized, resolvedParams.id])

  useEffect(() => {
    if (!authorized) return

    authFetch('/api/entrepreneur/reviewers')
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('Failed to load reviewers')))
      .then((payload) => setReviewers(payload.data || []))
      .catch(() => setReviewers([]))
  }, [authorized])

  const selectedBranch = useMemo(
    () => branches.find((branch) => branch.branch_id === selectedBranchId) || branches[0] || null,
    [branches, selectedBranchId]
  )

  const selectedReport = useMemo(() => {
    if (!selectedBranch) return null
    return selectedBranch.reports.find((report) => report.evaluation_id === selectedReportId) || selectedBranch.reports[0] || null
  }, [selectedBranch, selectedReportId])

  useEffect(() => {
    setSelectedReportId(null)
  }, [selectedBranchId])

  const summary = useMemo(() => {
    const scored = branches.filter((branch) => branch.latest_report)
    const allReports = branches.flatMap((branch) => branch.reports)
    const best = scored.reduce<BranchPayload | null>((current, branch) => {
      if (!current) return branch
      return (branch.latest_report?.overall_score || 0) > (current.latest_report?.overall_score || 0) ? branch : current
    }, null)

    return {
      fileCount: branches.length,
      totalReportCount: allReports.length,
      best,
    }
  }, [branches])

  const versionSummary = useMemo(() => {
    const reports = selectedBranch?.reports || []
    const scoreTotal = reports.reduce((sum, r) => sum + r.overall_score, 0)
    const passCount = reports.filter((r) => r.pass_fail).length
    return {
      reportCount: reports.length,
      averageScore: reports.length ? scoreTotal / reports.length : null,
      passRate: reports.length ? `${passCount}/${reports.length}` : '-',
      passPercent: reports.length ? `${Math.round((passCount / reports.length) * 100)}%` : '-',
    }
  }, [selectedBranch])

  const resetBranchForm = () => {
    setBranchName('')
    setBranchNotes('')
    setBranchFile(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const handleAddBranch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!branchName.trim()) {
      toast.error('Name this version')
      return
    }
    if (!branchFile) {
      toast.error('Choose a PDF')
      return
    }

    setAddingBranch(true)
    try {
      const extension = branchFile.name.split('.').pop() || 'pdf'
      const baseName = branchFile.name.replace(`.${extension}`, '')
      const fileName = `customer-versions/${resolvedParams.id}/${Date.now()}-${safeFilePart(baseName)}.${extension}`

      const { error: uploadError } = await supabase.storage
        .from('pitch-decks')
        .upload(fileName, branchFile)

      if (uploadError) {
        throw new Error(uploadError.message || 'Upload failed')
      }

      const { data: urlData } = supabase.storage
        .from('pitch-decks')
        .getPublicUrl(fileName)

      const response = await authFetch(`/api/entrepreneur/submissions/${resolvedParams.id}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version_name: branchName.trim(),
          notes: branchNotes.trim() || null,
          file_url: urlData.publicUrl,
          requested_evaluation_mode: 'ai',
        }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || 'Could not create version')
      }

      const payload = await response.json()
      resetBranchForm()
      setShowAddBranch(false)
      setSelectedBranchId(payload.version_id)
      setAdvancedResearch(false)
      setReviewerSelection('random')
      setSelectedReviewerIds([])
      setUseDifferentJudges(false)
      setEvaluationNotes('')
      await loadSubmission()
      setShowEvaluationPanel(true)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not create version'
      toast.error(message)
    } finally {
      setAddingBranch(false)
    }
  }

  const loadEvaluationJob = async (jobId: string) => {
    const response = await authFetch(`/api/entrepreneur/evaluation-jobs/${jobId}`)
    if (!response.ok) throw new Error('Failed to load evaluation progress')
    const payload = await response.json()
    setActiveJob(payload.job || null)
    setJobEvents(payload.events || [])
    return payload.job as EvaluationJobPayload | null
  }

  useEffect(() => {
    if (!activeJobId) return
    if (activeJob?.status === 'completed' || activeJob?.status === 'failed' || activeJob?.status === 'partial') return
    let cancelled = false

    const tick = async () => {
      try {
        const job = await loadEvaluationJob(activeJobId)
        if (!job || cancelled) return
        if (job.status === 'completed' || job.status === 'partial') {
          await loadSubmission()
        }
      } catch {
        if (!cancelled) {
          toast.error('Could not refresh evaluation progress')
        }
      }
    }

    tick()
    const interval = window.setInterval(() => {
      if (activeJob?.status === 'completed' || activeJob?.status === 'failed' || activeJob?.status === 'partial') {
        window.clearInterval(interval)
        return
      }
      tick()
    }, 2500)

    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeJobId, activeJob?.status])

  const handleRunEvaluation = async (branchId: string) => {
    if (reviewerSelection === 'manual' && selectedReviewerIds.length !== 3) {
      toast.error('Choose exactly 3 judges')
      return
    }

    setRunningBranchId(branchId)
    try {
      const response = await authFetch(`/api/entrepreneur/versions/${branchId}/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: advancedResearch ? 'research' : 'standard',
          reviewer_selection: reviewerSelection,
          judge_ids: reviewerSelection === 'manual' ? selectedReviewerIds : [],
          avoid_previous_judges: useDifferentJudges,
          user_notes: evaluationNotes.trim() || null,
        }),
      })

      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(payload.error || 'Could not run evaluation')
      }

      setActiveJobId(payload.job_id)
      setActiveJob({
        job_id: payload.job_id,
        status: payload.status || 'queued',
        current_step: 'preparing',
      })
      setJobEvents([
        {
          event_id: `local-${payload.job_id}`,
          step: 'preparing',
          status: 'running',
          message: 'Preparing your evaluation',
          created_at: new Date().toISOString(),
        },
      ])
      setShowEvaluationPanel(false)
      toast.success(payload.message || 'Evaluation started')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not run evaluation'
      toast.error(message)
    } finally {
      setRunningBranchId(null)
    }
  }

  const handleRetryEvaluation = async () => {
    if (!activeJobId) return

    setRetryingJob(true)
    try {
      const response = await authFetch(`/api/entrepreneur/evaluation-jobs/${activeJobId}/retry`, {
        method: 'POST',
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(payload.error || 'Could not retry evaluation')
      }

      setActiveJob({
        job_id: activeJobId,
        status: 'queued',
        current_step: 'preparing',
      })
      setJobEvents([
        {
          event_id: `retry-${activeJobId}`,
          step: 'preparing',
          status: 'running',
          message: 'Preparing your evaluation',
          created_at: new Date().toISOString(),
        },
      ])
      toast.success(payload.message || 'Evaluation retry started')
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not retry evaluation'
      toast.error(message)
    } finally {
      setRetryingJob(false)
    }
  }

  if (checking) {
    return <PageLoader label="Opening submission" />
  }

  if (!authorized) {
    return null
  }

  if (loading) {
    return <PageLoader label="Loading submission" />
  }

  if (!submission) {
    return (
      <div className="min-h-screen bg-[#fbfcf8] px-6 py-8">
        <div className="mx-auto max-w-4xl">
          <p className="mb-4 text-sm font-semibold text-[#454745]">Submission not found.</p>
          <Link href="/entrepreneur/submissions">
            <Button variant="outline">Back to submissions</Button>
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] px-6 py-6 text-[#0e0f0c] sm:px-8 lg:px-10">
      <div className="mx-auto w-full max-w-[1760px] space-y-5">
        <header className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-end gap-4">
                <h1 className="truncate text-4xl font-black tracking-normal md:text-5xl">{submission.title}</h1>
                <Badge variant="outline">{summary.fileCount} versions</Badge>
                <Badge variant="outline">{summary.totalReportCount} assessments</Badge>
              </div>
              <div className="mt-2 text-sm font-bold text-[#454745]">
                {selectedBranch ? `${selectedBranch.branch_name} · ${formatEvaluationMode(selectedBranch.requested_evaluation_mode)}` : 'No version selected'}
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button variant="outline" onClick={() => setShowDeckPanel(true)} disabled={!selectedBranch?.file_url}>
                <FileText className="size-4" />
                Deck
              </Button>
              <Button variant="outline" onClick={() => setShowBranchesPanel(true)}>
                <Layers3 className="size-4" />
                Versions
              </Button>
              <Button variant="outline" onClick={() => setShowAddBranch(true)}>
                <Plus className="size-4" />
                New version
              </Button>
              {selectedBranch && selectedBranch.requested_evaluation_mode !== 'human' ? (
                <Button
                  onClick={() => setShowEvaluationPanel(true)}
                  disabled={runningBranchId === selectedBranch.branch_id || selectedBranch.status === 'evaluating'}
                >
                  {runningBranchId === selectedBranch.branch_id
                    ? 'Starting...'
                    : selectedBranch.latest_report
                      ? 'Re-evaluate'
                      : 'Run evaluation'}
                </Button>
              ) : selectedBranch && selectedBranch.requested_evaluation_mode === 'human' ? (
                <Button variant="outline" disabled>
                  Awaiting human review
                </Button>
              ) : null}
            </div>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3 xl:grid-cols-6">
            <OverviewMetric label="Average score" value={formatScore(versionSummary.averageScore)} />
            <OverviewMetric label="Pass rate" value={versionSummary.passPercent} detail={versionSummary.reportCount ? versionSummary.passRate : undefined} />
            <OverviewMetric label="Assessments" value={String(versionSummary.reportCount)} />
            <OverviewMetric label="Versions" value={String(summary.fileCount)} />
            <OverviewMetric label="Request type" value={selectedBranch ? formatEvaluationMode(selectedBranch.requested_evaluation_mode) : '-'} />
            <OverviewMetric label="Best version" value={summary.best?.branch_name || '-'} />
          </div>
        </header>

        {showAddBranch ? (
          <AddFilePanel
            branchName={branchName}
            branchNotes={branchNotes}
            branchFile={branchFile}
            inputRef={inputRef}
            addingBranch={addingBranch}
            onNameChange={setBranchName}
            onNotesChange={setBranchNotes}
            onFileChange={setBranchFile}
            onCancel={() => setShowAddBranch(false)}
            onSubmit={handleAddBranch}
          />
        ) : null}

        {showEvaluationPanel && selectedBranch ? (
          <EvaluationSetupPanel
            version={selectedBranch}
            judges={reviewers}
            advancedResearch={advancedResearch}
            judgeSelection={reviewerSelection}
            selectedJudgeIds={selectedReviewerIds}
            useDifferentJudges={useDifferentJudges}
            hasPreviousVersionsEvaluated={branches.some(
              (b) => b.branch_id !== selectedBranch.branch_id && b.latest_report !== null
            )}
            notes={evaluationNotes}
            starting={runningBranchId === selectedBranch.branch_id}
            onAdvancedResearchChange={setAdvancedResearch}
            onJudgeSelectionChange={setReviewerSelection}
            onSelectedJudgeIdsChange={setSelectedReviewerIds}
            onUseDifferentJudgesChange={setUseDifferentJudges}
            onNotesChange={setEvaluationNotes}
            onCancel={() => setShowEvaluationPanel(false)}
            onStart={() => handleRunEvaluation(selectedBranch.branch_id)}
          />
        ) : null}

        {activeJob ? (
          <EvaluationProgressPanel
            job={activeJob}
            events={jobEvents}
            retrying={retryingJob}
            onRetry={handleRetryEvaluation}
            onClose={() => {
              setActiveJob(null)
              setActiveJobId(null)
              setJobEvents([])
            }}
          />
        ) : null}

        {selectedBranch ? (
          <ReportWorkspace
            branch={selectedBranch}
            selectedReport={selectedReport}
            selectedReportId={selectedReport?.evaluation_id || null}
            onReportSelect={setSelectedReportId}
          />
        ) : (
          <Card className="rounded-[28px]">
            <CardContent className="p-6 text-sm font-semibold text-[#454745]">
              Create a version to start.
            </CardContent>
          </Card>
        )}

        {showDeckPanel ? (
          <PanelOverlay title="Deck pages" onClose={() => setShowDeckPanel(false)}>
            <DeckPagesPanel branch={selectedBranch} report={selectedReport} />
          </PanelOverlay>
        ) : null}

        {showBranchesPanel ? (
          <PanelOverlay title="Versions" onClose={() => setShowBranchesPanel(false)}>
            <BranchRail
              branches={branches}
              selectedBranchId={selectedBranch?.branch_id || null}
              onSelect={(branchId) => {
                setSelectedBranchId(branchId)
                setShowBranchesPanel(false)
              }}
            />
          </PanelOverlay>
        ) : null}
      </div>
    </div>
  )
}

function Modal({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      style={{ background: 'rgba(14,15,12,0.55)', backdropFilter: 'blur(6px)' }}
    >
      <div className="relative w-full max-w-[640px] overflow-hidden rounded-[32px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-5 top-5 grid size-9 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] transition hover:bg-[#e2f6d5] hover:text-[#0e0f0c]"
        >
          <X className="size-4" />
        </button>
        {children}
      </div>
    </div>
  )
}

function AddFilePanel({
  branchName,
  branchNotes,
  branchFile,
  inputRef,
  addingBranch,
  onNameChange,
  onNotesChange,
  onFileChange,
  onCancel,
  onSubmit,
}: {
  branchName: string
  branchNotes: string
  branchFile: File | null
  inputRef: RefObject<HTMLInputElement | null>
  addingBranch: boolean
  onNameChange: (value: string) => void
  onNotesChange: (value: string) => void
  onFileChange: (file: File | null) => void
  onCancel: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  return (
    <Modal onClose={onCancel}>
      <div className="p-8">
        <p className="text-xs font-black uppercase tracking-widest text-[#454745]">New version</p>
        <h2 className="mt-2 text-3xl font-black leading-tight text-[#0e0f0c]">Add a revised pitch</h2>
        <p className="mt-2 text-sm font-semibold text-[#454745]">
          Each version is tracked separately so you can compare results over time.
        </p>

        <form className="mt-7 space-y-5" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label htmlFor="branchName" className="text-sm font-black">Version label</Label>
            <Input
              id="branchName"
              value={branchName}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Investor revision, seed deck, technical pitch..."
              className="h-12 rounded-2xl px-4 text-sm font-semibold"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="branchNotes" className="text-sm font-black">What changed</Label>
            <Input
              id="branchNotes"
              value={branchNotes}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="What did you improve or update in this version?"
              className="h-12 rounded-2xl px-4 text-sm font-semibold"
            />
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-black">Revised PDF</Label>
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => onFileChange(e.target.files?.[0] || null)}
            />
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex w-full items-center justify-between gap-4 rounded-[22px] border border-dashed border-[rgba(14,15,12,0.22)] bg-[#fbfcf8] px-5 py-4 text-left transition hover:border-[#9fe870] hover:bg-[#f2fde8]"
            >
              <div className="min-w-0">
                <div className="truncate text-base font-black text-[#0e0f0c]">
                  {branchFile ? branchFile.name : 'Choose a PDF'}
                </div>
                <div className="mt-0.5 text-xs font-bold text-[#454745]">
                  {branchFile ? `${(branchFile.size / 1024 / 1024).toFixed(2)} MB` : 'Upload the updated pitch deck file'}
                </div>
              </div>
              <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
                <UploadCloud className="size-5" />
              </div>
            </button>
          </div>

          <div className="flex gap-3 border-t border-[rgba(14,15,12,0.10)] pt-5">
            <Button type="submit" disabled={addingBranch} className="h-12 flex-1 text-base">
              {addingBranch ? 'Creating...' : 'Create version'}
            </Button>
            <Button type="button" variant="outline" onClick={onCancel} className="h-12 px-6 text-base">
              Cancel
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  )
}

function OverviewMetric({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="min-w-0 rounded-[18px] bg-[#fbfcf8] p-4">
      <div className="text-xs font-black uppercase text-[#454745]">{label}</div>
      <div className="mt-2 truncate text-2xl font-black leading-none text-[#0e0f0c]">{value}</div>
      {detail ? <div className="mt-1 text-xs font-bold text-[#454745]">{detail} recommended</div> : null}
    </div>
  )
}

function PanelOverlay({
  title,
  children,
  onClose,
}: {
  title: string
  children: ReactNode
  onClose: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 bg-[#0e0f0c]/45 p-4 backdrop-blur-sm sm:p-6">
      <div className="ml-auto flex h-full w-full max-w-[720px] flex-col overflow-hidden rounded-[28px] bg-[#fbfcf8] shadow-[rgba(14,15,12,0.22)_0_24px_70px]">
        <div className="flex items-center justify-between border-b border-[rgba(14,15,12,0.10)] bg-white px-5 py-4">
          <h2 className="text-xl font-black">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="grid size-10 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-white text-[#0e0f0c] shadow-sm transition hover:bg-[#e2f6d5]"
            aria-label={`Close ${title}`}
          >
            <X className="size-5" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {children}
        </div>
      </div>
    </div>
  )
}

function BranchRail({
  branches,
  selectedBranchId,
  onSelect,
}: {
  branches: BranchPayload[]
  selectedBranchId: string | null
  onSelect: (branchId: string) => void
}) {
  return (
    <Card className="rounded-[24px] bg-white">
      <CardContent className="p-4">
        <div className="flex items-center gap-2">
          <Layers3 className="size-4 text-[#454745]" />
          <h2 className="text-base font-black">Versions</h2>
        </div>
        <div className="mt-4 space-y-2">
          {branches.map((branch, index) => {
            const selected = selectedBranchId === branch.branch_id
            const score = branch.latest_report?.overall_score ?? null
            return (
              <button
                key={branch.branch_id}
                type="button"
                onClick={() => onSelect(branch.branch_id)}
                className={`flex w-full items-center gap-3 rounded-[18px] border p-3 text-left transition ${
                  selected
                    ? 'border-[#0e0f0c] bg-[#0e0f0c] text-white'
                    : 'border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                }`}
              >
                <span className={`grid size-7 shrink-0 place-items-center rounded-full text-xs font-black ${
                  selected ? 'bg-[#9fe870] text-[#163300]' : 'bg-[#e2f6d5] text-[#163300]'
                }`}>
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-black">{branch.branch_name}</span>
                  <span className={`mt-0.5 block truncate text-xs font-bold ${selected ? 'text-white/60' : 'text-[#454745]'}`}>
                    {formatBranchStatus(branch.status)}
                  </span>
                </span>
                <span className={`shrink-0 text-base font-black ${selected ? 'text-[#9fe870]' : 'text-[#0e0f0c]'}`}>
                  {formatScore(score)}
                </span>
              </button>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}

function EvaluationSetupPanel({
  version,
  judges,
  advancedResearch,
  judgeSelection,
  selectedJudgeIds,
  useDifferentJudges,
  hasPreviousVersionsEvaluated,
  notes,
  starting,
  onAdvancedResearchChange,
  onJudgeSelectionChange,
  onSelectedJudgeIdsChange,
  onUseDifferentJudgesChange,
  onNotesChange,
  onCancel,
  onStart,
}: {
  version: BranchPayload
  judges: ReviewerOption[]
  advancedResearch: boolean
  judgeSelection: ReviewerSelection
  selectedJudgeIds: string[]
  useDifferentJudges: boolean
  hasPreviousVersionsEvaluated: boolean
  notes: string
  starting: boolean
  onAdvancedResearchChange: (value: boolean) => void
  onJudgeSelectionChange: (selection: ReviewerSelection) => void
  onSelectedJudgeIdsChange: (ids: string[]) => void
  onUseDifferentJudgesChange: (value: boolean) => void
  onNotesChange: (value: string) => void
  onCancel: () => void
  onStart: () => void
}) {
  const isReEvaluation = Boolean(version.latest_report)
  const showDifferentJudgesOption = (isReEvaluation || hasPreviousVersionsEvaluated) && judgeSelection === 'random'

  const toggleJudge = (id: string) => {
    if (selectedJudgeIds.includes(id)) {
      onSelectedJudgeIdsChange(selectedJudgeIds.filter((j) => j !== id))
      return
    }
    if (selectedJudgeIds.length >= 3) return
    onSelectedJudgeIdsChange([...selectedJudgeIds, id])
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 py-10 sm:p-8"
      style={{ background: 'rgba(14,15,12,0.55)', backdropFilter: 'blur(6px)' }}
    >
      <div className="relative w-full max-w-[680px] overflow-hidden rounded-[32px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px]">
        <button
          type="button"
          onClick={onCancel}
          aria-label="Close"
          className="absolute right-5 top-5 grid size-9 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] transition hover:bg-[#e2f6d5] hover:text-[#0e0f0c]"
        >
          <X className="size-4" />
        </button>

        <div className="p-8">
          <p className="text-xs font-black uppercase tracking-widest text-[#454745]">
            {isReEvaluation ? 'Re-evaluate' : 'Evaluation setup'} · {version.branch_name}
          </p>
          <h2 className="mt-2 text-3xl font-black leading-tight text-[#0e0f0c]">
            {isReEvaluation ? 'Re-evaluate this version' : 'Start evaluation'}
          </h2>

          <div className="mt-7 space-y-5">
            {/* Judge selection */}
            <div className="space-y-2">
              <div className="text-sm font-black text-[#0e0f0c]">Judge selection</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => onJudgeSelectionChange('random')}
                  className={`rounded-[18px] border p-4 text-left transition ${
                    judgeSelection === 'random'
                      ? 'border-[#163300] bg-[#0e0f0c] text-white'
                      : 'border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                  }`}
                >
                  <div className="text-sm font-black">Auto-select 3 judges</div>
                  <p className={`mt-0.5 text-xs font-semibold ${judgeSelection === 'random' ? 'text-white/65' : 'text-[#454745]'}`}>
                    Balanced selection with workload awareness.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => onJudgeSelectionChange('manual')}
                  className={`rounded-[18px] border p-4 text-left transition ${
                    judgeSelection === 'manual'
                      ? 'border-[#163300] bg-[#0e0f0c] text-white'
                      : 'border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                  }`}
                >
                  <div className="text-sm font-black">Choose judges</div>
                  <p className={`mt-0.5 text-xs font-semibold ${judgeSelection === 'manual' ? 'text-white/65' : 'text-[#454745]'}`}>
                    Pick exactly 3 judges from the panel.
                  </p>
                </button>
              </div>
            </div>

            {/* Judge cards */}
            {judgeSelection === 'manual' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-black text-[#0e0f0c]">Select judges</div>
                  <div className="text-xs font-bold text-[#454745]">{selectedJudgeIds.length}/3 selected</div>
                </div>
                <div className="grid max-h-64 gap-2 overflow-y-auto sm:grid-cols-2">
                  {judges.length === 0 ? (
                    <div className="col-span-2 rounded-[16px] bg-[#fbfcf8] p-4 text-sm font-semibold text-[#454745]">
                      Judges not available. Use auto-select or try again.
                    </div>
                  ) : judges.map((judge) => {
                    const selected = selectedJudgeIds.includes(judge.reviewer_id)
                    const disabled = !selected && selectedJudgeIds.length >= 3
                    const expertiseTags = judge.expertise
                      ? judge.expertise.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 2)
                      : []
                    return (
                      <button
                        key={judge.reviewer_id}
                        type="button"
                        onClick={() => toggleJudge(judge.reviewer_id)}
                        disabled={disabled}
                        className={`rounded-[16px] border p-3 text-left transition ${
                          selected
                            ? 'border-[#163300] bg-[#9fe870] text-[#163300]'
                            : disabled
                              ? 'cursor-not-allowed border-[rgba(14,15,12,0.08)] bg-[#fbfcf8] opacity-40'
                              : 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-black">{judge.name}</div>
                            <div className={`mt-0.5 truncate text-xs font-bold ${selected ? 'text-[#163300]/70' : 'text-[#454745]'}`}>
                              {[judge.title, judge.firm].filter(Boolean).join(' · ') || 'Judge'}
                            </div>
                          </div>
                          {selected && <CheckCircle2 className="size-4 shrink-0 text-[#163300]" />}
                        </div>
                        {judge.personality && (
                          <div className={`mt-1 text-xs font-semibold ${selected ? 'text-[#163300]/70' : 'text-[#454745]'}`}>
                            {judge.personality}{judge.years_in_vc ? ` · ${judge.years_in_vc}yr VC` : ''}
                          </div>
                        )}
                        {expertiseTags.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {expertiseTags.map((tag) => (
                              <span
                                key={tag}
                                className={`rounded-full px-2 py-0.5 text-xs font-black ${
                                  selected ? 'bg-[#163300]/15 text-[#163300]' : 'bg-white text-[#454745]'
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

            {/* Use different judges */}
            {showDifferentJudgesOption && (
              <label className="flex cursor-pointer items-start gap-3 rounded-[18px] bg-[#fbfcf8] p-4 transition hover:bg-[#f2fde8]">
                <input
                  type="checkbox"
                  checked={useDifferentJudges}
                  onChange={(e) => onUseDifferentJudgesChange(e.target.checked)}
                  className="mt-0.5 size-4 accent-[#9fe870]"
                />
                <div>
                  <div className="text-sm font-black text-[#0e0f0c]">Use fresh judges</div>
                  <p className="mt-0.5 text-xs font-semibold text-[#454745]">
                    Avoids judges who already evaluated any previous version of this pitch.
                  </p>
                </div>
              </label>
            )}

            {/* Advanced research */}
            <label className="flex cursor-pointer items-start gap-3 rounded-[18px] border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] p-4 transition hover:border-[#9fe870] hover:bg-[#f2fde8]">
              <input
                type="checkbox"
                checked={advancedResearch}
                onChange={(e) => onAdvancedResearchChange(e.target.checked)}
                className="mt-0.5 size-4 accent-[#9fe870]"
              />
              <div>
                <div className="text-sm font-black text-[#0e0f0c]">Advanced research</div>
                <p className="mt-0.5 text-xs font-semibold text-[#454745]">
                  Checks market, competitors, and external context before judges score. Takes a bit longer.
                </p>
              </div>
            </label>

            {/* Notes */}
            <div className="space-y-2">
              <Label htmlFor="evalNotes" className="text-sm font-black">Notes for judges</Label>
              <Textarea
                id="evalNotes"
                value={notes}
                onChange={(e) => onNotesChange(e.target.value)}
                placeholder="Add context, instructions, or areas you want judges to focus on."
                rows={3}
                className="rounded-[16px] px-4 py-3 text-sm font-semibold"
              />
            </div>

            {/* Actions */}
            <div className="flex gap-3 border-t border-[rgba(14,15,12,0.10)] pt-5">
              <Button
                type="button"
                onClick={onStart}
                disabled={starting || (judgeSelection === 'manual' && selectedJudgeIds.length !== 3)}
                className="h-12 flex-1 text-base"
              >
                {starting ? 'Starting...' : 'Start evaluation'}
              </Button>
              <Button type="button" variant="outline" onClick={onCancel} className="h-12 px-6 text-base">
                Cancel
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

function EvaluationProgressPanel({
  job,
  events,
  retrying,
  onRetry,
  onClose,
}: {
  job: EvaluationJobPayload
  events: EvaluationJobEvent[]
  retrying: boolean
  onRetry: () => void
  onClose: () => void
}) {
  const done = job.status === 'completed' || job.status === 'partial'
  const failed = job.status === 'failed'
  const canClose = done || failed

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6"
      style={{ background: 'rgba(14,15,12,0.55)', backdropFilter: 'blur(6px)' }}
    >
      <div className="relative w-full max-w-[480px] overflow-hidden rounded-[32px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px]">
        {canClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-5 top-5 grid size-9 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] transition hover:bg-[#e2f6d5] hover:text-[#0e0f0c]"
          >
            <X className="size-4" />
          </button>
        )}

        <div className="flex flex-col items-center px-8 pb-8 pt-10">
          {failed ? (
            <div className="grid size-20 place-items-center rounded-full bg-red-50">
              <span className="text-4xl font-black text-red-500">✕</span>
            </div>
          ) : done ? (
            <div className="grid size-20 place-items-center rounded-full bg-[#e2f6d5]">
              <CheckCircle2 className="size-10 text-[#163300]" />
            </div>
          ) : (
            <BranchLoaderIcon sizeClassName="size-20" />
          )}

          <p className="mt-5 text-xs font-black uppercase tracking-widest text-[#454745]">
            {failed ? 'Failed' : done ? 'Complete' : 'Running'}
          </p>
          <p className="mt-1.5 text-center text-xl font-black text-[#0e0f0c]">
            {done
              ? 'Your report is ready'
              : failed
                ? 'Evaluation stopped'
                : job.current_step.replace(/_/g, ' ')}
          </p>
          {failed && job.error_message && (
            <p className="mt-2 text-center text-sm font-semibold text-[#454745]">
              {job.error_message}
            </p>
          )}
          {!failed && !done && (
            <p className="mt-2 text-center text-xs font-semibold text-[#454745]">
              This usually takes about a minute.
            </p>
          )}

          {events.length > 0 && (
            <div className="mt-7 w-full space-y-2 rounded-[18px] bg-[#fbfcf8] p-4">
              {events.map((event) => (
                <div key={event.event_id} className="flex items-center gap-3">
                  <span className={`size-2 shrink-0 rounded-full ${
                    event.status === 'failed'
                      ? 'bg-red-500'
                      : event.status === 'completed'
                        ? 'bg-[#9fe870]'
                        : 'animate-pulse bg-[#454745]'
                  }`} />
                  <span className={`flex-1 text-sm font-semibold ${
                    event.status === 'failed' ? 'text-red-600' : event.status === 'completed' ? 'text-[#163300]' : 'text-[#0e0f0c]'
                  }`}>
                    {event.message}
                  </span>
                  <span className={`shrink-0 text-xs font-black ${
                    event.status === 'failed' ? 'text-red-400' : event.status === 'completed' ? 'text-[#9fe870]' : 'text-[#454745]'
                  }`}>
                    {event.status === 'completed' ? 'Done' : event.status === 'failed' ? 'Error' : '...'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {(done || failed) && (
            <div className="mt-6 flex w-full gap-3">
              {failed && (
                <Button type="button" onClick={onRetry} disabled={retrying} className="h-11 flex-1">
                  <RotateCcw className="size-4" />
                  {retrying ? 'Retrying...' : 'Try again'}
                </Button>
              )}
              <Button
                type="button"
                variant={failed ? 'outline' : 'default'}
                onClick={onClose}
                className="h-11 flex-1"
              >
                {done ? 'View report' : 'Close'}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function ReportWorkspace({
  branch,
  selectedReport,
  selectedReportId,
  onReportSelect,
}: {
  branch: BranchPayload
  selectedReport: EvaluationReport | null
  selectedReportId: string | null
  onReportSelect: (reportId: string) => void
}) {
  if (branch.reports.length === 0) {
    return (
      <Card className="rounded-[28px] bg-white">
        <CardContent className="p-8">
          <h2 className="text-2xl font-black">Evaluation report</h2>
          <p className="mt-2 text-sm font-semibold text-[#454745]">
            No report has been generated for this version yet.
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="rounded-[28px] bg-white">
      <CardContent className="p-5">
        <div className="flex flex-col gap-4 border-b border-[rgba(14,15,12,0.10)] pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-black">Evaluation report</h2>
              <Badge variant="outline">{branch.branch_name}</Badge>
              <Badge variant="outline">{formatBranchStatus(branch.status)}</Badge>
            </div>
            <p className="mt-1 max-w-3xl text-sm font-semibold text-[#454745]">
              Summary, criteria, and reviewer notes for the selected pitch.
            </p>
          </div>
          <div className="flex max-w-full gap-2 overflow-x-auto">
            {branch.reports.map((report, index) => {
              const selected = (selectedReportId || branch.reports[0]?.evaluation_id) === report.evaluation_id
              const reviewer = getReportReviewer(report)
              return (
                <button
                  key={report.evaluation_id}
                  type="button"
                  onClick={() => onReportSelect(report.evaluation_id)}
                  className={`shrink-0 rounded-full px-4 py-2 text-xs font-black transition ${
                    selected ? 'bg-[#0e0f0c] text-white' : 'bg-[#fbfcf8] text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
                  }`}
                >
                  {reviewer === 'Evaluator' ? `Review ${index + 1}` : reviewer}
                  <span className={selected ? 'ml-2 text-[#9fe870]' : 'ml-2 text-[#0e0f0c]'}>
                    {formatScore(report.overall_score)}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {selectedReport ? <EvaluationReportView report={selectedReport} /> : null}
      </CardContent>
    </Card>
  )
}

function EvaluationReportView({ report }: { report: EvaluationReport }) {
  return (
    <div className="pt-5">
      <EvaluationSummary report={report} />
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
        <OverallScorePanel report={report} />
        <div className="space-y-4">
          <CriteriaOverview scores={report.criterion_scores} />
          <div className="grid gap-4 xl:grid-cols-3">
            <ReportText title="Strengths" value={report.feedback_pros} />
            <ReportText title="Concerns" value={report.feedback_cons} />
            <ReportText title="Recommendations" value={report.feedback_recommendations} />
          </div>
        </div>
      </div>
    </div>
  )
}

function EvaluationSummary({ report }: { report: EvaluationReport }) {
  const rows = getCriterionRows(report.criterion_scores)
  const strongest = rows[0]
  const weakest = rows[rows.length - 1]
  const average = rows.length
    ? rows.reduce((sum, [, value]) => sum + value, 0) / rows.length
    : null

  return (
    <section className="mb-4 rounded-[24px] bg-[#fbfcf8] p-4">
      <div className="text-sm font-black text-[#454745]">Evaluation summary</div>
      <div className="mt-3 grid gap-3 md:grid-cols-4">
        <MetricSummary label="Decision" value={report.pass_fail ? 'Recommended' : 'Not recommended'} />
        <MetricSummary label="Criteria average" value={formatScore(average)} />
        <MetricSummary label="Strongest signal" value={strongest ? strongest[0].replace(/_/g, ' ') : '-'} />
        <MetricSummary label="Needs review" value={weakest ? weakest[0].replace(/_/g, ' ') : '-'} />
      </div>
    </section>
  )
}

function getCriterionRows(scores?: Record<string, number> | null) {
  return Object.entries(scores || {})
    .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
    .sort((a, b) => b[1] - a[1])
}

function OverallScorePanel({ report }: { report: EvaluationReport }) {
  return (
    <div className="rounded-[28px] bg-[#0e0f0c] p-6 text-white">
      <div className="text-sm font-black text-white/55">Overall score</div>
      <div className="mt-5 flex justify-center">
        <ScoreDonut score={report.overall_score} sizeClassName="size-44" valueClassName="text-5xl" />
      </div>
      <Badge className="mt-5 bg-[#9fe870] text-[#163300] hover:bg-[#9fe870]">
        {report.pass_fail ? 'Recommended' : 'Not recommended'}
      </Badge>
      <div className="mt-5 space-y-2 text-sm font-bold text-white/70">
        <div>{new Date(report.created_at).toLocaleString()}</div>
        <div className="flex items-center gap-2">
          <UsersRound className="size-4" />
          {getReportReviewer(report)}
        </div>
        {report.panel_name ? <div>{report.panel_name}</div> : null}
      </div>
    </div>
  )
}

function CriteriaOverview({ scores }: { scores?: Record<string, number> | null }) {
  const rows = getCriterionRows(scores).slice(0, 6)

  if (rows.length === 0) {
    return (
      <div className="rounded-[28px] bg-[#fbfcf8] p-5">
        <div className="text-sm font-black text-[#454745]">Criteria scores</div>
        <p className="mt-2 text-sm font-semibold text-[#454745]">No criterion breakdown is available for this report.</p>
      </div>
    )
  }

  return (
    <div className="rounded-[28px] bg-[#fbfcf8] p-5">
      <div className="flex items-center justify-between">
        <div className="text-sm font-black text-[#454745]">Criteria scores</div>
        <div className="text-xs font-bold text-[#454745]">out of 10</div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-h-28 items-center gap-4 rounded-[22px] bg-white p-4">
            <ScoreDonut score={value} sizeClassName="size-20 shrink-0" valueClassName="text-xl" />
            <div className="min-w-0">
              <div className="truncate text-sm font-black capitalize text-[#0e0f0c]">
                {label.replace(/_/g, ' ')}
              </div>
              <div className="mt-1 text-xs font-bold text-[#454745]">
                {value >= 6 ? 'Strong signal' : value >= 5 ? 'Moderate signal' : 'Needs review'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ScoreDonut({
  score,
  sizeClassName,
  valueClassName,
}: {
  score: number
  sizeClassName: string
  valueClassName: string
}) {
  const degrees = Math.min(360, Math.max(0, score * 36))

  return (
    <div
      className={`grid place-items-center rounded-full ${sizeClassName}`}
      style={{ background: `conic-gradient(#9fe870 0deg ${degrees}deg, rgba(255,255,255,0.16) ${degrees}deg 360deg)` }}
    >
      <div className="grid size-[72%] place-items-center rounded-full bg-[#0e0f0c] text-white">
        <div className={`font-black leading-none ${valueClassName}`}>{score.toFixed(1)}</div>
      </div>
    </div>
  )
}

function MetricSummary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white p-3">
      <div className="text-xs font-black uppercase text-[#454745]">{label}</div>
      <div className="mt-1 truncate text-sm font-black capitalize text-[#0e0f0c]">{value}</div>
    </div>
  )
}

function ReportText({ title, value }: { title: string; value?: string | null }) {
  return (
    <section className="min-h-40 rounded-[24px] bg-[#fbfcf8] p-5">
      <div className="text-xs font-black uppercase text-[#454745]">{title}</div>
      <p className="mt-3 text-sm font-semibold leading-6 text-[#0e0f0c]">
        {value || 'No details provided.'}
      </p>
    </section>
  )
}

function DeckPagesPanel({
  branch,
  report,
}: {
  branch: BranchPayload | null
  report: EvaluationReport | null
}) {
  const [page, setPage] = useState(1)
  const previewUrl = pdfPreviewUrl(branch?.file_url, page)

  useEffect(() => {
    setPage(1)
  }, [branch?.branch_id])

  return (
    <Card className="overflow-hidden rounded-[28px] bg-white">
      <CardContent className="p-0">
        <div className="border-b border-[rgba(14,15,12,0.10)] p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-black">Deck pages</h2>
              <p className="mt-1 text-sm font-semibold text-[#454745]">Page-by-page review source.</p>
            </div>
            {branch?.file_url ? (
              <Button asChild variant="outline" size="sm">
                <a href={branch.file_url} target="_blank" rel="noreferrer">
                  <ArrowUpRight className="size-4" />
                  Open
                </a>
              </Button>
            ) : null}
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3">
            <PreviewMetric label="Selected score" value={formatScore(report?.overall_score)} />
            <PreviewMetric label="Page" value={String(page)} />
          </div>
        </div>

        {previewUrl ? (
          <div className="bg-[#0e0f0c] p-3">
            <div className="mb-3 flex items-center justify-between rounded-2xl bg-white/8 px-3 py-2 text-xs font-bold text-white/70">
              <span className="inline-flex items-center gap-2">
                <FileText className="size-4" />
                PDF preview
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page === 1}
                  className="grid size-8 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20 disabled:opacity-35"
                  aria-label="Previous PDF page"
                >
                  <ChevronLeft className="size-4" />
                </button>
                <span className="min-w-14 text-center text-white">Page {page}</span>
                <button
                  type="button"
                  onClick={() => setPage((current) => current + 1)}
                  className="grid size-8 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
                  aria-label="Next PDF page"
                >
                  <ChevronRight className="size-4" />
                </button>
              </div>
            </div>
            <div className="overflow-hidden rounded-[22px]">
              <div className="flex gap-3">
                <div className="h-[260px] min-w-0 flex-1 overflow-hidden rounded-[22px] bg-[#fbfcf8]">
                  <iframe
                    key={`${branch?.branch_id || 'pitch'}-${page}`}
                    title={`${branch?.branch_name || 'Pitch'} PDF page ${page}`}
                    src={previewUrl}
                    scrolling="no"
                    className="pointer-events-none h-full w-full border-0 bg-[#fbfcf8]"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setPage((current) => current + 1)}
                  className="hidden w-16 shrink-0 overflow-hidden rounded-[18px] border border-white/10 bg-white/8 text-left transition hover:bg-white/12 sm:block"
                  aria-label="Preview next PDF page"
                >
                  <div className="grid h-full place-items-center px-2 text-center text-xs font-black text-white/55">
                    Next
                    <span className="mt-1 text-[#9fe870]">Page {page + 1}</span>
                  </div>
                </button>
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between gap-3">
              <div className="inline-flex items-center gap-1 text-xs font-bold text-[#9fe870]">
                <CheckCircle2 className="size-4" />
                Attached
              </div>
              <div className="flex max-w-[220px] gap-2 overflow-x-auto">
                {[Math.max(1, page - 1), page, page + 1, page + 2]
                  .filter((item, index, pages) => pages.indexOf(item) === index)
                  .map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setPage(item)}
                      className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-black transition ${
                        item === page
                          ? 'bg-[#9fe870] text-[#163300]'
                          : 'bg-white/10 text-white/70 hover:bg-white/20 hover:text-white'
                      }`}
                    >
                      {item}
                    </button>
                  ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid h-[420px] place-items-center p-8 text-center text-sm font-semibold text-[#454745]">
            No PDF is attached to this version.
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function PreviewMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-[#fbfcf8] p-3">
      <div className="text-xs font-black uppercase text-[#454745]">{label}</div>
      <div className="mt-1 truncate text-sm font-black">{value}</div>
    </div>
  )
}

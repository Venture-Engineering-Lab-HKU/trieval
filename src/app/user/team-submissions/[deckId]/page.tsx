'use client'

import { use, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, Braces, CheckCircle2, Download, FileText, Layers3, Plus, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { formatJudgeDisplayName, formatJudgeSubtitle } from '@/lib/evaluation/judge-utils'
import { DOCUMENT_UPLOAD_ACCEPT, materialTitle, resolveFileContentType } from '@/lib/workspace/materials'
import { getEvaluationReportModeLabel, getReportModeFromEvidence } from '@/lib/evaluation/evaluation-report-mode'
import { BranchLoaderIcon, PageLoader } from '@/components/layout/page-loader'
import {
  SubmissionFormSection,
  SubmissionOptionCards,
  SubmissionUploadDropzone,
} from '@/components/submissions/submission-wizard'
import {
  SubmissionsEmptyState,
  SubmissionsPageShell,
} from '@/components/submissions/submissions-overview'
import {
  SubmissionDetailDrawer,
  SubmissionDetailFooter,
  SubmissionDetailModal,
} from '@/components/submissions/submission-detail'
import {
  BranchRail,
  DeckModal,
  ReportWorkspace,
  isVideoUrl,
  safeFilePart,
  SubmissionRawDataModal,
} from '@/components/submissions/submission-report-workspace'
import type { BranchPayload, EvaluationReport } from '@/components/submissions/submission-report-workspace'

type ReviewerOption = {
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

type ReviewerSelection = 'random' | 'manual'
type EvaluationDepth = 'fast' | 'detailed'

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
  team_context?: {
    name?: string | null
  } | null
}

export default function UserTeamSubmissionPage({
  params,
}: {
  params: Promise<{ deckId: string }>
}) {
  const resolvedParams = use(params)
  const { checking, authorized } = useRequireRole(['user', 'team_admin', 'admin', 'super_admin'])
  const inputRef = useRef<HTMLInputElement>(null)

  const [submission, setSubmission] = useState<SubmissionPayload | null>(null)
  const [branches, setBranches] = useState<BranchPayload[]>([])
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(resolvedParams.deckId)
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showAddBranch, setShowAddBranch] = useState(false)
  const [branchName, setBranchName] = useState('')
  const [branchNotes, setBranchNotes] = useState('')
  const [branchFile, setBranchFile] = useState<File | null>(null)
  const [addingBranch, setAddingBranch] = useState(false)
  const [showDeckPanel, setShowDeckPanel] = useState(false)
  const [showBranchesPanel, setShowBranchesPanel] = useState(false)
  const [showRawData, setShowRawData] = useState(false)
  const [showEvaluationPanel, setShowEvaluationPanel] = useState(false)
  const [reviewers, setReviewers] = useState<ReviewerOption[]>([])
  const [evaluationDepth, setEvaluationDepth] = useState<EvaluationDepth>('fast')
  const [reviewerSelection, setReviewerSelection] = useState<ReviewerSelection>('random')
  const [selectedReviewerIds, setSelectedReviewerIds] = useState<string[]>([])
  const [useDifferentJudges, setUseDifferentJudges] = useState(false)
  const [evaluationNotes, setEvaluationNotes] = useState('')
  const [runningBranchId, setRunningBranchId] = useState<string | null>(null)
  const [activeJobId, setActiveJobId] = useState<string | null>(null)
  const [activeJob, setActiveJob] = useState<EvaluationJobPayload | null>(null)
  const [jobEvents, setJobEvents] = useState<EvaluationJobEvent[]>([])
  const [retryingJob, setRetryingJob] = useState(false)

  const loadSubmission = async () => {
    try {
      const res = await authFetch(`/api/user/team-submissions/${resolvedParams.deckId}`)
      if (!res.ok) throw new Error('Failed to load')
      const payload = await res.json()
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
    void loadSubmission()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized, resolvedParams.deckId])

  const selectedBranch = useMemo(
    () => branches.find((b) => b.branch_id === selectedBranchId) || branches[0] || null,
    [branches, selectedBranchId]
  )

  useEffect(() => {
    if (!authorized) return
    const reviewerUrl = selectedBranch?.cohort_id
      ? `/api/user/reviewers?cohort_id=${encodeURIComponent(selectedBranch.cohort_id)}`
      : '/api/user/reviewers'
    authFetch(reviewerUrl)
      .then((res) => res.ok ? res.json() : Promise.reject())
      .then((payload) => setReviewers(payload.data || []))
      .catch(() => setReviewers([]))
  }, [authorized, selectedBranch?.cohort_id])

  const selectedReport = useMemo((): EvaluationReport | null => {
    if (!selectedBranch) return null
    return (
      selectedBranch.reports.find((r) => r.evaluation_id === selectedReportId) ||
      selectedBranch.reports[0] ||
      null
    )
  }, [selectedBranch, selectedReportId])

  useEffect(() => { setSelectedReportId(null) }, [selectedBranchId])

  const selectedReportModeLabel = useMemo(
    () => getEvaluationReportModeLabel(
      selectedReport?.evaluation_depth || getReportModeFromEvidence(selectedReport?.visual_evidence)
    ),
    [selectedReport]
  )
  const teamLabel = submission?.team_context?.name?.trim() || 'Independent'

  const resetBranchForm = () => {
    setBranchName('')
    setBranchNotes('')
    setBranchFile(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const handleAddBranch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!branchName.trim()) { toast.error('Name this version'); return }
    if (!branchFile) { toast.error('Choose a PDF or image file'); return }

    setAddingBranch(true)
    try {
      const contentType = resolveFileContentType(branchFile)
      if (contentType !== 'pdf' && contentType !== 'image') {
        toast.error('Choose a PDF or image file')
        return
      }
      const extension = branchFile.name.split('.').pop() || (contentType === 'image' ? 'png' : 'pdf')
      const baseName = branchFile.name.replace(`.${extension}`, '')
      const fileName = `user-team-versions/${resolvedParams.deckId}/${contentType}s/${Date.now()}-${safeFilePart(baseName)}.${extension}`

      const { error: uploadError } = await supabase.storage.from('pitch-decks').upload(fileName, branchFile)
      if (uploadError) throw new Error(uploadError.message || 'Upload failed')

      const { data: urlData } = supabase.storage.from('pitch-decks').getPublicUrl(fileName)

      const response = await authFetch(`/api/user/team-submissions/${resolvedParams.deckId}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          version_name: branchName.trim(),
          notes: branchNotes.trim() || null,
          file_url: urlData.publicUrl,
          content_type: contentType,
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
      setEvaluationDepth('fast')
      setReviewerSelection('random')
      setSelectedReviewerIds([])
      setEvaluationNotes('')
      await loadSubmission()
      setSelectedBranchId(payload.version_id)
      setShowEvaluationPanel(true)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create version')
    } finally {
      setAddingBranch(false)
    }
  }

  const loadEvaluationJob = async (jobId: string) => {
    const res = await authFetch(`/api/user/evaluation-jobs/${jobId}`)
    if (!res.ok) throw new Error('Failed to load evaluation progress')
    const payload = await res.json()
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
        if (!cancelled) toast.error('Could not refresh evaluation progress')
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
      const response = await authFetch(`/api/user/team-versions/${branchId}/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'standard',
          evaluation_depth: evaluationDepth,
          reviewer_selection: reviewerSelection,
          judge_ids: reviewerSelection === 'manual' ? selectedReviewerIds : [],
          avoid_previous_judges: useDifferentJudges,
          user_notes: evaluationNotes.trim() || null,
        }),
      })

      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Could not run evaluation')

      setActiveJobId(payload.job_id)
      setActiveJob({ job_id: payload.job_id, status: payload.status || 'queued', current_step: 'preparing' })
      setJobEvents([{ event_id: `local-${payload.job_id}`, step: 'preparing', status: 'running', message: 'Preparing your evaluation', created_at: new Date().toISOString() }])
      setShowEvaluationPanel(false)
      toast.success(payload.message || 'Evaluation started')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not run evaluation')
    } finally {
      setRunningBranchId(null)
    }
  }

  const handleRetryEvaluation = async () => {
    if (!activeJobId) return
    setRetryingJob(true)
    try {
      const response = await authFetch(`/api/user/evaluation-jobs/${activeJobId}/retry`, { method: 'POST' })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Could not retry evaluation')
      setActiveJob({ job_id: activeJobId, status: 'queued', current_step: 'preparing' })
      setJobEvents([{ event_id: `retry-${activeJobId}`, step: 'preparing', status: 'running', message: 'Preparing your evaluation', created_at: new Date().toISOString() }])
      toast.success(payload.message || 'Evaluation retry started')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not retry evaluation')
    } finally {
      setRetryingJob(false)
    }
  }

  const exportToCSV = () => {
    if (!submission || !selectedBranch || selectedBranch.reports.length === 0) return
    const headers = [
      'Judge ID',
      'Judge Name',
      'Title',
      'Firm',
      'Years in VC',
      'Overall Score',
      'Recommend Vote',
      'Decision',
      'Strengths',
      'Concerns',
      'Actions',
      'Comment',
      'Rubric Scores',
      'Rubric Rows',
    ]
    const rows = selectedBranch.reports.map((report) => [
      report.judge_id || '',
      report.judge_name || '',
      report.judge_title || '',
      report.judge_firm || '',
      report.judge_years_in_vc || '',
      report.overall_score,
      report.recommend_vote === 'Y' ? 'Yes' : report.recommend_vote === 'N' ? 'No' : '',
      report.pass_fail ? 'Recommended' : 'Not recommended',
      report.feedback_pros || '',
      report.feedback_cons || '',
      report.feedback_recommendations || '',
      report.comments || '',
      JSON.stringify(report.criterion_scores || {}),
      JSON.stringify(report.visual_evidence || []),
    ])
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const url = window.URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `results-${safeFilePart(submission.title)}-${safeFilePart(selectedBranch.branch_name)}-${new Date().toISOString().split('T')[0]}.csv`
    a.click()
    window.URL.revokeObjectURL(url)
  }

  if (checking) return <PageLoader label="Opening submission" />
  if (!authorized) return null
  if (loading) return <PageLoader label="Loading submission" />

  if (!submission) {
    return (
      <SubmissionsPageShell>
        <SubmissionsEmptyState
          title="Submission not found"
          description="This submission could not be loaded or is no longer available."
          action={<Link href="/user/team-submissions"><Button variant="outline">Back to submissions</Button></Link>}
        />
      </SubmissionsPageShell>
    )
  }

  return (
    <div className="min-h-screen bg-[#fbfcf8] text-[#0e0f0c]">
      <section className="px-3 pt-3 sm:px-8 sm:pt-5 lg:px-10">
        <div className="mx-auto w-full max-w-[1760px]">
          <div className="flex flex-col gap-4 rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-4 sm:rounded-[30px] md:p-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <Link href="/user/team-submissions" className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-[0.12em] text-[#454745] transition hover:text-[#0e0f0c]">
                <ArrowLeft className="size-4" />
                Current results
              </Link>
              <h1 className="mt-1.5 max-w-[760px] break-words text-2xl font-black leading-tight sm:text-3xl md:text-4xl md:leading-none" title={submission.title}>
                {submission.title}
              </h1>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Badge variant="outline">
                  {selectedBranch?.branch_name || 'Version'}
                </Badge>
                <Badge variant="outline">
                  {selectedReportModeLabel}
                </Badge>
                <Badge variant="outline">
                  Team: {teamLabel}
                </Badge>
                {selectedBranch ? (
                  <Badge
                    className={`border-transparent ${
                      selectedBranch.status === 'completed'
                        ? 'bg-[#9fe870] text-[#163300] hover:bg-[#9fe870]'
                        : selectedBranch.status === 'failed'
                          ? 'bg-[#f6ecd2] text-[#5f4200] hover:bg-[#f6ecd2]'
                          : 'bg-[#f6f8f3] text-[#0e0f0c] hover:bg-[#f6f8f3]'
                    }`}
                  >
                    {selectedBranch.status}
                  </Badge>
                ) : null}
              </div>
            </div>

            <div className="hidden flex-wrap gap-2 md:flex">
              <Button type="button" variant="outline" onClick={() => setShowAddBranch(true)}>
                <Plus className="size-4" />
                New version
              </Button>
              <Button type="button" variant="outline" onClick={() => setShowDeckPanel(true)} disabled={!selectedBranch?.file_url}>
                <FileText className="size-4" />
                {isVideoUrl(selectedBranch) ? 'Video' : 'Material'}
              </Button>
              <Button type="button" variant="outline" onClick={() => setShowBranchesPanel(true)}>
                <Layers3 className="size-4" />
                Versions
              </Button>
              {selectedBranch && selectedBranch.reports.length > 0 ? (
                <>
                  <Button type="button" variant="outline" onClick={() => setShowRawData(true)}>
                    <Braces className="size-4" />
                    Raw data
                  </Button>
                  <Button type="button" variant="outline" onClick={exportToCSV}>
                    <Download className="size-4" />
                    Export
                  </Button>
                </>
              ) : null}
              {selectedBranch && selectedBranch.requested_evaluation_mode !== 'human' ? (
                <Button
                  type="button"
                  onClick={() => setShowEvaluationPanel(true)}
                  disabled={runningBranchId === selectedBranch.branch_id || selectedBranch.status === 'evaluating'}
                >
                  <RotateCcw className={runningBranchId === selectedBranch.branch_id ? 'size-4 animate-spin' : 'size-4'} />
                  {runningBranchId === selectedBranch.branch_id
                    ? 'Starting'
                    : selectedBranch.latest_report ? 'Re-evaluate' : 'Run evaluation'}
                </Button>
              ) : selectedBranch?.requested_evaluation_mode === 'human' ? (
                <Button type="button" variant="outline" disabled>Awaiting human review</Button>
              ) : null}
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2 md:hidden">
            <Button type="button" variant="outline" className="min-w-0 px-2" onClick={() => setShowAddBranch(true)}>
              <Plus className="size-4" />
              <span className="truncate">New version</span>
            </Button>
            <Button type="button" variant="outline" className="min-w-0 px-2" onClick={() => setShowDeckPanel(true)} disabled={!selectedBranch?.file_url}>
              <FileText className="size-4" />
              <span className="truncate">Material</span>
            </Button>
            <Button type="button" variant="outline" className="min-w-0 px-2" onClick={() => setShowBranchesPanel(true)}>
              <Layers3 className="size-4" />
              <span className="truncate">Versions</span>
            </Button>
            {selectedBranch && selectedBranch.requested_evaluation_mode !== 'human' ? (
              <Button
                type="button"
                className="col-span-3"
                onClick={() => setShowEvaluationPanel(true)}
                disabled={runningBranchId === selectedBranch.branch_id || selectedBranch.status === 'evaluating'}
              >
                <RotateCcw className={runningBranchId === selectedBranch.branch_id ? 'size-4 animate-spin' : 'size-4'} />
                {runningBranchId === selectedBranch.branch_id
                  ? 'Starting'
                  : selectedBranch.latest_report ? 'Re-evaluate' : 'Run evaluation'}
              </Button>
            ) : selectedBranch?.requested_evaluation_mode === 'human' ? (
              <Button type="button" className="col-span-3" variant="outline" disabled>Awaiting human review</Button>
            ) : null}
          </div>
        </div>
      </section>

      <main className="px-3 py-3 sm:px-8 sm:py-5 lg:px-10">
        <div className="mx-auto w-full max-w-[1760px] space-y-5">

        {showAddBranch ? (
          <AddVersionPanel
            branchName={branchName}
            branchNotes={branchNotes}
            branchFile={branchFile}
            useDifferentJudges={useDifferentJudges}
            hasPreviousVersionsEvaluated={branches.some((b) => b.latest_report !== null)}
            inputRef={inputRef}
            addingBranch={addingBranch}
            onNameChange={setBranchName}
            onNotesChange={setBranchNotes}
            onFileChange={setBranchFile}
            onUseDifferentJudgesChange={setUseDifferentJudges}
            onCancel={() => setShowAddBranch(false)}
            onSubmit={handleAddBranch}
          />
        ) : null}

        {showEvaluationPanel && selectedBranch ? (
          <EvaluationSetupPanel
            version={selectedBranch}
            judges={reviewers}
            evaluationDepth={evaluationDepth}
            judgeSelection={reviewerSelection}
            selectedJudgeIds={selectedReviewerIds}
            useDifferentJudges={useDifferentJudges}
            hasPreviousVersionsEvaluated={branches.some((b) => b.branch_id !== selectedBranch.branch_id && b.latest_report !== null)}
            notes={evaluationNotes}
            starting={runningBranchId === selectedBranch.branch_id}
            onEvaluationDepthChange={setEvaluationDepth}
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
            onClose={() => { setActiveJob(null); setActiveJobId(null); setJobEvents([]) }}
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
              No versions found for this submission.
            </CardContent>
          </Card>
        )}

        {showDeckPanel ? (
          <DeckModal branch={selectedBranch} onClose={() => setShowDeckPanel(false)} />
        ) : null}

        {showBranchesPanel ? (
          <SubmissionDetailDrawer title="Versions" onClose={() => setShowBranchesPanel(false)}>
            <BranchRail
              branches={branches}
              selectedBranchId={selectedBranch?.branch_id || null}
              onSelect={(branchId) => { setSelectedBranchId(branchId); setShowBranchesPanel(false) }}
            />
          </SubmissionDetailDrawer>
        ) : null}

        {showRawData && selectedBranch ? (
          <SubmissionRawDataModal
            title={submission.title}
            branch={selectedBranch}
            selectedReport={selectedReport}
            onClose={() => setShowRawData(false)}
          />
        ) : null}
      </div>
      </main>
    </div>
  )
}

// ─── Add Version Panel ────────────────────────────────────────────────────────

function AddVersionPanel({
  branchName, branchNotes, branchFile, useDifferentJudges, hasPreviousVersionsEvaluated, inputRef, addingBranch,
  onNameChange, onNotesChange, onFileChange, onUseDifferentJudgesChange, onCancel, onSubmit,
}: {
  branchName: string
  branchNotes: string
  branchFile: File | null
  useDifferentJudges: boolean
  hasPreviousVersionsEvaluated: boolean
  inputRef: React.RefObject<HTMLInputElement | null>
  addingBranch: boolean
  onNameChange: (v: string) => void
  onNotesChange: (v: string) => void
  onFileChange: (f: File | null) => void
  onUseDifferentJudgesChange: (v: boolean) => void
  onCancel: () => void
  onSubmit: (e: FormEvent<HTMLFormElement>) => void
}) {
  return (
    <SubmissionDetailModal onClose={onCancel}>
      <div className="p-4 sm:p-8">
        <p className="text-xs font-black uppercase tracking-widest text-[#454745]">New version</p>
        <h2 className="mt-2 pr-10 text-2xl font-black leading-tight text-[#0e0f0c] sm:pr-0 sm:text-3xl">Add a revised version</h2>
        <p className="mt-2 text-sm font-semibold text-[#454745]">Each version is tracked separately so you can compare results over time.</p>
        <form className="mt-5 space-y-5 sm:mt-7" onSubmit={onSubmit}>
          <SubmissionFormSection title="Version label" description="Name this revision clearly.">
            <Input value={branchName} onChange={(e) => onNameChange(e.target.value)} placeholder="Updated evidence, final revision..." className="h-12 rounded-2xl px-4 text-sm font-semibold" />
          </SubmissionFormSection>
          <SubmissionFormSection title="What changed" description="Capture the main differences.">
            <Input value={branchNotes} onChange={(e) => onNotesChange(e.target.value)} placeholder="What did you improve or update?" className="h-12 rounded-2xl px-4 text-sm font-semibold" />
          </SubmissionFormSection>
          <SubmissionFormSection title="Revised file" description="Upload the updated PDF or image.">
            <input ref={inputRef} type="file" accept={DOCUMENT_UPLOAD_ACCEPT} className="hidden" onChange={(e) => onFileChange(e.target.files?.[0] || null)} />
            <SubmissionUploadDropzone
              title="Choose a file"
              actionLabel="Choose file"
              fileLabel={branchFile ? branchFile.name : undefined}
              description={branchFile ? `${materialTitle(resolveFileContentType(branchFile))} · ${(branchFile.size / 1024 / 1024).toFixed(2)} MB` : 'Upload the updated PDF or image file.'}
              onClick={() => inputRef.current?.click()}
            />
          </SubmissionFormSection>
          {hasPreviousVersionsEvaluated ? (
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
                  Carry this into evaluation and avoid judges who already reviewed earlier versions.
                </p>
              </div>
            </label>
          ) : null}
          <SubmissionDetailFooter
            primaryLabel={addingBranch ? 'Creating...' : 'Create version'}
            primaryDisabled={addingBranch}
            primaryType="submit"
            secondaryLabel="Cancel"
            secondaryAction={onCancel}
          />
        </form>
      </div>
    </SubmissionDetailModal>
  )
}

// ─── Evaluation Setup Panel ───────────────────────────────────────────────────

function EvaluationSetupPanel({
  version, judges, evaluationDepth, judgeSelection, selectedJudgeIds,
  useDifferentJudges, hasPreviousVersionsEvaluated, notes, starting,
  onEvaluationDepthChange, onJudgeSelectionChange, onSelectedJudgeIdsChange,
  onUseDifferentJudgesChange, onNotesChange, onCancel, onStart,
}: {
  version: BranchPayload
  judges: ReviewerOption[]
  evaluationDepth: EvaluationDepth
  judgeSelection: ReviewerSelection
  selectedJudgeIds: string[]
  useDifferentJudges: boolean
  hasPreviousVersionsEvaluated: boolean
  notes: string
  starting: boolean
  onEvaluationDepthChange: (v: EvaluationDepth) => void
  onJudgeSelectionChange: (v: ReviewerSelection) => void
  onSelectedJudgeIdsChange: (ids: string[]) => void
  onUseDifferentJudgesChange: (v: boolean) => void
  onNotesChange: (v: string) => void
  onCancel: () => void
  onStart: () => void
}) {
  const isReEvaluation = Boolean(version.latest_report)
  const showDifferentJudgesOption = (isReEvaluation || hasPreviousVersionsEvaluated) && judgeSelection === 'random'

  const toggleJudge = (id: string) => {
    if (selectedJudgeIds.includes(id)) { onSelectedJudgeIdsChange(selectedJudgeIds.filter((j) => j !== id)); return }
    if (selectedJudgeIds.length >= 3) return
    onSelectedJudgeIdsChange([...selectedJudgeIds, id])
  }

  return (
    <SubmissionDetailModal onClose={onCancel} maxWidthClassName="max-w-[680px]" alignClassName="items-end sm:items-start sm:overflow-y-auto sm:py-8">
      <div className="p-4 sm:p-8">
        <p className="text-xs font-black uppercase tracking-widest text-[#454745]">
          {isReEvaluation ? 'Re-evaluate' : 'Evaluation setup'} · {version.branch_name}
        </p>
        <h2 className="mt-2 pr-10 text-2xl font-black leading-tight text-[#0e0f0c] sm:pr-0 sm:text-3xl">
          {isReEvaluation ? 'Re-evaluate this version' : 'Start evaluation'}
        </h2>
        <div className="mt-5 space-y-5 sm:mt-7">
          <SubmissionFormSection title="Judge selection" description="Choose whether the system should balance the panel automatically or let you pick.">
            <SubmissionOptionCards
              value={judgeSelection}
              onChange={onJudgeSelectionChange}
              columnsClassName="sm:grid-cols-2"
              options={[
                { value: 'random', label: 'Auto-select 3 judges', description: 'Balanced selection with workload awareness.' },
                { value: 'manual', label: 'Choose judges', description: 'Pick exactly 3 judges from the panel.' },
              ]}
            />
          </SubmissionFormSection>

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
                  const expertiseTags = judge.expertise ? judge.expertise.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 2) : []
                  return (
                    <button
                      key={judge.reviewer_id}
                      type="button"
                      onClick={() => toggleJudge(judge.reviewer_id)}
                      disabled={disabled}
                      className={`rounded-[16px] border p-3 text-left transition ${selected ? 'border-[#163300] bg-[#9fe870] text-[#163300]' : disabled ? 'cursor-not-allowed border-[rgba(14,15,12,0.08)] bg-[#fbfcf8] opacity-40' : 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-black">{formatJudgeDisplayName(judge)}</div>
                          <div className={`mt-0.5 truncate text-xs font-bold ${selected ? 'text-[#163300]/70' : 'text-[#454745]'}`}>
                            {formatJudgeSubtitle(judge)}
                          </div>
                        </div>
                        {selected && <CheckCircle2 className="size-4 shrink-0 text-[#163300]" />}
                      </div>
                      {judge.personality && <div className={`mt-1 text-xs font-semibold ${selected ? 'text-[#163300]/70' : 'text-[#454745]'}`}>{judge.personality}{judge.years_in_vc ? ` · ${judge.years_in_vc}yr VC` : ''}</div>}
                      {expertiseTags.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {expertiseTags.map((tag) => (
                            <span key={tag} className={`rounded-full px-2 py-0.5 text-xs font-black ${selected ? 'bg-[#163300]/15 text-[#163300]' : 'bg-white text-[#454745]'}`}>{tag}</span>
                          ))}
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {showDifferentJudgesOption && (
            <label className="flex cursor-pointer items-start gap-3 rounded-[18px] bg-[#fbfcf8] p-4 transition hover:bg-[#f2fde8]">
              <input type="checkbox" checked={useDifferentJudges} onChange={(e) => onUseDifferentJudgesChange(e.target.checked)} className="mt-0.5 size-4 accent-[#9fe870]" />
              <div>
                <div className="text-sm font-black text-[#0e0f0c]">Use fresh judges</div>
                <p className="mt-0.5 text-xs font-semibold text-[#454745]">Avoids judges who already evaluated any previous version.</p>
              </div>
            </label>
          )}

          <SubmissionFormSection
            title="Evaluation depth"
            description="Choose this before running. Fast returns concise results; Detailed asks the same judges for fuller reasoning."
          >
            <SubmissionOptionCards
              value={evaluationDepth}
              onChange={onEvaluationDepthChange}
              columnsClassName="sm:grid-cols-2"
              options={[
                { value: 'fast', label: 'Fast', description: 'Required scores and concise judge feedback.' },
                { value: 'detailed', label: 'Detailed', description: 'Fuller judge reasoning and recommendations.' },
              ]}
            />
          </SubmissionFormSection>

          <SubmissionFormSection title="Notes for judges" description="Add context or areas you want judges to focus on.">
            <Textarea value={notes} onChange={(e) => onNotesChange(e.target.value)} placeholder="Add context or focus areas for judges." rows={3} className="rounded-[16px] px-4 py-3 text-sm font-semibold" />
          </SubmissionFormSection>

          <SubmissionDetailFooter
            primaryLabel={starting ? 'Starting...' : 'Start evaluation'}
            primaryDisabled={starting || (judgeSelection === 'manual' && selectedJudgeIds.length !== 3)}
            primaryAction={onStart}
            secondaryLabel="Cancel"
            secondaryAction={onCancel}
          />
        </div>
      </div>
    </SubmissionDetailModal>
  )
}

// ─── Evaluation Progress Panel ────────────────────────────────────────────────

function EvaluationProgressPanel({
  job, events, retrying, onRetry, onClose,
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
    <SubmissionDetailModal onClose={onClose} maxWidthClassName="max-w-[480px]" showCloseButton={canClose}>
      <div className="flex flex-col items-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8 sm:px-8 sm:pb-8 sm:pt-10">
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
          {done ? 'Your report is ready' : failed ? 'Evaluation stopped' : job.current_step.replace(/_/g, ' ')}
        </p>
        {failed && job.error_message && <p className="mt-2 text-center text-sm font-semibold text-[#454745]">{job.error_message}</p>}
        {!failed && !done && <p className="mt-2 text-center text-xs font-semibold text-[#454745]">This usually takes about a minute.</p>}

        {events.length > 0 && (
          <div className="mt-7 w-full space-y-2 rounded-[18px] bg-[#fbfcf8] p-4">
            {events.map((event) => (
              <div key={event.event_id} className="flex items-center gap-3">
                <span className={`size-2 shrink-0 rounded-full ${event.status === 'failed' ? 'bg-red-500' : event.status === 'completed' ? 'bg-[#9fe870]' : 'animate-pulse bg-[#454745]'}`} />
                <span className={`flex-1 text-sm font-semibold ${event.status === 'failed' ? 'text-red-600' : event.status === 'completed' ? 'text-[#163300]' : 'text-[#0e0f0c]'}`}>{event.message}</span>
                <span className={`shrink-0 text-xs font-black ${event.status === 'failed' ? 'text-red-400' : event.status === 'completed' ? 'text-[#9fe870]' : 'text-[#454745]'}`}>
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
            <Button type="button" variant={failed ? 'outline' : 'default'} onClick={onClose} className="h-11 flex-1">
              {done ? 'View report' : 'Close'}
            </Button>
          </div>
        )}
      </div>
    </SubmissionDetailModal>
  )
}

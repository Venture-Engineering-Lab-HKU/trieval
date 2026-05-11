'use client'

import { use, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, RefObject } from 'react'
import Link from 'next/link'
import { ArrowUpRight, CheckCircle2, Download, FileText, Layers3, Plus, RotateCcw, UsersRound } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import type { CustomerEvaluationMode } from '@/lib/branches'
import { formatBranchStatus, formatEvaluationMode } from '@/lib/branches'
import { BranchLoaderIcon, PageLoader } from '@/components/page-loader'
import {
  SubmissionFormSection,
  SubmissionOptionCards,
  SubmissionUploadDropzone,
} from '@/components/submission-wizard'
import {
  SubmissionsEmptyState,
  SubmissionsHero,
  SubmissionsPageShell,
  SubmissionsStatsGrid,
} from '@/components/submissions-overview'
import {
  SubmissionDetailBadgeRow,
  SubmissionDetailDrawer,
  SubmissionDetailFooter,
  SubmissionDetailModal,
  SubmissionDetailPillSelector,
  SubmissionDetailWorkspace,
} from '@/components/submission-detail'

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

function deckEmbedUrl(url?: string | null) {
  if (!url) return null
  const separator = url.includes('#') ? '&' : '#'
  return `${url}${separator}view=FitH&toolbar=0&navpanes=0`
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
      <SubmissionsPageShell>
        <SubmissionsEmptyState
          title="Submission not found"
          description="This submission could not be loaded or is no longer available."
          action={(
            <Link href="/entrepreneur/submissions">
              <Button variant="outline">Back to submissions</Button>
            </Link>
          )}
        />
      </SubmissionsPageShell>
    )
  }

  return (
    <SubmissionsPageShell maxWidthClassName="max-w-[1760px]">
      <div className="space-y-3">
        <SubmissionsHero
          eyebrow="Submission workspace"
          title={submission.title}
          description={selectedBranch ? `${selectedBranch.branch_name} · ${formatEvaluationMode(selectedBranch.requested_evaluation_mode)}` : 'No version selected'}
          actions={(
            <div className="flex shrink-0 flex-wrap gap-3">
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
          )}
        >
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <Badge variant="outline">{summary.fileCount} versions</Badge>
            <Badge variant="outline">{summary.totalReportCount} assessments</Badge>
          </div>
          <SubmissionsStatsGrid
            columnsClassName="md:grid-cols-2 xl:grid-cols-4"
            items={[
              { label: 'Average score', value: formatScore(versionSummary.averageScore), tone: 'success' },
              {
                label: 'Pass rate',
                value: versionSummary.passPercent,
              },
              { label: 'Assessments', value: String(versionSummary.reportCount) },
              { label: 'Best version', value: summary.best?.branch_name || '-' },
            ]}
          />
        </SubmissionsHero>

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
          <DeckModal branch={selectedBranch} onClose={() => setShowDeckPanel(false)} />
        ) : null}

        {showBranchesPanel ? (
          <SubmissionDetailDrawer title="Versions" onClose={() => setShowBranchesPanel(false)}>
            <BranchRail
              branches={branches}
              selectedBranchId={selectedBranch?.branch_id || null}
              onSelect={(branchId) => {
                setSelectedBranchId(branchId)
                setShowBranchesPanel(false)
              }}
            />
          </SubmissionDetailDrawer>
        ) : null}
      </div>
    </SubmissionsPageShell>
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
    <SubmissionDetailModal onClose={onCancel}>
      <div className="p-8">
        <p className="text-xs font-black uppercase tracking-widest text-[#454745]">New version</p>
        <h2 className="mt-2 text-3xl font-black leading-tight text-[#0e0f0c]">Add a revised pitch</h2>
        <p className="mt-2 text-sm font-semibold text-[#454745]">
          Each version is tracked separately so you can compare results over time.
        </p>

        <form className="mt-7 space-y-5" onSubmit={onSubmit}>
          <SubmissionFormSection
            title="Version label"
            description="Name this revision clearly so it stands apart from earlier material."
          >
            <Input
              id="branchName"
              value={branchName}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Investor revision, seed deck, technical pitch..."
              aria-label="Version label"
              className="h-12 rounded-2xl px-4 text-sm font-semibold"
            />
          </SubmissionFormSection>

          <SubmissionFormSection
            title="What changed"
            description="Capture the main differences in this revision."
          >
            <Input
              id="branchNotes"
              value={branchNotes}
              onChange={(e) => onNotesChange(e.target.value)}
              placeholder="What did you improve or update in this version?"
              aria-label="What changed"
              className="h-12 rounded-2xl px-4 text-sm font-semibold"
            />
          </SubmissionFormSection>

          <SubmissionFormSection
            title="Revised PDF"
            description="Upload the updated version of the pitch deck."
          >
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => onFileChange(e.target.files?.[0] || null)}
            />
            <SubmissionUploadDropzone
              title="Choose a PDF"
              actionLabel="Choose PDF"
              fileLabel={branchFile ? branchFile.name : undefined}
              description={branchFile ? `${(branchFile.size / 1024 / 1024).toFixed(2)} MB` : 'Upload the updated pitch deck file.'}
              onClick={() => inputRef.current?.click()}
            />
          </SubmissionFormSection>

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
    <SubmissionDetailModal onClose={onCancel} maxWidthClassName="max-w-[680px]" alignClassName="items-start overflow-y-auto py-10 sm:p-8">
        <div className="p-8">
          <p className="text-xs font-black uppercase tracking-widest text-[#454745]">
            {isReEvaluation ? 'Re-evaluate' : 'Evaluation setup'} · {version.branch_name}
          </p>
          <h2 className="mt-2 text-3xl font-black leading-tight text-[#0e0f0c]">
            {isReEvaluation ? 'Re-evaluate this version' : 'Start evaluation'}
          </h2>

          <div className="mt-7 space-y-5">
            {/* Judge selection */}
            <SubmissionFormSection
              title="Judge selection"
              description="Choose whether the system should balance the panel automatically or let you pick the reviewers."
            >
              <SubmissionOptionCards
                value={judgeSelection}
                onChange={onJudgeSelectionChange}
                columnsClassName="sm:grid-cols-2"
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
            <SubmissionFormSection
              title="Notes for judges"
              description="Add context, instructions, or areas you want judges to focus on."
            >
              <Textarea
                id="evalNotes"
                value={notes}
                onChange={(e) => onNotesChange(e.target.value)}
                placeholder="Add context, instructions, or areas you want judges to focus on."
                aria-label="Notes for judges"
                rows={3}
                className="rounded-[16px] px-4 py-3 text-sm font-semibold"
              />
            </SubmissionFormSection>

            {/* Actions */}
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
    <SubmissionDetailModal onClose={onClose} maxWidthClassName="max-w-[480px]" showCloseButton={canClose}>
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
    </SubmissionDetailModal>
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
      <SubmissionDetailWorkspace
        title="Evaluation report"
        badges={<SubmissionDetailBadgeRow items={[branch.branch_name, formatBranchStatus(branch.status)]} />}
        description="No report has been generated for this version yet."
      >
        <div className="text-sm font-semibold text-[#454745]">Run an evaluation to generate the first report for this version.</div>
      </SubmissionDetailWorkspace>
    )
  }

  return (
    <SubmissionDetailWorkspace
      title="Evaluation report"
      badges={<SubmissionDetailBadgeRow items={[branch.branch_name, formatBranchStatus(branch.status)]} />}
      description="Summary, criteria, and reviewer notes for the selected pitch."
      actions={
        <SubmissionDetailPillSelector
          items={branch.reports.map((report, index) => {
            const reviewer = getReportReviewer(report)
            const active = (selectedReportId || branch.reports[0]?.evaluation_id) === report.evaluation_id
            return {
              id: report.evaluation_id,
              label: reviewer === 'Evaluator' ? `Review ${index + 1}` : reviewer,
              detail: formatScore(report.overall_score),
              active,
              onClick: () => onReportSelect(report.evaluation_id),
            }
          })}
        />
      }
    >
        {selectedReport ? <EvaluationReportView report={selectedReport} /> : null}
    </SubmissionDetailWorkspace>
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

function DeckModal({
  branch,
  onClose,
}: {
  branch: BranchPayload | null
  onClose: () => void
}) {
  const previewUrl = deckEmbedUrl(branch?.file_url)
  const fileName = branch ? `${safeFilePart(branch.branch_name || 'pitch-deck')}.pdf` : 'pitch-deck.pdf'

  return (
    <SubmissionDetailModal onClose={onClose} maxWidthClassName="max-w-[1180px]">
      <div className="flex max-h-[92vh] w-full max-w-[1180px] flex-col overflow-hidden rounded-[32px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px]">
        <div className="flex flex-col gap-4 border-b border-[rgba(14,15,12,0.10)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="size-5 text-[#454745]" />
              <h2 className="truncate text-2xl font-black">Deck preview</h2>
            </div>
            <p className="mt-1 truncate text-sm font-semibold text-[#454745]">
              {branch?.branch_name || 'Selected version'}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {branch?.file_url ? (
              <>
                <Button asChild variant="outline">
                  <a href={branch.file_url} target="_blank" rel="noreferrer">
                    <ArrowUpRight className="size-4" />
                    Open
                  </a>
                </Button>
                <Button asChild variant="outline">
                  <a href={branch.file_url} download={fileName}>
                    <Download className="size-4" />
                    Download
                  </a>
                </Button>
              </>
            ) : null}
          </div>
        </div>

        {previewUrl ? (
          <div className="min-h-0 flex-1 bg-[#0e0f0c] p-4">
            <div className="h-[72vh] min-h-[520px] overflow-hidden rounded-[24px] border border-white/10 bg-[#fbfcf8]">
              <iframe
                title={`${branch?.branch_name || 'Pitch'} deck preview`}
                src={previewUrl}
                className="h-full w-full border-0 bg-[#fbfcf8]"
              />
            </div>
          </div>
        ) : (
          <div className="grid min-h-[520px] place-items-center p-8 text-center text-sm font-semibold text-[#454745]">
            No PDF is attached to this version.
          </div>
        )}
      </div>
    </SubmissionDetailModal>
  )
}

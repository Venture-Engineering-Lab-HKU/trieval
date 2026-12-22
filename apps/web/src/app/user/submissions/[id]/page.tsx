'use client'

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/components/layout/auth-provider'
import { authFetch } from '@/lib/api-client'
import { submissionVersionCsv, submissionVersionCsvFileName } from '@/lib/workspace/submissions/submission-export'
import { supabase } from '@/lib/supabase'
import { resolveFileContentType } from '@/lib/workspace/materials'
import { storedDeckUrl } from '@/lib/workspace/presentation-convert'
import { createUploadAttempt } from '@/lib/workspace/uploads'
import { getEvaluationReportModeLabel, getReportModeFromEvidence } from '@/lib/evaluation/evaluation-report-mode'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import { formatBranchStatus } from '@/lib/workspace/branches'
import { SubmissionVersionForm } from '@/components/submissions/submission-version-form'
import { EvaluationSetupPanel, EvaluationProgressPanel } from '@/components/submissions/team-submission-panels'
import type { ReviewerReadState } from '@/lib/workspace/submissions/team-submission-detail'
import { PageFrame } from '@/components/layout/page-frame'
import { PageState } from '@/components/layout/page-state'
import { ContentState } from '@/components/layout/content-state'
import { ExportResultsDialog } from '@/components/submissions/export-results-dialog'
import { SubmissionReadingHeader } from '@/components/submissions/submission-reading-header'
import {
  SubmissionDetailDrawer,
} from '@/components/submissions/submission-detail'
import {
  BranchRail,
  DeckModal,
  ReportWorkspace,
  safeFilePart,
  SubmissionRawDataModal,
} from '@/components/submissions/submission-report-workspace'
import type { BranchPayload } from '@/lib/workspace/submissions/contracts'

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

function preferredReviewerIds(reviewers: ReviewerOption[]): string[] {
  const custom = reviewers.filter((reviewer) => reviewer.source === 'custom')
  if (custom.length === 0) return []
  return [
    ...custom,
    ...reviewers.filter((reviewer) => reviewer.source !== 'custom'),
  ].slice(0, 3).map((reviewer) => reviewer.reviewer_id)
}

export default function UserSubmissionDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const resolvedParams = use(params)
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const { loading: authLoading, user, profile } = useAuth()

  const [submission, setSubmission] = useState<SubmissionPayload | null>(null)
  const [branches, setBranches] = useState<BranchPayload[]>([])
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(null)
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [showAddBranch, setShowAddBranch] = useState(false)
  const [branchName, setBranchName] = useState('')
  const [branchNotes, setBranchNotes] = useState('')
  const [branchFile, setBranchFile] = useState<File | null>(null)
  const [addingBranch, setAddingBranch] = useState(false)
  const [runningBranchId, setRunningBranchId] = useState<string | null>(null)
  const [showDeckPanel, setShowDeckPanel] = useState(false)
  const [showBranchesPanel, setShowBranchesPanel] = useState(false)
  const [showRawData, setShowRawData] = useState(false)
  const [showExport, setShowExport] = useState(false)
  const [showEvaluationPanel, setShowEvaluationPanel] = useState(false)
  const [reviewers, setReviewers] = useState<ReviewerOption[]>([])
  const [reviewerState, setReviewerState] = useState<ReviewerReadState>('loading')
  const [reviewerReload, setReviewerReload] = useState(0)
  const [reviewerSelection, setReviewerSelection] = useState<ReviewerSelection>('random')
  const [selectedReviewerIds, setSelectedReviewerIds] = useState<string[]>([])
  const [useDifferentJudges, setUseDifferentJudges] = useState(false)
  const [evaluationNotes, setEvaluationNotes] = useState('')
  const [activeJobId, setActiveJobId] = useState<string | null>(null)
  const [activeJob, setActiveJob] = useState<EvaluationJobPayload | null>(null)
  const [jobEvents, setJobEvents] = useState<EvaluationJobEvent[]>([])
  const [retryingJob, setRetryingJob] = useState(false)

  const loadSubmission = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const response = await authFetch(`/api/user/submissions/${resolvedParams.id}`)
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error || 'Failed to load submission')
      const nextBranches = payload.branches || []
      setSubmission(payload.submission || null)
      setBranches(nextBranches)
      setSelectedBranchId((current) => (
        nextBranches.some((branch: BranchPayload) => branch.branch_id === current)
          ? current
          : nextBranches[nextBranches.length - 1]?.branch_id || null
      ))
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Failed to load submission')
      setSubmission(null)
      setBranches([])
    } finally {
      setLoading(false)
    }
  }, [resolvedParams.id])

  useEffect(() => {
    if (authLoading) return
    if (!user) {
      router.replace('/auth/login')
      return
    }
    void loadSubmission()
  }, [authLoading, loadSubmission, router, user])

  const selectedBranch = useMemo(
    () => branches.find((branch) => branch.branch_id === selectedBranchId) || branches[0] || null,
    [branches, selectedBranchId]
  )

  useEffect(() => {
    if (authLoading || !user) return
    let cancelled = false
    setReviewerState('loading')

    const reviewerUrl = selectedBranch?.cohort_id
      ? `/api/user/reviewers?cohort_id=${encodeURIComponent(selectedBranch.cohort_id)}`
      : '/api/user/reviewers'
    authFetch(reviewerUrl)
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('Failed to load reviewers')))
      .then((payload) => {
        if (!Array.isArray(payload.data)) throw new Error('Invalid reviewer response')
        if (cancelled) return
        const nextReviewers = payload.data as ReviewerOption[]
        setReviewerState('ready')
        const preferredIds = preferredReviewerIds(nextReviewers)
        setReviewers(nextReviewers)
        if (selectedBranch?.cohort_id && preferredIds.length > 0) {
          setReviewerSelection('manual')
          setSelectedReviewerIds(preferredIds)
        }
      })
      .catch(() => {
        if (cancelled) return
        setReviewers([])
        setReviewerState('unavailable')
      })
    return () => { cancelled = true }
  }, [authLoading, selectedBranch?.cohort_id, user, reviewerReload])

  const selectedReport = useMemo(() => {
    if (!selectedBranch) return null
    return selectedBranch.reports.find((report) => report.evaluation_id === selectedReportId) || selectedBranch.reports[0] || null
  }, [selectedBranch, selectedReportId])

  useEffect(() => {
    setSelectedReportId(null)
  }, [selectedBranchId])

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
    if (!branchName.trim()) {
      toast.error('Name this version')
      return
    }
    if (!branchFile) {
      toast.error('Choose a PDF, PowerPoint (.pptx) or image file')
      return
    }

    setAddingBranch(true)
    try {
      const contentType = resolveFileContentType(branchFile)
      if (contentType !== 'pdf' && contentType !== 'image') {
        toast.error('Choose a PDF, PowerPoint (.pptx) or image file')
        return
      }
      const extension = branchFile.name.split('.').pop() || (contentType === 'image' ? 'png' : 'pdf')
      const baseName = branchFile.name.replace(`.${extension}`, '')
      const uploads = createUploadAttempt(supabase.storage.from('pitch-decks'))
      const fileName = await uploads.upload(`customer-versions/${resolvedParams.id}/${contentType}s/${Date.now()}-${safeFilePart(baseName)}.${extension}`, branchFile)

      const { data: urlData } = supabase.storage
        .from('pitch-decks')
        .getPublicUrl(fileName)

      const fileUrl = await storedDeckUrl(authFetch, { path: fileName, url: urlData.publicUrl, name: branchFile.name })
      const payload = await uploads.persist<{ version_id: string }>(() => authFetch(`/api/user/submissions/${resolvedParams.id}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            version_name: branchName.trim(),
            notes: branchNotes.trim() || null,
            file_url: fileUrl,
            content_type: contentType,
            requested_evaluation_mode: 'ai',
          }),
      }), 'version_id', 'Could not create version')
      resetBranchForm()
      setShowAddBranch(false)
      setSelectedBranchId(payload.version_id)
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
    const response = await authFetch(`/api/user/evaluation-jobs/${jobId}`)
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
    if (reviewerSelection === 'manual' && selectedReviewerIds.length < 3) {
      toast.error('Choose at least 3 judges')
      return
    }

    setRunningBranchId(branchId)
    try {
      const response = await authFetch(`/api/user/versions/${branchId}/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'standard',
          evaluation_depth: 'detailed',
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
      const response = await authFetch(`/api/user/evaluation-jobs/${activeJobId}/retry`, {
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

  const exportToCSV = () => {
    if (!submission || !selectedBranch || selectedBranch.reports.length === 0) return
    const csv = submissionVersionCsv(selectedBranch)
    const url = window.URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const a = document.createElement('a')
    a.href = url
    a.download = submissionVersionCsvFileName(submission.title, selectedBranch.branch_name)
    a.click()
    window.URL.revokeObjectURL(url)
  }

  if (authLoading) {
    return <PageLoader label="Opening submission" />
  }

  if (!user) {
    return null
  }

  if (loading) {
    return (
      <PageLoadingSkeleton label="Loading submission" width="wide" statCount={4} actionCount={3}>
        <SkeletonPanel rows={4} />
      </PageLoadingSkeleton>
    )
  }

  if (!submission) {
    return (
        <PageState kind="unavailable"
          title="Unable to open submission"
          description={loadError || 'This submission could not be loaded or is no longer available.'}
          action={(
            <div className="flex flex-wrap justify-center gap-2">
              <Button type="button" variant="outline" onClick={() => void loadSubmission()}>
                <RefreshCw className="size-4" />
                Try again
              </Button>
              <Button asChild>
                <Link href="/user/submissions">Back to submissions</Link>
              </Button>
            </div>
          )}
        />
    )
  }

  return (
    <PageFrame width="wide">
      <SubmissionReadingHeader
        title={submission.title}
        backHref="/user/submissions"
        backLabel="Submissions"
        branch={selectedBranch}
        reportModeLabel={selectedReportModeLabel}
        teamLabel={submission.team_context?.name ? `Team: ${teamLabel}` : 'Independent'}
        statusLabel={selectedBranch ? formatBranchStatus(selectedBranch.status) : undefined}
        runningBranchId={runningBranchId}
        onNewVersion={() => setShowAddBranch(true)}
        onMaterial={() => setShowDeckPanel(true)}
        onVersions={() => setShowBranchesPanel(true)}
        onRawData={() => setShowRawData(true)}
        showRawData={profile?.role === 'super_admin'}
        onExport={() => setShowExport(true)}
        onEvaluation={() => setShowEvaluationPanel(true)}
      />
      <div className="space-y-5">
        {showAddBranch ? (
          <SubmissionVersionForm
            name={branchName}
            notes={branchNotes}
            file={branchFile}
            nameHint="Name this revision clearly so it stands apart from earlier material."
            notesHint="Capture the main differences in this revision."
            namePlaceholder="Updated evidence, final revision…"
            notesPlaceholder="What did you improve or update in this version?"
            inputRef={inputRef}
            adding={addingBranch}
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
            showCustomBadge
            reviewerState={reviewerState}
            onRetryReviewers={() => setReviewerReload(value => value + 1)}
            judgeSelection={reviewerSelection}
            selectedJudgeIds={selectedReviewerIds}
            useDifferentJudges={useDifferentJudges}
            hasPreviousVersionsEvaluated={branches.some(
              (b) => b.branch_id !== selectedBranch.branch_id && b.latest_report !== null
            )}
            notes={evaluationNotes}
            starting={runningBranchId === selectedBranch.branch_id}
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
            actorId={user?.id}
            selectedReport={selectedReport}
            selectedReportId={selectedReport?.evaluation_id || null}
            onReportSelect={setSelectedReportId}
          />
        ) : (
          <ContentState kind="empty" level={2} title="Versions" description="Create a version to start." />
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

        {showExport && selectedBranch ? (
          <ExportResultsDialog
            report={{ title: submission.title, versionName: selectedBranch.branch_name, teamName: submission.team_context?.name, reports: selectedBranch.reports }}
            onExportCsv={exportToCSV}
            onClose={() => setShowExport(false)}
          />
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
    </PageFrame>
  )
}

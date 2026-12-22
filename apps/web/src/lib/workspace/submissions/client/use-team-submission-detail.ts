'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { toast } from 'sonner'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import { createTeamSubmissionClient } from '../team-submission-client'
import { submissionVersionCsv, submissionVersionCsvFileName } from '../submission-export'
import {
  isTerminalTeamEvaluation, refreshedTeamBranchId, selectedTeamBranch, selectedTeamReport,
  teamSubmissionReviewerUrl, teamSubmissionSummary, teamVersionSummary,
} from '../team-submission-detail'
import type {
  EvaluationJobEvent, EvaluationJobPayload, ReviewerOption,
  ReviewerSelection, ReviewerReadState, SubmissionPayload, TeamSubmissionContext,
} from '../team-submission-detail'
import type { BranchPayload } from '../contracts'

const client = createTeamSubmissionClient({ request: authFetch, storage: supabase.storage.from('pitch-decks') })

export function useTeamSubmissionDetail({ deckId, authorized, context, onStartupRenamed }: {
  deckId: string
  authorized: boolean
  context: TeamSubmissionContext
  onStartupRenamed?: () => void
}) {
  const contextKind = context.kind
  const teamCohortId = context.kind === 'team' ? context.cohortId : null
  const inputRef = useRef<HTMLInputElement>(null)
  const [submission, setSubmission] = useState<SubmissionPayload | null>(null)
  const [branches, setBranches] = useState<BranchPayload[]>([])
  const [selectedBranchId, setSelectedBranchId] = useState<string | null>(deckId)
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
  const [showExport, setShowExport] = useState(false)
  const [showEvaluationPanel, setShowEvaluationPanel] = useState(false)
  const [reviewers, setReviewers] = useState<ReviewerOption[]>([])
  const [reviewerState, setReviewerState] = useState<ReviewerReadState>('loading')
  const [reviewerReload, setReviewerReload] = useState(0)
  const [reviewerSelection, setReviewerSelection] = useState<ReviewerSelection>('random')
  const [selectedReviewerIds, setSelectedReviewerIds] = useState<string[]>([])
  const [useDifferentJudges, setUseDifferentJudges] = useState(false)
  const [evaluationNotes, setEvaluationNotes] = useState('')
  const [runningBranchId, setRunningBranchId] = useState<string | null>(null)
  const [removingBranchId, setRemovingBranchId] = useState<string | null>(null)
  const [showRename, setShowRename] = useState(false)
  const [renamingStartup, setRenamingStartup] = useState(false)
  const [activeJobId, setActiveJobId] = useState<string | null>(null)
  const [activeJob, setActiveJob] = useState<EvaluationJobPayload | null>(null)
  const [jobEvents, setJobEvents] = useState<EvaluationJobEvent[]>([])
  const [retryingJob, setRetryingJob] = useState(false)

  const loadSubmission = useCallback(async () => {
    try {
      const payload = await client.loadSubmission(deckId)
      setSubmission(payload.submission)
      setBranches(payload.branches)
      setSelectedBranchId((current) => refreshedTeamBranchId({ kind: contextKind }, current, payload.branches))
    } catch {
      setSubmission(null)
      setBranches([])
    } finally {
      setLoading(false)
    }
  }, [deckId, contextKind])

  useEffect(() => {
    if (authorized) void loadSubmission()
  }, [authorized, loadSubmission])

  const selectedBranch = useMemo(() => selectedTeamBranch(branches, selectedBranchId), [branches, selectedBranchId])
  const selectedReport = useMemo(() => selectedTeamReport(selectedBranch, selectedReportId), [selectedBranch, selectedReportId])
  const reviewerUrl = teamSubmissionReviewerUrl(context, selectedBranch)

  useEffect(() => {
    if (!authorized) return
    if (!reviewerUrl) {
      setReviewers([])
      setReviewerState('unavailable')
      return
    }
    let cancelled = false
    setReviewerState('loading')
    client.loadReviewers(reviewerUrl).then(next => {
      if (cancelled) return
      setReviewers(next)
      setReviewerState('ready')
    }).catch(() => {
      if (cancelled) return
      setReviewers([])
      setReviewerState('unavailable')
    })
    return () => { cancelled = true }
  }, [authorized, reviewerUrl, reviewerReload])

  useEffect(() => { setSelectedReportId(null) }, [selectedBranchId])

  const summary = useMemo(() => teamSubmissionSummary(branches), [branches])
  const versionSummary = useMemo(() => teamVersionSummary(selectedBranch), [selectedBranch])

  const resetBranchForm = () => {
    setBranchName('')
    setBranchNotes('')
    setBranchFile(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const handleAddBranch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!branchName.trim()) { toast.error('Name this version'); return }
    if (!branchFile) { toast.error('Choose a PDF, PowerPoint (.pptx) or image file'); return }
    setAddingBranch(true)
    try {
      const payload = await client.createVersion(deckId, { name: branchName, notes: branchNotes, file: branchFile })
      resetBranchForm()
      setShowAddBranch(false)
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

  const loadEvaluationJob = useCallback(async (jobId: string) => {
    const payload = await client.loadJob(jobId)
    setActiveJob(payload.job)
    setJobEvents(payload.events)
    return payload.job
  }, [])

  const jobIsTerminal = isTerminalTeamEvaluation(activeJob)

  useEffect(() => {
    if (!activeJobId || jobIsTerminal) return
    let cancelled = false
    const tick = async () => {
      try {
        const job = await loadEvaluationJob(activeJobId)
        if (!job || cancelled) return
        if (job.status === 'completed' || job.status === 'partial') await loadSubmission()
      } catch {
        if (!cancelled) toast.error('Could not refresh evaluation progress')
      }
    }
    void tick()
    const interval = window.setInterval(() => { void tick() }, 2500)
    return () => {
      cancelled = true
      window.clearInterval(interval)
    }
  }, [activeJobId, activeJob?.status, jobIsTerminal, loadEvaluationJob, loadSubmission])

  const handleRunEvaluation = async (branchId: string) => {
    if (reviewerSelection === 'manual' && selectedReviewerIds.length < 3) {
      toast.error('Choose at least 3 judges')
      return
    }
    setRunningBranchId(branchId)
    try {
      const payload = await client.runEvaluation(branchId, {
        depth: 'detailed', selection: reviewerSelection, judgeIds: selectedReviewerIds,
        differentJudges: useDifferentJudges, notes: evaluationNotes,
      })
      setActiveJobId(payload.job_id)
      setActiveJob({ job_id: payload.job_id, status: payload.status || 'queued', current_step: 'preparing' })
      setJobEvents([{
        event_id: `local-${payload.job_id}`, step: 'preparing', status: 'running',
        message: 'Preparing your evaluation', created_at: new Date().toISOString(),
      }])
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
      const payload = await client.retryEvaluation(activeJobId)
      setActiveJob({ job_id: activeJobId, status: 'queued', current_step: 'preparing' })
      setJobEvents([{
        event_id: `retry-${activeJobId}`, step: 'preparing', status: 'running',
        message: 'Preparing your evaluation', created_at: new Date().toISOString(),
      }])
      toast.success(payload.message || 'Evaluation retry started')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not retry evaluation')
    } finally {
      setRetryingJob(false)
    }
  }

  const renameStartup = async (name: string) => {
    if (!teamCohortId || !submission) return false
    setRenamingStartup(true)
    try {
      const result = await client.renameStartup(teamCohortId, submission.submission_id, name)
      const nextName = result.name || name.trim()
      setSubmission((current) => current ? { ...current, title: nextName } : current)
      onStartupRenamed?.()
      toast.success('Startup renamed')
      return true
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not rename the startup')
      return false
    } finally {
      setRenamingStartup(false)
    }
  }

  const handleRemoveVersion = async (branch: BranchPayload) => {
    if (branch.status === 'evaluating') {
      toast.error('This version is currently being evaluated')
      return
    }
    const confirmed = window.confirm(
      `Remove "${branch.branch_name}"? This deletes the uploaded version and any evaluation results for that version.`
    )
    if (!confirmed) return
    setRemovingBranchId(branch.branch_id)
    try {
      await client.removeVersion(branch.branch_id)
      const remainingBranches = branches.filter((item) => item.branch_id !== branch.branch_id)
      setSelectedBranchId((current) => current !== branch.branch_id
        ? current
        : remainingBranches[remainingBranches.length - 1]?.branch_id || null)
      setSelectedReportId(null)
      await loadSubmission()
      toast.success('Version removed')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not remove version')
    } finally {
      setRemovingBranchId(null)
    }
  }

  const exportToCSV = () => {
    if (!submission || !selectedBranch || selectedBranch.reports.length === 0) return
    const csv = submissionVersionCsv(selectedBranch)
    const url = window.URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const link = document.createElement('a')
    link.href = url
    link.download = submissionVersionCsvFileName(submission.title, selectedBranch.branch_name)
    link.click()
    window.URL.revokeObjectURL(url)
  }

  return {
    submission, branches, selectedBranch, selectedReport, loading, summary, versionSummary,
    inputRef, branchName, branchNotes, branchFile, addingBranch,
    showAddBranch, showDeckPanel, showBranchesPanel, showRawData, showExport, showEvaluationPanel,
    reviewers, reviewerState, retryReviewers: () => setReviewerReload(value => value + 1),
    reviewerSelection, selectedReviewerIds, useDifferentJudges, evaluationNotes,
    runningBranchId, removingBranchId, activeJob, jobEvents, retryingJob, showRename, renamingStartup,
    setBranchName, setBranchNotes, setBranchFile, setSelectedBranchId, setSelectedReportId,
    setShowAddBranch, setShowDeckPanel, setShowBranchesPanel, setShowRawData, setShowExport, setShowEvaluationPanel, setShowRename,
    setReviewerSelection, setSelectedReviewerIds, setUseDifferentJudges, setEvaluationNotes,
    handleAddBranch, handleRunEvaluation, handleRetryEvaluation, handleRemoveVersion, renameStartup, exportToCSV,
    closeProgress: () => { setActiveJob(null); setActiveJobId(null); setJobEvents([]) },
  }
}

export type TeamSubmissionDetailController = ReturnType<typeof useTeamSubmissionDetail>

'use client'

import { use, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactNode, RefObject } from 'react'
import Link from 'next/link'
import { ArrowUpRight, CheckCircle2, ChevronLeft, ChevronRight, FileText, GitFork, Plus, UploadCloud, UsersRound, X } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { supabase } from '@/lib/supabase'
import type { CustomerEvaluationMode } from '@/lib/branches'
import { formatBranchStatus, formatEvaluationMode } from '@/lib/branches'
import { PageLoader } from '@/components/page-loader'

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

type SubmissionPayload = {
  submission_id: string
  title: string
  track?: string | null
  created_at: string
}

const EVALUATION_MODES: CustomerEvaluationMode[] = ['ai', 'human', 'hybrid']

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
  const [branchMode, setBranchMode] = useState<CustomerEvaluationMode>('ai')
  const [branchFile, setBranchFile] = useState<File | null>(null)
  const [addingBranch, setAddingBranch] = useState(false)
  const [runningBranchId, setRunningBranchId] = useState<string | null>(null)
  const [showDeckPanel, setShowDeckPanel] = useState(false)
  const [showBranchesPanel, setShowBranchesPanel] = useState(false)

  const loadSubmission = async () => {
    try {
      const response = await authFetch(`/api/entrepreneur/submissions/${resolvedParams.id}`)
      if (!response.ok) throw new Error('Failed to load submission')
      const payload = await response.json()
      const nextBranches = payload.branches || []
      setSubmission(payload.submission || null)
      setBranches(nextBranches)
      setSelectedBranchId((current) => current || nextBranches[0]?.branch_id || null)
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
    const reports = branches.flatMap((branch) => branch.reports)
    const reportScoreTotal = reports.reduce((sum, report) => sum + report.overall_score, 0)
    const branchScoreTotal = scored.reduce((sum, branch) => sum + (branch.latest_report?.overall_score || 0), 0)
    const passCount = reports.filter((report) => report.pass_fail).length
    const best = scored.reduce<BranchPayload | null>((current, branch) => {
      if (!current) return branch
      return (branch.latest_report?.overall_score || 0) > (current.latest_report?.overall_score || 0) ? branch : current
    }, null)

    return {
      fileCount: branches.length,
      reportCount: reports.length,
      averageScore: reports.length ? reportScoreTotal / reports.length : scored.length ? branchScoreTotal / scored.length : null,
      passRate: reports.length ? `${passCount}/${reports.length}` : '-',
      passPercent: reports.length ? `${Math.round((passCount / reports.length) * 100)}%` : '-',
      best,
    }
  }, [branches])

  const resetBranchForm = () => {
    setBranchName('')
    setBranchNotes('')
    setBranchMode('ai')
    setBranchFile(null)
    if (inputRef.current) inputRef.current.value = ''
  }

  const handleAddBranch = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!branchName.trim()) {
      toast.error('Name this pitch file')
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
      const fileName = `customer-branches/${resolvedParams.id}/${Date.now()}-${safeFilePart(baseName)}.${extension}`

      const { error: uploadError } = await supabase.storage
        .from('pitch-decks')
        .upload(fileName, branchFile)

      if (uploadError) {
        throw new Error(uploadError.message || 'Upload failed')
      }

      const { data: urlData } = supabase.storage
        .from('pitch-decks')
        .getPublicUrl(fileName)

      const response = await authFetch(`/api/entrepreneur/submissions/${resolvedParams.id}/branches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          branch_name: branchName.trim(),
          branch_notes: branchNotes.trim() || null,
          file_url: urlData.publicUrl,
          requested_evaluation_mode: branchMode,
        }),
      })

      if (!response.ok) {
        const payload = await response.json().catch(() => ({}))
        throw new Error(payload.error || 'Could not add pitch file')
      }

      const payload = await response.json()
      toast.success('Pitch file added')
      resetBranchForm()
      setShowAddBranch(false)
      setSelectedBranchId(payload.branch_id)
      await loadSubmission()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not add pitch file'
      toast.error(message)
    } finally {
      setAddingBranch(false)
    }
  }

  const handleRunEvaluation = async (branchId: string) => {
    setRunningBranchId(branchId)
    try {
      const response = await authFetch(`/api/entrepreneur/branches/${branchId}/run`, {
        method: 'POST',
      })

      const payload = await response.json().catch(() => ({}))
      if (!response.ok) {
        throw new Error(payload.error || 'Could not run evaluation')
      }

      toast.success(payload.message || 'Evaluation completed')
      await loadSubmission()
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not run evaluation'
      toast.error(message)
    } finally {
      setRunningBranchId(null)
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
                <Badge variant="outline">{summary.fileCount} files</Badge>
                <Badge variant="outline">{summary.reportCount} reports</Badge>
              </div>
              <div className="mt-2 text-sm font-bold text-[#454745]">
                {selectedBranch ? `${selectedBranch.branch_name} · ${formatEvaluationMode(selectedBranch.requested_evaluation_mode)}` : 'No file selected'}
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button variant="outline" onClick={() => setShowDeckPanel(true)} disabled={!selectedBranch?.file_url}>
                <FileText className="size-4" />
                Deck
              </Button>
              <Button variant="outline" onClick={() => setShowBranchesPanel(true)}>
                <GitFork className="size-4" />
                Branches
              </Button>
              <Button variant="outline" onClick={() => setShowAddBranch(true)}>
                <Plus className="size-4" />
                Add file
              </Button>
              {selectedBranch ? (
                <Button
                  onClick={() => handleRunEvaluation(selectedBranch.branch_id)}
                  disabled={runningBranchId === selectedBranch.branch_id || selectedBranch.status === 'evaluating'}
                >
                  {runningBranchId === selectedBranch.branch_id ? 'Running...' : 'Run evaluation'}
                </Button>
              ) : null}
            </div>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-3 xl:grid-cols-6">
            <OverviewMetric label="Average score" value={formatScore(summary.averageScore)} />
            <OverviewMetric label="Pass rate" value={summary.passPercent} detail={summary.reportCount ? summary.passRate : undefined} />
            <OverviewMetric label="Assessments" value={String(summary.reportCount)} />
            <OverviewMetric label="Files" value={String(summary.fileCount)} />
            <OverviewMetric label="Request type" value={selectedBranch ? formatEvaluationMode(selectedBranch.requested_evaluation_mode) : '-'} />
            <OverviewMetric label="Best file" value={summary.best?.branch_name || '-'} />
          </div>
        </header>

        {showAddBranch ? (
          <AddFilePanel
            branchName={branchName}
            branchNotes={branchNotes}
            branchMode={branchMode}
            branchFile={branchFile}
            inputRef={inputRef}
            addingBranch={addingBranch}
            onNameChange={setBranchName}
            onNotesChange={setBranchNotes}
            onModeChange={setBranchMode}
            onFileChange={setBranchFile}
            onCancel={() => setShowAddBranch(false)}
            onSubmit={handleAddBranch}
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
              Add a pitch file to start.
            </CardContent>
          </Card>
        )}

        {showDeckPanel ? (
          <PanelOverlay title="Deck pages" onClose={() => setShowDeckPanel(false)}>
            <DeckPagesPanel branch={selectedBranch} report={selectedReport} />
          </PanelOverlay>
        ) : null}

        {showBranchesPanel ? (
          <PanelOverlay title="Branches" onClose={() => setShowBranchesPanel(false)}>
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

function AddFilePanel({
  branchName,
  branchNotes,
  branchMode,
  branchFile,
  inputRef,
  addingBranch,
  onNameChange,
  onNotesChange,
  onModeChange,
  onFileChange,
  onCancel,
  onSubmit,
}: {
  branchName: string
  branchNotes: string
  branchMode: CustomerEvaluationMode
  branchFile: File | null
  inputRef: RefObject<HTMLInputElement | null>
  addingBranch: boolean
  onNameChange: (value: string) => void
  onNotesChange: (value: string) => void
  onModeChange: (value: CustomerEvaluationMode) => void
  onFileChange: (file: File | null) => void
  onCancel: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}) {
  return (
    <Card className="rounded-[28px] border-[#9fe870] bg-white">
      <CardContent className="p-5">
        <form className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]" onSubmit={onSubmit}>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="branchName">File label</Label>
              <Input
                id="branchName"
                value={branchName}
                onChange={(event) => onNameChange(event.target.value)}
                placeholder="Investor revision, final pitch, technical deck..."
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="branchNotes">Change notes</Label>
              <Input
                id="branchNotes"
                value={branchNotes}
                onChange={(event) => onNotesChange(event.target.value)}
                placeholder="What changed in this upload?"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div className="grid gap-2 sm:grid-cols-3">
              {EVALUATION_MODES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => onModeChange(item)}
                  className={`rounded-2xl border px-4 py-3 text-left text-sm font-bold transition ${
                    branchMode === item
                      ? 'border-[#163300] bg-[#9fe870] text-[#163300]'
                      : 'border-[rgba(14,15,12,0.12)] bg-white text-[#454745] hover:bg-[#e2f6d5]'
                  }`}
                >
                  {formatEvaluationMode(item)}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                ref={inputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(event) => onFileChange(event.target.files?.[0] || null)}
              />
              <Button type="button" variant="outline" onClick={() => inputRef.current?.click()}>
                <UploadCloud className="size-4" />
                {branchFile ? 'PDF selected' : 'Choose PDF'}
              </Button>
              <Button type="submit" disabled={addingBranch}>
                {addingBranch ? 'Adding...' : 'Add'}
              </Button>
              <Button type="button" variant="outline" onClick={onCancel}>
                Cancel
              </Button>
            </div>
          </div>
        </form>
      </CardContent>
    </Card>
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
          <GitFork className="size-4 text-[#454745]" />
          <h2 className="text-base font-black">Branches</h2>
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
            No report has been generated for this file yet.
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
            No PDF is attached to this file.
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

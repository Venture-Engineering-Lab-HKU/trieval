'use client'

import { useEffect, useState } from 'react'
import { ArrowUpRight, Download, FileText, Image as ImageIcon, Layers3, Trash2, UsersRound, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { CustomerEvaluationMode } from '@/lib/branches'
import type { EvaluationMetric } from '@/lib/types'
import { formatBranchStatus } from '@/lib/branches'
import { detectVideoProvider } from '@/lib/video-utils'
import { isImageContentType, materialDownloadName, materialTitle } from '@/lib/materials'
import {
  SubmissionDetailBadgeRow,
  SubmissionDetailModal,
  SubmissionDetailPillSelector,
  SubmissionDetailWorkspace,
} from '@/components/submission-detail'

// ─── Types ───────────────────────────────────────────────────────────────────

export type EvaluationReport = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  created_at: string
  criterion_scores?: Record<string, number> | null
  metrics_config?: EvaluationMetric[] | null
  assignment_type?: 'ai' | 'human' | null
  panel_name?: string | null
  judge_name?: string | null
}

export type BranchPayload = {
  branch_id: string
  branch_name: string
  branch_notes?: string | null
  branch_order: number
  branch_created_from_deck_id?: string | null
  status: string
  file_url?: string | null
  cohort_id?: string | null
  content_type?: string | null
  source_type?: string | null
  requested_evaluation_mode: CustomerEvaluationMode
  request_notes?: string | null
  created_at: string
  latest_report: EvaluationReport | null
  reports: EvaluationReport[]
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function formatScore(score?: number | null) {
  return score === null || score === undefined ? '-' : score.toFixed(1)
}

export function deckEmbedUrl(url?: string | null) {
  if (!url) return null
  const separator = url.includes('#') ? '&' : '#'
  return `${url}${separator}view=FitH&toolbar=0&navpanes=0`
}

export function getYouTubeEmbedUrl(url?: string | null): string | null {
  if (!url) return null
  const standard = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{11})/)
  if (standard) return `https://www.youtube.com/embed/${standard[1]}`
  if (url.includes('youtube.com/embed/')) return url
  return null
}

export function getLoomEmbedUrl(url?: string | null): string | null {
  if (!url) return null

  try {
    const parsed = new URL(url)
    if (!parsed.hostname.toLowerCase().includes('loom.com')) return null

    const segments = parsed.pathname.split('/').filter(Boolean)
    const shareIndex = segments.findIndex((segment) => segment === 'share' || segment === 'embed')
    const videoId = shareIndex >= 0 ? segments[shareIndex + 1] : null

    return videoId ? `https://www.loom.com/embed/${videoId}` : null
  } catch {
    return null
  }
}

export function getVimeoEmbedUrl(url?: string | null): string | null {
  if (!url) return null

  if (url.includes('player.vimeo.com/video/')) return url

  try {
    const parsed = new URL(url)
    if (!parsed.hostname.toLowerCase().includes('vimeo.com')) return null

    const videoId = parsed.pathname.split('/').filter(Boolean).find((segment) => /^\d+$/.test(segment))
    return videoId ? `https://player.vimeo.com/video/${videoId}` : null
  } catch {
    return null
  }
}

export function getHostedVideoEmbedUrl(url?: string | null): string | null {
  return getYouTubeEmbedUrl(url) || getLoomEmbedUrl(url) || getVimeoEmbedUrl(url)
}

export function isVideoUrl(branch?: BranchPayload | null): boolean {
  if (!branch) return false
  if (branch.content_type === 'video') return true
  return getHostedVideoEmbedUrl(branch.file_url) !== null
}

export function safeFilePart(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

export function getReportReviewer(report: EvaluationReport) {
  if (report.judge_name) return report.judge_name
  if (report.assignment_type === 'human') return 'Human reviewer'
  if (report.assignment_type === 'ai') return 'AI evaluator'
  return 'Evaluator'
}

export function getCriterionRows(
  scores?: Record<string, number> | null,
  metrics?: EvaluationMetric[] | null,
  sort: 'score' | 'order' = 'score'
) {
  const metricById = new Map((metrics || []).map((metric) => [metric.id, metric]))
  const rows = Object.entries(scores || {})
    .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
    .map(([id, value]) => {
      const metric = metricById.get(id)
      return {
        id,
        label: metric?.name || id.replace(/_/g, ' '),
        value,
        order: metric?.order ?? 999,
        maxScore: metric?.max_score ?? Math.max(10, value),
      }
    })

  return rows.sort((a, b) => sort === 'order' ? a.order - b.order : b.value - a.value)
}

// ─── Atoms ───────────────────────────────────────────────────────────────────

export function ScoreDonut({
  score,
  sizeClassName,
  valueClassName,
  maxScore = 10,
}: {
  score: number
  sizeClassName: string
  valueClassName: string
  maxScore?: number
}) {
  const degrees = Math.min(360, Math.max(0, (score / Math.max(1, maxScore)) * 360))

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

export function MetricSummary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white p-3">
      <div className="text-xs font-black uppercase text-[#454745]">{label}</div>
      <div className="mt-1 truncate text-sm font-black capitalize text-[#0e0f0c]">{value}</div>
    </div>
  )
}

export function ReportText({ title, value }: { title: string; value?: string | null }) {
  return (
    <section className="min-h-40 rounded-[24px] bg-[#fbfcf8] p-5">
      <div className="text-xs font-black uppercase text-[#454745]">{title}</div>
      <p className="mt-3 text-sm font-semibold leading-6 text-[#0e0f0c]">
        {value || 'No details provided.'}
      </p>
    </section>
  )
}

// ─── Report panels ────────────────────────────────────────────────────────────

export function EvaluationSummarySection({ report }: { report: EvaluationReport }) {
  const rows = getCriterionRows(report.criterion_scores, report.metrics_config)
  const strongest = rows[0]
  const weakest = rows[rows.length - 1]
  const average = rows.length
    ? rows.reduce((sum, row) => sum + row.value, 0) / rows.length
    : null

  return (
    <section className="mb-4 rounded-[24px] bg-[#fbfcf8] p-4">
      <div className="text-sm font-black text-[#454745]">Evaluation summary</div>
      <div className="mt-3 grid gap-3 md:grid-cols-4">
        <MetricSummary label="Decision" value={report.pass_fail ? 'Recommended' : 'Not recommended'} />
        <MetricSummary label="Criteria average" value={formatScore(average)} />
        <MetricSummary label="Strongest signal" value={strongest ? strongest.label : '-'} />
        <MetricSummary label="Needs review" value={weakest ? weakest.label : '-'} />
      </div>
    </section>
  )
}

export function OverallScorePanel({ report }: { report: EvaluationReport }) {
  const maxScore = report.metrics_config?.length
    ? Math.max(...report.metrics_config.map((metric) => metric.max_score ?? 10))
    : 10

  return (
    <div className="rounded-[28px] bg-[#0e0f0c] p-6 text-white">
      <div className="text-sm font-black text-white/55">Overall score</div>
      <div className="mt-5 flex justify-center">
        <ScoreDonut score={report.overall_score} maxScore={maxScore} sizeClassName="size-44" valueClassName="text-5xl" />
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

export function CriteriaOverview({ report }: { report: EvaluationReport }) {
  const rows = getCriterionRows(report.criterion_scores, report.metrics_config, 'order')
  const maxScore = rows.length ? Math.max(...rows.map((row) => row.maxScore)) : 10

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
        <div className="text-xs font-bold text-[#454745]">out of {maxScore}</div>
      </div>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {rows.map((row) => (
          <div key={row.id} className="flex min-h-28 items-center gap-4 rounded-[22px] bg-white p-4">
            <ScoreDonut score={row.value} maxScore={row.maxScore} sizeClassName="size-20 shrink-0" valueClassName="text-xl" />
            <div className="min-w-0">
              <div className="truncate text-sm font-black capitalize text-[#0e0f0c]">
                {row.label}
              </div>
              <div className="mt-1 text-xs font-bold text-[#454745]">
                {row.value >= row.maxScore * 0.7 ? 'Strong signal' : row.value >= row.maxScore * 0.5 ? 'Moderate signal' : 'Needs review'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export function EvaluationReportView({ report }: { report: EvaluationReport }) {
  return (
    <div className="pt-5">
      <EvaluationSummarySection report={report} />
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
        <OverallScorePanel report={report} />
        <div className="space-y-4">
          <CriteriaOverview report={report} />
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

// ─── Composite panels ─────────────────────────────────────────────────────────

export function ReportWorkspace({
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
        <div className="text-sm font-semibold text-[#454745]">
          No evaluations have been run for this version.
        </div>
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

export function BranchRail({
  branches,
  selectedBranchId,
  onSelect,
  onRemove,
  removingBranchId,
}: {
  branches: BranchPayload[]
  selectedBranchId: string | null
  onSelect: (branchId: string) => void
  onRemove?: (branch: BranchPayload) => void
  removingBranchId?: string | null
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
            const removing = removingBranchId === branch.branch_id
            return (
              <div
                key={branch.branch_id}
                className={`flex w-full items-center gap-2 rounded-[18px] border p-2 transition ${
                  selected
                    ? 'border-[#0e0f0c] bg-[#0e0f0c] text-white'
                    : 'border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelect(branch.branch_id)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-[14px] p-1.5 text-left"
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
                {onRemove ? (
                  <Button
                    type="button"
                    variant={selected ? 'secondary' : 'outline'}
                    size="icon-sm"
                    onClick={() => onRemove(branch)}
                    disabled={removing || branch.status === 'evaluating'}
                    aria-label={`Remove ${branch.branch_name}`}
                    title={branch.status === 'evaluating' ? 'Evaluation in progress' : 'Remove version'}
                    className={selected ? 'bg-white/10 text-white hover:bg-white/20 hover:text-white' : 'text-[#8a1f1f] hover:bg-[#ffe1df] hover:text-[#8a1f1f]'}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                ) : null}
              </div>
            )
          })}
        </div>
      </CardContent>
    </Card>
  )
}

export function DeckModal({
  branch,
  onClose,
}: {
  branch: BranchPayload | null
  onClose: () => void
}) {
  const hostedVideoEmbedUrl = getHostedVideoEmbedUrl(branch?.file_url)
  const videoProvider = branch?.file_url ? detectVideoProvider(branch.file_url) : 'generic'
  const isVideo = branch?.content_type === 'video' || hostedVideoEmbedUrl !== null
  const isImage = isImageContentType(branch?.content_type)
  const needsObjectPreview = Boolean(branch?.file_url) && (!isVideo || hostedVideoEmbedUrl === null)
  const [objectPreviewUrl, setObjectPreviewUrl] = useState<string | null>(null)
  const [objectPreviewState, setObjectPreviewState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const fileName = branch
    ? materialDownloadName(safeFilePart(branch.branch_name || 'submission'), branch.content_type)
    : 'submission.pdf'
  const pdfEmbedUrl = !isVideo && !isImage
    ? deckEmbedUrl(objectPreviewUrl || (objectPreviewState === 'error' ? branch?.file_url : null))
    : null
  const imagePreviewUrl = isImage
    ? objectPreviewUrl || (objectPreviewState === 'error' ? branch?.file_url || null : null)
    : null
  const directVideoUrl = isVideo && hostedVideoEmbedUrl === null
    ? objectPreviewUrl || (objectPreviewState === 'error' ? branch?.file_url || null : null)
    : null

  useEffect(() => {
    if (!branch?.file_url || !needsObjectPreview) {
      setObjectPreviewUrl(null)
      setObjectPreviewState('idle')
      return
    }

    const controller = new AbortController()
    let nextObjectUrl: string | null = null

    setObjectPreviewState('loading')
    setObjectPreviewUrl(null)

    fetch(branch.file_url, {
      signal: controller.signal,
      mode: 'cors',
      credentials: 'omit',
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Preview fetch failed with status ${response.status}`)
        }

        const blob = await response.blob()
        nextObjectUrl = URL.createObjectURL(blob)
        setObjectPreviewUrl(nextObjectUrl)
        setObjectPreviewState('ready')
      })
      .catch(() => {
        if (controller.signal.aborted) return
        setObjectPreviewUrl(null)
        setObjectPreviewState('error')
      })

    return () => {
      controller.abort()
      if (nextObjectUrl) {
        URL.revokeObjectURL(nextObjectUrl)
      }
    }
  }, [branch?.branch_id, branch?.file_url, needsObjectPreview])

  return (
    <SubmissionDetailModal onClose={onClose} maxWidthClassName="max-w-[1180px]" showCloseButton={false}>
      <div className="flex max-h-[92vh] w-full max-w-[1180px] flex-col overflow-hidden rounded-[32px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px]">
        <div className="flex flex-col gap-4 border-b border-[rgba(14,15,12,0.10)] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {isImage ? (
                <ImageIcon className="size-5 text-[#454745]" />
              ) : (
                <FileText className="size-5 text-[#454745]" />
              )}
              <h2 className="truncate text-2xl font-black">
                {isVideo ? 'Video preview' : `${materialTitle(branch?.content_type)} preview`}
              </h2>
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
                {!isVideo ? (
                  <Button asChild variant="outline">
                    <a href={branch.file_url} download={fileName}>
                      <Download className="size-4" />
                      Download
                    </a>
                  </Button>
                ) : null}
              </>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="grid size-10 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-white text-[#0e0f0c] shadow-sm transition hover:bg-[#e2f6d5]"
              aria-label="Close preview"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {hostedVideoEmbedUrl ? (
          <div className="min-h-0 flex-1 bg-[#0e0f0c] p-4">
            <div className="aspect-video w-full overflow-hidden rounded-[24px] border border-white/10">
              <iframe
                title={`${branch?.branch_name || 'Pitch'} video`}
                src={videoProvider === 'youtube' ? `${hostedVideoEmbedUrl}?rel=0&modestbranding=1` : hostedVideoEmbedUrl}
                className="h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        ) : isVideo ? (
          <div className="min-h-0 flex-1 bg-[#0e0f0c] p-4">
            <div className="flex h-[72vh] min-h-[520px] items-center justify-center overflow-hidden rounded-[24px] border border-white/10 bg-black">
              {directVideoUrl ? (
                <video
                  key={directVideoUrl}
                  className="h-full w-full bg-black"
                  controls
                  preload="metadata"
                  playsInline
                >
                  <source src={directVideoUrl} />
                </video>
              ) : (
                <div className="px-6 text-center text-sm font-semibold text-white/70">
                  {objectPreviewState === 'loading' ? 'Loading video preview…' : 'Video preview not available.'}
                </div>
              )}
            </div>
          </div>
        ) : imagePreviewUrl ? (
          <div className="min-h-0 flex-1 bg-[#0e0f0c] p-4">
            <div className="flex h-[72vh] min-h-[520px] items-center justify-center overflow-hidden rounded-[24px] border border-white/10 bg-[#111]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imagePreviewUrl}
                alt={`${branch?.branch_name || 'Submission'} image preview`}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          </div>
        ) : pdfEmbedUrl ? (
          <div className="min-h-0 flex-1 bg-[#0e0f0c] p-4">
            <div className="h-[72vh] min-h-[520px] overflow-hidden rounded-[24px] border border-white/10 bg-[#fbfcf8]">
              <iframe
                title={`${branch?.branch_name || 'Submission'} PDF preview`}
                src={pdfEmbedUrl}
                className="h-full w-full border-0 bg-[#fbfcf8]"
              />
            </div>
          </div>
        ) : objectPreviewState === 'loading' ? (
          <div className="grid min-h-[520px] place-items-center p-8 text-center text-sm font-semibold text-[#454745]">
            Loading {materialTitle(branch?.content_type).toLowerCase()} preview…
          </div>
        ) : (
          <div className="grid min-h-[520px] place-items-center p-8 text-center text-sm font-semibold text-[#454745]">
            {isVideo ? 'Video preview not available.' : `No ${materialTitle(branch?.content_type).toLowerCase()} is attached to this version.`}
          </div>
        )}
      </div>
    </SubmissionDetailModal>
  )
}

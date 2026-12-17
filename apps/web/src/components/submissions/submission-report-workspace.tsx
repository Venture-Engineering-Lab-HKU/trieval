'use client'

import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  Download,
  FileText,
  Image as ImageIcon,
  Layers3,
  Trash2,
  UsersRound,
  X,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { formatBranchStatus } from '@/lib/workspace/branches'
import { detectVideoProvider } from '@/lib/media/video-utils'
import { isImageContentType, materialDownloadName, materialTitle, safeFilePart } from '@/lib/workspace/materials'
import {
  SubmissionDetailBadgeRow,
  SubmissionDetailModal,
  SubmissionDetailWorkspace,
} from '@/components/submissions/submission-detail'
import { ContentState } from '@/components/layout/content-state'
import { EvaluationResultsView } from '@/components/evaluation/evaluation-results-view'
import { SubmissionGrowthWorkspace } from './submission-growth-workspace'
import { MaterialLink } from './material-link'
import { signMaterialUrl } from '@/hooks/use-material-url'
import { RawDataDialog } from '@/components/submissions/raw-data-dialog'
import {
  isJudgeOwnedReportPayload,
  withoutJudgeOwnedReviewerAggregates,
} from '@/lib/evaluation/reports/report-contract'
import type { BranchPayload, EvaluationReport } from '@/lib/workspace/submissions/contracts'
import {
  formatScore,
  getReportReviewer,
  getCriterionRows,
  formatCriterionName,
  sortVisualEvidence,
  hasGeminiRows,
  reportModeLabel,
  listText,
  compactText,
} from '@/lib/evaluation/reports/submission-view'
// ─── Types ───────────────────────────────────────────────────────────────────

export { formatScore, getReportReviewer, getCriterionRows } from '@/lib/evaluation/reports/submission-view'
export { safeFilePart } from '@/lib/workspace/materials'
export type { BranchPayload, EvaluationReport } from '@/lib/workspace/submissions/contracts'

export type ReportViewMode = 'compact' | 'detailed'

// ─── Helpers ─────────────────────────────────────────────────────────────────

export function deckEmbedUrl(url?: string | null) {
  if (!url) return null
  const separator = url.includes('#') ? '&' : '#'
  return `${url}${separator}view=FitH&toolbar=0&navpanes=0`
}

function objectPreviewFetchUrl(url: string) {
  try {
    const parsed = new URL(url, window.location.href)
    const isLocalExample = ['localhost', '127.0.0.1'].includes(parsed.hostname)
      && parsed.pathname.startsWith('/examples/')
    return isLocalExample
      ? `${window.location.origin}${parsed.pathname}${parsed.search}`
      : url
  } catch {
    return url
  }
}

function exampleDeckPreviewUrl(url?: string | null) {
  if (!url) return null
  try {
    const parsed = new URL(url, window.location.href)
    const match = parsed.pathname.match(/^\/examples\/([^/]+)\.pdf$/i)
    return match ? `/examples/previews/${match[1]}.png` : null
  } catch {
    return null
  }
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
      className={`grid min-w-0 place-items-center rounded-full ${sizeClassName}`}
      role="img" aria-label={`Score ${score.toFixed(1)} out of ${maxScore}`}
      style={{ background: `conic-gradient(var(--primary) 0deg ${degrees}deg, var(--border) ${degrees}deg 360deg)` }}
    >
      <div className="grid min-w-0 size-[72%] place-items-center rounded-full bg-muted text-foreground">
        <div className={`font-semibold leading-none ${valueClassName}`}>{score.toFixed(1)}</div>
      </div>
    </div>
  )
}

export function MetricSummary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-card p-3">
      <div className="text-xs font-semibold uppercase text-muted-foreground">{label}</div>
      <div className="mt-1 break-words text-sm font-semibold capitalize text-foreground">{value}</div>
    </div>
  )
}

export function ReportText({ title, value }: { title: string; value?: string | null }) {
  return (
    <section className="min-h-40 rounded-[var(--radius-card)] bg-muted p-5">
      <div className="text-xs font-semibold uppercase text-muted-foreground">{title}</div>
      <p className="mt-3 text-sm font-semibold leading-6 text-foreground">
        {value || 'No details provided.'}
      </p>
    </section>
  )
}

export function EvidenceSnapshotSection({ report }: { report: EvaluationReport }) {
  const evidence = sortVisualEvidence(report.visual_evidence || [])
  if (evidence.length === 0) return null

  return (
    <section className="rounded-[var(--radius-panel)] bg-muted p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-sm font-semibold text-muted-foreground">Evidence snapshot</div>
          <p className="mt-1 text-sm font-semibold text-muted-foreground">
            Short version of the PDF evidence. Full mode shows criterion reasoning and detailed visual grounding.
          </p>
        </div>
        <div className="text-xs font-bold text-muted-foreground">{Math.min(2, evidence.length)} of {evidence.length} notes</div>
      </div>

      <div className="mt-4 grid min-w-0 gap-3 xl:grid-cols-2">
        {evidence.slice(0, 2).map((item) => (
          <article key={item.rubric_id} className="rounded-[var(--radius-card)] bg-card p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="break-words text-sm font-semibold text-foreground">{item.rubric_name}</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
                  {compactText(item.judge_specific_take || item.visual_grounding, 1, 180) || 'No evidence note returned.'}
                </p>
              </div>
              <div className="shrink-0 rounded-[var(--radius-card)] bg-success-surface px-3 py-2 text-center text-success">
                <div className="text-[10px] font-semibold uppercase">Score</div>
                <div className="text-lg font-semibold leading-none">{formatScore(item.score)}</div>
              </div>
            </div>

            {item.slide_references?.length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {item.slide_references.slice(0, 2).map((slide, index) => (
                  <span key={`${slide.slide_number}-${index}`} className="rounded-full border border-border bg-muted px-3 py-1 text-xs font-bold text-muted-foreground">
                    Slide {slide.slide_number ?? '?'}{slide.reason ? `: ${compactText(slide.reason, 1, 70)}` : ''}
                  </span>
                ))}
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  )
}

export function VisualEvidenceSection({ report }: { report: EvaluationReport }) {
  const evidence = sortVisualEvidence(report.visual_evidence || [])
  if (evidence.length === 0) return null

  return (
    <section className="rounded-[var(--radius-panel)] bg-muted p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-sm font-semibold text-muted-foreground">Submission evidence</div>
          <p className="mt-1 text-sm font-semibold text-muted-foreground">
            Visual grounding, slide references, and criterion reasoning from the PDF review.
          </p>
        </div>
        <div className="text-xs font-bold text-muted-foreground">{evidence.length} rubric views</div>
      </div>

      <div className="mt-5 grid min-w-0 gap-4">
        {evidence.map((item) => {
          const criterionScores = Object.entries(item.criterion_scores || {})
            .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
          const reasoning = Object.entries(item.criterion_reasoning || {})

          return (
            <article key={item.rubric_id} className="rounded-[var(--radius-card)] bg-card p-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-base font-semibold text-foreground">{item.rubric_name}</h4>
                    {item.recommendation ? (
                      <Badge variant="outline" className="capitalize">{item.recommendation}</Badge>
                    ) : null}
                  </div>
                  {item.judge_specific_take ? (
                    <p className="mt-2 text-sm font-semibold leading-6 text-foreground">{item.judge_specific_take}</p>
                  ) : null}
                </div>
                <div className="shrink-0 rounded-[var(--radius-card)] bg-success-surface px-4 py-3 text-center text-success">
                  <div className="text-xs font-semibold uppercase">Score</div>
                  <div className="text-2xl font-semibold leading-none">{formatScore(item.score)}</div>
                </div>
              </div>

              {criterionScores.length > 0 ? (
                <div className="mt-4 grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {criterionScores.map(([id, value]) => (
                    <div key={id} className="rounded-[var(--radius-card)] bg-muted px-3 py-2">
                      <div className="break-words text-xs font-semibold uppercase text-muted-foreground">{formatCriterionName(id)}</div>
                      <div className="mt-1 text-lg font-semibold text-foreground">{formatScore(value)}<span className="text-xs text-muted-foreground">/10</span></div>
                    </div>
                  ))}
                </div>
              ) : null}

              {item.visual_grounding ? (
                <div className="mt-4 rounded-[var(--radius-card)] bg-muted p-3">
                  <div className="text-xs font-semibold uppercase text-muted-foreground">Visual grounding</div>
                  <p className="mt-1 text-sm font-semibold leading-6 text-foreground">{item.visual_grounding}</p>
                </div>
              ) : null}

              {reasoning.length > 0 ? (
                <div className="mt-3 grid min-w-0 gap-2">
                  {reasoning.slice(0, 6).map(([id, value]) => (
                    <div key={id} className="rounded-[var(--radius-card)] border border-border px-3 py-2">
                      <div className="text-xs font-semibold uppercase text-muted-foreground">{formatCriterionName(id)}</div>
                      <p className="mt-1 text-sm font-semibold leading-6 text-foreground">{value}</p>
                    </div>
                  ))}
                </div>
              ) : null}

              {item.slide_references?.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.slide_references.slice(0, 6).map((slide, index) => (
                    <span key={`${slide.slide_number}-${index}`} className="rounded-full border border-border bg-card px-3 py-1 text-xs font-bold text-muted-foreground">
                      Slide {slide.slide_number ?? '?'}{slide.reason ? `: ${slide.reason}` : ''}
                    </span>
                  ))}
                </div>
              ) : null}
            </article>
          )
        })}
      </div>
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
    <section className="mb-4 rounded-[var(--radius-card)] bg-muted p-4">
      <div className="text-sm font-semibold text-muted-foreground">Evaluation summary</div>
      <div className="mt-3 grid min-w-0 grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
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
    <div className="rounded-[var(--radius-panel)] bg-muted p-4 text-foreground sm:p-6">
      <div className="text-sm font-semibold text-muted-foreground">Overall score</div>
      <div className="mt-5 flex justify-center">
        <ScoreDonut score={report.overall_score} maxScore={maxScore} sizeClassName="size-36 sm:size-44" valueClassName="text-4xl sm:text-5xl" />
      </div>
      <Badge className="mt-5 bg-success-surface text-success hover:bg-success-surface">
        {report.pass_fail ? 'Recommended' : 'Not recommended'}
      </Badge>
      <div className="mt-5 space-y-2 text-sm font-bold text-muted-foreground">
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
      <div className="rounded-[var(--radius-panel)] bg-muted p-5">
        <div className="text-sm font-semibold text-muted-foreground">Criteria scores</div>
        <p className="mt-2 text-sm font-semibold text-muted-foreground">No criterion breakdown is available for this report.</p>
      </div>
    )
  }

  return (
    <div className="rounded-[var(--radius-panel)] bg-muted p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-muted-foreground">Criteria scores</div>
        <div className="text-xs font-bold text-muted-foreground">out of {maxScore}</div>
      </div>
      <div className="-mx-1 mt-4 flex gap-3 overflow-x-auto px-1 pb-1 md:mx-0 md:grid min-w-0 md:grid-cols-2 md:overflow-visible md:px-0 md:pb-0 xl:grid-cols-5">
        {rows.map((row) => (
          <div key={row.id} className="flex min-h-28 min-w-0 shrink-0 items-center gap-4 rounded-[var(--radius-card)] bg-card p-4 md:min-w-0">
            <ScoreDonut score={row.value} maxScore={row.maxScore} sizeClassName="size-20 shrink-0" valueClassName="text-xl" />
            <div className="min-w-0">
              <div className="break-words text-sm font-semibold capitalize text-foreground">
                {row.label}
              </div>
              <div className="mt-1 text-xs font-bold text-muted-foreground">
                {row.value >= row.maxScore * 0.7 ? 'Strong signal' : row.value >= row.maxScore * 0.5 ? 'Moderate signal' : 'Needs review'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function scoreTone(score?: number | null) {
  if (score === null || score === undefined) return 'bg-muted text-muted-foreground'
  const normalizedScore = score <= 10 ? score * 10 : score
  if (normalizedScore >= 75) return 'bg-success-surface text-success'
  if (normalizedScore >= 60) return 'bg-warning text-warning-foreground'
  return 'bg-danger-surface text-destructive'
}

function ReportMetaBadge({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[var(--radius-card)] bg-card px-3 py-2">
      <div className="text-[10px] font-semibold uppercase text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm font-semibold text-foreground">{value}</div>
    </div>
  )
}

export function GeminiRubricMatrix({ reports }: { reports: EvaluationReport[] }) {
  const geminiReports = reports.filter(hasGeminiRows)
  if (geminiReports.length === 0) return null

  const rubricRows = sortVisualEvidence(geminiReports[0]?.visual_evidence || [])
  if (rubricRows.length === 0) return null

  return (
    <section className="mb-4 rounded-[var(--radius-panel)] bg-muted p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-sm font-semibold text-muted-foreground">Evaluator score matrix</div>
          <p className="mt-1 text-sm font-semibold text-muted-foreground">
            Scores by evaluator and review criterion.
          </p>
        </div>
        <div className="text-xs font-bold text-muted-foreground">{geminiReports.length} reviewers</div>
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-0 border-separate border-spacing-y-2 text-left">
          <thead>
            <tr className="text-xs font-semibold uppercase text-muted-foreground">
              <th className="px-3 py-2">Judge</th>
              {rubricRows.map((rubric) => (
                <th key={rubric.rubric_id} className="px-3 py-2">{rubric.rubric_name}</th>
              ))}
              <th className="px-3 py-2">Avg</th>
            </tr>
          </thead>
          <tbody>
            {geminiReports.map((report) => {
              const rowByRubric = new Map((report.visual_evidence || []).map((row) => [row.rubric_id, row]))
              return (
                <tr key={report.evaluation_id} className="bg-card">
                  <td className="rounded-l-[18px] px-3 py-3">
                    <div className="font-semibold text-foreground">{getReportReviewer(report)}</div>
                    <div className="mt-0.5 text-xs font-bold text-muted-foreground">{reportModeLabel(report)}</div>
                  </td>
                  {rubricRows.map((rubric) => {
                    const score = rowByRubric.get(rubric.rubric_id)?.score
                    return (
                      <td key={rubric.rubric_id} className="px-3 py-3">
                        <span className={`inline-flex min-w-14 justify-center rounded-full px-3 py-1 text-sm font-semibold ${scoreTone(score)}`}>
                          {formatScore(score)}
                        </span>
                      </td>
                    )
                  })}
                  <td className="rounded-r-[18px] px-3 py-3">
                    <span className={`inline-flex min-w-14 justify-center rounded-full px-3 py-1 text-sm font-semibold ${scoreTone(report.overall_score)}`}>
                      {formatScore(report.overall_score)}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function GeminiRubricTextColumn({
  title,
  items,
  fallback,
}: {
  title: string
  items?: string[] | null
  fallback?: string | null
}) {
  const text = listText(items, fallback)
  return (
    <div className="rounded-[var(--radius-card)] bg-card p-4">
      <div className="text-xs font-semibold uppercase text-muted-foreground">{title}</div>
      <p className="mt-2 text-sm font-semibold leading-6 text-foreground">
        {text || 'No detail returned.'}
      </p>
    </div>
  )
}

export function GeminiNativeReportView({
  report,
  viewMode = 'detailed',
}: {
  report: EvaluationReport
  viewMode?: ReportViewMode
}) {
  const compact = viewMode === 'compact'
  const evidence = sortVisualEvidence(report.visual_evidence || [])
  const depthLabel = reportModeLabel(report)

  return (
    <div className="pt-5">
      <section className="mb-4 rounded-[var(--radius-panel)] bg-muted p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xl font-semibold text-foreground">{getReportReviewer(report)}</h3>
              <Badge className="bg-muted text-foreground hover:bg-muted">{depthLabel}</Badge>
              <Badge variant="outline">AI evaluation</Badge>
            </div>
            <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-muted-foreground">
              Review of the submitted material using the active evaluation criteria.
            </p>
          </div>
          <div className="grid min-w-0 grid-cols-3 gap-2">
            <ReportMetaBadge label="Judge avg" value={formatScore(report.overall_score)} />
            <ReportMetaBadge label="Rubrics" value={String(evidence.length || 5)} />
            <ReportMetaBadge label="Model" value={report.reviewer_model || 'Gemini'} />
          </div>
        </div>
      </section>

      <div className="grid min-w-0 gap-4 @5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] lg:items-start">
        <OverallScorePanel report={report} />
        <div className="space-y-4">
          <CriteriaOverview report={report} />
          <div className="grid min-w-0 gap-4">
            {evidence.map((item) => {
              const criterionScores = Object.entries(item.criterion_scores || {})
                .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
              const reasoning = Object.entries(item.criterion_reasoning || {})

              return (
                <section key={item.rubric_id} className="rounded-[var(--radius-panel)] bg-muted p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-lg font-semibold text-foreground">{item.rubric_name}</h4>
                        {item.recommendation ? <Badge variant="outline" className="capitalize">{item.recommendation}</Badge> : null}
                        {item.error ? <Badge className="bg-danger-surface text-destructive hover:bg-danger-surface">Error</Badge> : null}
                      </div>
                      <p className="mt-2 text-sm font-semibold leading-6 text-foreground">
                        {compact ? compactText(item.judge_specific_take || item.visual_grounding, 1, 220) : item.judge_specific_take || item.visual_grounding || 'No judge take returned.'}
                      </p>
                    </div>
                    <div className={`shrink-0 rounded-[var(--radius-card)] px-5 py-4 text-center ${scoreTone(item.score)}`}>
                      <div className="text-[10px] font-semibold uppercase">Score</div>
                      <div className="mt-1 text-3xl font-semibold leading-none">{formatScore(item.score)}</div>
                    </div>
                  </div>

                  <div className="mt-5 grid min-w-0 gap-3 xl:grid-cols-3">
                    <GeminiRubricTextColumn title="Strengths" items={item.strengths} fallback={item.judge_specific_take} />
                    <GeminiRubricTextColumn title="Concerns" items={item.concerns} fallback={item.error} />
                    <GeminiRubricTextColumn title="Recommendations" items={item.recommendations} />
                  </div>

                  {!compact && item.visual_grounding ? (
                    <div className="mt-3 rounded-[var(--radius-card)] bg-card p-4">
                      <div className="text-xs font-semibold uppercase text-muted-foreground">Visual grounding</div>
                      <p className="mt-2 text-sm font-semibold leading-6 text-foreground">{item.visual_grounding}</p>
                    </div>
                  ) : null}

                  {!compact && criterionScores.length > 0 ? (
                    <div className="mt-3 grid min-w-0 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {criterionScores.map(([id, value]) => (
                        <div key={id} className="rounded-[var(--radius-card)] bg-card px-3 py-2">
                          <div className="break-words text-xs font-semibold uppercase text-muted-foreground">{formatCriterionName(id)}</div>
                          <div className="mt-1 text-lg font-semibold text-foreground">{formatScore(value)}<span className="text-xs text-muted-foreground">/10</span></div>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {!compact && reasoning.length > 0 ? (
                    <div className="mt-3 grid min-w-0 gap-2">
                      {reasoning.slice(0, 6).map(([id, value]) => (
                        <div key={id} className="rounded-[var(--radius-card)] border border-border bg-card px-3 py-2">
                          <div className="text-xs font-semibold uppercase text-muted-foreground">{formatCriterionName(id)}</div>
                          <p className="mt-1 text-sm font-semibold leading-6 text-foreground">{value}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {!compact && item.slide_references?.length ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {item.slide_references.slice(0, 8).map((slide, index) => (
                        <span key={`${slide.slide_number}-${index}`} className="rounded-full border border-border bg-card px-3 py-1 text-xs font-bold text-muted-foreground">
                          Reference {slide.slide_number ?? '?'}{slide.reason ? `: ${slide.reason}` : ''}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </section>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}

export function EvaluationReportView({
  report,
  viewMode = 'detailed',
}: {
  report: EvaluationReport
  viewMode?: ReportViewMode
}) {
  const compact = viewMode === 'compact'

  if (hasGeminiRows(report)) {
    return <GeminiNativeReportView report={report} viewMode={viewMode} />
  }

  return (
    <div className="pt-5">
      <EvaluationSummarySection report={report} />
      <div className="grid min-w-0 gap-4 @5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] lg:items-start">
        <OverallScorePanel report={report} />
        <div className="space-y-4">
          <CriteriaOverview report={report} />
          {compact ? <EvidenceSnapshotSection report={report} /> : <VisualEvidenceSection report={report} />}
          <div className="grid min-w-0 gap-4 xl:grid-cols-3">
            <ReportText title="Strengths" value={compact ? compactText(report.feedback_pros) : report.feedback_pros} />
            <ReportText title="Concerns" value={compact ? compactText(report.feedback_cons) : report.feedback_cons} />
            <ReportText title="Recommendations" value={compact ? compactText(report.feedback_recommendations) : report.feedback_recommendations} />
          </div>
        </div>
      </div>
    </div>
  )
}

// ─── Composite panels ─────────────────────────────────────────────────────────

export function ReportWorkspace({
  branch,
  actorId,
  selectedReport,
  selectedReportId,
  onReportSelect,
}: {
  branch: BranchPayload
  actorId?: string
  selectedReport: EvaluationReport | null
  selectedReportId: string | null
  onReportSelect: (reportId: string) => void
  viewMode?: ReportViewMode
}) {
  return (
    <>
      {branch.reports.length === 0 ? (
        <SubmissionDetailWorkspace
          title="Evaluation report"
          badges={<SubmissionDetailBadgeRow items={[branch.branch_name, reportModeLabel(branch.latest_report), formatBranchStatus(branch.status)]} />}
          description="No report has been generated for this version yet."
        >
          <ContentState kind="empty" level={3} title="No evaluations" description="No evaluations have been run for this version." />
        </SubmissionDetailWorkspace>
      ) : !actorId ? (
        <EvaluationResultsView
          reports={branch.reports}
          panelSummary={branch.panel_summary}
          selectedReportId={selectedReportId || selectedReport?.evaluation_id || null}
          onReportSelect={onReportSelect}
        />
      ) : null}
      {actorId ? <SubmissionGrowthWorkspace key={`${actorId}:${branch.branch_id}`} actorId={actorId} versionId={branch.branch_id}
        reports={branch.reports} panelSummary={branch.panel_summary} selectedReportId={selectedReportId || selectedReport?.evaluation_id || null} onReportSelect={onReportSelect}
        materialUrl={branch.file_url} /> : null}
    </>
  )
}

export function SubmissionRawDataModal({
  title,
  branch,
  selectedReport,
  onClose,
}: {
  title: string
  branch: BranchPayload
  selectedReport: EvaluationReport | null
  onClose: () => void
}) {
  const safeSelectedReport = selectedReport
    ? withoutJudgeOwnedReviewerAggregates(selectedReport)
    : null
  const payload = {
    submission: {
      title,
      selected_version: branch.branch_name,
      status: branch.status,
      file_url: branch.file_url,
      content_type: branch.content_type,
      source_type: branch.source_type,
      requested_evaluation_mode: branch.requested_evaluation_mode,
      request_notes: branch.request_notes,
    },
    selected_report: safeSelectedReport,
    reports: branch.reports.map((report) => withoutJudgeOwnedReviewerAggregates(report)),
  }
  const json = JSON.stringify(payload, null, 2)

  return (
    <RawDataDialog
      description={`Technical payload for ${branch.branch_name}. It stays out of the main report.`}
      json={json}
      metadata={[
        { label: 'Version', value: branch.branch_name },
        { label: 'Reports', value: branch.reports.length },
        { label: 'Status', value: branch.status.replace(/_/g, ' ') },
        { label: 'Content', value: branch.content_type || 'Unknown' },
      ]}
      onClose={onClose}
    />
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
    <Card className="rounded-[var(--radius-card)] bg-card">
      <CardContent className="p-4">
        <div className="flex items-center gap-2">
          <Layers3 className="size-4 text-muted-foreground" />
          <h3 className="text-base font-semibold">Versions</h3>
        </div>
        <div role="group" aria-label="Submission versions" className="mt-4 space-y-2">
          {branches.length === 0 ? <ContentState kind="empty" level={3} title="No versions" description="No versions found for this submission." /> : null}
          {branches.map((branch, index) => {
            const selected = selectedBranchId === branch.branch_id
            const score = isJudgeOwnedReportPayload(branch.latest_report)
              ? null
              : branch.latest_report?.overall_score ?? null
            const removing = removingBranchId === branch.branch_id
            const modeLabel = reportModeLabel(branch.latest_report)
            return (
              <div
                key={branch.branch_id}
                className={`flex w-full items-center gap-2 rounded-[var(--radius-card)] border p-2 transition ${
                  selected
                    ? 'border-primary bg-accent text-accent-foreground'
                    : 'border-border bg-card hover:bg-accent'
                }`}
              >
                <Button
                  type="button"
                  onClick={() => onSelect(branch.branch_id)}
                  variant="ghost" aria-pressed={selected}
                  className="h-auto min-w-0 flex-1 justify-start gap-3 whitespace-normal rounded-[var(--radius-control)] p-2 text-left"
                >
                  <span className={`grid min-w-0 size-7 shrink-0 place-items-center rounded-full text-xs font-semibold ${
                    selected ? 'bg-success-surface text-success' : 'bg-success-surface text-success'
                  }`}>
                    {index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-sm font-semibold">{branch.branch_name}</span>
                    <span className={`mt-0.5 block break-words text-xs font-bold ${'text-muted-foreground'}`}>
                      {formatBranchStatus(branch.status)} · {modeLabel}
                    </span>
                  </span>
                  <span className={`shrink-0 text-base font-semibold ${selected ? 'text-success' : 'text-foreground'}`}>
                    {formatScore(score)}
                  </span>
                </Button>
                {onRemove ? (
                  <Button
                    type="button"
                    variant={selected ? 'secondary' : 'outline'}
                    size="icon"
                    onClick={() => onRemove(branch)}
                    disabled={removing || branch.status === 'evaluating'}
                    aria-label={`Remove ${branch.branch_name}`}
                    title={branch.status === 'evaluating' ? 'Evaluation in progress' : 'Remove version'}
                    className="size-11 shrink-0 text-destructive hover:bg-danger-surface hover:text-destructive"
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
  // Deck files are private: previews read a short-lived signed link.
  const [signedSourceUrl, setSignedSourceUrl] = useState<string | null>(null)
  const fileName = branch
    ? materialDownloadName(safeFilePart(branch.branch_name || 'submission'), branch.content_type)
    : 'submission.pdf'
  // Only embed PDFs after the cross-origin source has been fetched into a
  // same-origin object URL. Falling back to the remote URL leaves a dark,
  // browser-generated error surface inside an otherwise polished dialog.
  const pdfEmbedUrl = !isVideo && !isImage ? deckEmbedUrl(objectPreviewUrl) : null
  const imagePreviewUrl = isImage
    ? objectPreviewUrl || (objectPreviewState === 'error' ? signedSourceUrl : null)
    : null
  const directVideoUrl = isVideo && hostedVideoEmbedUrl === null
    ? objectPreviewUrl || (objectPreviewState === 'error' ? signedSourceUrl : null)
    : null
  const examplePreviewUrl = !isVideo && !isImage ? exampleDeckPreviewUrl(branch?.file_url) : null

  useEffect(() => {
    if (!branch?.file_url || !needsObjectPreview) {
      setObjectPreviewUrl(null)
      setObjectPreviewState('idle')
      setSignedSourceUrl(null)
      return
    }

    const controller = new AbortController()
    let nextObjectUrl: string | null = null

    setObjectPreviewState('loading')
    setObjectPreviewUrl(null)
    setSignedSourceUrl(null)

    signMaterialUrl(branch.file_url)
      .then((sourceUrl) => {
        if (!sourceUrl) throw new Error('Material link unavailable')
        if (!controller.signal.aborted) setSignedSourceUrl(sourceUrl)
        return fetch(objectPreviewFetchUrl(sourceUrl), {
          signal: controller.signal,
          mode: 'cors',
          credentials: 'omit',
        })
      })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Preview fetch failed with status ${response.status}`)
        }

        const blob = await response.blob()
        if (controller.signal.aborted) return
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
    <SubmissionDetailModal title="Source material" onClose={onClose} size="large" showCloseButton={false}>
      <div className="flex max-h-[92dvh] w-full max-w-[1180px] flex-col overflow-hidden rounded-[var(--radius-panel)] bg-card shadow-xl">
        <div className="flex flex-col gap-3 border-b border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {isImage ? (
                <ImageIcon className="size-5 text-muted-foreground" />
              ) : (
                <FileText className="size-5 text-muted-foreground" />
              )}
              <h2 className="break-words text-xl font-extrabold">
                {isVideo ? 'Pitch video' : isImage ? 'Pitch image' : 'Pitch deck'}
              </h2>
            </div>
            <p className="mt-1 break-words text-sm font-semibold text-muted-foreground">
              {branch?.branch_name || 'Selected version'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {branch?.file_url ? (
              <>
                <Button asChild variant="outline">
                  <MaterialLink fileUrl={branch.file_url} target="_blank" rel="noreferrer">
                    <ArrowUpRight className="size-4" />
                    Open
                  </MaterialLink>
                </Button>
                {!isVideo ? (
                  <Button asChild variant="outline">
                    <MaterialLink fileUrl={branch.file_url} downloadName={fileName}>
                      <Download className="size-4" />
                      Download
                    </MaterialLink>
                  </Button>
                ) : null}
              </>
            ) : null}
            <Button
              type="button"
              onClick={onClose}
              variant="ghost" className="size-11 p-0"
              aria-label="Close preview"
            >
              <X className="size-5" />
            </Button>
          </div>
        </div>

        {objectPreviewState === 'error' ? (
          <p role="status" className="border-b border-border bg-muted px-5 py-3 text-sm font-semibold text-muted-foreground">
            The embedded preview is unavailable. Open or download the original material instead.
          </p>
        ) : null}
        {hostedVideoEmbedUrl ? (
          <div className="min-h-0 flex-1 bg-muted p-2 sm:p-4">
            <div className="aspect-video w-full overflow-hidden rounded-[var(--radius-card)] border border-primary-foreground/10">
              <iframe
                title={`${branch?.branch_name || 'Submission'} video`}
                src={videoProvider === 'youtube' ? `${hostedVideoEmbedUrl}?rel=0&modestbranding=1` : hostedVideoEmbedUrl}
                className="h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        ) : isVideo ? (
          <div className="min-h-0 flex-1 bg-muted p-2 sm:p-4">
            <div className="flex h-[calc(92dvh-9rem)] min-h-0 items-center justify-center overflow-hidden rounded-[var(--radius-card)] border border-primary-foreground/10 bg-black sm:h-[72vh] sm:min-h-[520px]">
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
                <div role="status" aria-live="polite" className="px-6 text-center text-sm font-semibold text-foreground/70">
                  {objectPreviewState === 'loading' ? 'Loading video preview…' : 'Video preview not available.'}
                </div>
              )}
            </div>
          </div>
        ) : imagePreviewUrl ? (
          <div className="min-h-0 flex-1 bg-muted p-2 sm:p-4">
            <div className="flex h-[calc(92dvh-9rem)] min-h-0 items-center justify-center overflow-hidden rounded-[var(--radius-card)] border border-primary-foreground/10 bg-foreground sm:h-[72vh] sm:min-h-[520px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imagePreviewUrl}
                alt={`${branch?.branch_name || 'Submission'} image preview`}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          </div>
        ) : examplePreviewUrl ? (
          <div className="flex min-h-0 flex-1 bg-muted">
            <aside className="hidden w-32 shrink-0 overflow-y-auto border-r border-border bg-card p-3 sm:block" aria-label="Pitch deck pages">
              <ol className="space-y-3">
                {Array.from({ length: 12 }, (_, index) => (
                  <li key={index} className="flex items-start gap-2">
                    <span className={`block aspect-[4/3] flex-1 rounded-[0.45rem] border ${index === 0 ? 'border-foreground bg-muted' : 'border-transparent bg-muted'}`} />
                    <span className="w-3 pt-1 text-[0.6875rem] font-bold text-muted-foreground">{index + 1}</span>
                  </li>
                ))}
              </ol>
            </aside>
            <div className="grid min-h-[320px] min-w-0 flex-1 place-items-center overflow-hidden p-5 sm:min-h-[520px] sm:p-10">
              <div className="w-full max-w-4xl overflow-hidden rounded-[var(--radius-control)] border border-border bg-card shadow-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={examplePreviewUrl} alt={`${branch?.branch_name || 'Submission'} pitch deck preview`} className="h-auto w-full object-contain" />
              </div>
            </div>
          </div>
        ) : pdfEmbedUrl ? (
          <div className="min-h-0 flex-1 bg-muted p-2 sm:p-4">
            <div className="h-[calc(92dvh-9rem)] min-h-0 overflow-hidden rounded-[var(--radius-card)] border border-primary-foreground/10 bg-muted sm:h-[72vh] sm:min-h-[520px]">
              <iframe
                title={`${branch?.branch_name || 'Submission'} PDF preview`}
                src={pdfEmbedUrl}
                className="h-full w-full border-0 bg-muted"
              />
            </div>
          </div>
        ) : objectPreviewState === 'loading' ? (
          <div role="status" aria-live="polite" className="grid min-w-0 min-h-[320px] place-items-center p-6 text-center text-sm font-semibold text-muted-foreground sm:min-h-[520px] sm:p-8">
            Loading {materialTitle(branch?.content_type).toLowerCase()} preview…
          </div>
        ) : objectPreviewState === 'error' && branch?.file_url ? (
          <div className="grid min-h-[320px] min-w-0 place-items-center bg-muted p-6 sm:min-h-[520px] sm:p-8">
            <div className="max-w-md rounded-[var(--radius-panel)] border border-border bg-card p-7 text-center">
              <FileText className="mx-auto size-8 text-muted-foreground" />
              <h3 className="mt-4 text-lg font-extrabold">Preview unavailable</h3>
              <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">Open the original material in a new tab or download it to review the complete file.</p>
              <div className="mt-5 flex justify-center gap-2"><Button asChild><MaterialLink fileUrl={branch.file_url} target="_blank" rel="noreferrer"><ArrowUpRight className="size-4" />Open material</MaterialLink></Button></div>
            </div>
          </div>
        ) : (
          <div className="grid min-w-0 min-h-[320px] place-items-center p-6 text-center text-sm font-semibold text-muted-foreground sm:min-h-[520px] sm:p-8">
            {isVideo ? 'Video preview not available.' : `No ${materialTitle(branch?.content_type).toLowerCase()} is attached to this version.`}
          </div>
        )}
      </div>
    </SubmissionDetailModal>
  )
}

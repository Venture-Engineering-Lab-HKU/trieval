'use client'

import { useEffect, useState } from 'react'
import { ArrowUpRight, Braces, Copy, Download, Eye, FileText, Image as ImageIcon, Layers3, Trash2, UsersRound, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import type { CustomerEvaluationMode } from '@/lib/workspace/branches'
import type { EvaluationMetric } from '@/lib/types'
import { formatBranchStatus } from '@/lib/workspace/branches'
import { detectVideoProvider } from '@/lib/media/video-utils'
import { isImageContentType, materialDownloadName, materialTitle } from '@/lib/workspace/materials'
import { getEvaluationReportModeLabel, getReportModeFromEvidence } from '@/lib/evaluation/evaluation-report-mode'
import {
  SubmissionDetailBadgeRow,
  SubmissionDetailModal,
  SubmissionDetailWorkspace,
} from '@/components/submissions/submission-detail'
import { EvaluationResultsView } from '@/components/evaluation/evaluation-results-view'
import { authFetch } from '@/lib/api-client'
import { ControlledPayloadInspector } from '@/components/evaluation/controlled-input-panel'

// ─── Types ───────────────────────────────────────────────────────────────────

export type EvaluationReport = {
  evaluation_id: string
  evaluation_job_id?: string | null
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  comments?: string | null
  rejection_reasons?: string[] | null
  created_at: string
  criterion_scores?: Record<string, number> | null
  metrics_config?: EvaluationMetric[] | null
  assignment_type?: 'ai' | 'human' | null
  panel_name?: string | null
  judge_name?: string | null
  judge_id?: string | null
  evaluation_depth?: 'fast' | 'detailed' | null
  reviewer_model?: string | null
  document_representation?: string | null
  judge_title?: string | null
  judge_firm?: string | null
  judge_expertise?: string | null
  judge_personality?: string | null
  judge_years_in_vc?: number | null
  raw_response?: unknown
  visual_evidence?: Array<{
    rubric_id: string
    rubric_name: string
    score?: number | null
    run_mode?: string | null
    recommendation?: string | null
    strengths?: string[] | null
    concerns?: string[] | null
    recommendations?: string[] | null
    visual_grounding?: string | null
    judge_specific_take?: string | null
    criterion_scores?: Record<string, number | null> | null
    criterion_reasoning?: Record<string, string> | null
    slide_references?: Array<{ slide_number?: number | string; reason?: string }> | null
    repaired_json?: boolean | null
    error?: string | null
    raw_response?: unknown
  }> | null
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

export type ReportViewMode = 'compact' | 'detailed'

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

function formatCriterionName(id: string) {
  return id.replace(/_/g, ' ')
}

const RUBRIC_ORDER = [
  'team_founder_strength',
  'problem_customer_insight',
  'solution_differentiation',
  'evidence_traction',
  'market_business_viability',
  'execution_next_steps',
  'event_program_fit',
  'communication_deck_quality',
  'investor_readiness',
  'narrative_emotion',
  'risk_execution',
  'visual_deck_quality',
]

function sortVisualEvidence<T extends { rubric_id: string; rubric_name: string }>(rows: T[]): T[] {
  return [...rows].sort((left, right) => {
    const leftIndex = RUBRIC_ORDER.indexOf(left.rubric_id)
    const rightIndex = RUBRIC_ORDER.indexOf(right.rubric_id)
    const leftRank = leftIndex >= 0 ? leftIndex : 999
    const rightRank = rightIndex >= 0 ? rightIndex : 999
    return leftRank === rightRank
      ? left.rubric_name.localeCompare(right.rubric_name)
      : leftRank - rightRank
  })
}

function hasGeminiRows(report?: EvaluationReport | null) {
  return Boolean(report?.visual_evidence?.length)
}

function reportModeLabel(report?: EvaluationReport | null) {
  return getEvaluationReportModeLabel(report?.evaluation_depth || getReportModeFromEvidence(report?.visual_evidence))
}

function listText(items?: string[] | null, fallback?: string | null) {
  const values = Array.isArray(items) ? items.filter(Boolean) : []
  if (values.length > 0) return values.join(' ')
  return fallback || null
}

function compactText(value?: string | null, maxSentences = 2, maxChars = 260) {
  const text = value?.trim().replace(/\s+/g, ' ')
  if (!text) return text

  const sentences = text.match(/[^.!?]+[.!?]+/g)
  const compact = sentences?.length
    ? sentences.slice(0, maxSentences).join(' ').trim()
    : text

  if (compact.length <= maxChars) return compact
  return `${compact.slice(0, maxChars).trim()}...`
}

export function EvidenceSnapshotSection({ report }: { report: EvaluationReport }) {
  const evidence = sortVisualEvidence(report.visual_evidence || [])
  if (evidence.length === 0) return null

  return (
    <section className="rounded-[28px] bg-[#fbfcf8] p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-sm font-black text-[#454745]">Evidence snapshot</div>
          <p className="mt-1 text-sm font-semibold text-[#454745]">
            Short version of the PDF evidence. Full mode shows criterion reasoning and detailed visual grounding.
          </p>
        </div>
        <div className="text-xs font-bold text-[#454745]">{Math.min(2, evidence.length)} of {evidence.length} notes</div>
      </div>

      <div className="mt-4 grid gap-3 xl:grid-cols-2">
        {evidence.slice(0, 2).map((item) => (
          <article key={item.rubric_id} className="rounded-[20px] bg-white p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-black text-[#0e0f0c]">{item.rubric_name}</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
                  {compactText(item.judge_specific_take || item.visual_grounding, 1, 180) || 'No evidence note returned.'}
                </p>
              </div>
              <div className="shrink-0 rounded-[14px] bg-[#e2f6d5] px-3 py-2 text-center text-[#163300]">
                <div className="text-[10px] font-black uppercase">Score</div>
                <div className="text-lg font-black leading-none">{formatScore(item.score)}</div>
              </div>
            </div>

            {item.slide_references?.length ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {item.slide_references.slice(0, 2).map((slide, index) => (
                  <span key={`${slide.slide_number}-${index}`} className="rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] px-3 py-1 text-xs font-bold text-[#454745]">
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
    <section className="rounded-[28px] bg-[#fbfcf8] p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-sm font-black text-[#454745]">Submission evidence</div>
          <p className="mt-1 text-sm font-semibold text-[#454745]">
            Visual grounding, slide references, and criterion reasoning from the PDF review.
          </p>
        </div>
        <div className="text-xs font-bold text-[#454745]">{evidence.length} rubric views</div>
      </div>

      <div className="mt-5 grid gap-4">
        {evidence.map((item) => {
          const criterionScores = Object.entries(item.criterion_scores || {})
            .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
          const reasoning = Object.entries(item.criterion_reasoning || {})

          return (
            <article key={item.rubric_id} className="rounded-[24px] bg-white p-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-base font-black text-[#0e0f0c]">{item.rubric_name}</h4>
                    {item.recommendation ? (
                      <Badge variant="outline" className="capitalize">{item.recommendation}</Badge>
                    ) : null}
                  </div>
                  {item.judge_specific_take ? (
                    <p className="mt-2 text-sm font-semibold leading-6 text-[#0e0f0c]">{item.judge_specific_take}</p>
                  ) : null}
                </div>
                <div className="shrink-0 rounded-[16px] bg-[#e2f6d5] px-4 py-3 text-center text-[#163300]">
                  <div className="text-xs font-black uppercase">Score</div>
                  <div className="text-2xl font-black leading-none">{formatScore(item.score)}</div>
                </div>
              </div>

              {criterionScores.length > 0 ? (
                <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                  {criterionScores.map(([id, value]) => (
                    <div key={id} className="rounded-[16px] bg-[#fbfcf8] px-3 py-2">
                      <div className="truncate text-xs font-black uppercase text-[#454745]">{formatCriterionName(id)}</div>
                      <div className="mt-1 text-lg font-black text-[#0e0f0c]">{formatScore(value)}<span className="text-xs text-[#454745]">/10</span></div>
                    </div>
                  ))}
                </div>
              ) : null}

              {item.visual_grounding ? (
                <div className="mt-4 rounded-[16px] bg-[#fbfcf8] p-3">
                  <div className="text-xs font-black uppercase text-[#454745]">Visual grounding</div>
                  <p className="mt-1 text-sm font-semibold leading-6 text-[#0e0f0c]">{item.visual_grounding}</p>
                </div>
              ) : null}

              {reasoning.length > 0 ? (
                <div className="mt-3 grid gap-2">
                  {reasoning.slice(0, 6).map(([id, value]) => (
                    <div key={id} className="rounded-[14px] border border-[rgba(14,15,12,0.08)] px-3 py-2">
                      <div className="text-xs font-black uppercase text-[#454745]">{formatCriterionName(id)}</div>
                      <p className="mt-1 text-sm font-semibold leading-6 text-[#0e0f0c]">{value}</p>
                    </div>
                  ))}
                </div>
              ) : null}

              {item.slide_references?.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {item.slide_references.slice(0, 6).map((slide, index) => (
                    <span key={`${slide.slide_number}-${index}`} className="rounded-full border border-[rgba(14,15,12,0.12)] bg-white px-3 py-1 text-xs font-bold text-[#454745]">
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
    <section className="mb-4 rounded-[24px] bg-[#fbfcf8] p-4">
      <div className="text-sm font-black text-[#454745]">Evaluation summary</div>
      <div className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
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
    <div className="rounded-[22px] bg-[#0e0f0c] p-4 text-white sm:rounded-[28px] sm:p-6">
      <div className="text-sm font-black text-white/55">Overall score</div>
      <div className="mt-5 flex justify-center">
        <ScoreDonut score={report.overall_score} maxScore={maxScore} sizeClassName="size-36 sm:size-44" valueClassName="text-4xl sm:text-5xl" />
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
        {report.document_representation ? <div>Input: {report.document_representation.replaceAll('_', ' ')}</div> : null}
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
    <div className="rounded-[22px] bg-[#fbfcf8] p-4 sm:rounded-[28px] sm:p-5">
      <div className="flex items-center justify-between">
        <div className="text-sm font-black text-[#454745]">Criteria scores</div>
        <div className="text-xs font-bold text-[#454745]">out of {maxScore}</div>
      </div>
      <div className="-mx-1 mt-4 flex gap-3 overflow-x-auto px-1 pb-1 md:mx-0 md:grid md:grid-cols-2 md:overflow-visible md:px-0 md:pb-0 xl:grid-cols-5">
        {rows.map((row) => (
          <div key={row.id} className="flex min-h-28 min-w-[250px] shrink-0 items-center gap-4 rounded-[22px] bg-white p-4 md:min-w-0">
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

function scoreTone(score?: number | null) {
  if (score === null || score === undefined) return 'bg-[#f5f2e8] text-[#454745]'
  const normalizedScore = score <= 10 ? score * 10 : score
  if (normalizedScore >= 75) return 'bg-[#e2f6d5] text-[#163300]'
  if (normalizedScore >= 60) return 'bg-[#fff6cc] text-[#7a5a00]'
  return 'bg-[#ffe1df] text-[#8a1f1f]'
}

function ReportMetaBadge({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[16px] bg-white px-3 py-2">
      <div className="text-[10px] font-black uppercase text-[#454745]">{label}</div>
      <div className="mt-1 text-sm font-black text-[#0e0f0c]">{value}</div>
    </div>
  )
}

export function GeminiRubricMatrix({ reports }: { reports: EvaluationReport[] }) {
  const geminiReports = reports.filter(hasGeminiRows)
  if (geminiReports.length === 0) return null

  const rubricRows = sortVisualEvidence(geminiReports[0]?.visual_evidence || [])
  if (rubricRows.length === 0) return null

  return (
    <section className="mb-4 rounded-[28px] bg-[#fbfcf8] p-5">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="text-sm font-black text-[#454745]">Evaluator score matrix</div>
          <p className="mt-1 text-sm font-semibold text-[#454745]">
            Scores by evaluator and review criterion.
          </p>
        </div>
        <div className="text-xs font-bold text-[#454745]">{geminiReports.length} reviewers</div>
      </div>

      <div className="mt-5 overflow-x-auto">
        <table className="w-full min-w-[760px] border-separate border-spacing-y-2 text-left">
          <thead>
            <tr className="text-xs font-black uppercase text-[#454745]">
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
                <tr key={report.evaluation_id} className="bg-white">
                  <td className="rounded-l-[18px] px-3 py-3">
                    <div className="font-black text-[#0e0f0c]">{getReportReviewer(report)}</div>
                    <div className="mt-0.5 text-xs font-bold text-[#454745]">{reportModeLabel(report)}</div>
                  </td>
                  {rubricRows.map((rubric) => {
                    const score = rowByRubric.get(rubric.rubric_id)?.score
                    return (
                      <td key={rubric.rubric_id} className="px-3 py-3">
                        <span className={`inline-flex min-w-14 justify-center rounded-full px-3 py-1 text-sm font-black ${scoreTone(score)}`}>
                          {formatScore(score)}
                        </span>
                      </td>
                    )
                  })}
                  <td className="rounded-r-[18px] px-3 py-3">
                    <span className={`inline-flex min-w-14 justify-center rounded-full px-3 py-1 text-sm font-black ${scoreTone(report.overall_score)}`}>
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
    <div className="rounded-[18px] bg-white p-4">
      <div className="text-xs font-black uppercase text-[#454745]">{title}</div>
      <p className="mt-2 text-sm font-semibold leading-6 text-[#0e0f0c]">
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
      <section className="mb-4 rounded-[28px] bg-[#fbfcf8] p-5">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xl font-black text-[#0e0f0c]">{getReportReviewer(report)}</h3>
              <Badge className="bg-[#0e0f0c] text-white hover:bg-[#0e0f0c]">{depthLabel}</Badge>
              <Badge variant="outline">AI evaluation</Badge>
            </div>
            <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
              Review of the submitted material using the active evaluation criteria.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <ReportMetaBadge label="Judge avg" value={formatScore(report.overall_score)} />
            <ReportMetaBadge label="Rubrics" value={String(evidence.length || 5)} />
            <ReportMetaBadge label="Model" value={report.reviewer_model || 'Gemini'} />
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start">
        <OverallScorePanel report={report} />
        <div className="space-y-4">
          <CriteriaOverview report={report} />
          <div className="grid gap-4">
            {evidence.map((item) => {
              const criterionScores = Object.entries(item.criterion_scores || {})
                .filter(([, value]) => typeof value === 'number' && Number.isFinite(value))
              const reasoning = Object.entries(item.criterion_reasoning || {})

              return (
                <section key={item.rubric_id} className="rounded-[28px] bg-[#fbfcf8] p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-lg font-black text-[#0e0f0c]">{item.rubric_name}</h4>
                        {item.recommendation ? <Badge variant="outline" className="capitalize">{item.recommendation}</Badge> : null}
                        {item.error ? <Badge className="bg-[#ffe1df] text-[#8a1f1f] hover:bg-[#ffe1df]">Error</Badge> : null}
                      </div>
                      <p className="mt-2 text-sm font-semibold leading-6 text-[#0e0f0c]">
                        {compact ? compactText(item.judge_specific_take || item.visual_grounding, 1, 220) : item.judge_specific_take || item.visual_grounding || 'No judge take returned.'}
                      </p>
                    </div>
                    <div className={`shrink-0 rounded-[18px] px-5 py-4 text-center ${scoreTone(item.score)}`}>
                      <div className="text-[10px] font-black uppercase">Score</div>
                      <div className="mt-1 text-3xl font-black leading-none">{formatScore(item.score)}</div>
                    </div>
                  </div>

                  <div className="mt-5 grid gap-3 xl:grid-cols-3">
                    <GeminiRubricTextColumn title="Strengths" items={item.strengths} fallback={item.judge_specific_take} />
                    <GeminiRubricTextColumn title="Concerns" items={item.concerns} fallback={item.error} />
                    <GeminiRubricTextColumn title="Recommendations" items={item.recommendations} />
                  </div>

                  {!compact && item.visual_grounding ? (
                    <div className="mt-3 rounded-[18px] bg-white p-4">
                      <div className="text-xs font-black uppercase text-[#454745]">Visual grounding</div>
                      <p className="mt-2 text-sm font-semibold leading-6 text-[#0e0f0c]">{item.visual_grounding}</p>
                    </div>
                  ) : null}

                  {!compact && criterionScores.length > 0 ? (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {criterionScores.map(([id, value]) => (
                        <div key={id} className="rounded-[16px] bg-white px-3 py-2">
                          <div className="truncate text-xs font-black uppercase text-[#454745]">{formatCriterionName(id)}</div>
                          <div className="mt-1 text-lg font-black text-[#0e0f0c]">{formatScore(value)}<span className="text-xs text-[#454745]">/10</span></div>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {!compact && reasoning.length > 0 ? (
                    <div className="mt-3 grid gap-2">
                      {reasoning.slice(0, 6).map(([id, value]) => (
                        <div key={id} className="rounded-[16px] border border-[rgba(14,15,12,0.08)] bg-white px-3 py-2">
                          <div className="text-xs font-black uppercase text-[#454745]">{formatCriterionName(id)}</div>
                          <p className="mt-1 text-sm font-semibold leading-6 text-[#0e0f0c]">{value}</p>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {!compact && item.slide_references?.length ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {item.slide_references.slice(0, 8).map((slide, index) => (
                        <span key={`${slide.slide_number}-${index}`} className="rounded-full border border-[rgba(14,15,12,0.12)] bg-white px-3 py-1 text-xs font-bold text-[#454745]">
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
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
        <OverallScorePanel report={report} />
        <div className="space-y-4">
          <CriteriaOverview report={report} />
          {compact ? <EvidenceSnapshotSection report={report} /> : <VisualEvidenceSection report={report} />}
          <div className="grid gap-4 xl:grid-cols-3">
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
  selectedReport,
  selectedReportId,
  onReportSelect,
}: {
  branch: BranchPayload
  selectedReport: EvaluationReport | null
  selectedReportId: string | null
  onReportSelect: (reportId: string) => void
  viewMode?: ReportViewMode
}) {
  if (branch.reports.length === 0) {
    return (
      <SubmissionDetailWorkspace
        title="Evaluation report"
        badges={<SubmissionDetailBadgeRow items={[branch.branch_name, reportModeLabel(branch.latest_report), formatBranchStatus(branch.status)]} />}
        description="No report has been generated for this version yet."
      >
        <div className="text-sm font-semibold text-[#454745]">
          No evaluations have been run for this version.
        </div>
      </SubmissionDetailWorkspace>
    )
  }

  return (
    <EvaluationResultsView
      reports={branch.reports}
      selectedReportId={selectedReportId || selectedReport?.evaluation_id || null}
      onReportSelect={onReportSelect}
    />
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
  const [inputBundle, setInputBundle] = useState<unknown>(null)
  const [inputLoading, setInputLoading] = useState(Boolean(selectedReport?.evaluation_job_id))
  const [showControlledPayload, setShowControlledPayload] = useState(false)
  useEffect(() => {
    const jobId = selectedReport?.evaluation_job_id
    if (!jobId) {
      setInputLoading(false)
      return
    }
    let cancelled = false
    authFetch(`/api/user/evaluation-jobs/${jobId}`)
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('Could not load recorded AI payload')))
      .then((payload) => { if (!cancelled) setInputBundle(payload.input_bundle || null) })
      .catch(() => { if (!cancelled) setInputBundle(null) })
      .finally(() => { if (!cancelled) setInputLoading(false) })
    return () => { cancelled = true }
  }, [selectedReport?.evaluation_job_id])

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
    selected_report: selectedReport,
    reports: branch.reports,
    recorded_input_bundle: inputBundle,
  }
  const json = JSON.stringify(payload, null, 2)

  return (
    <SubmissionDetailModal onClose={onClose} maxWidthClassName="max-w-[980px]" alignClassName="items-start overflow-y-auto py-8 sm:p-8">
      <div className="flex max-h-[88vh] flex-col overflow-hidden rounded-[32px] bg-[#fbfcf8]">
        <div className="flex items-start justify-between gap-4 border-b border-[rgba(14,15,12,0.12)] bg-white p-5 pr-16">
          <div>
            <div className="flex items-center gap-2">
              <Braces className="size-4 text-[#454745]" />
              <h2 className="text-2xl font-black">Raw data</h2>
            </div>
            <p className="mt-1 text-sm font-semibold text-[#454745]">
              Technical payload for the selected version, including the controlled input sent to the provider.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {selectedReport?.evaluation_job_id ? <Button type="button" variant="outline" size="sm" onClick={() => setShowControlledPayload(true)}><Eye className="size-4" /> View AI input</Button> : null}
            <Button type="button" variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(json)}>
              <Copy className="size-4" />
              Copy
            </Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-[22px] bg-white p-4 shadow-[rgba(14,15,12,0.10)_0_0_0_1px]">
              <div className="text-xs font-black uppercase text-[#454745]">Version</div>
              <div className="mt-1 text-xl font-black">{branch.branch_name}</div>
            </div>
            <div className="rounded-[22px] bg-white p-4 shadow-[rgba(14,15,12,0.10)_0_0_0_1px]">
              <div className="text-xs font-black uppercase text-[#454745]">Reports</div>
              <div className="mt-1 text-xl font-black">{branch.reports.length}</div>
            </div>
            <div className="rounded-[22px] bg-white p-4 shadow-[rgba(14,15,12,0.10)_0_0_0_1px]">
              <div className="text-xs font-black uppercase text-[#454745]">Status</div>
              <div className="mt-1 text-xl font-black capitalize">{branch.status.replace(/_/g, ' ')}</div>
            </div>
          </div>
          <div className="mt-4 rounded-[24px] border border-[rgba(14,15,12,0.12)] bg-white p-4">
            <div className="flex items-center gap-2 text-sm font-black"><FileText className="size-4" /> Recorded AI input</div>
            <p className="mt-1 text-xs font-semibold text-[#454745]">{inputLoading ? 'Loading the exact representation, prompt, and schema…' : inputBundle ? 'The exact controlled payload is included below.' : 'No controlled input bundle is attached to this report.'}</p>
          </div>
          <pre className="mt-4 max-h-[520px] overflow-auto rounded-[24px] bg-[#0e0f0c] p-5 text-xs font-semibold leading-relaxed text-white/80">
            {json}
          </pre>
        </div>
      </div>
      {showControlledPayload && selectedReport?.evaluation_job_id ? <ControlledPayloadInspector jobId={selectedReport.evaluation_job_id} onClose={() => setShowControlledPayload(false)} /> : null}
    </SubmissionDetailModal>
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
            const modeLabel = reportModeLabel(branch.latest_report)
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
                      {formatBranchStatus(branch.status)} · {modeLabel}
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
      <div className="flex max-h-[92dvh] w-full max-w-[1180px] flex-col overflow-hidden rounded-t-[28px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px] sm:rounded-[32px]">
        <div className="flex flex-col gap-3 border-b border-[rgba(14,15,12,0.10)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5 sm:py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              {isImage ? (
                <ImageIcon className="size-5 text-[#454745]" />
              ) : (
                <FileText className="size-5 text-[#454745]" />
              )}
              <h2 className="truncate text-xl font-black sm:text-2xl">
                {isVideo ? 'Video preview' : `${materialTitle(branch?.content_type)} preview`}
              </h2>
            </div>
            <p className="mt-1 truncate text-sm font-semibold text-[#454745]">
              {branch?.branch_name || 'Selected version'}
            </p>
          </div>
          <div className="grid grid-cols-[1fr_1fr_auto] gap-2 sm:flex sm:shrink-0 sm:flex-wrap">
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
              className="grid size-11 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-white text-[#0e0f0c] shadow-sm transition hover:bg-[#e2f6d5]"
              aria-label="Close preview"
            >
              <X className="size-5" />
            </button>
          </div>
        </div>

        {hostedVideoEmbedUrl ? (
          <div className="min-h-0 flex-1 bg-[#0e0f0c] p-2 sm:p-4">
            <div className="aspect-video w-full overflow-hidden rounded-[18px] border border-white/10 sm:rounded-[24px]">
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
          <div className="min-h-0 flex-1 bg-[#0e0f0c] p-2 sm:p-4">
            <div className="flex h-[calc(92dvh-9rem)] min-h-0 items-center justify-center overflow-hidden rounded-[18px] border border-white/10 bg-black sm:h-[72vh] sm:min-h-[520px] sm:rounded-[24px]">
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
          <div className="min-h-0 flex-1 bg-[#0e0f0c] p-2 sm:p-4">
            <div className="flex h-[calc(92dvh-9rem)] min-h-0 items-center justify-center overflow-hidden rounded-[18px] border border-white/10 bg-[#111] sm:h-[72vh] sm:min-h-[520px] sm:rounded-[24px]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imagePreviewUrl}
                alt={`${branch?.branch_name || 'Submission'} image preview`}
                className="max-h-full max-w-full object-contain"
              />
            </div>
          </div>
        ) : pdfEmbedUrl ? (
          <div className="min-h-0 flex-1 bg-[#0e0f0c] p-2 sm:p-4">
            <div className="h-[calc(92dvh-9rem)] min-h-0 overflow-hidden rounded-[18px] border border-white/10 bg-[#fbfcf8] sm:h-[72vh] sm:min-h-[520px] sm:rounded-[24px]">
              <iframe
                title={`${branch?.branch_name || 'Submission'} PDF preview`}
                src={pdfEmbedUrl}
                className="h-full w-full border-0 bg-[#fbfcf8]"
              />
            </div>
          </div>
        ) : objectPreviewState === 'loading' ? (
          <div className="grid min-h-[320px] place-items-center p-6 text-center text-sm font-semibold text-[#454745] sm:min-h-[520px] sm:p-8">
            Loading {materialTitle(branch?.content_type).toLowerCase()} preview…
          </div>
        ) : (
          <div className="grid min-h-[320px] place-items-center p-6 text-center text-sm font-semibold text-[#454745] sm:min-h-[520px] sm:p-8">
            {isVideo ? 'Video preview not available.' : `No ${materialTitle(branch?.content_type).toLowerCase()} is attached to this version.`}
          </div>
        )}
      </div>
    </SubmissionDetailModal>
  )
}

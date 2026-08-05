'use client'

import { ChangeEvent, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardCheck, FileText, Loader2, MessageSquareText, RotateCcw, Send, SlidersHorizontal, UploadCloud, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { AdminOperationsHero, AdminOperationsPanel, AdminOperationsShell, AdminOperationsStats } from '@/components/admin/admin-operations'
import { PageLoader } from '@/components/layout/page-loader'
import { ReportWorkspace } from '@/components/submissions/submission-report-workspace'
import type { BranchPayload, EvaluationReport, ReportViewMode } from '@/components/submissions/submission-report-workspace'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useRequireRole } from '@/hooks/use-require-role'
import { authFetch } from '@/lib/api-client'
import { cn } from '@/lib/utils'

type RubricOption = {
  id: string
  name: string
  purpose: string
}

type JudgeOption = {
  id: string
  name: string
  role: string
  title: string
  posture: string
}

type ReviewRow = {
  file: string
  rubric_id: string
  rubric_name: string
  judge_id: string
  judge_name: string
  run_mode?: 'fast' | 'full'
  overall_score?: number
  scores?: Record<string, number | null>
  recommendation?: string
  strengths?: string[]
  concerns?: string[]
  recommendations?: string[]
  overall_visual_grounding?: string
  criterion_reasoning?: Record<string, string>
  slide_references?: Array<{ slide_number?: number | string; reason?: string }>
  judge_specific_take?: string
  repaired_json?: boolean
  error?: string | null
}

type Summary = {
  valid_count: number
  error_count: number
  mean: number
  median: number | null
  min: number | null
  max: number | null
  stddev: number
  pct_ge_70: number
  pct_ge_80: number
  pct_ge_90: number
  nonzero_bins: number
  max_bin_share: number
  mean_panel_range: number
  differentiated_panel_pct: number
  histogram: Record<string, number>
}

type LabResult = {
  ok: true
  file_name: string
  model: string
  run_mode: 'fast' | 'full'
  duration_ms: number
  rows: ReviewRow[]
  summary: Summary
  by_rubric: Array<{ name: string } & Summary>
  by_judge: Array<{ name: string } & Summary>
}

const RUBRICS: RubricOption[] = [
  {
    id: 'investor_readiness',
    name: 'Investor Readiness',
    purpose: 'Opportunity, proof, business model, team, ask',
  },
  {
    id: 'evidence_traction',
    name: 'Evidence & Traction',
    purpose: 'Metrics, customers, pilots, revenue, repeatable validation',
  },
  {
    id: 'narrative_emotion',
    name: 'Narrative & Emotion',
    purpose: 'Pain, customer empathy, story flow, confidence, clarity',
  },
  {
    id: 'risk_execution',
    name: 'Risk & Execution',
    purpose: 'GTM, milestones, feasibility, risk mitigation, defensibility',
  },
  {
    id: 'visual_deck_quality',
    name: 'Visual Deck Quality',
    purpose: 'Slide design, hierarchy, demo quality, visual proof, professionalism',
  },
]

const JUDGES: JudgeOption[] = [
  {
    id: 'LIVE_EARLY_VISION',
    name: 'Maya',
    role: 'Early-Stage Vision Investor',
    title: 'Seed Investor',
    posture: 'Upside tolerant',
  },
  {
    id: 'LIVE_FINANCIAL_RISK',
    name: 'Daniel',
    role: 'Financial Risk Reviewer',
    title: 'Investment Committee Member',
    posture: 'Commercially strict',
  },
  {
    id: 'LIVE_TECHNICAL_DILIGENCE',
    name: 'Priya',
    role: 'Technical Diligence Partner',
    title: 'Technical Partner',
    posture: 'Feasibility focused',
  },
  {
    id: 'LIVE_DESIGN_STORY',
    name: 'Elena',
    role: 'Design Story Operator',
    title: 'Operating Partner',
    posture: 'Narrative sensitive',
  },
  {
    id: 'LIVE_MARKET_ADOPTION',
    name: 'Marcus',
    role: 'Market Adoption Reviewer',
    title: 'GTM Partner',
    posture: 'Adoption focused',
  },
  {
    id: 'LIVE_PRODUCT_GROWTH',
    name: 'Nora',
    role: 'Product-Led Growth Reviewer',
    title: 'Growth Partner',
    posture: 'PLG focused',
  },
  {
    id: 'LIVE_ENTERPRISE_SALES',
    name: 'Isaac',
    role: 'Enterprise Sales Operator',
    title: 'Revenue Partner',
    posture: 'Sales-cycle strict',
  },
  {
    id: 'LIVE_IMPACT_MISSION',
    name: 'Sofia',
    role: 'Impact & Mission Reviewer',
    title: 'Impact Investor',
    posture: 'Mission sensitive',
  },
  {
    id: 'LIVE_FOUNDER_RESILIENCE',
    name: 'Omar',
    role: 'Founder Resilience Reviewer',
    title: 'Former Founder / Operator',
    posture: 'Execution empathetic',
  },
  {
    id: 'LIVE_DATA_METRICS',
    name: 'Lina',
    role: 'Data & Metrics Reviewer',
    title: 'Analytics Partner',
    posture: 'Quant strict',
  },
]

const DEFAULT_GEMINI_MODEL = 'gemini-3-flash-preview'

function formatDuration(ms: number) {
  if (!Number.isFinite(ms)) return '0s'
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

function toneForScore(score: number | undefined) {
  if (typeof score !== 'number') return 'border-[#efb8b8] bg-[#fff0f0] text-[#7a1d1d]'
  if (score >= 80) return 'border-[#b6df9c] bg-[#e2f6d5] text-[#163300]'
  if (score >= 70) return 'border-[#bfdbfe] bg-[#eff6ff] text-[#1e3a8a]'
  if (score >= 50) return 'border-[#f1dc8a] bg-[#fff7d6] text-[#5a4700]'
  return 'border-[#efb8b8] bg-[#fff0f0] text-[#7a1d1d]'
}

function formatScore(score: number | undefined | null) {
  return typeof score === 'number' ? score.toFixed(1) : 'N/A'
}

function averageScore(rows: ReviewRow[]) {
  const valid = rows.filter((row) => typeof row.overall_score === 'number')
  if (!valid.length) return null
  return valid.reduce((sum, row) => sum + (row.overall_score || 0), 0) / valid.length
}

function sentenceFrom(value: string | undefined | null) {
  return value?.trim().replace(/\s+/g, ' ') || ''
}

function summarizeJudgeStrengths(rows: ReviewRow[]) {
  const strongest = [...rows]
    .filter((row) => !row.error && typeof row.overall_score === 'number')
    .sort((left, right) => (right.overall_score || 0) - (left.overall_score || 0))
    .slice(0, 2)

  if (!strongest.length) return 'No successful rubric reviews were returned for this judge.'

  return strongest
    .map((row) => {
      const note = sentenceFrom(row.strengths?.[0] || row.overall_visual_grounding || row.judge_specific_take)
      return `${row.rubric_name}: ${note || `score ${formatScore(row.overall_score)}`}`
    })
    .join(' ')
}

function summarizeJudgeConcerns(rows: ReviewRow[]) {
  const errors = rows.filter((row) => row.error)
  if (errors.length) {
    return errors.map((row) => `${row.rubric_name}: ${row.error}`).join(' ')
  }

  const weakest = [...rows]
    .filter((row) => typeof row.overall_score === 'number')
    .sort((left, right) => (left.overall_score || 0) - (right.overall_score || 0))
    .slice(0, 2)

  return weakest
    .map((row) => {
      const note = sentenceFrom(row.concerns?.[0] || row.judge_specific_take || row.overall_visual_grounding)
      return `${row.rubric_name}: ${note || `score ${formatScore(row.overall_score)}`}`
    })
    .join(' ') || 'No concerns were returned.'
}

function summarizeJudgeRecommendations(rows: ReviewRow[]) {
  const recommendations = rows
    .filter((row) => !row.error)
    .map((row) => `${row.rubric_name}: ${row.recommendations?.[0] || row.recommendation || 'borderline'}`)
    .join('. ')

  return recommendations || 'Run returned no actionable recommendation for this judge.'
}

function buildProductionPreviewBranch(result: LabResult): BranchPayload {
  const judgeGroups = new Map<string, ReviewRow[]>()
  for (const row of result.rows) {
    if (!judgeGroups.has(row.judge_id)) judgeGroups.set(row.judge_id, [])
    judgeGroups.get(row.judge_id)?.push(row)
  }

  const reports: EvaluationReport[] = [...judgeGroups.entries()].map(([judgeId, rows]) => {
    const orderedRows = [...rows].sort((left, right) =>
      RUBRICS.findIndex((rubric) => rubric.id === left.rubric_id) - RUBRICS.findIndex((rubric) => rubric.id === right.rubric_id)
    )
    const validRows = orderedRows.filter((row) => !row.error && typeof row.overall_score === 'number')
    const average = validRows.length
      ? validRows.reduce((sum, row) => sum + (row.overall_score || 0), 0) / validRows.length
      : 0
    const meta = judgeMeta(judgeId)
    const judgeName = orderedRows[0]?.judge_name || (meta ? judgeDisplayName(meta) : judgeId)
    const metricWeight = orderedRows.length ? Number((100 / orderedRows.length).toFixed(1)) : 100

    return {
      evaluation_id: `gemini-production-preview-${judgeId}`,
      overall_score: Number(average.toFixed(1)),
      pass_fail: average >= 70,
      recommend_vote: average >= 70 ? 'Y' : 'N',
      feedback_pros: summarizeJudgeStrengths(orderedRows),
      feedback_cons: summarizeJudgeConcerns(orderedRows),
      feedback_recommendations: summarizeJudgeRecommendations(orderedRows),
      created_at: new Date().toISOString(),
      criterion_scores: Object.fromEntries(
        orderedRows
          .filter((row) => typeof row.overall_score === 'number')
          .map((row) => [row.rubric_id, row.overall_score as number])
      ),
      metrics_config: orderedRows.map((row, index) => ({
        id: row.rubric_id,
        name: row.rubric_name,
        description: `Gemini direct PDF score for ${row.rubric_name}`,
        weight: metricWeight,
        order: index + 1,
        min_score: 0,
        max_score: 100,
        score_step: 0.1,
      })),
      assignment_type: 'ai',
      panel_name: 'Gemini direct PDF panel',
      judge_name: judgeName,
      visual_evidence: orderedRows.map((row) => ({
        rubric_id: row.rubric_id,
        rubric_name: row.rubric_name,
        score: row.overall_score ?? null,
        recommendation: row.recommendation || null,
        visual_grounding: row.overall_visual_grounding || null,
        judge_specific_take: row.judge_specific_take || null,
        criterion_scores: row.scores || null,
        criterion_reasoning: row.criterion_reasoning || (
          row.strengths?.length || row.concerns?.length || row.recommendations?.length
            ? {
              strength: row.strengths?.[0] || '',
              concern: row.concerns?.[0] || '',
              recommendation: row.recommendations?.[0] || '',
            }
            : null
        ),
        slide_references: row.slide_references || null,
      })),
    }
  })

  const latestReport = reports.length
    ? [...reports].sort((left, right) => right.overall_score - left.overall_score)[0]
    : null

  return {
    branch_id: 'gemini-production-preview',
    branch_name: result.file_name,
    branch_order: 1,
    status: result.summary.valid_count > 0 ? 'completed' : 'failed',
    file_url: null,
    content_type: 'pdf',
    requested_evaluation_mode: 'ai',
    created_at: new Date().toISOString(),
    latest_report: latestReport,
    reports,
  }
}

function judgeMeta(judgeId: string) {
  return JUDGES.find((judge) => judge.id === judgeId)
}

function judgeDisplayName(judge: JudgeOption) {
  return `${judge.name} (${judge.role})`
}

function ToggleCard({
  checked,
  title,
  subtitle,
  onChange,
}: {
  checked: boolean
  title: string
  subtitle: string
  onChange: () => void
}) {
  return (
    <button
      type="button"
      onClick={onChange}
      className={cn(
        'min-h-[98px] rounded-[18px] border p-4 text-left transition hover:shadow-[rgba(14,15,12,0.08)_0_14px_30px]',
        checked
          ? 'border-[#163300] bg-[#e2f6d5] text-[#0e0f0c]'
          : 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] text-[#454745]'
      )}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-sm font-black text-[#0e0f0c]">{title}</span>
          <span className="mt-1 block text-xs font-bold leading-5 text-[#454745]">{subtitle}</span>
        </span>
        {checked ? <CheckCircle2 className="size-5 shrink-0 text-[#163300]" /> : <span className="size-5 shrink-0 rounded-full border border-[rgba(14,15,12,0.18)]" />}
      </span>
    </button>
  )
}

function JudgeSummaryCard({
  judgeName,
  rows,
  active,
  onClick,
}: {
  judgeName: string
  rows: ReviewRow[]
  active: boolean
  onClick: () => void
}) {
  const average = averageScore(rows)
  const meta = judgeMeta(rows[0]?.judge_id || '')
  const validCount = rows.filter((row) => !row.error).length

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'rounded-[24px] border p-5 text-left transition hover:shadow-[rgba(14,15,12,0.08)_0_16px_36px]',
        active ? 'border-[#0e0f0c] bg-white shadow-[rgba(14,15,12,0.08)_0_16px_36px]' : 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8]'
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
              <UserRound className="size-5" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-base font-black">{judgeName}</h3>
              <p className="mt-0.5 truncate text-xs font-bold text-[#454745]">{meta ? `${meta.title} - ${meta.posture}` : 'Judge'}</p>
            </div>
          </div>
        </div>
        <div className={cn('rounded-[16px] border px-3 py-2 text-center', toneForScore(average ?? undefined))}>
          <div className="text-[10px] font-black uppercase">Avg /100</div>
          <div className="text-xl font-black tabular-nums">{formatScore(average)}</div>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        {rows.map((row) => (
          <div key={`${row.rubric_id}-${row.judge_id}`} className="rounded-[14px] bg-white px-3 py-2">
            <div className="truncate text-[11px] font-black uppercase text-[#454745]">{row.rubric_name}</div>
            <div className="mt-1 text-sm font-black tabular-nums">{row.error ? 'Error' : formatScore(row.overall_score)}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 text-xs font-bold text-[#454745]">{validCount} valid / {rows.length} results</div>
    </button>
  )
}

function RubricResultBlock({ row }: { row: ReviewRow }) {
  const score = row.overall_score
  const reasoning = Object.entries(row.criterion_reasoning || {})
  const slideReferences = row.slide_references || []
  const criterionScores = Object.entries(row.scores || {})

  return (
    <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-black">{row.rubric_name}</h3>
            <Badge variant="outline" className="font-black capitalize">{row.recommendation || 'No recommendation'}</Badge>
            {row.repaired_json ? (
              <Badge variant="outline" className="border-[#f1dc8a] bg-[#fff7d6] font-black text-[#5a4700]">
                JSON repaired
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-sm font-semibold text-[#454745]">{row.judge_specific_take || row.recommendation || 'No judge note returned.'}</p>
        </div>
        <div className={cn('rounded-[16px] border px-4 py-3 text-center', toneForScore(score))}>
          <div className="text-xs font-black uppercase">Score /100</div>
          <div className="text-2xl font-black tabular-nums">{typeof score === 'number' ? score.toFixed(1) : 'Error'}</div>
        </div>
      </div>

      {row.error ? (
        <div className="rounded-[16px] border border-[#efb8b8] bg-[#fff0f0] p-4 text-sm font-bold text-[#7a1d1d]">
          {row.error}
        </div>
      ) : (
        <>
          {(row.strengths?.length || row.concerns?.length || row.recommendations?.length) ? (
            <div className="grid gap-3 lg:grid-cols-3">
              <div className="rounded-[16px] bg-[#fbfcf8] p-4">
                <div className="text-xs font-black uppercase tracking-wide text-[#454745]">Strength</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#0e0f0c]">{row.strengths?.[0] || 'Not returned.'}</p>
              </div>
              <div className="rounded-[16px] bg-[#fbfcf8] p-4">
                <div className="text-xs font-black uppercase tracking-wide text-[#454745]">Concern</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#0e0f0c]">{row.concerns?.[0] || 'Not returned.'}</p>
              </div>
              <div className="rounded-[16px] bg-[#fbfcf8] p-4">
                <div className="text-xs font-black uppercase tracking-wide text-[#454745]">Action</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#0e0f0c]">{row.recommendations?.[0] || 'Not returned.'}</p>
              </div>
            </div>
          ) : null}

          {criterionScores.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {criterionScores.map(([key, value]) => (
                <div key={key} className="rounded-[16px] bg-[#fbfcf8] p-4">
                  <div className="text-xs font-black uppercase tracking-wide text-[#454745]">{key.replaceAll('_', ' ')}</div>
                  <div className="mt-2 text-2xl font-black tabular-nums text-[#0e0f0c]">
                    {typeof value === 'number' ? value.toFixed(1) : 'N/A'}
                    <span className="text-sm text-[#7a7f78]">/10</span>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <div className="rounded-[16px] bg-[#fbfcf8] p-4">
            <div className="text-xs font-black uppercase tracking-wide text-[#454745]">Visual grounding</div>
            <p className="mt-2 text-sm font-semibold leading-6 text-[#0e0f0c]">{row.overall_visual_grounding || 'Not returned.'}</p>
          </div>

          {reasoning.length > 0 ? (
            <div className="grid gap-2">
              {reasoning.map(([key, value]) => (
                <div key={key} className="rounded-[14px] border border-[rgba(14,15,12,0.08)] px-3 py-2">
                  <div className="text-xs font-black uppercase tracking-wide text-[#454745]">{key.replaceAll('_', ' ')}</div>
                  <p className="mt-1 text-sm font-semibold leading-6 text-[#0e0f0c]">{value}</p>
                </div>
              ))}
            </div>
          ) : null}

          {slideReferences.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {slideReferences.slice(0, 8).map((slide, index) => (
                <span key={`${slide.slide_number}-${index}`} className="rounded-full border border-[rgba(14,15,12,0.12)] bg-white px-3 py-1 text-xs font-bold text-[#454745]">
                  Slide {slide.slide_number ?? '?'}: {slide.reason || 'Referenced'}
                </span>
              ))}
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}

function JudgeResultPanel({
  judgeName,
  rows,
}: {
  judgeName: string
  rows: ReviewRow[]
}) {
  const average = averageScore(rows)
  const meta = judgeMeta(rows[0]?.judge_id || '')

  return (
    <AdminOperationsPanel className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-black">{judgeName}</h2>
            {meta ? <Badge variant="outline" className="font-black">{meta.title}</Badge> : null}
          </div>
          <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-[#454745]">
            {meta ? `${meta.role} - ${meta.posture}` : 'Judge'} result view for the uploaded PDF. This mirrors the normal submission review structure: judge first, then rubric scores and reasoning.
          </p>
        </div>
        <div className={cn('rounded-[18px] border px-5 py-4 text-center', toneForScore(average ?? undefined))}>
          <div className="text-xs font-black uppercase">Judge average /100</div>
          <div className="text-3xl font-black tabular-nums">{formatScore(average)}</div>
        </div>
      </div>

      <div className="grid gap-4">
        {rows.map((row) => (
          <RubricResultBlock key={`${row.rubric_id}-${row.judge_id}`} row={row} />
        ))}
      </div>
    </AdminOperationsPanel>
  )
}

function ProductionReportPreview({ result }: { result: LabResult }) {
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null)
  const [reportViewMode, setReportViewMode] = useState<ReportViewMode>(result.run_mode === 'full' ? 'detailed' : 'compact')
  const branch = useMemo(() => buildProductionPreviewBranch(result), [result])
  const selectedReport = branch.reports.find((report) => report.evaluation_id === selectedReportId) || branch.reports[0] || null

  useEffect(() => {
    setReportViewMode(result.run_mode === 'full' ? 'detailed' : 'compact')
    setSelectedReportId(null)
  }, [result])

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-4 rounded-[24px] bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-xl font-black">Production report preview</h2>
          <p className="mt-1 text-sm font-semibold text-[#454745]">
            Same submission report component. Compact view keeps all five scores visible and shortens evidence detail.
          </p>
        </div>
        <div className="flex w-full gap-2 rounded-[18px] bg-[#fbfcf8] p-2 sm:w-auto">
          {(['compact', 'detailed'] as ReportViewMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setReportViewMode(mode)}
              className={cn(
                'flex-1 rounded-[14px] px-4 py-2 text-sm font-black capitalize transition sm:flex-none',
                reportViewMode === mode
                  ? 'bg-[#0e0f0c] text-white'
                  : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
              )}
            >
              {mode === 'compact' ? 'Compact' : 'Detailed'}
            </button>
          ))}
        </div>
      </div>
      <ReportWorkspace
        branch={branch}
        selectedReport={selectedReport}
        selectedReportId={selectedReportId}
        onReportSelect={setSelectedReportId}
        viewMode={reportViewMode}
      />
    </div>
  )
}

export default function GeminiPdfLabPage() {
  const { checking, authorized } = useRequireRole(['super_admin', 'admin'])
  const [file, setFile] = useState<File | null>(null)
  const [model, setModel] = useState(DEFAULT_GEMINI_MODEL)
  const [runMode, setRunMode] = useState<'fast' | 'full'>('fast')
  const [selectedRubrics, setSelectedRubrics] = useState<string[]>(RUBRICS.map((rubric) => rubric.id))
  const [selectedJudges, setSelectedJudges] = useState<string[]>(JUDGES.map((judge) => judge.id))
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<LabResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [activeJudgeId, setActiveJudgeId] = useState<string | null>(null)

  const plannedCells = selectedRubrics.length * selectedJudges.length
  const judgeGroups = useMemo(() => {
    if (!result) return []
    const groups = new Map<string, ReviewRow[]>()
    for (const row of result.rows) {
      if (!groups.has(row.judge_id)) groups.set(row.judge_id, [])
      groups.get(row.judge_id)?.push(row)
    }
    return [...groups.entries()].map(([judgeId, rows]) => ({
      judgeId,
      judgeName: rows[0]?.judge_name || (judgeMeta(judgeId) ? judgeDisplayName(judgeMeta(judgeId) as JudgeOption) : judgeId),
      rows: [...rows].sort((left, right) => RUBRICS.findIndex((rubric) => rubric.id === left.rubric_id) - RUBRICS.findIndex((rubric) => rubric.id === right.rubric_id)),
    }))
  }, [result])
  const effectiveActiveJudgeId = activeJudgeId || judgeGroups[0]?.judgeId || null
  const activeJudgeGroup = judgeGroups.find((group) => group.judgeId === effectiveActiveJudgeId) || null

  if (checking) return <PageLoader label="Opening Gemini PDF lab" />
  if (!authorized) return null

  const toggleRubric = (rubricId: string) => {
    setSelectedRubrics((current) =>
      current.includes(rubricId)
        ? current.filter((id) => id !== rubricId)
        : [...current, rubricId]
    )
  }

  const toggleJudge = (judgeId: string) => {
    setSelectedJudges((current) =>
      current.includes(judgeId)
        ? current.filter((id) => id !== judgeId)
        : [...current, judgeId]
    )
  }

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setFile(event.target.files?.[0] || null)
    setResult(null)
    setError(null)
  }

  const selectFullPanel = () => {
    setSelectedRubrics(RUBRICS.map((rubric) => rubric.id))
    setSelectedJudges(JUDGES.map((judge) => judge.id))
  }

  const selectFastCheck = () => {
    setSelectedRubrics(['investor_readiness', 'narrative_emotion', 'visual_deck_quality'])
    setSelectedJudges(['LIVE_EARLY_VISION', 'LIVE_FINANCIAL_RISK', 'LIVE_DESIGN_STORY'])
  }

  const runLab = async () => {
    if (!file) {
      toast.error('Choose a PDF first')
      return
    }
    if (selectedRubrics.length === 0 || selectedJudges.length === 0) {
      toast.error('Select at least one rubric and one judge')
      return
    }

    setRunning(true)
    setError(null)
    setResult(null)

    const formData = new FormData()
    formData.append('file', file)
    formData.append('model', model.trim() || DEFAULT_GEMINI_MODEL)
    formData.append('run_mode', runMode)
    formData.append('rubric_ids', JSON.stringify(selectedRubrics))
    formData.append('judge_ids', JSON.stringify(selectedJudges))

    try {
      const response = await authFetch('/api/dev/gemini-direct-pdf-lab', {
        method: 'POST',
        body: formData,
      })
      const payload = await response.json().catch(() => null)
      if (!response.ok) {
        throw new Error(payload?.error || `Request failed with ${response.status}`)
      }
      setResult(payload as LabResult)
      const firstJudgeId = (payload as LabResult).rows[0]?.judge_id || null
      setActiveJudgeId(firstJudgeId)
      toast.success('Gemini PDF lab finished')
    } catch (requestError) {
      const message = requestError instanceof Error ? requestError.message : 'Gemini PDF lab failed'
      setError(message)
      toast.error(message)
    } finally {
      setRunning(false)
    }
  }

  return (
    <AdminOperationsShell>
      <AdminOperationsHero
        eyebrow="Stage 2 Manual Test"
        title="Gemini PDF Lab"
        description="Run Gemini direct judging against one uploaded PDF deck and inspect the panel output before production integration."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setResult(null)} disabled={running || !result}>
              <RotateCcw className="size-4" />
              Clear
            </Button>
            <Button type="button" onClick={runLab} disabled={running || !file || plannedCells === 0}>
              {running ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              {running ? 'Running' : `Run ${plannedCells} ${runMode} cells`}
            </Button>
          </div>
        }
      >
        <AdminOperationsStats
          columnsClassName="sm:grid-cols-2 xl:grid-cols-5"
          items={[
            { label: 'Run mode', value: runMode },
            { label: 'Selected rubrics', value: selectedRubrics.length },
            { label: 'Selected judges', value: selectedJudges.length },
            { label: 'Judge cells', value: plannedCells, tone: plannedCells > 8 ? 'warning' : 'default' },
            { label: 'Model', value: model || 'Default' },
          ]}
        />
      </AdminOperationsHero>

      <div className="grid gap-5 xl:grid-cols-[460px_minmax(0,1fr)]">
        <div className="space-y-5">
          <AdminOperationsPanel className="space-y-5">
            <div className="flex items-start gap-3">
              <div className="grid size-11 shrink-0 place-items-center rounded-full bg-[#e2f6d5]">
                <UploadCloud className="size-5 text-[#163300]" />
              </div>
              <div>
                <h2 className="text-xl font-black">Upload</h2>
                <p className="mt-1 text-sm font-semibold text-[#454745]">
                  {file ? file.name : 'No PDF selected'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="deck-file" className="text-xs font-black uppercase tracking-wide text-[#454745]">PDF deck</Label>
              <Input id="deck-file" type="file" accept="application/pdf,.pdf" onChange={handleFileChange} disabled={running} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="gemini-model" className="text-xs font-black uppercase tracking-wide text-[#454745]">Gemini model</Label>
              <Input id="gemini-model" value={model} onChange={(event) => setModel(event.target.value)} disabled={running} />
            </div>

            {file ? (
              <div className="rounded-[16px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-4">
                <div className="flex items-center gap-2 text-sm font-black">
                  <FileText className="size-4" />
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </div>
              </div>
            ) : null}
          </AdminOperationsPanel>

          <AdminOperationsPanel className="space-y-4">
            <div>
              <h2 className="text-xl font-black">Evaluation mode</h2>
              <p className="mt-1 text-sm font-semibold leading-6 text-[#454745]">
                This changes what Gemini is asked to generate. Both modes keep all selected rubric scores.
              </p>
            </div>
            <div className="grid gap-2">
              <ToggleCard
                checked={runMode === 'fast'}
                title="Fast mode"
                subtitle="Scores plus short strengths, concerns, recommendations. No subcriteria or heavy evidence."
                onChange={() => setRunMode('fast')}
              />
              <ToggleCard
                checked={runMode === 'full'}
                title="Full mode"
                subtitle="One call per judge/rubric cell with subcriteria, visual grounding, slide refs, and criterion reasoning."
                onChange={() => setRunMode('full')}
              />
            </div>
          </AdminOperationsPanel>

          <AdminOperationsPanel className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="grid size-10 place-items-center rounded-full bg-[#eff6ff]">
                  <SlidersHorizontal className="size-5 text-[#1e3a8a]" />
                </div>
                <h2 className="text-xl font-black">Scope</h2>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={selectFastCheck} disabled={running}>Small</Button>
                <Button type="button" variant="outline" size="sm" onClick={selectFullPanel} disabled={running}>All</Button>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wide text-[#454745]">Rubrics</h3>
              <div className="grid gap-2">
                {RUBRICS.map((rubric) => (
                  <ToggleCard
                    key={rubric.id}
                    checked={selectedRubrics.includes(rubric.id)}
                    title={rubric.name}
                    subtitle={rubric.purpose}
                    onChange={() => toggleRubric(rubric.id)}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-black uppercase tracking-wide text-[#454745]">Judges</h3>
              <div className="grid gap-2">
                {JUDGES.map((judge) => (
                  <ToggleCard
                    key={judge.id}
                    checked={selectedJudges.includes(judge.id)}
                    title={judgeDisplayName(judge)}
                    subtitle={`${judge.title} - ${judge.posture}`}
                    onChange={() => toggleJudge(judge.id)}
                  />
                ))}
              </div>
            </div>
          </AdminOperationsPanel>
        </div>

        <div className="space-y-5">
          {running ? (
            <AdminOperationsPanel className="grid min-h-[360px] place-items-center text-center">
              <div>
                <div className="mx-auto grid size-16 place-items-center rounded-full bg-[#e2f6d5]">
                  <Loader2 className="size-8 animate-spin text-[#163300]" />
                </div>
                <h2 className="mt-5 text-2xl font-black">Gemini is reviewing the PDF</h2>
                <p className="mt-2 text-sm font-semibold text-[#454745]">{plannedCells} judge cells queued against the uploaded deck.</p>
              </div>
            </AdminOperationsPanel>
          ) : null}

          {error ? (
            <AdminOperationsPanel className="border-[#efb8b8] bg-[#fff0f0]">
              <div className="flex items-start gap-3 text-[#7a1d1d]">
                <AlertTriangle className="mt-1 size-5 shrink-0" />
                <div>
                  <h2 className="text-xl font-black">Run failed</h2>
                  <p className="mt-2 text-sm font-bold leading-6">{error}</p>
                </div>
              </div>
            </AdminOperationsPanel>
          ) : null}

          {!running && !result && !error ? (
              <AdminOperationsPanel className="grid min-h-[360px] place-items-center text-center">
              <div>
                <div className="mx-auto grid size-16 place-items-center rounded-full bg-[#eff6ff]">
                  <ClipboardCheck className="size-8 text-[#1e3a8a]" />
                </div>
                <h2 className="mt-5 text-2xl font-black">No run yet</h2>
                <p className="mt-2 text-sm font-semibold text-[#454745]">Upload a PDF and run the selected panel.</p>
              </div>
            </AdminOperationsPanel>
          ) : null}

          {result ? (
            <>
              <AdminOperationsPanel className="space-y-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <h2 className="text-2xl font-black">{result.file_name}</h2>
                    <p className="mt-1 text-sm font-semibold text-[#454745]">
                      {result.model} - {result.run_mode} mode - {formatDuration(result.duration_ms)}
                    </p>
                  </div>
                  <Badge variant="outline" className={cn('font-black', result.summary.error_count > 0 ? 'border-[#f1dc8a] bg-[#fff7d6] text-[#5a4700]' : 'border-[#b6df9c] bg-[#e2f6d5] text-[#163300]')}>
                    {result.summary.error_count > 0 ? `${result.summary.error_count} errors` : 'Clean run'}
                  </Badge>
                </div>

                <AdminOperationsStats
                  columnsClassName="sm:grid-cols-2 xl:grid-cols-4"
                  items={[
                    { label: 'Panel average /100', value: result.summary.mean },
                    { label: 'Max /100', value: result.summary.max ?? 'N/A', tone: (result.summary.max || 0) >= 80 ? 'success' : 'default' },
                    { label: 'Valid judge results', value: `${result.summary.valid_count}/${result.rows.length}` },
                    { label: 'Runtime', value: formatDuration(result.duration_ms) },
                  ]}
                />
              </AdminOperationsPanel>

              <ProductionReportPreview result={result} />

              <AdminOperationsPanel className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="grid size-10 place-items-center rounded-full bg-[#e2f6d5] text-[#163300]">
                    <MessageSquareText className="size-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-black">Judges</h2>
                    <p className="mt-1 text-sm font-semibold text-[#454745]">Select a judge to inspect their full result.</p>
                  </div>
                </div>
                <div className="grid gap-3 xl:grid-cols-2">
                  {judgeGroups.map((group) => (
                    <JudgeSummaryCard
                      key={group.judgeId}
                      judgeName={group.judgeName}
                      rows={group.rows}
                      active={group.judgeId === effectiveActiveJudgeId}
                      onClick={() => setActiveJudgeId(group.judgeId)}
                    />
                  ))}
                </div>
              </AdminOperationsPanel>

              {activeJudgeGroup ? (
                <JudgeResultPanel judgeName={activeJudgeGroup.judgeName} rows={activeJudgeGroup.rows} />
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </AdminOperationsShell>
  )
}

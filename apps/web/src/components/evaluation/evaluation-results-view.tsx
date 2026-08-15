'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Info, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getEvaluationReportModeLabel, getReportModeFromEvidence } from '@/lib/evaluation/evaluation-report-mode'
import { cn } from '@/lib/utils'

export type EvaluationResultsRubric = {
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
  raw_response?: unknown
}

export type EvaluationResultsReport = {
  evaluation_id: string
  overall_score: number
  pass_fail: boolean
  recommend_vote?: 'Y' | 'N' | null
  feedback_pros?: string | null
  feedback_cons?: string | null
  feedback_recommendations?: string | null
  comments?: string | null
  rejection_reasons?: string[] | null
  created_at?: string | null
  criterion_scores?: Record<string, number> | null
  assignment_type?: 'ai' | 'human' | null
  panel_name?: string | null
  evaluation_depth?: 'fast' | 'detailed' | null
  judge_name?: string | null
  judge_id?: string | null
  judge_title?: string | null
  judge_firm?: string | null
  judge_expertise?: string | null
  judge_personality?: string | null
  judge_years_in_vc?: number | null
  raw_response?: unknown
  visual_evidence?: EvaluationResultsRubric[] | null
}

type RubricView = {
  id: string
  name: string
  score: number | null
  recommendation: string | null
  takeaway: string
  strengths: string[]
  concerns: string[]
  actions: string[]
  visualGrounding: string | null
  criterionScores: Record<string, number | null>
  criterionReasoning: Record<string, string>
  slideReferences: Array<{ slide_number?: number | string; reason?: string }>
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

function arrayText(value?: string[] | null) {
  return Array.isArray(value) ? value.filter(Boolean) : []
}

function objectRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function textArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    : []
}

function textRecord(value: unknown): Record<string, string> {
  const record = objectRecord(value)
  return Object.fromEntries(Object.entries(record).filter(([, item]) => typeof item === 'string' && item.trim().length > 0)) as Record<string, string>
}

function reviewerResponse(report: EvaluationResultsReport): Record<string, unknown> {
  const raw = objectRecord(report.raw_response)
  const nested = objectRecord(raw.response)
  return Object.keys(nested).length > 0 ? nested : raw
}

function meaningfulNarrative(value: unknown): boolean {
  return typeof value === 'string'
    && value.trim().length > 0
    && !value.toLowerCase().includes('no criterion-specific reasoning returned')
}

function reportHasNarrative(report: EvaluationResultsReport): boolean {
  if (Array.isArray(report.visual_evidence) && report.visual_evidence.length > 0) return true
  const response = reviewerResponse(report)
  const reasoning = textRecord(response.criterion_reasoning)
  return Object.values(reasoning).some(meaningfulNarrative)
    || textArray(response.pros).length > 0
    || textArray(response.cons).length > 0
    || textArray(response.recommendations).length > 0
    || meaningfulNarrative(response.comments)
}

function uniqueText(values: Array<string | null | undefined>, limit = 4) {
  const seen = new Set<string>()
  const output: string[] = []

  for (const value of values) {
    const text = value?.replace(/\s+/g, ' ').trim()
    if (!text) continue
    const key = text.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    output.push(text)
    if (output.length >= limit) break
  }

  return output
}

function normalizedText(value?: string | null) {
  return value?.replace(/\s+/g, ' ').replace(/[.!?]+$/g, '').trim().toLowerCase() || ''
}

function withoutRepeatedContext(items: string[], context: Array<string | null | undefined>) {
  const contextSet = new Set(context.map(normalizedText).filter(Boolean))
  return items.filter((item) => {
    const normalized = normalizedText(item)
    if (!normalized) return false
    if (contextSet.has(normalized)) return false
    return ![...contextSet].some((existing) =>
      existing.length > 30 && (normalized.includes(existing) || existing.includes(normalized))
    )
  })
}

function splitText(value?: string | null, limit = 4) {
  const text = value?.replace(/\s+/g, ' ').trim()
  if (!text) return []
  const parts = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((item) => item.trim())
    .filter(Boolean)

  return uniqueText(parts.length ? parts : [text], limit)
}

function firstText(...values: Array<string | null | undefined>) {
  return values.find((value) => value?.trim())?.trim() || null
}

function compactText(value?: string | null, maxChars = 170) {
  const text = value?.replace(/\s+/g, ' ').trim()
  if (!text) return null
  return text.length > maxChars ? `${text.slice(0, maxChars).trim()}...` : text
}

function scoreScale(score?: number | null) {
  return typeof score === 'number' && score <= 10 ? 10 : 100
}

function formatScore(score?: number | null, scale?: number) {
  if (score === null || score === undefined || !Number.isFinite(score)) return '-'
  return scale === 10 ? `${score.toFixed(1)}/10` : score.toFixed(1)
}

function scorePercent(score?: number | null, scale = 100) {
  if (score === null || score === undefined || !Number.isFinite(score)) return 0
  return Math.min(100, Math.max(0, (score / scale) * 100))
}

function scoreLabel(score?: number | null) {
  const percent = scorePercent(score, scoreScale(score))
  if (percent >= 70) return 'Promising'
  if (percent >= 55) return 'Borderline'
  return 'Needs proof'
}

function formatVote(vote?: 'Y' | 'N' | null, fallback?: boolean) {
  if (vote === 'Y') return 'Yes'
  if (vote === 'N') return 'No'
  return fallback ? 'Yes' : 'No'
}

function humanizeKey(value: string) {
  return value.replace(/_/g, ' ')
}

function sentenceCase(value: string) {
  const text = humanizeKey(value).trim()
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : text
}

function reviewerName(report: EvaluationResultsReport, index?: number) {
  return report.judge_name || (index !== undefined ? `Reviewer ${index + 1}` : 'Reviewer')
}

function reportModeLabel(report?: EvaluationResultsReport | null) {
  return getEvaluationReportModeLabel(report?.evaluation_depth || getReportModeFromEvidence(report?.visual_evidence))
}

function recommendationLabel(value?: string | null) {
  if (!value) return null
  if (value === 'yes') return 'Recommended'
  if (value === 'no') return 'Not recommended'
  return humanizeKey(value)
}

function sortRubrics<T extends { id: string; name: string }>(rows: T[]) {
  return [...rows].sort((left, right) => {
    const leftIndex = RUBRIC_ORDER.indexOf(left.id)
    const rightIndex = RUBRIC_ORDER.indexOf(right.id)
    const leftRank = leftIndex >= 0 ? leftIndex : 999
    const rightRank = rightIndex >= 0 ? rightIndex : 999
    return leftRank === rightRank ? left.name.localeCompare(right.name) : leftRank - rightRank
  })
}

function reportRubrics(report: EvaluationResultsReport): RubricView[] {
  const evidence = Array.isArray(report.visual_evidence) ? report.visual_evidence : []

  if (evidence.length > 0) {
    return sortRubrics(evidence.map((row) => {
      const strengths = arrayText(row.strengths)
      const concerns = arrayText(row.concerns)
      const actions = arrayText(row.recommendations)
      return {
        id: row.rubric_id,
        name: row.rubric_name,
        score: row.score ?? null,
        recommendation: row.recommendation ?? null,
        takeaway: firstText(row.judge_specific_take, row.visual_grounding, strengths[0], concerns[0], actions[0]) || 'No summary returned.',
        strengths,
        concerns,
        actions,
        visualGrounding: row.visual_grounding ?? null,
        criterionScores: row.criterion_scores || {},
        criterionReasoning: row.criterion_reasoning || {},
        slideReferences: row.slide_references || [],
      }
    }))
  }

  const response = reviewerResponse(report)
  const criterionReasoning = Object.fromEntries(
    Object.entries(textRecord(response.criterion_reasoning)).filter(([, value]) => meaningfulNarrative(value)),
  )
  return sortRubrics(Object.entries(report.criterion_scores || {}).map(([id, score]) => ({
    id,
    name: humanizeKey(id),
    score,
    recommendation: null,
    takeaway: criterionReasoning[id] || '',
    strengths: [],
    concerns: [],
    actions: [],
    visualGrounding: null,
    criterionScores: { [id]: score },
    criterionReasoning,
    slideReferences: [],
  })))
}

function lowestCriterionNotes(rubric: RubricView, limit = 2) {
  const entries = Object.entries(rubric.criterionScores)
    .filter(([, score]) => typeof score === 'number' && Number.isFinite(score))
    .sort(([, left], [, right]) => (left ?? 999) - (right ?? 999))

  return uniqueText(entries.map(([name]) => {
    const reason = rubric.criterionReasoning[name]
    return reason ? `${sentenceCase(name)}: ${reason}` : null
  }), limit)
}

function highestCriterionNotes(rubric: RubricView, limit = 2) {
  const entries = Object.entries(rubric.criterionScores)
    .filter(([, score]) => typeof score === 'number' && Number.isFinite(score))
    .sort(([, left], [, right]) => (right ?? -1) - (left ?? -1))

  return uniqueText(entries.map(([name]) => {
    const reason = rubric.criterionReasoning[name]
    return reason ? `${sentenceCase(name)}: ${reason}` : null
  }), limit)
}

function rubricStrengthItems(rubric: RubricView) {
  const explicit = withoutRepeatedContext(rubric.strengths, [rubric.takeaway, rubric.visualGrounding])
  if (explicit.length) return explicit

  const strongCriteria = withoutRepeatedContext(highestCriterionNotes(rubric, 2), [rubric.takeaway, rubric.visualGrounding])
  if (strongCriteria.length) return strongCriteria

  return withoutRepeatedContext(uniqueText([rubric.visualGrounding], 1), [rubric.takeaway])
}

function rubricConcernItems(rubric: RubricView) {
  if (rubric.concerns.length) return rubric.concerns
  const weakCriteria = lowestCriterionNotes(rubric, 2)
  if (weakCriteria.length) return weakCriteria
  return scorePercent(rubric.score, scoreScale(rubric.score)) < 55
    ? uniqueText([rubric.takeaway === 'No summary returned.' ? null : rubric.takeaway], 1)
    : []
}

function rubricActionItems(rubric: RubricView) {
  if (rubric.actions.length) return rubric.actions
  const weakCriteria = lowestCriterionNotes(rubric, 2)
  if (weakCriteria.length) {
    return weakCriteria.map((item) => `Improve ${item.charAt(0).toLowerCase()}${item.slice(1)}`)
  }
  return rubricConcernItems(rubric).map((item) => `Address: ${item}`).slice(0, 2)
}

function reportStrengthItems(report: EvaluationResultsReport) {
  if (!reportHasNarrative(report)) return []
  const explicit = splitText(report.feedback_pros)
  if (explicit.length) return explicit

  const rubrics = reportRubrics(report)
  const rubricStrengths = rubrics.flatMap((rubric) => rubric.strengths)
  if (rubricStrengths.length) return uniqueText(rubricStrengths)

  const positiveTakes = rubrics
    .filter((rubric) => scorePercent(rubric.score, scoreScale(rubric.score)) >= 55)
    .map((rubric) => rubric.takeaway)
  const fallback = uniqueText(positiveTakes, 3)
  if (fallback.length) return fallback

  return report.pass_fail ? splitText(report.comments, 1) : []
}

function reportConcernItems(report: EvaluationResultsReport) {
  if (!reportHasNarrative(report)) return []
  const explicit = splitText(report.feedback_cons)
  if (explicit.length) return explicit

  const rubrics = reportRubrics(report)
  const rubricConcerns = rubrics.flatMap((rubric) => rubricConcernItems(rubric))
  if (rubricConcerns.length) return uniqueText(rubricConcerns)

  const rejectionReasons = arrayText(report.rejection_reasons)
  if (rejectionReasons.length) return rejectionReasons

  return !report.pass_fail ? splitText(report.comments, 1) : []
}

function reportActionItems(report: EvaluationResultsReport) {
  if (!reportHasNarrative(report)) return []
  const explicit = splitText(report.feedback_recommendations)
  if (explicit.length) return explicit

  const rubrics = reportRubrics(report)
  const rubricActions = rubrics.flatMap((rubric) => rubricActionItems(rubric))
  if (rubricActions.length) return uniqueText(rubricActions)

  const rejectionActions = arrayText(report.rejection_reasons).map((reason) => `Address: ${reason}`)
  if (rejectionActions.length) return rejectionActions

  return !report.pass_fail && report.comments
    ? [`Address the issue in the judge comment: ${compactText(report.comments, 180) || report.comments}`]
    : []
}

function ScoreRing({
  score,
  scale = scoreScale(score),
  size = 'size-32',
  dark = false,
}: {
  score?: number | null
  scale?: number
  size?: string
  dark?: boolean
}) {
  const degrees = scorePercent(score, scale) * 3.6
  const track = dark ? 'rgba(255,255,255,0.11)' : 'rgba(14,15,12,0.10)'
  const textClass = size === 'size-32' || size === 'size-36' ? 'text-2xl' : size === 'size-24' ? 'text-lg' : 'text-sm'

  return (
    <div
      className={cn('grid shrink-0 place-items-center rounded-full', size)}
      style={{ background: `conic-gradient(#9fe870 0deg ${degrees}deg, ${track} ${degrees}deg 360deg)` }}
    >
      <div className={cn('grid size-[78%] place-items-center rounded-full', dark ? 'bg-[#111510]' : 'bg-white')}>
        <div className="text-center">
          <div className={cn('font-black leading-none', dark ? 'text-[#9fe870]' : 'text-[#0e0f0c]', textClass)}>
            {formatScore(score)}
          </div>
          {size !== 'size-16' && size !== 'size-20' && size !== 'size-24' ? (
            <div className={cn('mt-1.5 text-[10px] font-black uppercase', dark ? 'text-white/55' : 'text-[#454745]')}>
              Score
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

function ScorePill({ score, scale }: { score?: number | null; scale?: number }) {
  return (
    <span className="inline-flex min-w-14 justify-center rounded-full bg-white px-2.5 py-1 text-sm font-black text-[#0e0f0c] shadow-[rgba(14,15,12,0.12)_0_0_0_1px]">
      {formatScore(score, scale || scoreScale(score))}
    </span>
  )
}

function ResultPill({
  children,
  active,
  onClick,
}: {
  children: ReactNode
  active?: boolean
  onClick?: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'shrink-0 rounded-full border px-5 py-2.5 text-sm font-black transition hover:scale-[1.05] active:scale-[0.95]',
        active
          ? 'border-[#9fe870] bg-[#9fe870] text-[#163300]'
          : 'border-[rgba(14,15,12,0.16)] bg-white text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
      )}
    >
      {children}
    </button>
  )
}

function InfoRow({ label, value }: { label: string; value?: ReactNode }) {
  if (!value) return null
  return (
    <div className="border-t border-[rgba(14,15,12,0.12)] py-3 first:border-t-0 first:pt-0">
      <div className="text-[10px] font-black uppercase text-[#454745]">{label}</div>
      <div className="mt-1 text-sm font-black leading-5 text-[#0e0f0c]">{value}</div>
    </div>
  )
}

function TextList({
  title,
  items,
  empty = 'None returned.',
  action = false,
  titleClassName,
}: {
  title: string
  items: string[]
  empty?: string
  action?: boolean
  titleClassName?: string
}) {
  const values = items.length ? items : [empty]
  return (
    <div className="border-t border-[rgba(14,15,12,0.12)] pt-3 first:border-t-0 first:pt-0">
      <div className={cn('text-xs font-black uppercase', titleClassName || (action ? 'text-[#163300]' : 'text-[#454745]'))}>{title}</div>
      <div className="mt-3 space-y-2">
        {values.map((item, index) => (
          <p key={`${title}-${index}`} className={cn('break-words text-sm font-semibold leading-6', action ? 'text-[#163300]' : 'text-[#0e0f0c]')}>
            {item}
          </p>
        ))}
      </div>
    </div>
  )
}

function JudgeScoreCard({ report, index }: { report: EvaluationResultsReport; index: number }) {
  return (
    <aside className="h-fit rounded-[30px] bg-[#0e0f0c] p-4 text-white">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-black uppercase text-white/45">Overall score</div>
          <h2 className="mt-1 text-2xl font-black leading-[0.9]">{reviewerName(report, index)}</h2>
        </div>
        <Badge className={cn(report.pass_fail ? 'bg-[#9fe870] text-[#163300] hover:bg-[#9fe870]' : 'bg-[#f6ecd2] text-[#5f4200] hover:bg-[#f6ecd2]')}>
          {report.pass_fail ? 'Recommended' : 'Not recommended'}
        </Badge>
      </div>

      <div className="mt-5 flex justify-center">
        <ScoreRing score={report.overall_score} size="size-32" dark />
      </div>

      <div className="mt-5 rounded-[20px] bg-white/8 p-3">
        <div className="text-[10px] font-black uppercase text-white/45">Vote</div>
        <div className="mt-1 text-lg font-black">{formatVote(report.recommend_vote, report.pass_fail)}</div>
      </div>
    </aside>
  )
}

function JudgeProfileCard({
  report,
  index,
  onOpenProfile,
}: {
  report: EvaluationResultsReport
  index: number
  onOpenProfile: () => void
}) {
  return (
    <aside className="rounded-[30px] bg-white p-4 shadow-[rgba(14,15,12,0.12)_0_0_0_1px]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-black uppercase text-[#454745]">{report.judge_id || 'Reviewer'}</div>
          <h3 className="mt-1 text-2xl font-black leading-[0.9]">{reviewerName(report, index)}</h3>
          <p className="mt-2 text-sm font-semibold leading-5 text-[#454745]">
            {firstText(report.judge_title, report.panel_name, report.assignment_type === 'human' ? 'Human reviewer' : 'Reviewer')}
            {report.judge_firm ? ` · ${report.judge_firm}` : ''}
          </p>
        </div>
        {report.judge_years_in_vc ? (
          <span className="rounded-full bg-[#e8ebe6] px-3 py-1.5 text-xs font-black text-[#454745]">
            {report.judge_years_in_vc} yrs
          </span>
        ) : null}
      </div>

      <div className="mt-4 grid gap-2">
        <InfoRow label="Focus" value={report.judge_expertise} />
        <InfoRow label="Personality" value={report.judge_personality} />
      </div>

      <Button
        type="button"
        variant="outline"
        onClick={onOpenProfile}
        className="mt-4 w-full justify-center rounded-full border-[rgba(14,15,12,0.16)] bg-white text-[#0e0f0c] transition hover:scale-[1.05] hover:bg-[#e2f6d5] active:scale-[0.95]"
      >
        <Info className="size-4" />
        Judge profile
      </Button>
    </aside>
  )
}

function CompactJudgeSummary({
  report,
  index,
  onOpenProfile,
}: {
  report: EvaluationResultsReport
  index: number
  onOpenProfile: () => void
}) {
  return (
    <section className="flex min-w-0 items-center gap-3 rounded-[20px] bg-[#0e0f0c] p-3.5 text-white">
      <ScoreRing score={report.overall_score} size="size-20" dark />
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-black">{reviewerName(report, index)}</div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className={cn('rounded-full px-2 py-1 text-[10px] font-black', report.pass_fail ? 'bg-[#9fe870] text-[#163300]' : 'bg-[#f6ecd2] text-[#5f4200]')}>
            {report.pass_fail ? 'Recommended' : 'Not recommended'}
          </span>
          <span className="rounded-full bg-white/10 px-2 py-1 text-[10px] font-black text-white/70">
            Vote {formatVote(report.recommend_vote, report.pass_fail)}
          </span>
        </div>
      </div>
      <button
        type="button"
        onClick={onOpenProfile}
        className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
        aria-label="Open judge profile"
      >
        <Info className="size-4" />
      </button>
    </section>
  )
}

function JudgeProfileModal({
  report,
  index,
  onClose,
}: {
  report: EvaluationResultsReport
  index: number
  onClose: () => void
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6"
      style={{ background: 'rgba(14,15,12,0.55)', backdropFilter: 'blur(6px)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Judge profile"
    >
      <div className="relative max-h-[90dvh] w-full max-w-[620px] overflow-y-auto rounded-t-[28px] bg-white shadow-[rgba(14,15,12,0.28)_0_32px_80px] sm:rounded-[32px]">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close judge profile"
          className="absolute right-3 top-3 grid size-11 place-items-center rounded-full border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745] transition hover:bg-[#e2f6d5] hover:text-[#0e0f0c] sm:right-5 sm:top-5"
        >
          <X className="size-4" />
        </button>
        <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6">
          <div className="text-xs font-black uppercase text-[#454745]">{report.judge_id || 'Reviewer'}</div>
          <h2 className="mt-2 pr-12 text-2xl font-black leading-tight text-[#0e0f0c] sm:text-3xl sm:leading-none">{reviewerName(report, index)}</h2>
          <div className="mt-5 grid gap-0">
            <InfoRow label="Role" value={firstText(report.judge_title, report.assignment_type === 'human' ? 'Human reviewer' : 'Reviewer')} />
            <InfoRow label="Firm" value={report.judge_firm} />
            <InfoRow label="Focus" value={report.judge_expertise} />
            <InfoRow label="Personality" value={report.judge_personality} />
            <InfoRow label="Experience" value={report.judge_years_in_vc ? `${report.judge_years_in_vc} years` : null} />
            <InfoRow label="Decision" value={report.pass_fail ? 'Recommended' : 'Not recommended'} />
            <InfoRow label="Vote" value={formatVote(report.recommend_vote, report.pass_fail)} />
          </div>
        </div>
      </div>
    </div>
  )
}

function RubricCard({
  rubric,
  selected,
  onClick,
}: {
  rubric: RubricView
  selected: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ width: 'calc((100% - 48px) / 5)' }}
      className={cn(
        'min-h-[138px] min-w-[76vw] max-w-[280px] shrink-0 rounded-[20px] p-3.5 text-left shadow-[rgba(14,15,12,0.12)_0_0_0_1px] transition active:scale-[0.98] sm:min-w-[220px] sm:rounded-[24px] xl:min-h-[176px] xl:max-w-none xl:rounded-[30px] xl:p-4 xl:hover:scale-[1.02]',
        selected ? 'bg-[#0e0f0c] text-white' : 'bg-[#fbfcf8] text-[#0e0f0c]'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-black leading-tight sm:text-lg xl:text-xl">{rubric.name}</h3>
          <Badge className={cn('mt-2 hover:bg-[#e8ebe6]', selected ? 'bg-white/12 text-white' : 'bg-[#e8ebe6] text-[#454745]')}>
            {recommendationLabel(rubric.recommendation) || scoreLabel(rubric.score)}
          </Badge>
        </div>
        <ScoreRing score={rubric.score} size="size-16" />
      </div>
      {rubric.takeaway ? (
        <p className={cn('mt-3 line-clamp-3 text-xs font-semibold leading-5 sm:text-sm xl:mt-4 xl:leading-6', selected ? 'text-white/65' : 'text-[#454745]')}>
          {compactText(rubric.takeaway, 150)}
        </p>
      ) : null}
    </button>
  )
}

function RubricDetail({ rubric }: { rubric: RubricView }) {
  const criterionScores = Object.entries(rubric.criterionScores)
  const strengths = rubricStrengthItems(rubric)
  const concerns = rubricConcernItems(rubric)
  const actions = rubricActionItems(rubric)
  const hasCriterionNarrative = Boolean(rubric.takeaway || rubric.visualGrounding || strengths.length || concerns.length || actions.length || Object.keys(rubric.criterionReasoning).length)

  return (
    <div className="mt-3 min-w-0 overflow-hidden rounded-[20px] bg-[#fbfcf8] p-3.5 shadow-[rgba(14,15,12,0.12)_0_0_0_1px] sm:mt-4 sm:rounded-[26px] sm:p-4 xl:rounded-[30px]">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-black leading-tight sm:text-2xl xl:text-3xl xl:leading-[0.9]">{rubric.name}</h2>
          {rubric.takeaway ? (
            <p className="mt-2 break-words text-sm font-semibold leading-6 text-[#0e0f0c] sm:mt-3 sm:font-black sm:leading-7">{rubric.takeaway}</p>
          ) : null}
          {rubric.visualGrounding ? (
            <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">{rubric.visualGrounding}</p>
          ) : null}
        </div>
        <ScoreRing score={rubric.score} size="size-24" />
      </div>

      {hasCriterionNarrative ? (
        <div className="-mx-1 mt-4 flex snap-x gap-3 overflow-x-auto px-1 pb-1 lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0 lg:pb-0">
          <div className="min-w-[82%] snap-start rounded-[18px] bg-white p-3.5 shadow-[rgba(14,15,12,0.12)_0_0_0_1px] sm:min-w-[48%] lg:min-w-0 lg:rounded-[24px] lg:p-4">
            <TextList title="Strengths" items={strengths} empty="No strength returned." titleClassName="text-[#163300]" />
          </div>
          <div className="min-w-[82%] snap-start rounded-[18px] bg-white p-3.5 shadow-[rgba(14,15,12,0.12)_0_0_0_1px] sm:min-w-[48%] lg:min-w-0 lg:rounded-[24px] lg:p-4">
            <TextList title="Concerns" items={concerns} empty="No concern returned." titleClassName="text-[#5f4200]" />
          </div>
          <div className="min-w-[82%] snap-start rounded-[18px] bg-white p-3.5 shadow-[rgba(14,15,12,0.12)_0_0_0_1px] sm:min-w-[48%] lg:min-w-0 lg:rounded-[24px] lg:p-4">
            <TextList title="Actions" items={actions} empty="No action returned." action />
          </div>
        </div>
      ) : (
        <div className="mt-4 rounded-[20px] bg-[#f2fde8] p-4 text-sm font-semibold leading-6 text-[#454745]">
          This run requested scores only, so written feedback was not generated. Select Reasoning, Evidence, or Recommendations before the next run to receive it here.
        </div>
      )}

      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="rounded-[24px] bg-white p-4 shadow-[rgba(14,15,12,0.12)_0_0_0_1px]">
          <div className="text-xs font-black uppercase text-[#454745]">Sub-metrics</div>
          <div className="mt-3 grid gap-2 md:grid-cols-3">
            {criterionScores.length ? criterionScores.map(([name, score]) => (
              <div key={name} className="rounded-[18px] bg-[#fbfcf8] p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-black capitalize text-[#454745]">{humanizeKey(name)}</span>
                  <span className="text-sm font-black">{formatScore(score, 10)}</span>
                </div>
                {rubric.criterionReasoning[name] ? (
                  <p className="mt-2 text-xs font-semibold leading-5 text-[#454745]">{rubric.criterionReasoning[name]}</p>
                ) : null}
              </div>
            )) : (
              <div className="rounded-[18px] bg-[#fbfcf8] p-3 text-sm font-semibold text-[#454745]">No sub-metrics returned.</div>
            )}
          </div>
        </div>
        <div className="rounded-[24px] bg-white p-4 shadow-[rgba(14,15,12,0.12)_0_0_0_1px]">
          <div className="text-xs font-black uppercase text-[#454745]">Evidence</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {rubric.slideReferences.length ? rubric.slideReferences.map((slide, index) => (
              <span key={`${slide.slide_number}-${index}`} className="rounded-full bg-[#e8ebe6] px-3 py-1 text-xs font-black text-[#454745]">
                Slide {slide.slide_number ?? '?'}
              </span>
            )) : (
              <span className="rounded-full bg-[#e8ebe6] px-3 py-1 text-xs font-black text-[#454745]">No refs</span>
            )}
          </div>
          <p className="mt-3 break-words text-sm font-semibold leading-6 text-[#454745]">
            {rubric.visualGrounding || 'No visual grounding returned.'}
          </p>
        </div>
      </div>
    </div>
  )
}

function JudgeComparison({ reports }: { reports: EvaluationResultsReport[] }) {
  const rubrics = useMemo(() => {
    const map = new Map<string, RubricView>()
    reports.forEach((report) => {
      reportRubrics(report).forEach((rubric) => {
        if (!map.has(rubric.id)) map.set(rubric.id, rubric)
      })
    })
    return sortRubrics([...map.values()])
  }, [reports])

  if (!reports.length || !rubrics.length) return null

  return (
    <section className="rounded-[40px] bg-white p-4 shadow-[rgba(14,15,12,0.12)_0_0_0_1px]">
      <div className="flex flex-col gap-3 border-b border-[rgba(14,15,12,0.12)] pb-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-3xl font-black leading-[0.9]">Judge comparison</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {reports.map((report, index) => (
            <span key={report.evaluation_id} className="rounded-full bg-[#e8ebe6] px-3 py-1.5 text-xs font-black text-[#454745]">
              {reviewerName(report, index)}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="text-xs font-black uppercase text-[#454745]">Score matrix</div>
        <div className="text-xs font-semibold text-[#454745]">{rubrics.length} rubrics · {reports.length} judges</div>
      </div>
      <div className="mt-2 overflow-x-auto rounded-[30px] bg-[#fbfcf8] p-3 shadow-[rgba(14,15,12,0.12)_0_0_0_1px]">
        <table className="w-max min-w-full border-separate border-spacing-2 text-left">
          <thead>
            <tr className="text-xs font-black uppercase text-[#454745]">
              <th className="sticky left-0 z-10 min-w-[220px] rounded-[18px] bg-[#fbfcf8] px-3 py-2">Rubric</th>
              {reports.map((report, index) => (
                <th key={report.evaluation_id} className="min-w-[150px] rounded-[18px] bg-[#fbfcf8] px-3 py-2">
                  {reviewerName(report, index)}
                </th>
              ))}
              <th className="min-w-[110px] rounded-[18px] bg-[#fbfcf8] px-3 py-2">Avg</th>
              <th className="min-w-[110px] rounded-[18px] bg-[#fbfcf8] px-3 py-2">Spread</th>
            </tr>
          </thead>
          <tbody>
            {rubrics.map((rubric) => {
              const rowScores = reports.map((report) => reportRubrics(report).find((item) => item.id === rubric.id))
              const numericScores = rowScores.map((row) => row?.score).filter((score): score is number => typeof score === 'number')
              const average = numericScores.length ? numericScores.reduce((sum, score) => sum + score, 0) / numericScores.length : null
              const spread = numericScores.length ? Math.max(...numericScores) - Math.min(...numericScores) : null

              return (
                <tr key={rubric.id}>
                  <td className="sticky left-0 z-10 min-w-[220px] rounded-[18px] bg-white p-3 shadow-[rgba(14,15,12,0.10)_0_0_0_1px]">
                    <div className="text-base font-black leading-5">{rubric.name}</div>
                    {humanizeKey(rubric.id).toLowerCase() !== rubric.name.toLowerCase() ? (
                      <div className="mt-1 text-xs font-semibold text-[#454745]">{humanizeKey(rubric.id)}</div>
                    ) : null}
                  </td>
                  {rowScores.map((row, index) => (
                    <td key={`${rubric.id}-${reports[index].evaluation_id}`} className="min-w-[150px] rounded-[18px] bg-white p-3 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black uppercase text-[#454745]">{reviewerName(reports[index], index)}</span>
                        <ScorePill score={row?.score} />
                      </div>
                      <div className="mt-2 text-xs font-semibold capitalize text-[#454745]">
                        {recommendationLabel(row?.recommendation) || 'No recommendation'}
                      </div>
                    </td>
                  ))}
                  <td className="min-w-[110px] rounded-[18px] bg-white p-3 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
                    <div className="text-xs font-black uppercase text-[#454745]">Average</div>
                    <div className="mt-2 text-xl font-black">{formatScore(average)}</div>
                  </td>
                  <td className="min-w-[110px] rounded-[18px] bg-white p-3 shadow-[rgba(14,15,12,0.08)_0_0_0_1px]">
                    <div className="text-xs font-black uppercase text-[#454745]">Spread</div>
                    <div className="mt-2 text-xl font-black">{formatScore(spread)}</div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-6 flex flex-col gap-3 border-t border-[rgba(14,15,12,0.12)] pt-4 md:flex-row md:items-center md:justify-between">
        <h2 className="text-3xl font-black leading-[0.9]">Evaluation report</h2>
        <span className="rounded-full bg-[#e8ebe6] px-3 py-1.5 text-xs font-black text-[#454745]">
          {reports.length} judge reports
        </span>
      </div>
      <div className="mt-2 grid gap-3">
        {reports.map((report, index) => (
          <article key={report.evaluation_id} className="rounded-[30px] bg-[#fbfcf8] p-4 shadow-[rgba(14,15,12,0.12)_0_0_0_1px]">
            <div className="grid gap-4 xl:grid-cols-[260px_180px_minmax(0,1fr)]">
              <div>
                <div className="text-xl font-black leading-none">{reviewerName(report, index)}</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
                  {firstText(report.judge_title, report.panel_name, report.assignment_type === 'human' ? 'Human reviewer' : 'Reviewer')}
                  {report.judge_firm ? ` · ${report.judge_firm}` : ''}
                </p>
                {report.judge_expertise ? <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">{report.judge_expertise}</p> : null}
              </div>
              <div className="rounded-[22px] bg-white p-4 shadow-[rgba(14,15,12,0.12)_0_0_0_1px]">
                <div className="text-xs font-black uppercase text-[#454745]">Score</div>
                <div className="mt-1 text-3xl font-black">{formatScore(report.overall_score)}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className={cn('rounded-full px-3 py-1 text-xs font-black', report.pass_fail ? 'bg-[#e2f6d5] text-[#163300]' : 'bg-[#f6ecd2] text-[#5f4200]')}>
                    {report.pass_fail ? 'Recommended' : 'Not recommended'}
                  </span>
                  <span className="rounded-full bg-[#e8ebe6] px-3 py-1 text-xs font-black text-[#454745]">
                    Vote {formatVote(report.recommend_vote, report.pass_fail)}
                  </span>
                </div>
              </div>
              <div className="rounded-[22px] bg-[#fff7d6] p-4 shadow-[rgba(14,15,12,0.12)_0_0_0_1px]">
                <div className="text-xs font-black uppercase text-[#5a4700]">Comment</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-[#0e0f0c]">
                  {report.comments || report.feedback_cons || report.feedback_pros || 'No comment returned.'}
                </p>
              </div>
            </div>
            <div className="mt-3 grid gap-3 lg:grid-cols-4">
              <TextList title="Strengths" items={reportStrengthItems(report)} />
              <TextList title="Concerns" items={reportConcernItems(report)} />
              <TextList title="Actions" items={reportActionItems(report)} action />
              <TextList title="Rejection reasons" items={arrayText(report.rejection_reasons)} empty="No rejection reasons returned." />
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

export function EvaluationResultsView({
  reports,
  selectedReportId,
  onReportSelect,
  header,
}: {
  reports: EvaluationResultsReport[]
  selectedReportId?: string | null
  onReportSelect?: (reportId: string) => void
  header?: ReactNode
}) {
  const [internalReportId, setInternalReportId] = useState<string | null>(reports[0]?.evaluation_id || null)
  const activeReportId = selectedReportId || internalReportId || reports[0]?.evaluation_id || null
  const selectedIndex = Math.max(0, reports.findIndex((report) => report.evaluation_id === activeReportId))
  const selectedReport = reports[selectedIndex] || reports[0] || null
  const selectedRubrics = useMemo(() => selectedReport ? reportRubrics(selectedReport) : [], [selectedReport])
  const [selectedRubricId, setSelectedRubricId] = useState<string | null>(selectedRubrics[0]?.id || null)
  const [profileOpen, setProfileOpen] = useState(false)

  useEffect(() => {
    if (!reports.some((report) => report.evaluation_id === internalReportId)) {
      setInternalReportId(reports[0]?.evaluation_id || null)
    }
  }, [internalReportId, reports])

  useEffect(() => {
    if (!selectedRubrics.some((rubric) => rubric.id === selectedRubricId)) {
      setSelectedRubricId(selectedRubrics[0]?.id || null)
    }
  }, [selectedRubricId, selectedRubrics])

  const selectedRubric = selectedRubrics.find((rubric) => rubric.id === selectedRubricId) || selectedRubrics[0] || null
  const passCount = reports.filter((report) => report.pass_fail).length
  const average = reports.length ? reports.reduce((sum, report) => sum + report.overall_score, 0) / reports.length : null

  const selectReport = (reportId: string) => {
    setInternalReportId(reportId)
    onReportSelect?.(reportId)
  }

  if (!reports.length) {
    return (
      <section className="rounded-[22px] bg-white p-4 shadow-[rgba(14,15,12,0.12)_0_0_0_1px] sm:rounded-[32px] sm:p-6 xl:rounded-[40px]">
        <h2 className="text-2xl font-black">Evaluation report</h2>
        <p className="mt-2 text-sm font-semibold text-[#454745]">No evaluations have been generated yet.</p>
      </section>
    )
  }

  return (
    <div className="min-w-0 space-y-4 sm:space-y-5">
      <section className="min-w-0 overflow-hidden rounded-[20px] bg-white p-3 shadow-[rgba(14,15,12,0.12)_0_0_0_1px] sm:rounded-[28px] sm:p-4 xl:rounded-[40px]">
        {header}
        <div className={cn('flex flex-col gap-3 border-b border-[rgba(14,15,12,0.12)] pb-4 xl:flex-row xl:items-center xl:justify-between', header && 'mt-4')}>
          <div className="flex max-w-full gap-2 overflow-x-auto">
            {reports.map((report, index) => (
              <ResultPill
                key={report.evaluation_id}
                active={report.evaluation_id === selectedReport?.evaluation_id}
                onClick={() => selectReport(report.evaluation_id)}
              >
                {reviewerName(report, index)} {formatScore(report.overall_score)}
              </ResultPill>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {[
              ['Report', reportModeLabel(selectedReport)],
              ['Judges', reports.length],
              ['Avg', formatScore(average)],
              ['Pass', reports.length ? `${Math.round((passCount / reports.length) * 100)}%` : '-'],
              ['Rubrics', selectedRubrics.length],
            ].map(([label, value], index) => (
              <div key={label} className={cn('min-w-0 rounded-[14px] bg-[#fbfcf8] px-2.5 py-2 sm:rounded-[18px] sm:px-3', (index === 0 || index === 4) && 'hidden sm:block')}>
                <div className="text-[10px] font-black uppercase text-[#454745]">{label}</div>
                <div className="mt-0.5 text-base font-black">{value}</div>
              </div>
            ))}
          </div>
        </div>

        {selectedReport ? (
          <>
            <div className="mt-3 xl:hidden">
              <CompactJudgeSummary report={selectedReport} index={selectedIndex} onOpenProfile={() => setProfileOpen(true)} />
            </div>

            <div className="mt-3 grid min-w-0 gap-3 xl:mt-4 xl:grid-cols-[320px_minmax(0,1fr)] xl:gap-4">
              <div className="hidden space-y-3 self-start xl:block">
                <JudgeScoreCard report={selectedReport} index={selectedIndex} />
                <JudgeProfileCard report={selectedReport} index={selectedIndex} onOpenProfile={() => setProfileOpen(true)} />
              </div>

              <div className="min-w-0">
                <div className="flex max-w-full snap-x gap-3 overflow-x-auto pb-2">
                  {selectedRubrics.map((rubric) => (
                    <RubricCard
                      key={rubric.id}
                      rubric={rubric}
                      selected={rubric.id === selectedRubric?.id}
                      onClick={() => setSelectedRubricId(rubric.id)}
                    />
                  ))}
                </div>
                {selectedRubric ? <RubricDetail rubric={selectedRubric} /> : null}
              </div>
            </div>

            <div className="mt-3 rounded-[18px] bg-[#fbfcf8] p-3.5 shadow-[rgba(14,15,12,0.12)_0_0_0_1px] sm:mt-4 sm:rounded-[24px] sm:p-4 xl:rounded-[30px]">
              <div className="text-xs font-black uppercase text-[#454745]">Judge comment</div>
              <p className="mt-2 max-w-[1180px] break-words text-sm font-semibold leading-6 text-[#0e0f0c] sm:text-base sm:font-black sm:leading-7">
                {reportHasNarrative(selectedReport)
                  ? selectedReport.comments || selectedReport.feedback_cons || selectedReport.feedback_pros || 'No comment returned.'
                  : 'No written feedback was requested for this run.'}
              </p>
            </div>

            {reportHasNarrative(selectedReport) ? (
              <div className="-mx-1 mt-3 flex snap-x gap-3 overflow-x-auto px-1 pb-1 lg:mx-0 lg:mt-4 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0 lg:pb-0">
                <div className="min-w-[82%] snap-start rounded-[18px] bg-white p-3.5 shadow-[rgba(14,15,12,0.10)_0_0_0_1px] sm:min-w-[48%] lg:min-w-0 lg:rounded-[24px] lg:p-4">
                  <TextList title="Strengths" items={reportStrengthItems(selectedReport).slice(0, 2)} titleClassName="text-[#163300]" />
                </div>
                <div className="min-w-[82%] snap-start rounded-[18px] bg-white p-3.5 shadow-[rgba(14,15,12,0.10)_0_0_0_1px] sm:min-w-[48%] lg:min-w-0 lg:rounded-[24px] lg:p-4">
                  <TextList title="Concerns" items={reportConcernItems(selectedReport).slice(0, 2)} titleClassName="text-[#5f4200]" />
                </div>
                <div className="min-w-[82%] snap-start rounded-[18px] bg-white p-3.5 shadow-[rgba(14,15,12,0.10)_0_0_0_1px] sm:min-w-[48%] lg:min-w-0 lg:rounded-[24px] lg:p-4">
                  <TextList title="Actions" items={reportActionItems(selectedReport).slice(0, 2)} action />
                </div>
              </div>
            ) : null}
          </>
        ) : null}
      </section>

      <div className="hidden xl:block">
        <JudgeComparison reports={reports} />
      </div>
      {selectedReport && profileOpen ? (
        <JudgeProfileModal report={selectedReport} index={selectedIndex} onClose={() => setProfileOpen(false)} />
      ) : null}
    </div>
  )
}

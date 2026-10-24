'use client'

import { useEffect, useMemo, useState } from 'react'
import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { EvaluationResultsReport, RubricView } from '@/lib/evaluation/reports/contracts'
import {
  firstText,
  formatScore,
  scorePercent,
  reportRubrics,
  rubricStrengthItems,
  rubricConcernItems,
  rubricActionItems,
  evidenceReferenceLabel,
  type PitchImprovement,
} from '@/lib/evaluation/reports/results-view'
import {
  areaRanges,
  criterionLabel,
  distinctItems,
  distinctReferenceLabels,
  findingTakeaway,
  founderVerdict,
  improvementAgreement,
  judgeAverage,
  judgeLean,
  judgeNote,
  judgeOverall,
  STRONG_CATEGORY_SCORE,
  type ReadinessLevel,
} from '@/lib/evaluation/reports/founder-summary'
import { ScoreRing } from './score-ring'

type JudgeIdentity = { name: string; role: string | null }

const READINESS: Record<ReadinessLevel, { label: string; tone: string }> = {
  ready: { label: 'Ready to pitch', tone: 'bg-success-surface text-success' },
  close: { label: 'Getting close', tone: 'bg-success-surface text-success' },
  not_ready: { label: 'A few fixes before investors', tone: 'bg-warning text-warning-foreground' },
}

function scoreTone(score?: number | null) {
  if (typeof score !== 'number' || !Number.isFinite(score)) return 'bg-muted text-muted-foreground'
  if (score >= STRONG_CATEGORY_SCORE) return 'bg-success-surface text-success'
  if (score < 5) return 'bg-warning text-warning-foreground'
  return 'bg-muted text-foreground'
}

function LeanBadge({ backs }: { backs: boolean }) {
  return <span className={cn('inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-bold', backs ? 'bg-success-surface text-success' : 'bg-muted text-muted-foreground')}>{backs ? 'Would back it' : 'Not convinced yet'}</span>
}

export function ReportOverview({ reports, identities, onJudgeOpen }: {
  reports: EvaluationResultsReport[]
  identities: JudgeIdentity[]
  onJudgeOpen: (id: string) => void
}) {
  const verdict = useMemo(() => founderVerdict(reports), [reports])
  const readiness = READINESS[verdict.level]
  const summary = verdict.judges === 0
    ? 'No area could be scored yet.'
    : verdict.backers === 0
      ? `None of the ${verdict.judges} judges would back it yet.`
      : `${verdict.backers} of ${verdict.judges} judges would back it today.`

  return (
    <section aria-labelledby="report-overview" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className={cn('inline-flex rounded-full px-3 py-1 text-xs font-bold', readiness.tone)}>{readiness.label}</span>
        <h2 id="report-overview" className="text-xl font-bold">{summary}</h2>
      </div>
      <ul className="mt-5 grid min-w-0 gap-3 @3xl:grid-cols-3" aria-label="Judges">
        {reports.map((report, index) => {
          const identity = identities[index]
          const overall = judgeOverall(report)
          return (
            <li key={report.evaluation_id} className="min-w-0">
              <Button type="button" variant="ghost" onClick={() => onJudgeOpen(report.evaluation_id)} aria-label={`Open ${identity.name}'s full evaluation`} className="h-auto w-full items-center justify-start gap-4 whitespace-normal rounded-[var(--radius-control)] border border-border px-4 py-3 text-left font-normal">
                <ScoreRing score={judgeAverage(report)} scale={10} size="size-16" />
                <span className="min-w-0 space-y-1">
                  <span className="flex flex-wrap items-center gap-2"><span className="text-base font-bold">{identity.name}</span><LeanBadge backs={judgeLean(report).backs} /></span>
                  {overall.best ? <span className="block text-xs font-medium leading-5 text-muted-foreground">Strongest: <span className="font-semibold text-foreground">{overall.best.name}</span>{overall.worst ? <> · Needs work: <span className="font-semibold text-foreground">{overall.worst.name}</span></> : null}</span> : null}
                </span>
              </Button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

export function AreaComparison({ reports, identities, onAreaSelect }: {
  reports: EvaluationResultsReport[]
  identities: JudgeIdentity[]
  onAreaSelect: (rubricId: string) => void
}) {
  const areas = useMemo(() => areaRanges(reports), [reports])
  if (reports.length < 2 || !areas.length) return null
  return (
    <details className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card">
      <summary className="min-h-11 cursor-pointer rounded-[var(--radius-panel)] px-5 py-3 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Compare judges by area</summary>
      <div className="border-t border-border p-5">
        <p className="text-xs font-semibold text-muted-foreground">Each dot is one judge, out of 10. The dashed line marks {STRONG_CATEGORY_SCORE}, the level judges treat as strong.</p>
        <ul className="mt-3 space-y-1">
          {areas.map((area) => {
            const scores = reports.map((report, index) => ({ index, score: reportRubrics(report).find((rubric) => rubric.id === area.id)?.score }))
            return (
              <li key={area.id}>
                <Button type="button" variant="ghost" onClick={() => onAreaSelect(area.id)} aria-label={`${area.name}: ${scores.map(({ index, score }) => `${identities[index].name} ${formatScore(score)}`).join(', ')}`} className="grid h-auto w-full grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-x-3 gap-y-1 whitespace-normal px-2 py-2.5 text-left font-normal @xl:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_4rem]">
                  <span className="col-span-2 truncate text-sm font-bold @xl:col-span-1">{area.name}</span>
                  <span aria-hidden="true" className="relative h-6">
                    <span className="absolute inset-x-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-border" />
                    <span className="absolute top-1/2 h-px w-px" style={{ left: `${STRONG_CATEGORY_SCORE * 10}%` }}><span className="absolute -top-3 h-6 border-l border-dashed border-muted-foreground/60" /></span>
                    <span className={cn('absolute top-1/2 h-1.5 -translate-y-1/2 rounded-full', area.low >= STRONG_CATEGORY_SCORE ? 'bg-success' : 'bg-foreground/40')} style={{ left: `${scorePercent(area.low, 10)}%`, width: `${Math.max(scorePercent(area.high, 10) - scorePercent(area.low, 10), 0.8)}%` }} />
                    {scores.map(({ index, score }) => typeof score === 'number' ? (
                      <span key={index} title={`${identities[index].name}: ${formatScore(score)}`} className={cn('absolute top-1/2 grid size-5 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-card text-[0.625rem] font-bold', scoreTone(score))} style={{ left: `${scorePercent(score, 10)}%` }}>{identities[index].name.charAt(0)}</span>
                    ) : null)}
                  </span>
                  <span className="text-right text-xs font-semibold tabular-nums text-muted-foreground">{area.low === area.high ? formatScore(area.low) : `${formatScore(area.low)}–${formatScore(area.high)}`}</span>
                </Button>
              </li>
            )
          })}
        </ul>
      </div>
    </details>
  )
}

function useChecklist(storageKey: string) {
  const [done, setDone] = useState<string[]>([])
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey)
      setDone(saved ? JSON.parse(saved).filter((value: unknown) => typeof value === 'string') : [])
    } catch {
      setDone([])
    }
  }, [storageKey])
  const toggle = (id: string) => setDone((current) => {
    const next = current.includes(id) ? current.filter((value) => value !== id) : [...current, id]
    try { window.localStorage.setItem(storageKey, JSON.stringify(next)) } catch { /* Ticks still apply for this visit. */ }
    return next
  })
  return { done, toggle }
}

const FEATURED_FIXES = 3

function FixCheckbox({ id, checked, onToggle }: { id: string; checked: boolean; onToggle: () => void }) {
  return <Button type="button" variant="ghost" role="checkbox" aria-checked={checked} aria-labelledby={id} onClick={onToggle} className={cn('mt-0.5 size-5 shrink-0 rounded-[0.3rem] border-[1.5px] p-0', checked ? 'border-primary bg-primary text-primary-foreground hover:bg-primary' : 'border-muted-foreground bg-card')}>{checked ? <Check className="size-3.5" aria-hidden="true" /> : null}</Button>
}

function FixRow({ improvement, number, checked, onToggle, agreement, references }: {
  improvement: PitchImprovement
  number: number
  checked: boolean
  onToggle: () => void
  agreement: { flagged: number; judges: number }
  references: string[]
}) {
  const titleId = `action-plan-${improvement.id}`
  return (
    <li className={cn('flex items-start gap-3 py-3 first:pt-0 last:pb-0', checked && 'opacity-60')}>
      <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary text-xs font-black text-primary-foreground">{number}</span>
      <details className="group min-w-0 flex-1">
        <summary className="flex cursor-pointer list-none items-start justify-between gap-3 rounded-[var(--radius-control)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span id={titleId} className={cn('block break-words text-base font-bold leading-6', checked && 'line-through')}>{improvement.action}</span>
            <span className="block text-xs font-semibold text-muted-foreground">{improvement.categoryName}</span>
          </span>
          <span className="shrink-0 pt-0.5 text-xs font-semibold text-muted-foreground group-open:hidden">How to fix</span>
          <span className="hidden shrink-0 pt-0.5 text-xs font-semibold text-muted-foreground group-open:inline">Hide</span>
        </summary>
        <div className="mt-2 space-y-2 text-sm font-medium leading-5">
          {improvement.nextStep ? <p className="rounded-[var(--radius-control)] bg-success-surface px-3 py-2"><span className="font-bold">Try next: </span>{improvement.nextStep}</p> : null}
          {improvement.reason ? <p className="text-muted-foreground"><span className="font-bold text-foreground">Why: </span>{improvement.reason}</p> : null}
          <p className="text-xs font-semibold text-muted-foreground">{improvement.priority} priority{improvement.focus ? ` · ${improvement.focus}` : ''}{agreement.judges > 1 ? ` · raised by ${agreement.flagged} of ${agreement.judges} judges` : ''}{references.length ? ` · ${references.join(', ')}` : ''}</p>
        </div>
      </details>
      <FixCheckbox id={titleId} checked={checked} onToggle={onToggle} />
    </li>
  )
}

export function ActionPlan({ improvements, reports, showEvidence }: {
  improvements: PitchImprovement[]
  reports: EvaluationResultsReport[]
  showEvidence: boolean
}) {
  const storageKey = `trieval-action-plan-v1:${reports.map((report) => report.evaluation_id).sort().join(',')}`
  const { done, toggle } = useChecklist(storageKey)
  const featured = improvements.slice(0, FEATURED_FIXES)
  const more = improvements.slice(FEATURED_FIXES)
  const row = (improvement: PitchImprovement, index: number) => (
    <FixRow key={improvement.id} improvement={improvement} number={index + 1} checked={done.includes(improvement.id)} onToggle={() => toggle(improvement.id)}
      agreement={improvementAgreement(improvement, reports)}
      references={showEvidence ? improvement.slideReferences.map(evidenceReferenceLabel).filter((value): value is string => Boolean(value)) : []} />
  )

  return (
    <section aria-labelledby="action-plan" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="action-plan" className="text-xl font-bold">What to fix first</h2>
        <p className="text-xs font-semibold text-muted-foreground">Before your next version · tick each one off</p>
      </div>
      <ol className="mt-4 divide-y divide-border">{featured.map(row)}</ol>
      {more.length ? (
        <details className="mt-3 border-t border-border pt-3">
          <summary className="cursor-pointer text-sm font-semibold text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{more.length} more {more.length === 1 ? 'fix' : 'fixes'}</summary>
          <ol className="mt-3 divide-y divide-border">{more.map((improvement, index) => row(improvement, FEATURED_FIXES + index))}</ol>
        </details>
      ) : null}
    </section>
  )
}

export function JudgeDetails({ reports, identities, selectedReport, selectedRubric, showReasoning, showEvidence, showRisks, onReportSelect, onRubricSelect, onOpenProfile }: {
  reports: EvaluationResultsReport[]
  identities: JudgeIdentity[]
  selectedReport: EvaluationResultsReport
  selectedRubric: RubricView | null
  showReasoning: boolean
  showEvidence: boolean
  showRisks: boolean
  onReportSelect: (id: string) => void
  onRubricSelect: (id: string) => void
  onOpenProfile: () => void
}) {
  const selectedIndex = Math.max(0, reports.findIndex((report) => report.evaluation_id === selectedReport.evaluation_id))
  const identity = identities[selectedIndex]
  const rubrics = reportRubrics(selectedReport)
  const lean = judgeLean(selectedReport)
  const note = showReasoning ? judgeNote(selectedReport) : null
  const rubric = selectedRubric
  // Recommendations already lead the action plan, so they are only used here to drop repeats.
  const actions = rubric ? rubricActionItems(rubric) : []
  const takeaway = rubric && showReasoning ? findingTakeaway(rubric, actions) : null
  const concerns = rubric && showRisks ? distinctItems(rubricConcernItems(rubric), [takeaway, ...actions]) : []
  const strengths = rubric && showEvidence ? distinctItems(rubricStrengthItems(rubric), [takeaway]) : []
  const headline = takeaway || (rubric && typeof rubric.score === 'number' && rubric.score >= STRONG_CATEGORY_SCORE ? strengths[0] : concerns[0]) || null
  const listedStrengths = strengths.filter((item) => item !== headline)
  const listedConcerns = concerns.filter((item) => item !== headline)
  const references = rubric && showEvidence ? distinctReferenceLabels(rubric.slideReferences) : []
  const criteria = rubric ? Object.entries(rubric.criterionScores) : []

  return (
    <div className="min-w-0 space-y-4 border-t border-border p-5">
      <div className="flex min-w-0 items-center gap-1 overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-card p-1.5" role="group" aria-label="Judge reports">
        {reports.map((report, index) => <Button key={report.evaluation_id} type="button" aria-pressed={report.evaluation_id === selectedReport.evaluation_id} variant={report.evaluation_id === selectedReport.evaluation_id ? 'outline' : 'ghost'} className="shrink-0" onClick={() => onReportSelect(report.evaluation_id)}>{identities[index].name} <span className="tabular-nums text-muted-foreground">{formatScore(judgeAverage(report))}</span></Button>)}
      </div>
      <div className="grid min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card @5xl:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className="min-w-0 border-b border-border p-6 @5xl:border-b-0 @5xl:border-r">
          <div className="flex min-w-0 items-center gap-4">
            <ScoreRing score={judgeAverage(selectedReport)} scale={10} size="size-24" />
            <div className="min-w-0"><p className="break-words text-[1.5rem] font-black leading-7 tracking-[-0.03em]">{identity.name}</p><div className="mt-1.5"><LeanBadge backs={lean.backs} /></div></div>
          </div>
          <p className="mt-5 break-words text-sm font-bold">{identity.role}</p>
          <p className="mt-1 break-words text-sm font-medium leading-5 text-muted-foreground">{firstText(selectedReport.judge_personality, selectedReport.judge_expertise, 'Independent evaluation')}</p>
          {note ? <p className="mt-4 text-sm font-medium leading-6">{note}</p> : null}
          <Button type="button" variant="outline" size="sm" className="mt-5" onClick={onOpenProfile}>Judge profile</Button>
        </aside>

        <div className="min-w-0 p-6">
          <div className="grid gap-2 sm:grid-cols-2 @5xl:grid-cols-5" role="group" aria-label="Report rubrics">
            {rubrics.map((item) => <Button key={item.id} type="button" aria-pressed={item.id === rubric?.id} onClick={() => onRubricSelect(item.id)} variant="ghost" className={cn('h-auto min-h-16 justify-start whitespace-normal rounded-[var(--radius-control)] border px-2.5 py-2 text-left', item.id === rubric?.id ? 'border-foreground bg-muted/40' : 'border-transparent hover:bg-muted/40')}><ScoreRing score={item.score} scale={10} size="size-[42px]" /><span className="text-xs font-bold leading-4">{item.name}</span></Button>)}
          </div>
          {rubric ? <div className="mt-4 border-t border-border pt-5">
            {headline ? <p className="max-w-4xl text-lg font-bold leading-7">{headline}</p> : null}
            {listedStrengths.length || listedConcerns.length ? (
              <div className="mt-4 grid gap-4 md:grid-cols-2">
                {listedStrengths.length ? <div><p className="text-xs font-bold text-success">What works</p><ul className="mt-2 space-y-1.5 text-sm font-medium leading-5">{listedStrengths.slice(0, 3).map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
                {listedConcerns.length ? <div><p className="text-xs font-bold text-warning-foreground">What to strengthen</p><ul className="mt-2 space-y-1.5 text-sm font-medium leading-5">{listedConcerns.slice(0, 3).map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
              </div>
            ) : null}
            {criteria.length ? (
              <div className="mt-5 border-t border-border pt-4">
                <p className="text-xs font-bold text-muted-foreground">Breakdown</p>
                <div className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2">
                  {criteria.map(([name, score]) => (
                    <div key={name} className="grid grid-cols-[minmax(0,1fr)_6rem_2rem] items-center gap-2">
                      <span className="truncate text-xs font-semibold" title={rubric.criterionReasoning[name] || undefined}>{criterionLabel(name)}</span>
                      <span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-border"><span className="block h-full rounded-full bg-foreground" style={{ width: `${scorePercent(score, 10)}%` }} /></span>
                      <strong className="text-right text-xs tabular-nums">{formatScore(score)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
            {references.length ? <p className="mt-4 text-xs font-semibold text-muted-foreground">Based on {references.join(', ')}</p> : null}
          </div> : null}
        </div>
      </div>
    </div>
  )
}

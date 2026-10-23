'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowRight, Check } from 'lucide-react'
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

const STEPS = [
  { id: 'report-overview', label: 'What the judges think' },
  { id: 'action-plan', label: 'What to fix first' },
  { id: 'judge-details', label: 'Full evaluation by area' },
] as const

function scoreTone(score?: number | null) {
  if (typeof score !== 'number' || !Number.isFinite(score)) return 'bg-muted text-muted-foreground'
  if (score >= STRONG_CATEGORY_SCORE) return 'bg-success-surface text-success'
  if (score < 5) return 'bg-warning text-warning-foreground'
  return 'bg-muted text-foreground'
}

function LeanBadge({ backs }: { backs: boolean }) {
  return <span className={cn('inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-bold', backs ? 'bg-success-surface text-success' : 'bg-muted text-muted-foreground')}>{backs ? 'Would back it' : 'Not convinced yet'}</span>
}

function StepHeading({ step, id, title, description, aside }: { step: number; id: string; title: string; description?: string; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-bold text-muted-foreground">Step {step} of {STEPS.length}</p>
        <h2 id={id} className="mt-0.5 text-2xl font-bold">{title}</h2>
        {description ? <p className="mt-1 max-w-3xl text-sm font-medium text-muted-foreground">{description}</p> : null}
      </div>
      {aside}
    </div>
  )
}

export function ReportSteps() {
  return (
    <nav aria-label="Report steps" className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
      <span className="font-semibold text-muted-foreground">Read in this order:</span>
      {STEPS.map((step, index) => (
        <Button key={step.id} asChild variant="outline" size="sm" className="rounded-full">
          <a href={`#${step.id}`}><span className="grid size-5 place-items-center rounded-full bg-foreground text-[0.6875rem] font-bold text-background">{index + 1}</span>{step.label}</a>
        </Button>
      ))}
    </nav>
  )
}

export function ReportOverview({ reports, identities, topImprovement, onJudgeOpen }: {
  reports: EvaluationResultsReport[]
  identities: JudgeIdentity[]
  topImprovement: PitchImprovement | null
  onJudgeOpen: (id: string) => void
}) {
  const verdict = useMemo(() => founderVerdict(reports), [reports])
  const readiness = READINESS[verdict.level]
  const summary = verdict.judges === 0
    ? 'No area could be scored from this submission yet.'
    : verdict.backers === 0
      ? `None of the ${verdict.judges} judges would back it yet, but each one says what would change their mind.`
      : `${verdict.backers} of ${verdict.judges} judges would back this pitch today.`

  return (
    <section aria-labelledby="report-overview" className="min-w-0 scroll-mt-6 space-y-4">
      <StepHeading step={1} id="report-overview" title="What the judges think" />
      <div className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-panel)] border border-border bg-card p-6 @4xl:flex-row @4xl:items-center @4xl:justify-between">
        <div className="min-w-0">
          <span className={cn('inline-flex rounded-full px-3 py-1 text-xs font-bold', readiness.tone)}>{readiness.label}</span>
          <p className="mt-2 max-w-2xl text-balance text-xl font-bold leading-7">{summary}</p>
        </div>
        {topImprovement ? (
          <a href="#action-plan" className="flex shrink-0 items-start gap-2 rounded-[var(--radius-control)] bg-primary/15 px-4 py-3 text-sm font-medium leading-5 hover:bg-primary/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring @4xl:max-w-sm">
            <ArrowDown className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span><span className="font-bold">Start here: </span>{topImprovement.action}</span>
          </a>
        ) : null}
      </div>

      <ul className="grid min-w-0 gap-4 @4xl:grid-cols-3" aria-label="Each judge's overall evaluation">
        {reports.map((report, index) => {
          const identity = identities[index]
          const lean = judgeLean(report)
          const overall = judgeOverall(report)
          return (
            <li key={report.evaluation_id} className="flex min-w-0 flex-col gap-4 rounded-[var(--radius-panel)] border border-border bg-card p-5">
              <div className="flex items-center gap-4">
                <ScoreRing score={judgeAverage(report)} scale={10} size="size-24" />
                <div className="min-w-0">
                  <p className="text-xl font-black tracking-[-0.02em]">{identity.name}</p>
                  {identity.role ? <p className="text-xs font-semibold text-muted-foreground">{identity.role}</p> : null}
                  <div className="mt-2"><LeanBadge backs={lean.backs} /></div>
                </div>
              </div>
              {overall.best ? (
                <p className="text-sm font-medium leading-6">
                  Rates <strong>{overall.best.name}</strong> highest ({formatScore(overall.best.score)}){overall.worst ? <> and <strong>{overall.worst.name}</strong> lowest ({formatScore(overall.worst.score)})</> : null}.
                </p>
              ) : null}
              {overall.liked ? <div className="rounded-[var(--radius-control)] bg-success-surface px-3 py-2.5 text-sm font-medium leading-5"><p className="text-xs font-bold text-success">What {identity.name} liked</p><p className="mt-1">{overall.liked}</p></div> : null}
              {overall.wants ? <div className="rounded-[var(--radius-control)] bg-muted/70 px-3 py-2.5 text-sm font-medium leading-5"><p className="text-xs font-bold text-muted-foreground">What {identity.name} wants to see</p><p className="mt-1">{overall.wants}</p></div> : null}
              <Button type="button" variant="outline" size="sm" className="mt-auto self-start" onClick={() => onJudgeOpen(report.evaluation_id)}>Read {identity.name}&apos;s full evaluation<ArrowRight className="size-4" /></Button>
            </li>
          )
        })}
      </ul>
      <p className="text-xs font-medium text-muted-foreground">Each ring is the average of that judge&apos;s five areas, out of 10. A judge backs a pitch when most areas score {STRONG_CATEGORY_SCORE} or higher.</p>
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

export function ActionPlan({ improvements, reports, showEvidence }: {
  improvements: PitchImprovement[]
  reports: EvaluationResultsReport[]
  showEvidence: boolean
}) {
  const storageKey = `trieval-action-plan-v1:${reports.map((report) => report.evaluation_id).sort().join(',')}`
  const { done, toggle } = useChecklist(storageKey)
  const completed = improvements.filter((item) => done.includes(item.id)).length
  const featured = improvements.slice(0, FEATURED_FIXES)
  const more = improvements.slice(FEATURED_FIXES)

  return (
    <section aria-labelledby="action-plan" className="min-w-0 scroll-mt-6 space-y-4">
      <StepHeading step={2} id="action-plan" title="What to fix first"
        description="Action plan: what to change before your next version, most important first. Missing evidence means it was not shown in this submission."
        aside={<p className="text-xs font-semibold text-muted-foreground" aria-live="polite">{completed} of {improvements.length} done</p>} />
      <ol className={cn('grid gap-3', featured.length === 3 ? '@4xl:grid-cols-3' : featured.length === 2 ? '@4xl:grid-cols-2' : undefined)}>
        {featured.map((improvement, index) => {
          const agreement = improvementAgreement(improvement, reports)
          const checked = done.includes(improvement.id)
          const titleId = `action-plan-${improvement.id}`
          const references = showEvidence ? improvement.slideReferences.map(evidenceReferenceLabel).filter((value): value is string => Boolean(value)) : []
          return (
            <li key={improvement.id} className={cn('flex min-w-0 flex-col gap-3 rounded-[var(--radius-panel)] border border-border bg-card p-5', checked && 'opacity-60')}>
              <div className="flex items-center justify-between gap-2">
                <span className="grid size-8 place-items-center rounded-full bg-primary text-sm font-black text-primary-foreground">{index + 1}</span>
                <span className={cn('text-xs font-bold', improvement.priority === 'High' ? 'text-foreground' : 'text-muted-foreground')}>{improvement.priority} priority</span>
              </div>
              <div className="flex items-start gap-2.5">
                <FixCheckbox id={titleId} checked={checked} onToggle={() => toggle(improvement.id)} />
                <p id={titleId} className={cn('break-words text-base font-bold leading-6', checked && 'line-through')}>{improvement.action}</p>
              </div>
              <p className="text-xs font-semibold text-muted-foreground">{improvement.focus ? `${improvement.focus} · ` : ''}{improvement.categoryName}{agreement.judges > 1 ? ` · ${agreement.flagged} of ${agreement.judges} judges` : ''}</p>
              {improvement.reason ? <p className="text-sm font-medium leading-5 text-muted-foreground"><span className="font-bold text-foreground">Why: </span>{improvement.reason}</p> : null}
              {improvement.nextStep ? <p className="mt-auto rounded-[var(--radius-control)] bg-success-surface px-3 py-2 text-sm font-medium leading-5"><span className="font-bold">Try next: </span>{improvement.nextStep}</p> : null}
              {references.length ? <p className="text-xs font-semibold text-muted-foreground">Look at {references.join(', ')}</p> : null}
            </li>
          )
        })}
      </ol>
      {more.length ? (
        <details className="rounded-[var(--radius-panel)] border border-border bg-card">
          <summary className="min-h-11 cursor-pointer rounded-[var(--radius-panel)] px-5 py-3 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{more.length} more {more.length === 1 ? 'improvement' : 'improvements'}</summary>
          <ol className="divide-y divide-border border-t border-border">
            {more.map((improvement, index) => {
              const checked = done.includes(improvement.id)
              const titleId = `action-plan-${improvement.id}`
              return (
                <li key={improvement.id} className={cn('flex items-start gap-3 px-5 py-3', checked && 'opacity-60')}>
                  <FixCheckbox id={titleId} checked={checked} onToggle={() => toggle(improvement.id)} />
                  <div className="min-w-0 text-sm">
                    <p id={titleId} className={cn('font-bold', checked && 'line-through')}>{FEATURED_FIXES + index + 1}. {improvement.action}</p>
                    <p className="mt-0.5 text-xs font-semibold text-muted-foreground">{improvement.priority} priority · {improvement.focus ? `${improvement.focus} · ` : ''}{improvement.categoryName}</p>
                    {improvement.reason ? <p className="mt-1 font-medium text-muted-foreground"><span className="font-bold text-foreground">Why: </span>{improvement.reason}</p> : null}
                    {improvement.nextStep ? <p className="mt-1 font-medium text-muted-foreground"><span className="font-bold text-foreground">Try next: </span>{improvement.nextStep}</p> : null}
                  </div>
                </li>
              )
            })}
          </ol>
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
    <section aria-labelledby="judge-details" className="min-w-0 scroll-mt-6 space-y-4">
      <StepHeading step={3} id="judge-details" title="Full evaluation by area" description="Pick a judge, then an area, to see why it scored the way it did." />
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
    </section>
  )
}

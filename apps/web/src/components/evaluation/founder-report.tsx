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
  judgeLean,
  judgeNote,
  STRONG_CATEGORY_SCORE,
  type AreaRange,
  type ReadinessLevel,
} from '@/lib/evaluation/reports/founder-summary'

type JudgeIdentity = { name: string; role: string | null }

const READINESS: Record<ReadinessLevel, { label: string; tone: string }> = {
  ready: { label: 'Ready to pitch', tone: 'bg-success-surface text-success' },
  close: { label: 'Close to ready', tone: 'bg-warning text-warning-foreground' },
  not_ready: { label: 'Not investor-ready yet', tone: 'bg-danger-surface text-destructive' },
}

function scoreCellTone(score?: number | null) {
  if (typeof score !== 'number' || !Number.isFinite(score)) return 'bg-muted text-muted-foreground'
  if (score >= STRONG_CATEGORY_SCORE) return 'bg-success-surface text-success'
  if (score < 5) return 'bg-danger-surface text-destructive'
  return 'bg-warning text-warning-foreground'
}

function rangeText(area: AreaRange) {
  return area.low === area.high ? formatScore(area.low) : `${formatScore(area.low)}–${formatScore(area.high)}`
}

function LeanBadge({ backs }: { backs: boolean }) {
  return <span className={cn('inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-bold', backs ? 'bg-success-surface text-success' : 'bg-danger-surface text-destructive')}>{backs ? 'Would back it' : 'Not yet'}</span>
}

export function ReportVerdict({ reports, identities, selectedReportId, topImprovement, onJudgeSelect }: {
  reports: EvaluationResultsReport[]
  identities: JudgeIdentity[]
  selectedReportId: string
  topImprovement: PitchImprovement | null
  onJudgeSelect: (id: string) => void
}) {
  const verdict = useMemo(() => founderVerdict(reports), [reports])
  const readiness = READINESS[verdict.level]
  const summary = verdict.judges === 0
    ? 'No category could be scored from this submission.'
    : verdict.backers === 0
      ? `None of the ${verdict.judges} judges would back this pitch yet.`
      : `${verdict.backers} of ${verdict.judges} judges would back this pitch today.`

  return (
    <section aria-labelledby="report-verdict-heading" className="grid min-w-0 gap-4 @4xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <div className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-6">
        <span className={cn('inline-flex rounded-full px-3 py-1 text-xs font-bold', readiness.tone)}>{readiness.label}</span>
        <h2 id="report-verdict-heading" className="mt-3 text-balance text-2xl font-black leading-8 tracking-[-0.02em]">{summary}</h2>
        {topImprovement ? <p className="mt-3 max-w-3xl text-sm font-medium leading-6 text-muted-foreground"><span className="font-bold text-foreground">Biggest gap: </span>{topImprovement.reason || topImprovement.action}</p> : null}
        {verdict.strongest && verdict.weakest ? (
          <dl className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="rounded-[var(--radius-control)] bg-success-surface px-3 py-2.5"><dt className="text-xs font-semibold text-success">Strongest area</dt><dd className="mt-0.5 text-sm font-bold">{verdict.strongest.name} <span className="font-semibold tabular-nums text-muted-foreground">{rangeText(verdict.strongest)}</span></dd></div>
            <div className="rounded-[var(--radius-control)] bg-danger-surface px-3 py-2.5"><dt className="text-xs font-semibold text-destructive">Weakest area</dt><dd className="mt-0.5 text-sm font-bold">{verdict.weakest.name} <span className="font-semibold tabular-nums text-muted-foreground">{rangeText(verdict.weakest)}</span></dd></div>
          </dl>
        ) : null}
      </div>

      <div className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-5">
        <p className="text-xs font-semibold text-muted-foreground">How each judge leans</p>
        <ul className="mt-3 divide-y divide-border">
          {reports.map((report, index) => {
            const lean = judgeLean(report)
            const identity = identities[index]
            const selected = report.evaluation_id === selectedReportId
            return (
              <li key={report.evaluation_id} className="py-2.5 first:pt-0 last:pb-0">
                <Button type="button" variant="ghost" aria-pressed={selected} onClick={() => onJudgeSelect(report.evaluation_id)} className={cn('h-auto w-full min-w-0 items-start justify-between gap-3 whitespace-normal rounded-[var(--radius-control)] px-2 py-1.5 text-left font-normal', selected && 'bg-muted/60')}>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold">{identity.name}</span>
                    <span className="block break-words text-xs font-medium text-muted-foreground">{identity.role ? `${identity.role} · ` : ''}{lean.strongCount} of {lean.scoredCount} areas strong</span>
                  </span>
                  <LeanBadge backs={lean.backs} />
                </Button>
              </li>
            )
          })}
        </ul>
        <p className="mt-3 text-xs font-medium leading-5 text-muted-foreground">A judge backs a pitch when most areas score {STRONG_CATEGORY_SCORE} or higher. There is no combined panel score.</p>
      </div>
    </section>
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

export function ActionChecklist({ improvements, reports, showEvidence }: {
  improvements: PitchImprovement[]
  reports: EvaluationResultsReport[]
  showEvidence: boolean
}) {
  const storageKey = `trieval-action-plan-v1:${reports.map((report) => report.evaluation_id).sort().join(',')}`
  const { done, toggle } = useChecklist(storageKey)
  const completed = improvements.filter((item) => done.includes(item.id)).length

  return (
    <section aria-labelledby="action-plan-heading" className="min-w-0">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="action-plan-heading" className="text-2xl font-bold">Action plan</h2>
          <p className="mt-1 max-w-3xl text-sm font-medium text-muted-foreground">What to change before your next version, most important first. Missing evidence means it was not shown in this submission.</p>
        </div>
        <p className="text-xs font-semibold text-muted-foreground" aria-live="polite">{completed} of {improvements.length} done · saved in this browser</p>
      </div>
      <ol className={cn('mt-4 grid gap-3', improvements.length >= FEATURED_FIXES ? '@3xl:grid-cols-3' : improvements.length === 2 ? '@3xl:grid-cols-2' : undefined)}>
        {improvements.map((improvement, index) => {
          const agreement = improvementAgreement(improvement, reports)
          const checked = done.includes(improvement.id)
          const references = showEvidence ? improvement.slideReferences.map(evidenceReferenceLabel).filter((value): value is string => Boolean(value)) : []
          const featured = index < FEATURED_FIXES
          return (
            <li key={improvement.id} className={cn('flex min-w-0 flex-col gap-3 rounded-[var(--radius-panel)] border border-border bg-card p-4', !featured && '@3xl:col-span-3 @3xl:flex-row @3xl:items-start', checked && 'opacity-60')}>
              <div className={cn('flex items-start gap-3', !featured && '@3xl:w-[38%] @3xl:shrink-0')}>
                <Button type="button" variant="ghost" role="checkbox" aria-checked={checked} aria-labelledby={`action-plan-${improvement.id}`} onClick={() => toggle(improvement.id)} className={cn('mt-0.5 size-5 shrink-0 rounded-[0.3rem] border-[1.5px] p-0', checked ? 'border-primary bg-primary text-primary-foreground hover:bg-primary' : 'border-muted-foreground bg-card')}>{checked ? <Check className="size-3.5" aria-hidden="true" /> : null}</Button>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-muted-foreground">{index + 1} · <span className={improvement.priority === 'High' ? 'text-destructive' : undefined}>{improvement.priority} priority</span>{agreement.judges > 1 ? ` · flagged by ${agreement.flagged} of ${agreement.judges} judges` : ''}</p>
                  <p id={`action-plan-${improvement.id}`} className={cn('mt-1 break-words text-base font-bold leading-6', checked && 'line-through')}>{improvement.action}</p>
                  <p className="mt-1 text-xs font-semibold text-muted-foreground">{improvement.focus ? `${improvement.focus} · ` : ''}{improvement.categoryName}</p>
                </div>
              </div>
              <div className="min-w-0 space-y-2 text-sm font-medium leading-6">
                {improvement.reason ? <p className="rounded-[var(--radius-control)] bg-danger-surface px-3 py-2"><span className="font-bold">Why: </span>{improvement.reason}</p> : null}
                {improvement.nextStep ? <p className="rounded-[var(--radius-control)] bg-success-surface px-3 py-2"><span className="font-bold">Try next: </span>{improvement.nextStep}</p> : null}
                {references.length ? <div className="flex flex-wrap gap-1.5" aria-label="Where to look in the deck">{references.map((reference) => <span key={reference} className="rounded-full border border-border px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">{reference}</span>)}</div> : null}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

export function ScoreTable({ reports, identities, selectedReportId, selectedRubricId, onSelect }: {
  reports: EvaluationResultsReport[]
  identities: JudgeIdentity[]
  selectedReportId: string
  selectedRubricId: string | null
  onSelect: (reportId: string, rubricId: string) => void
}) {
  const areas = useMemo(() => areaRanges(reports), [reports])
  const rubrics = useMemo(() => {
    const byId = new Map<string, RubricView>()
    reports.forEach((report) => reportRubrics(report).forEach((rubric) => { if (!byId.has(rubric.id)) byId.set(rubric.id, rubric) }))
    return [...byId.values()]
  }, [reports])
  if (!rubrics.length) return null

  return (
    <section aria-labelledby="score-table-heading" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="score-table-heading" className="text-lg font-bold">All scores</h2>
        <p className="text-xs font-semibold text-muted-foreground">Select a score to read that judge&apos;s reasoning · out of 10</p>
      </div>
      <div role="region" aria-label="Scores by judge and area" tabIndex={0} className="mt-3 overflow-x-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-semibold">Area</th>
              {reports.map((report, index) => <th key={report.evaluation_id} scope="col" className="px-2 py-2 font-semibold">{identities[index].name}</th>)}
              <th scope="col" className="py-2 pl-2 font-semibold">Range</th>
            </tr>
          </thead>
          <tbody>
            {rubrics.map((rubric) => {
              const area = areas.find((item) => item.id === rubric.id)
              return (
                <tr key={rubric.id} className="border-b border-border last:border-0">
                  <th scope="row" className="py-2.5 pr-4 font-bold">{rubric.name}</th>
                  {reports.map((report, index) => {
                    const score = reportRubrics(report).find((item) => item.id === rubric.id)?.score
                    const selected = report.evaluation_id === selectedReportId && rubric.id === selectedRubricId
                    return (
                      <td key={report.evaluation_id} className="px-2 py-1.5">
                        <Button type="button" variant="ghost" size="sm" aria-pressed={selected} aria-label={`${identities[index].name}, ${rubric.name}: ${formatScore(score)}`} onClick={() => onSelect(report.evaluation_id, rubric.id)} className={cn('min-w-12 rounded-[var(--radius-control)] px-2.5 font-mono text-sm font-bold tabular-nums', scoreCellTone(score), selected && 'ring-2 ring-foreground')}>{formatScore(score)}</Button>
                      </td>
                    )
                  })}
                  <td className="py-2.5 pl-2 text-xs font-semibold tabular-nums text-muted-foreground">{area ? rangeText(area) : '–'}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs font-medium text-muted-foreground">Green is {STRONG_CATEGORY_SCORE} and above, amber 5 to 7, red below 5.</p>
    </section>
  )
}

export function JudgeReasoning({ report, identity, rubric, showReasoning, showEvidence, showRisks, onOpenProfile }: {
  report: EvaluationResultsReport
  identity: JudgeIdentity
  rubric: RubricView | null
  showReasoning: boolean
  showEvidence: boolean
  showRisks: boolean
  onOpenProfile: () => void
}) {
  const lean = judgeLean(report)
  const note = showReasoning ? judgeNote(report) : null
  // Recommendations already lead the action plan, so they are only used here to drop repeats.
  const actions = rubric ? rubricActionItems(rubric) : []
  const takeaway = rubric && showReasoning ? findingTakeaway(rubric, actions) : null
  const concerns = rubric && showRisks ? distinctItems(rubricConcernItems(rubric), [takeaway, ...actions]) : []
  const strengths = rubric && showEvidence ? distinctItems(rubricStrengthItems(rubric), [takeaway]) : []
  const references = rubric && showEvidence ? distinctReferenceLabels(rubric.slideReferences) : []
  const criteria = rubric ? Object.entries(rubric.criterionScores) : []
  const headline = takeaway || (rubric && typeof rubric.score === 'number' && rubric.score >= STRONG_CATEGORY_SCORE ? strengths[0] : concerns[0]) || null
  const listedStrengths = strengths.filter((item) => item !== headline)
  const listedConcerns = concerns.filter((item) => item !== headline)

  return (
    <section id="judge-reasoning" aria-labelledby="judge-reasoning-heading" className="min-w-0 scroll-mt-6 rounded-[var(--radius-panel)] border border-border bg-card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-muted-foreground">{identity.name} · {firstText(report.judge_personality, identity.role)}</p>
          <h2 id="judge-reasoning-heading" className="mt-1 text-xl font-bold">{rubric ? <>{rubric.name} <span className={cn('ml-1 rounded-[var(--radius-control)] px-2 py-0.5 font-mono text-base tabular-nums', scoreCellTone(rubric.score))}>{formatScore(rubric.score)}</span></> : 'No area selected'}</h2>
        </div>
        <div className="flex items-center gap-2"><LeanBadge backs={lean.backs} /><Button type="button" variant="outline" size="sm" onClick={onOpenProfile}>Judge profile</Button></div>
      </div>
      {note ? <p className="mt-3 max-w-4xl text-sm font-medium leading-6 text-muted-foreground">{note}</p> : null}
      {rubric ? <>
        {headline ? <p className="mt-4 max-w-4xl text-lg font-bold leading-7">{headline}</p> : null}
        {listedStrengths.length || listedConcerns.length ? (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {listedStrengths.length ? <div><p className="text-xs font-bold text-success">What works</p><ul className="mt-2 space-y-1.5 text-sm font-medium leading-5">{listedStrengths.slice(0, 3).map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
            {listedConcerns.length ? <div><p className="text-xs font-bold text-destructive">What holds it back</p><ul className="mt-2 space-y-1.5 text-sm font-medium leading-5">{listedConcerns.slice(0, 3).map((item) => <li key={item}>{item}</li>)}</ul></div> : null}
          </div>
        ) : null}
        {criteria.length ? (
          <div className="mt-5 border-t border-border pt-4">
            <p className="text-xs font-bold text-muted-foreground">Breakdown</p>
            <div className="mt-3 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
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
      </> : null}
    </section>
  )
}

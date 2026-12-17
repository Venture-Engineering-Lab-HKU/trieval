'use client'

import { useId, type ReactNode } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { EvaluationResultsReport, PanelPoint, PanelSummary } from '@/lib/evaluation/reports/contracts'
import type { ReportOutputField } from '@/lib/evaluation/reports/display-preferences'
import { judgePanelNotes } from '@/lib/evaluation/reports/panel-summary'
import { formatScore, reportRubrics, reviewerIdentity, scorePercent } from '@/lib/evaluation/reports/results-view'

// Summary-first report of the Jev question panel, approved by the owner on
// 2026-12-15: the panel's verdict and one headline, the deck's top strengths
// and concerns with a fix for each, then one line per judge that opens to the
// judge's own notes. The report display preferences still hide sections:
// reasoning (headline, judge lines), evidence (strengths, quotes),
// risks (concerns) and recommendations (fixes).

function PanelScoreRing({ score }: { score: number }) {
  const radius = 52
  const circumference = 2 * Math.PI * radius
  const filled = (scorePercent(score, 10) / 100) * circumference
  return (
    <div role="img" aria-label={`Panel score ${formatScore(score)} out of 10`} className="relative size-28 shrink-0 @3xl:size-36">
      <svg viewBox="0 0 120 120" aria-hidden="true" className="size-full -rotate-90">
        <circle cx="60" cy="60" r={radius} fill="none" strokeWidth="10" className="stroke-background/20" />
        <circle cx="60" cy="60" r={radius} fill="none" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${filled} ${circumference}`} className="stroke-primary" />
      </svg>
      <span aria-hidden="true" className="absolute inset-0 grid place-items-center text-4xl font-bold tabular-nums tracking-tight @3xl:text-5xl">{formatScore(score)}</span>
    </div>
  )
}

const judgeLineId = (id: string, index: number) => `${id}-judge-${index}`

/** Opens a judge's line further down and scrolls to it. */
function openJudgeLine(id: string) {
  const line = document.getElementById(id)
  if (!(line instanceof HTMLDetailsElement)) return
  line.open = true
  line.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// Every judge's score in the verdict band, so they show on the first screen.
function JudgeScores({ id, reports }: { id: string; reports: EvaluationResultsReport[] }) {
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold text-background/75">Judges</h3>
      <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5">
        {reports.map((report, index) => (
          <li key={report.evaluation_id} className="min-w-0">
            <Button
              type="button"
              variant="ghost"
              onClick={() => openJudgeLine(judgeLineId(id, index))}
              className="h-auto w-full min-w-0 justify-between gap-2 rounded-full py-0.5 pl-0 pr-0.5 text-left font-normal text-background hover:bg-background/10 hover:text-background"
            >
              <span className="min-w-0 truncate text-sm font-semibold">{reviewerIdentity(report, index).name}</span>
              <span className={cn('min-w-11 shrink-0 rounded-full px-2 py-0.5 text-center text-sm font-bold tabular-nums', report.pass_fail ? 'bg-primary text-primary-foreground' : 'bg-background/15 text-background')}>
                {formatScore(report.overall_score)}
                {report.pass_fail ? <span className="sr-only">, would back it</span> : null}
              </span>
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function PointCard({ point, detail = true, evidence, fix }: { point: PanelPoint; detail?: boolean; evidence: boolean; fix: boolean }) {
  return (
    <li className="min-w-0 rounded-[var(--radius-card)] border border-border bg-card p-4">
      <h3 className="break-words text-base font-semibold leading-6">{point.title}</h3>
      {detail ? <p className="mt-1 break-words text-sm leading-6">{point.detail}</p> : null}
      {detail && evidence && (point.slide || point.quote) ? (
        <p className="mt-2 flex flex-wrap items-baseline gap-2 text-sm leading-6 text-muted-foreground">
          {point.slide ? <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-semibold text-foreground">Slide {point.slide}</span> : null}
          {point.quote ? <q className="break-words italic">{point.quote}</q> : null}
        </p>
      ) : null}
      {fix && point.fix ? (
        <p className="mt-3 break-words rounded-[var(--radius-control)] bg-secondary px-3 py-2 text-sm leading-6">
          <span className="font-semibold text-success">Fix: </span>{point.fix}
        </p>
      ) : null}
    </li>
  )
}

function SectionTitle({ id, tone, children }: { id: string; tone: 'strength' | 'concern'; children: ReactNode }) {
  return (
    <h2 id={id} className="flex items-center gap-2.5 text-xl font-bold">
      <span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-full', tone === 'strength' ? 'bg-primary' : 'bg-muted-foreground')} />
      {children}
    </h2>
  )
}

function JudgeNotes({ label, points, empty, evidence, risks, fixes }: {
  label: string
  points: PanelPoint[]
  empty: string
  evidence: boolean
  risks: boolean
  fixes: boolean
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      {points.length ? (
        <ul className="mt-2 space-y-2">
          {points.map((point, index) => <PointCard key={`${point.title}-${index}`} point={point} detail={risks || !point.fix} evidence={evidence} fix={fixes} />)}
        </ul>
      ) : <p className="mt-2 text-sm text-muted-foreground">{empty}</p>}
    </div>
  )
}

function JudgeLine({ id, report, index, show, onOpenProfile }: {
  id: string
  report: EvaluationResultsReport
  index: number
  show: Record<ReportOutputField, boolean>
  onOpenProfile: (reportId: string) => void
}) {
  const identity = reviewerIdentity(report, index)
  const notes = judgePanelNotes(report)
  const parts = reportRubrics(report)
  const backs = report.pass_fail
  const comment = show.reasoning ? report.comments?.trim() : null
  const concerns = show.risks || show.recommendations
  return (
    <li>
      <details id={id} className="group scroll-mt-4 rounded-[var(--radius-card)] border border-border bg-card">
        <summary className="grid min-h-14 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1 rounded-[var(--radius-card)] px-4 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring @3xl:grid-cols-[11rem_auto_minmax(0,1fr)_auto] [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span className="block break-words text-sm font-semibold">{identity.name}</span>
            <span className="block break-words text-xs text-muted-foreground">{notes.lens || identity.role}</span>
          </span>
          <span className={cn('min-w-14 rounded-full px-2.5 py-1 text-center text-sm font-bold tabular-nums', backs ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground')}>
            {formatScore(report.overall_score)}
            {backs ? <span className="sr-only">, would back it</span> : null}
          </span>
          {comment ? <span className="col-span-full row-start-2 break-words text-sm leading-6 @3xl:col-span-1 @3xl:row-start-auto">{comment}</span> : <span aria-hidden="true" className="hidden @3xl:block" />}
          <span aria-hidden="true" className="text-muted-foreground">
            <Plus className="size-4 group-open:hidden" />
            <Minus className="hidden size-4 group-open:block" />
          </span>
        </summary>
        <div className="space-y-4 border-t border-border p-4">
          {show.evidence || concerns ? (
            <div className="grid gap-4 @3xl:grid-cols-2">
              {show.evidence ? <JudgeNotes label="Strengths" points={notes.strengths} empty="No strong answers on this judge's own questions." evidence risks fixes={false} /> : null}
              {concerns ? <JudgeNotes label="Concerns" points={notes.concerns} empty="No weak answers on this judge's own questions." evidence={show.evidence} risks={show.risks} fixes={show.recommendations} /> : null}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {parts.map((part) => (
              <span key={part.id} className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
                {part.name} <span className="tabular-nums text-foreground">{formatScore(part.score)}</span>
              </span>
            ))}
            <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => onOpenProfile(report.evaluation_id)}>Judge profile</Button>
          </div>
        </div>
      </details>
    </li>
  )
}

export function PanelReport({ summary, reports, visibleOutputFields, onOpenProfile, onCompare, footer }: {
  summary: PanelSummary
  reports: EvaluationResultsReport[]
  visibleOutputFields: ReportOutputField[]
  onOpenProfile: (reportId: string) => void
  onCompare: () => void
  footer?: ReactNode
}) {
  const id = useId()
  const show: Record<ReportOutputField, boolean> = {
    reasoning: visibleOutputFields.includes('reasoning'),
    evidence: visibleOutputFields.includes('evidence'),
    recommendations: visibleOutputFields.includes('recommendations'),
    risks: visibleOutputFields.includes('risks'),
  }
  const strengths = show.evidence ? summary.strengths : []
  const concerns = show.risks || show.recommendations ? summary.concerns : []
  const moreFixes = show.recommendations ? summary.moreFixes : []

  return (
    <div className="min-w-0 @container space-y-5">
      <section aria-labelledby={`${id}-verdict`} className="grid min-w-0 items-center gap-5 overflow-hidden rounded-[var(--radius-panel)] bg-success p-6 text-background @xl:grid-cols-[auto_minmax(0,1fr)] @3xl:gap-8 @3xl:p-8 @5xl:grid-cols-[auto_minmax(0,1fr)_minmax(0,20rem)]">
        <PanelScoreRing score={summary.panelScore} />
        <div className="min-w-0">
          <h2 id={`${id}-verdict`} className="text-sm font-semibold text-background/75">Panel verdict</h2>
          {show.reasoning && summary.headline ? (
            <p className="mt-2 max-w-3xl break-words text-2xl font-bold leading-tight tracking-tight @3xl:text-3xl">{summary.headline}</p>
          ) : null}
          <p className="mt-4 inline-flex max-w-full rounded-full bg-primary px-3.5 py-1.5 text-sm font-semibold text-primary-foreground">
            {summary.verdict} · {summary.backers} of {summary.judges} judges would back it
          </p>
        </div>
        {reports.length ? <div className="min-w-0 @xl:col-span-2 @5xl:col-span-1"><JudgeScores id={id} reports={reports} /></div> : null}
      </section>

      {strengths.length || concerns.length ? (
        <div className="grid min-w-0 gap-5 @3xl:grid-cols-2">
          {strengths.length ? (
            <section aria-labelledby={`${id}-working`} className="min-w-0">
              <SectionTitle id={`${id}-working`} tone="strength">What&apos;s working</SectionTitle>
              <ul className="mt-3 space-y-3">
                {strengths.map((point, index) => <PointCard key={`${point.title}-${index}`} point={point} evidence fix={false} />)}
              </ul>
            </section>
          ) : null}
          {concerns.length ? (
            <section aria-labelledby={`${id}-holding`} className="min-w-0">
              <SectionTitle id={`${id}-holding`} tone="concern">What holds it back</SectionTitle>
              <ul className="mt-3 space-y-3">
                {concerns.map((point, index) => <PointCard key={`${point.title}-${index}`} point={point} detail={show.risks} evidence={show.evidence} fix={show.recommendations} />)}
              </ul>
              {moreFixes.length ? (
                <details className="mt-3 rounded-[var(--radius-card)] border border-border bg-card">
                  <summary className="min-h-11 cursor-pointer rounded-[var(--radius-card)] px-4 py-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    {moreFixes.length} more {moreFixes.length === 1 ? 'fix' : 'fixes'}
                  </summary>
                  <ul className="space-y-2 border-t border-border px-4 py-3 text-sm leading-6">
                    {moreFixes.map((point, index) => (
                      <li key={`${point.title}-${index}`} className="break-words"><span className="font-semibold">{point.title}: </span>{point.fix}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </section>
          ) : null}
        </div>
      ) : null}

      <section aria-labelledby={`${id}-judges`} className="min-w-0 rounded-[var(--radius-panel)] bg-muted p-4 @3xl:p-6">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 id={`${id}-judges`} className="text-xl font-bold">The judges, one line each</h2>
          <Button type="button" variant="link" size="sm" className="px-0" onClick={onCompare}>Compare all judges</Button>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">Open a judge to see their own strengths and concerns.</p>
        <ul className="mt-4 space-y-2">
          {reports.map((report, index) => <JudgeLine key={report.evaluation_id} id={judgeLineId(id, index)} report={report} index={index} show={show} onOpenProfile={onOpenProfile} />)}
        </ul>
      </section>

      {footer}
    </div>
  )
}

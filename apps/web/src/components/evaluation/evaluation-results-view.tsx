'use client'

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { ArrowUpRight, Info, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { ContentState } from '@/components/layout/content-state'
import { JudgeProfileDialog } from './judge-profile-dialog'
import { PanelReport } from './panel-report'
import { ReportDisplayFieldPicker } from './report-display-field-picker'
import { useReportDisplayPreferences } from './use-report-display-preferences'
import { Dialog } from '@/components/ui/dialog'
import type { EvaluationResultsReport, PanelSummary, RubricView } from '@/lib/evaluation/reports/contracts'
import { isJudgeOwnedReportPayload } from '@/lib/evaluation/reports/report-contract'
import type { ReportOutputField } from '@/lib/evaluation/reports/display-preferences'
import {
  arrayText,
  firstText,
  compactText,
  scoreScale,
  formatScore,
  scorePercent,
  scoreLabel,
  formatVote,
  humanizeKey,
  reviewerIdentity,
  reviewerName,
  reportModeLabel,
  recommendationLabel,
  sortRubrics,
  reportRubrics,
  rubricStrengthItems,
  rubricConcernItems,
  rubricActionItems,
  reportStrengthItems,
  reportConcernItems,
  reportActionItems,
  buildPitchImprovementPlan,
  evidenceReferenceLabel,
  type PitchImprovement,
} from '@/lib/evaluation/reports/results-view'

export type { EvaluationResultsReport, EvaluationResultsRubric } from '@/lib/evaluation/reports/contracts'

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
  const track = 'var(--border)'
  const isCompact = size === 'size-[42px]'
  const showCaption = size === 'size-32' || size === 'size-36'
  const textClass = size === 'size-32' || size === 'size-36'
    ? 'text-2xl'
    : size === 'size-24'
      ? 'text-lg'
      : isCompact
        ? 'text-[0.8125rem]'
        : 'text-sm'

  return (
    <div
      className={cn('grid shrink-0 place-items-center rounded-full', size)}
      role="img" aria-label={typeof score === 'number' && Number.isFinite(score) ? `Score ${formatScore(score)} out of ${scale}` : 'Score unavailable'}
      style={{ background: `conic-gradient(var(--primary) 0deg ${degrees}deg, ${track} ${degrees}deg 360deg)` }}
    >
      <div className="grid size-[78%] place-items-center rounded-full bg-card">
        <div className="flex h-full min-h-0 flex-col items-center justify-center text-center">
          <div className={cn('font-semibold leading-none', dark ? 'text-success' : 'text-foreground', textClass)}>
            {formatScore(score)}
          </div>
          {showCaption ? (
            <div className="mt-1.5 text-[10px] font-semibold uppercase leading-none text-muted-foreground">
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
    <span className="inline-flex min-w-14 justify-center rounded-full bg-card px-2.5 py-1 text-sm font-semibold text-foreground border border-border">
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
    <Button
      type="button"
      onClick={onClick}
      aria-pressed={Boolean(active)}
      variant={active ? 'default' : 'outline'}
      className="h-auto min-h-11 max-w-full shrink-0 whitespace-normal break-words"
    >
      {children}
    </Button>
  )
}

function ReportDisplayControls({
  visibleFields,
  onToggle,
}: {
  visibleFields: ReportOutputField[]
  onToggle: (field: ReportOutputField) => void
}) {
  return (
    <details className="rounded-[var(--radius-panel)] border border-border bg-card">
      <summary className="min-h-11 cursor-pointer rounded-[var(--radius-panel)] px-4 py-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
        Report display
      </summary>
      <div className="border-t border-border px-4 py-4">
        <ReportDisplayFieldPicker visibleFields={visibleFields} onToggle={onToggle} showHeading={false} />
      </div>
    </details>
  )
}

function InfoRow({ label, value }: { label: string; value?: ReactNode }) {
  if (!value) return null
  return (
    <div className="border-t border-border py-3 first:border-t-0 first:pt-0">
      <div className="text-[10px] font-semibold uppercase text-muted-foreground">{label}</div>
      <div className="mt-1 text-sm font-semibold leading-5 text-foreground">{value}</div>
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
    <div className="border-t border-border pt-3 first:border-t-0 first:pt-0">
      <div className={cn('text-xs font-semibold uppercase', titleClassName || (action ? 'text-success' : 'text-muted-foreground'))}>{title}</div>
      <div className="mt-3 space-y-2">
        {values.map((item, index) => (
          <p key={`${title}-${index}`} className={cn('break-words text-sm font-semibold leading-6', action ? 'text-success' : 'text-foreground')}>
            {item}
          </p>
        ))}
      </div>
    </div>
  )
}

function JudgeScoreCard({ report, index, rubric }: { report: EvaluationResultsReport; index: number; rubric: RubricView | null }) {
  const score = rubric?.score ?? report.overall_score
  const recommended = rubric ? rubric.recommendation === 'yes' : report.pass_fail
  return (
    <aside className="h-fit rounded-[var(--radius-panel)] bg-muted p-4 text-foreground">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold uppercase text-muted-foreground">{rubric ? rubric.name : 'Overall score'}</div>
          <h3 className="mt-1 break-words text-2xl font-semibold leading-tight">{reviewerName(report, index)}</h3>
        </div>
        <Badge className={cn(recommended ? 'bg-success-surface text-success hover:bg-success-surface' : 'bg-warning text-warning-foreground hover:bg-warning')}>
          {rubric ? recommendationLabel(rubric.recommendation) || scoreLabel(score) : report.pass_fail ? 'Recommended' : 'Not recommended'}
        </Badge>
      </div>

      <div className="mt-5 flex justify-center">
        <ScoreRing score={score} size="size-32" dark />
      </div>

      <div className="mt-5 rounded-[var(--radius-card)] bg-muted p-3">
        <div className="text-[10px] font-semibold uppercase text-muted-foreground">{rubric ? 'Score ownership' : 'Vote'}</div>
        <div className="mt-1 text-sm font-semibold">{rubric ? 'This judge · this category' : formatVote(report.recommend_vote, report.pass_fail)}</div>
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
    <aside className="rounded-[var(--radius-panel)] bg-card p-4 border border-border">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold uppercase text-muted-foreground">{report.judge_id || 'Reviewer'}</div>
          <h3 className="mt-1 break-words text-2xl font-semibold leading-tight">{reviewerName(report, index)}</h3>
          <p className="mt-2 text-sm font-semibold leading-5 text-muted-foreground">
            {firstText(report.judge_title, report.panel_name, report.assignment_type === 'human' ? 'Human reviewer' : 'Reviewer')}
            {report.judge_firm ? ` · ${report.judge_firm}` : ''}
          </p>
        </div>
        {report.judge_years_in_vc ? (
          <span className="rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-muted-foreground">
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
        className="mt-4 w-full justify-center rounded-full border-border bg-card text-foreground transition hover:bg-accent"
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
  rubric,
  onOpenProfile,
}: {
  report: EvaluationResultsReport
  index: number
  rubric: RubricView | null
  onOpenProfile: () => void
}) {
  const score = rubric?.score ?? report.overall_score
  return (
    <section className="flex min-w-0 items-center gap-3 rounded-[var(--radius-card)] bg-muted p-3.5 text-foreground">
      <ScoreRing score={score} size="size-20" dark />
      <div className="min-w-0 flex-1">
        <div className="break-words text-sm font-semibold">{reviewerName(report, index)}</div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5">
          <span className={cn('rounded-full px-2 py-1 text-[10px] font-semibold', rubric || report.pass_fail ? 'bg-success-surface text-success' : 'bg-warning text-warning-foreground')}>
            {rubric?.name || (report.pass_fail ? 'Recommended' : 'Not recommended')}
          </span>
          <span className="rounded-full bg-muted px-2 py-1 text-[10px] font-semibold text-muted-foreground">
            {rubric ? recommendationLabel(rubric.recommendation) || scoreLabel(score) : `Vote ${formatVote(report.recommend_vote, report.pass_fail)}`}
          </span>
        </div>
      </div>
      <Button
        type="button"
        onClick={onOpenProfile}
        variant="outline" className="size-11 shrink-0 p-0"
        aria-label="Open judge profile"
      >
        <Info className="size-4" />
      </Button>
    </section>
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
    <Button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      variant="outline"
      className={cn(
        'h-auto min-w-0 flex-col items-stretch justify-start whitespace-normal rounded-[var(--radius-card)] p-4 text-left',
        selected ? 'border-primary bg-accent text-accent-foreground' : 'bg-card text-card-foreground'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <span className="block break-words text-base font-semibold leading-tight">{rubric.name}</span>
          <Badge className={cn('mt-2 max-w-full whitespace-normal break-words hover:bg-muted', selected ? 'bg-muted text-foreground' : 'bg-muted text-muted-foreground')}>
            {recommendationLabel(rubric.recommendation) || scoreLabel(rubric.score)}
          </Badge>
        </div>
        <ScoreRing score={rubric.score} size="size-16" />
      </div>
      <span className="mt-3 line-clamp-3 text-xs font-normal leading-5 text-muted-foreground sm:text-sm">
        {compactText(rubric.takeaway, 150)}
      </span>
    </Button>
  )
}

function RubricDetail({ rubric }: { rubric: RubricView }) {
  const criterionScores = Object.entries(rubric.criterionScores)
  const strengths = rubricStrengthItems(rubric)
  const concerns = rubricConcernItems(rubric)
  const actions = rubricActionItems(rubric)

  return (
    <div className="mt-3 min-w-0 overflow-hidden rounded-[var(--radius-panel)] bg-muted p-3.5 border border-border sm:mt-4 sm:p-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-xl font-semibold leading-tight">{rubric.name}</h3>
          <p className="mt-2 break-words text-sm font-semibold leading-6 text-foreground sm:mt-3 sm:font-semibold sm:leading-7">{rubric.takeaway}</p>
          {rubric.visualGrounding ? (
            <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">{rubric.visualGrounding}</p>
          ) : null}
        </div>
        <ScoreRing score={rubric.score} size="size-24" />
      </div>

      <div className="mt-4 grid gap-3 @3xl:grid-cols-3">
        <div className="min-w-0 rounded-[var(--radius-card)] bg-card p-3.5 border border-border lg:p-4">
          <TextList title="Strengths" items={strengths} empty="No strength returned." titleClassName="text-success" />
        </div>
        <div className="min-w-0 rounded-[var(--radius-card)] bg-card p-3.5 border border-border lg:p-4">
          <TextList title="Concerns" items={concerns} empty="No concern returned." titleClassName="text-warning-foreground" />
        </div>
        <div className="min-w-0 rounded-[var(--radius-card)] bg-card p-3.5 border border-border lg:p-4">
          <TextList title="Actions" items={actions} empty="No action returned." action />
        </div>
      </div>

      <div className="mt-4 grid gap-3 @4xl:grid-cols-[minmax(0,1fr)_minmax(0,280px)]">
        <div className="rounded-[var(--radius-card)] bg-card p-4 border border-border">
          <div className="text-xs font-semibold uppercase text-muted-foreground">Sub-metrics</div>
          <div className="mt-3 grid gap-2 @xl:grid-cols-2 @4xl:grid-cols-3">
            {criterionScores.length ? criterionScores.map(([name, score]) => (
              <div key={name} className="rounded-[var(--radius-card)] bg-muted p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold capitalize text-muted-foreground">{humanizeKey(name)}</span>
                  <span className="text-sm font-semibold">{formatScore(score, 10)}</span>
                </div>
                {rubric.criterionReasoning[name] ? (
                  <p className="mt-2 text-xs font-semibold leading-5 text-muted-foreground">{rubric.criterionReasoning[name]}</p>
                ) : null}
              </div>
            )) : (
              <div className="rounded-[var(--radius-card)] bg-muted p-3 text-sm font-semibold text-muted-foreground">No sub-metrics returned.</div>
            )}
          </div>
        </div>
        <div className="rounded-[var(--radius-card)] bg-card p-4 border border-border">
          <div className="text-xs font-semibold uppercase text-muted-foreground">Evidence</div>
          <div className="mt-3 flex flex-wrap gap-2">
            {rubric.slideReferences.length ? rubric.slideReferences.map((slide, index) => (
              <span key={`${slide.slide_number}-${index}`} className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">
                Slide {slide.slide_number ?? '?'}
              </span>
            )) : (
              <span className="rounded-full bg-muted px-3 py-1 text-xs font-semibold text-muted-foreground">No refs</span>
            )}
          </div>
          <p className="mt-3 break-words text-sm font-semibold leading-6 text-muted-foreground">
            {rubric.visualGrounding || 'No visual grounding returned.'}
          </p>
        </div>
      </div>
    </div>
  )
}

function PitchImprovementPlan({ improvements }: { improvements: PitchImprovement[] }) {
  return (
    <section className="mt-4 rounded-[var(--radius-panel)] border border-border bg-muted p-3.5 sm:p-4" aria-labelledby="pitch-improvement-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-xs font-semibold uppercase text-muted-foreground">Next steps</div>
          <h3 id="pitch-improvement-heading" className="mt-1 text-xl font-semibold leading-tight sm:text-2xl">How to improve this pitch</h3>
          <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-muted-foreground">
            Check the business evidence and pitch presentation separately. Missing evidence means it was not shown in this submission.
          </p>
        </div>
        {improvements.length ? <Badge variant="outline">{improvements.length} priorities</Badge> : null}
      </div>

      {improvements.length ? (
        <ol className="mt-4 grid gap-3 @3xl:grid-cols-2">
          {improvements.map((improvement, index) => {
            const references = improvement.slideReferences
              .map(evidenceReferenceLabel)
              .filter((value): value is string => Boolean(value))
            return (
              <li key={improvement.id} className="min-w-0 rounded-[var(--radius-card)] border border-border bg-card p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">{index + 1}</span>
                  <Badge variant="outline">{improvement.priority} priority</Badge>
                  <span className="text-xs font-semibold text-muted-foreground">{improvement.focus ? `${improvement.focus} · ` : ''}{improvement.categoryName}</span>
                </div>
                <p className="mt-3 break-words text-base font-semibold leading-6 text-foreground">{improvement.action}</p>
                {improvement.reason ? (
                  <p className="mt-2 break-words text-sm font-semibold leading-6 text-muted-foreground">
                    <span className="text-foreground">Why: </span>{improvement.reason}
                  </p>
                ) : null}
                {improvement.nextStep ? (
                  <p className="mt-2 break-words text-sm font-semibold leading-6 text-muted-foreground">
                    <span className="text-foreground">Try next: </span>{improvement.nextStep}
                  </p>
                ) : null}
                {references.length ? (
                  <div className="mt-3 flex flex-wrap gap-2" aria-label="Related source references">
                    {references.map((reference) => (
                      <span key={reference} className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">{reference}</span>
                    ))}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="mt-4 rounded-[var(--radius-card)] border border-border bg-card p-4 text-sm font-semibold text-muted-foreground">
          No grounded improvement recommendations were returned.
        </p>
      )}
    </section>
  )
}

function JudgeComparison({ reports }: { reports: EvaluationResultsReport[] }) {
  const judgeOwned = reports.some(isJudgeOwnedReportPayload)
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
    <section className="rounded-[var(--radius-panel)] bg-card p-4 border border-border">
      <div className="flex flex-col gap-3 border-b border-border pb-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-3xl font-semibold leading-[0.9]">Judge comparison</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {reports.map((report, index) => (
            <span key={report.evaluation_id} className="rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-muted-foreground">
              {reviewerIdentity(report, index).name}
            </span>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3">
        <div className="text-xs font-semibold uppercase text-muted-foreground">Score matrix</div>
        <div className="text-xs font-semibold text-muted-foreground">{rubrics.length} rubrics · {reports.length} judges</div>
      </div>
      <div role="region" aria-label="Judge score matrix" tabIndex={0} className="mt-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring overflow-x-auto rounded-[var(--radius-panel)] bg-muted p-3 border border-border">
        <table className="w-max min-w-full border-separate border-spacing-2 text-left">
          <caption className="sr-only">{judgeOwned ? 'Category scores owned by each judge' : 'Rubric scores by judge, with raw averages and spread'}</caption>
          <thead>
            <tr className="text-xs font-semibold uppercase text-muted-foreground">
              <th scope="col" className="sticky left-0 z-10 min-w-[220px] rounded-[var(--radius-card)] bg-muted px-3 py-2">Rubric</th>
              {reports.map((report, index) => (
                <th scope="col" key={report.evaluation_id} className="min-w-[150px] rounded-[var(--radius-card)] bg-muted px-3 py-2">
                  {reviewerIdentity(report, index).name}
                </th>
              ))}
              {!judgeOwned ? <th scope="col" className="min-w-[110px] rounded-[var(--radius-card)] bg-muted px-3 py-2">Avg</th> : null}
              {!judgeOwned ? <th scope="col" className="min-w-[110px] rounded-[var(--radius-card)] bg-muted px-3 py-2">Spread</th> : null}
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
                  <th scope="row" className="sticky left-0 z-10 min-w-[220px] rounded-[var(--radius-card)] bg-card p-3 border border-border">
                    <div className="text-base font-semibold leading-5">{rubric.name}</div>
                    {humanizeKey(rubric.id).toLowerCase() !== rubric.name.toLowerCase() ? (
                      <div className="mt-1 text-xs font-semibold text-muted-foreground">{humanizeKey(rubric.id)}</div>
                    ) : null}
                  </th>
                  {rowScores.map((row, index) => (
                    <td key={`${rubric.id}-${reports[index].evaluation_id}`} className="min-w-[150px] rounded-[var(--radius-card)] bg-card p-3 border border-border">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase text-muted-foreground">{reviewerName(reports[index], index)}</span>
                        <ScorePill score={row?.score} />
                      </div>
                      <div className="mt-2 text-xs font-semibold capitalize text-muted-foreground">
                        {recommendationLabel(row?.recommendation) || 'No recommendation'}
                      </div>
                    </td>
                  ))}
                  {!judgeOwned ? <td className="min-w-[110px] rounded-[var(--radius-card)] bg-card p-3 border border-border">
                    <div className="text-xs font-semibold uppercase text-muted-foreground">Average</div>
                    <div className="mt-2 text-xl font-semibold">{formatScore(average)}</div>
                  </td> : null}
                  {!judgeOwned ? <td className="min-w-[110px] rounded-[var(--radius-card)] bg-card p-3 border border-border">
                    <div className="text-xs font-semibold uppercase text-muted-foreground">Spread</div>
                    <div className="mt-2 text-xl font-semibold">{formatScore(spread)}</div>
                  </td> : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="mt-6 flex flex-col gap-3 border-t border-border pt-4 md:flex-row md:items-center md:justify-between">
        <h2 className="text-3xl font-semibold leading-[0.9]">Evaluation report</h2>
        <span className="rounded-full bg-muted px-3 py-1.5 text-xs font-semibold text-muted-foreground">
          {reports.length} judge reports
        </span>
      </div>
      <div className="mt-2 grid gap-3">
        {reports.map((report, index) => (
          <article key={report.evaluation_id} className="rounded-[var(--radius-panel)] bg-muted p-4 border border-border">
            <div className="grid gap-4 @4xl:grid-cols-[minmax(0,1fr)_180px_minmax(0,2fr)]">
              <div>
                <div className="text-xl font-semibold leading-none">{reviewerIdentity(report, index).name}</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
                  {firstText(report.judge_title, report.panel_name, report.assignment_type === 'human' ? 'Human reviewer' : 'Reviewer')}
                  {report.judge_firm ? ` · ${report.judge_firm}` : ''}
                </p>
                {report.judge_expertise ? <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">{report.judge_expertise}</p> : null}
              </div>
              <div className="rounded-[var(--radius-card)] bg-card p-4 border border-border">
                <div className="text-xs font-semibold uppercase text-muted-foreground">Category scores</div>
                <div className="mt-1 text-3xl font-semibold">{reportRubrics(report).length}</div>
                <div className="mt-3 text-xs font-semibold text-muted-foreground">No overall judge score</div>
              </div>
              <div className="rounded-[var(--radius-card)] bg-warning p-4 border border-border">
                <div className="text-xs font-semibold uppercase text-warning-foreground">Comment</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-foreground">
                  {report.comments || report.feedback_cons || report.feedback_pros || 'No comment returned.'}
                </p>
              </div>
            </div>
            <div className="mt-3 grid gap-3 @3xl:grid-cols-2 @5xl:grid-cols-4">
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

function scoreTone(score?: number | null) {
  if (score === null || score === undefined) return 'text-muted-foreground'
  if (score >= 7) return 'text-success'
  if (score < 5) return 'text-destructive'
  return 'text-foreground'
}

function JudgeComparisonDialog({ reports, onClose, note = 'Judges score separately, so there is no combined panel score.' }: { reports: EvaluationResultsReport[]; onClose: () => void; note?: string }) {
  const rubrics = sortRubrics([...new Map(reports.flatMap(report => reportRubrics(report)).map(rubric => [rubric.id, rubric])).values()])
  return <Dialog label="Compare all judges" onClose={onClose} closeOnBackdrop size="large" className="overflow-hidden p-0">
    <div className="flex max-h-[min(44rem,calc(100dvh-2rem))] flex-col">
      <header className="flex items-start justify-between gap-5 border-b border-border px-6 py-5">
        <div><h2 className="text-xl font-bold">Compare all judges</h2><p className="mt-1 text-sm font-medium text-muted-foreground">Each judge&apos;s score in every rubric. {note}</p></div>
        <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close comparison"><X className="size-4" /></Button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto px-6 py-5">
        <table className="w-max min-w-full border-collapse text-left text-sm">
          <thead><tr className="border-b border-border text-xs text-muted-foreground"><th className="sticky left-0 bg-card py-3 pr-8">Rubric</th>{reports.map((report, index) => <th key={report.evaluation_id} className="px-4 py-3 font-semibold">{reviewerIdentity(report, index).name}</th>)}</tr></thead>
          <tbody>
            {rubrics.map(rubric => <tr key={rubric.id} className="border-b border-border last:border-0">
              <th className="sticky left-0 min-w-52 bg-card py-4 pr-8 font-bold">{rubric.name}</th>
              {reports.map(report => {
                const score = reportRubrics(report).find(item => item.id === rubric.id)?.score
                return <td key={`${rubric.id}-${report.evaluation_id}`} className={cn('px-4 py-4 text-base font-bold', scoreTone(score))}>{formatScore(score)}</td>
              })}
            </tr>)}
            <tr className="border-t border-foreground"><th className="sticky left-0 bg-card py-4 pr-8 font-bold">Average</th>{reports.map(report => <td key={report.evaluation_id} className={cn('px-4 py-4 text-base font-bold', scoreTone(report.overall_score))}>{formatScore(report.overall_score)}</td>)}</tr>
          </tbody>
        </table>
      </div>
      <footer className="flex items-center justify-between gap-4 border-t border-border px-6 py-4 text-xs font-semibold text-muted-foreground"><span>Green 7 and above · black 5 to 7 · red below 5</span><Button type="button" variant="outline" onClick={onClose}>Close</Button></footer>
    </div>
  </Dialog>
}

function JudgeOwnedResults({ reports, selectedReport, selectedIndex, selectedRubric, selectedRubricId, improvements, visibleOutputFields, onReportSelect, onRubricSelect, onOpenProfile, actionPlan }: {
  reports: EvaluationResultsReport[]
  selectedReport: EvaluationResultsReport
  selectedIndex: number
  selectedRubric: RubricView | null
  selectedRubricId: string | null
  improvements: PitchImprovement[]
  visibleOutputFields: ReportOutputField[]
  onReportSelect: (id: string) => void
  onRubricSelect: (id: string) => void
  onOpenProfile: () => void
  actionPlan?: ReactNode
}) {
  const [comparisonOpen, setComparisonOpen] = useState(false)
  const rubrics = reportRubrics(selectedReport)
  const strengths = selectedRubric ? rubricStrengthItems(selectedRubric) : reportStrengthItems(selectedReport)
  const concerns = selectedRubric ? rubricConcernItems(selectedRubric) : reportConcernItems(selectedReport)
  const actions = selectedRubric ? rubricActionItems(selectedRubric) : reportActionItems(selectedReport)
  const biggestAsk = actions[0] || null
  const references = selectedRubric?.slideReferences.map(evidenceReferenceLabel).filter(Boolean) || []
  const selectedJudge = reviewerIdentity(selectedReport, selectedIndex)
  const judgeComment = firstText(selectedReport.comments, selectedReport.feedback_pros, selectedReport.feedback_cons)
  const showReasoning = visibleOutputFields.includes('reasoning')
  const showEvidence = visibleOutputFields.includes('evidence')
  const showRecommendations = visibleOutputFields.includes('recommendations')
  const showRisks = visibleOutputFields.includes('risks')
  const showOptionalSummary = (showEvidence && strengths.length > 0)
    || (showRisks && concerns.length > 0)
    || (showRecommendations && actions.length > 0)

  return <div className="min-w-0 @container space-y-5">
    <div className="flex min-w-0 items-center gap-1 overflow-x-auto rounded-[var(--radius-panel)] border border-border bg-card p-1.5" role="tablist" aria-label="Judge reports">
      {reports.map((report, index) => <Button key={report.evaluation_id} type="button" role="tab" aria-selected={report.evaluation_id === selectedReport.evaluation_id} variant={report.evaluation_id === selectedReport.evaluation_id ? 'outline' : 'ghost'} className="shrink-0" onClick={() => onReportSelect(report.evaluation_id)}>{reviewerIdentity(report, index).name} <span className={scoreTone(report.overall_score)}>{formatScore(report.overall_score)}</span></Button>)}
      <span className="ml-auto shrink-0 px-3 text-xs font-semibold text-muted-foreground">{selectedIndex + 1} of {reports.length}</span>
    </div>

    <section className="grid min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card @5xl:grid-cols-[18.75rem_minmax(0,1fr)]">
      <aside className="min-w-0 border-b border-border p-6 @5xl:border-b-0 @5xl:border-r">
        <div className="flex min-w-0 items-center gap-4"><ScoreRing score={selectedReport.overall_score} scale={10} size="size-24" /><div className="min-w-0"><h2 className="break-words text-[1.75rem] font-black leading-8 tracking-[-0.03em]">{selectedJudge.name}</h2><p className="mt-1 text-sm font-bold text-success">{selectedReport.pass_fail ? 'Would back it' : 'Would pass'}</p><p className="text-xs font-medium text-muted-foreground">Average of {rubrics.length} scores</p></div></div>
        <div className="mt-6 space-y-1"><p className="break-words text-sm font-bold">{selectedJudge.role}</p><p className="break-words text-sm font-medium leading-5 text-muted-foreground">{firstText(selectedReport.judge_personality, selectedReport.judge_expertise, 'Independent evaluation')}</p></div>
        {showReasoning && judgeComment ? <blockquote className="mt-5 text-base font-bold leading-6">“{judgeComment}”</blockquote> : null}
        {showRecommendations && biggestAsk ? <div className="mt-6 border-t border-border pt-5"><p className="text-xs font-semibold text-muted-foreground">Biggest ask</p><p className="mt-2 text-base font-bold leading-6">{biggestAsk}</p><p className="mt-4 text-xs font-semibold text-muted-foreground">From {selectedRubric?.name || 'this review'}</p></div> : null}
      </aside>

      <div className="min-w-0 p-6">
        <div className="flex items-center justify-between gap-4"><p className="text-xs font-bold text-muted-foreground">{selectedJudge.name}&apos;s scores</p><Button type="button" variant="link" size="sm" onClick={() => setComparisonOpen(true)}>Compare all judges</Button></div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 @5xl:grid-cols-5" role="tablist" aria-label="Evaluation categories">
          {rubrics.map(rubric => <Button key={rubric.id} type="button" role="tab" aria-selected={rubric.id === selectedRubricId} onClick={() => onRubricSelect(rubric.id)} variant="ghost" className={cn('h-auto min-h-16 justify-start whitespace-normal rounded-[var(--radius-control)] border px-2.5 py-2 text-left', rubric.id === selectedRubricId ? 'border-foreground bg-muted/40' : 'border-transparent hover:bg-muted/40')}><ScoreRing score={rubric.score} scale={10} size="size-[42px]" /><span className="text-xs font-bold leading-4">{rubric.name}</span></Button>)}
        </div>
        {selectedRubric ? <div className="mt-4 border-t border-border pt-5">
          <p className="text-xs font-semibold text-muted-foreground">{selectedRubric.name} · {recommendationLabel(selectedRubric.recommendation) || scoreLabel(selectedRubric.score)}</p>
          {showReasoning && selectedRubric.takeaway ? <h3 className="mt-2 max-w-4xl text-xl font-bold leading-7">{selectedRubric.takeaway}</h3> : null}
          {showOptionalSummary ? <div className="mt-5 grid gap-5 md:grid-cols-3">
            {showEvidence && strengths.length ? <div><p className="text-xs font-bold text-success">Strengths</p><p className="mt-2 text-sm font-medium leading-5">{strengths[0]}</p></div> : null}
            {showRisks && concerns.length ? <div className="border-border md:border-l md:pl-5"><p className="text-xs font-bold text-destructive">Concerns</p><p className="mt-2 text-sm font-medium leading-5">{concerns[0]}</p></div> : null}
            {showRecommendations && actions.length ? <div className="border-border md:border-l md:pl-5"><p className="text-xs font-bold">Actions</p><p className="mt-2 text-sm font-medium leading-5">{actions[0]}</p></div> : null}
          </div> : null}
          <div className="mt-5 border-t border-border pt-4"><p className="text-xs font-bold text-muted-foreground">Sub-scores</p><div className="mt-3 grid gap-x-8 gap-y-3.5 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(selectedRubric.criterionScores).map(([name, score]) => <div key={name} className="grid grid-cols-[minmax(0,1fr)_5rem_2rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_2rem] xl:grid-cols-[minmax(0,1fr)_7rem_2rem]"><span className="truncate text-xs font-semibold text-muted-foreground">{humanizeKey(name)}</span><span aria-hidden="true" className="h-1.5 overflow-hidden rounded-full bg-border"><span className="block h-full min-w-0 rounded-full bg-foreground" style={{ width: `${scorePercent(score, 10)}%` }} /></span><strong className="text-right text-xs tabular-nums">{formatScore(score)}</strong></div>)}</div></div>
          <div className="mt-5 flex flex-wrap gap-2">{showEvidence && references.length ? <Button type="button" variant="outline">Evidence · {references.join(', ')}</Button> : null}<Button type="button" variant="outline" onClick={onOpenProfile}>Judge profile</Button></div>
        </div> : null}
      </div>
    </section>

    {actionPlan || (showRecommendations && improvements.length ? (
      <section aria-labelledby="action-plan-heading">
        <h2 id="action-plan-heading" className="text-2xl font-bold">Action plan</h2>
        <p className="mt-1 text-sm font-medium text-muted-foreground">What to change before your next version, most important first. Missing evidence means it was not shown in this submission.</p>
        <ol className="mt-4 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card divide-y divide-border">
          {improvements.map((improvement, index) => (
            <li key={improvement.id} className="grid gap-4 p-5 sm:grid-cols-[2rem_minmax(0,1fr)_minmax(10rem,0.35fr)_2rem] sm:items-center">
              <span className="text-2xl font-bold">{index + 1}</span>
              <div>
                <p className="text-sm font-bold">{improvement.action}</p>
                {improvement.reason ? <p className="mt-1 text-sm font-medium leading-5 text-muted-foreground"><span className="text-foreground">Why: </span>{improvement.reason}</p> : null}
                {improvement.nextStep ? <p className="mt-1 text-sm font-medium leading-5 text-muted-foreground"><span className="text-foreground">Try next: </span>{improvement.nextStep}</p> : null}
              </div>
              <div>
                <p className={cn('text-xs font-bold', improvement.priority === 'High' ? 'text-destructive' : 'text-foreground')}>{improvement.priority} priority</p>
                <p className="mt-1 text-xs font-semibold text-muted-foreground">{improvement.focus ? `${improvement.focus} · ` : ''}{improvement.categoryName}</p>
                {showEvidence && improvement.slideReferences.length ? <p className="mt-1 text-xs font-semibold text-muted-foreground">{improvement.slideReferences.map(evidenceReferenceLabel).filter(Boolean).join(' · ')}</p> : null}
              </div>
              <span className="grid size-8 place-items-center rounded-full bg-primary text-primary-foreground"><ArrowUpRight className="size-4" /></span>
            </li>
          ))}
        </ol>
      </section>
    ) : null)}
    {comparisonOpen ? <JudgeComparisonDialog reports={reports} onClose={() => setComparisonOpen(false)} /> : null}
  </div>
}

export function EvaluationResultsView({
  reports,
  panelSummary,
  selectedReportId,
  onReportSelect,
  header,
  actionPlan,
}: {
  reports: EvaluationResultsReport[]
  /** A Jev question-panel report's deck summary: shows the summary-first view. */
  panelSummary?: PanelSummary | null
  selectedReportId?: string | null
  onReportSelect?: (reportId: string) => void
  header?: ReactNode
  actionPlan?: ReactNode
}) {
  const [internalReportId, setInternalReportId] = useState<string | null>(reports[0]?.evaluation_id || null)
  const activeReportId = selectedReportId || internalReportId || reports[0]?.evaluation_id || null
  const selectedIndex = Math.max(0, reports.findIndex((report) => report.evaluation_id === activeReportId))
  const selectedReport = reports[selectedIndex] || reports[0] || null
  const selectedRubrics = useMemo(() => selectedReport ? reportRubrics(selectedReport) : [], [selectedReport])
  const [selectedRubricId, setSelectedRubricId] = useState<string | null>(selectedRubrics[0]?.id || null)
  const [profileOpen, setProfileOpen] = useState(false)
  const [panelProfileId, setPanelProfileId] = useState<string | null>(null)
  const [panelComparisonOpen, setPanelComparisonOpen] = useState(false)
  const { visibleOutputFields, toggleOutputField } = useReportDisplayPreferences()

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
  const judgeOwned = reports.some(isJudgeOwnedReportPayload)
  const sharedRubrics = useMemo(() => reports[0] ? reportRubrics(reports[0]) : [], [reports])
  const pitchImprovements = useMemo(() => judgeOwned ? buildPitchImprovementPlan(reports.filter(isJudgeOwnedReportPayload)) : [], [judgeOwned, reports])
  const passCount = reports.filter((report) => report.pass_fail).length
  const average = reports.length ? reports.reduce((sum, report) => sum + report.overall_score, 0) / reports.length : null

  const selectReport = (reportId: string) => {
    setInternalReportId(reportId)
    onReportSelect?.(reportId)
  }

  if (!reports.length) {
    return (
      <ContentState kind="empty" level={2} title="Evaluation report" description="No evaluations have been generated yet." />
    )
  }

  if (judgeOwned && panelSummary) {
    const profileIndex = reports.findIndex((report) => report.evaluation_id === panelProfileId)
    return <>
      {header}
      <div className="space-y-5">
        <ReportDisplayControls visibleFields={visibleOutputFields} onToggle={toggleOutputField} />
        <PanelReport
          summary={panelSummary}
          reports={reports}
          visibleOutputFields={visibleOutputFields}
          onOpenProfile={setPanelProfileId}
          onCompare={() => setPanelComparisonOpen(true)}
          footer={actionPlan}
        />
      </div>
      {profileIndex >= 0 ? <JudgeProfileDialog report={reports[profileIndex]} index={profileIndex} onClose={() => setPanelProfileId(null)} /> : null}
      {panelComparisonOpen ? <JudgeComparisonDialog reports={reports} note="The panel score is the mean of the judges' averages." onClose={() => setPanelComparisonOpen(false)} /> : null}
    </>
  }

  if (judgeOwned && selectedReport) {
    return <>
      {header}
      <div className="space-y-5">
        <ReportDisplayControls visibleFields={visibleOutputFields} onToggle={toggleOutputField} />
        <JudgeOwnedResults
          reports={reports}
          selectedReport={selectedReport}
          selectedIndex={selectedIndex}
          selectedRubric={selectedRubric}
          selectedRubricId={selectedRubricId}
          improvements={pitchImprovements}
          visibleOutputFields={visibleOutputFields}
          onReportSelect={selectReport}
          onRubricSelect={setSelectedRubricId}
          onOpenProfile={() => setProfileOpen(true)}
          actionPlan={actionPlan}
        />
      </div>
      {profileOpen ? <JudgeProfileDialog report={selectedReport} index={selectedIndex} onClose={() => setProfileOpen(false)} /> : null}
    </>
  }

  return (
    <div className="min-w-0 @container space-y-4 sm:space-y-5">
      <section className="min-w-0 overflow-hidden rounded-[var(--radius-panel)] bg-card p-3 border border-border sm:p-4">
        <h2 className="text-xl font-semibold sm:text-2xl">{judgeOwned ? 'Judge opinions' : 'Evaluation report'}</h2>
        {header}
        {judgeOwned ? (
          <div className="mt-4 rounded-[var(--radius-card)] border border-border bg-muted p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-base font-semibold">Pitch Deck <Badge variant="outline" className="ml-2">Default template</Badge></div>
                <p className="mt-1 text-xs font-semibold text-muted-foreground">10 default judges · 5 categories · one decimal · no panel aggregate</p>
              </div>
              <span className="rounded-full bg-card px-3 py-1.5 text-xs font-semibold text-muted-foreground">1.0–10.0</span>
            </div>
          </div>
        ) : null}
        {judgeOwned ? <PitchImprovementPlan improvements={pitchImprovements} /> : null}
        {judgeOwned ? (
          <div role="tablist" aria-label="Evaluation categories" className="mt-4 flex max-w-full gap-2 overflow-x-auto pb-1">
            {sharedRubrics.map((rubric) => (
              <Button
                key={rubric.id}
                type="button"
                role="tab"
                aria-selected={rubric.id === selectedRubricId}
                variant={rubric.id === selectedRubricId ? 'default' : 'outline'}
                className="h-auto min-h-11 shrink-0 rounded-full"
                onClick={() => setSelectedRubricId(rubric.id)}
              >
                {rubric.name}
              </Button>
            ))}
          </div>
        ) : null}
        <div className={cn('flex flex-col gap-3 border-b border-border pb-4 2xl:flex-row 2xl:items-center 2xl:justify-between', 'mt-4')}>
          <div role="group" aria-label="Judge reports" className="flex min-w-0 max-w-full flex-wrap gap-2">
            {reports.map((report, index) => (
              <ResultPill
                key={report.evaluation_id}
                active={report.evaluation_id === selectedReport?.evaluation_id}
                onClick={() => selectReport(report.evaluation_id)}
              >
                {reviewerName(report, index)} {formatScore(
                  judgeOwned
                    ? reportRubrics(report).find((rubric) => rubric.id === selectedRubricId)?.score
                    : report.overall_score,
                  judgeOwned ? 10 : undefined
                )}
              </ResultPill>
            ))}
          </div>
          <div className={cn('grid min-w-0 shrink-0 grid-cols-2 gap-2', judgeOwned ? 'sm:grid-cols-4' : 'sm:grid-cols-5')}>
            {(judgeOwned ? [
              ['Template', 'Pitch Deck'],
              ['Judges', reports.length],
              ['Scale', '1.0–10.0'],
              ['Categories', selectedRubrics.length],
            ] : [
              ['Report', reportModeLabel(selectedReport)],
              ['Judges', reports.length],
              ['Avg', formatScore(average)],
              ['Pass', reports.length ? `${Math.round((passCount / reports.length) * 100)}%` : '-'],
              ['Rubrics', selectedRubrics.length],
            ]).map(([label, value]) => (
              <div key={label} className="min-w-0 rounded-[var(--radius-card)] bg-muted px-3 py-2">
                <div className="text-[10px] font-semibold uppercase text-muted-foreground">{label}</div>
                <div className="mt-0.5 break-words text-base font-semibold">{value}</div>
              </div>
            ))}
          </div>
        </div>

        {selectedReport ? (
          <>
            <div className="mt-3 2xl:hidden">
              <CompactJudgeSummary report={selectedReport} index={selectedIndex} rubric={judgeOwned ? selectedRubric : null} onOpenProfile={() => setProfileOpen(true)} />
            </div>

            <div className="mt-3 grid min-w-0 gap-3 2xl:mt-4 @5xl:grid-cols-[minmax(0,0.6fr)_minmax(0,1.4fr)] 2xl:gap-4">
              <div className="hidden space-y-3 self-start 2xl:block">
                <JudgeScoreCard report={selectedReport} index={selectedIndex} rubric={judgeOwned ? selectedRubric : null} />
                <JudgeProfileCard report={selectedReport} index={selectedIndex} onOpenProfile={() => setProfileOpen(true)} />
              </div>

              <div className="@container min-w-0">
                <div role="group" aria-label="Report rubrics" className="grid gap-3 @xl:grid-cols-2 @4xl:grid-cols-3">
                  {selectedRubrics.map((rubric) => (
                    <RubricCard
                      key={rubric.id}
                      rubric={rubric}
                      selected={rubric.id === selectedRubric?.id}
                      onClick={() => setSelectedRubricId(rubric.id)}
                    />
                  ))}
                </div>
                {selectedRubric ? <RubricDetail rubric={selectedRubric} /> : <ContentState kind="empty" level={3} title="Rubrics" description="No rubric breakdown was returned for this report." />}
              </div>
            </div>

            <div className="mt-3 rounded-[var(--radius-panel)] bg-muted p-3.5 border border-border sm:mt-4 sm:p-4">
              <div className="text-xs font-semibold uppercase text-muted-foreground">Judge comment</div>
              <p className="mt-2 max-w-[1180px] break-words text-sm font-semibold leading-6 text-foreground sm:text-base sm:font-semibold sm:leading-7">
                {selectedReport.comments || selectedReport.feedback_cons || selectedReport.feedback_pros || 'No comment returned.'}
              </p>
            </div>

            <div className="mt-4 grid gap-3 @3xl:grid-cols-3">
              <div className="min-w-0 rounded-[var(--radius-card)] bg-card p-3.5 border border-border lg:p-4">
                <TextList title="Strengths" items={reportStrengthItems(selectedReport).slice(0, 2)} titleClassName="text-success" />
              </div>
              <div className="min-w-0 rounded-[var(--radius-card)] bg-card p-3.5 border border-border lg:p-4">
                <TextList title="Concerns" items={reportConcernItems(selectedReport).slice(0, 2)} titleClassName="text-warning-foreground" />
              </div>
              <div className="min-w-0 rounded-[var(--radius-card)] bg-card p-3.5 border border-border lg:p-4">
                <TextList title="Actions" items={reportActionItems(selectedReport).slice(0, 2)} action />
              </div>
            </div>
          </>
        ) : null}
      </section>

      {reports.some(report => reportRubrics(report).length > 0) ? <details className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card">
        <summary className="min-h-11 cursor-pointer rounded-[var(--radius-panel)] p-4 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">Compare all judges</summary>
        <JudgeComparison reports={reports} />
      </details> : null}
      {selectedReport && profileOpen ? (
        <JudgeProfileDialog report={selectedReport} index={selectedIndex} onClose={() => setProfileOpen(false)} />
      ) : null}
    </div>
  )
}

'use client'

import { useMemo } from 'react'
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
  type PitchImprovement,
} from '@/lib/evaluation/reports/results-view'
import {
  distinctItems,
  findingTakeaway,
  founderVerdict,
  judgeAverage,
  judgeLean,
  STRONG_CATEGORY_SCORE,
} from '@/lib/evaluation/reports/founder-summary'
import { ScoreRing } from './score-ring'

type JudgeIdentity = { name: string; role: string | null }

function verdictLine(reports: EvaluationResultsReport[]) {
  const verdict = founderVerdict(reports)
  if (verdict.judges === 0) return 'No area could be scored yet.'
  if (verdict.backers === 0) return `None of the ${verdict.judges} judges would back this pitch yet.`
  return `${verdict.backers} of ${verdict.judges} judges would back this pitch today.`
}

// One sentence per area: the judge's own finding when there is one, otherwise
// the first strength for a strong area or the first concern for a weaker one.
function areaFinding(rubric: RubricView) {
  const actions = rubricActionItems(rubric)
  const takeaway = findingTakeaway(rubric, actions)
  if (takeaway) return takeaway
  const strong = typeof rubric.score === 'number' && rubric.score >= STRONG_CATEGORY_SCORE
  const items = strong ? rubric.strengths.concat(rubricStrengthItems(rubric)) : rubric.concerns.concat(rubricConcernItems(rubric))
  return distinctItems(items, actions)[0] || null
}

export function JudgeOwnedReport({ reports, identities, selectedReport, improvements, showReasoning, onReportSelect, onOpenProfile }: {
  reports: EvaluationResultsReport[]
  identities: JudgeIdentity[]
  selectedReport: EvaluationResultsReport
  improvements: PitchImprovement[]
  showReasoning: boolean
  onReportSelect: (id: string) => void
  onOpenProfile: () => void
}) {
  const summary = useMemo(() => verdictLine(reports), [reports])
  const selectedIndex = Math.max(0, reports.findIndex((report) => report.evaluation_id === selectedReport.evaluation_id))
  const identity = identities[selectedIndex]
  const backs = judgeLean(selectedReport).backs
  const areas = reportRubrics(selectedReport)

  return (
    <section aria-labelledby="report-summary" className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card">
      <div className="p-6">
        <h2 id="report-summary" className="text-2xl font-bold tracking-[-0.01em]">{summary}</h2>
        <div className="mt-4 flex min-w-0 flex-wrap gap-2" role="group" aria-label="Judge reports">
          {reports.map((report, index) => {
            const selected = report.evaluation_id === selectedReport.evaluation_id
            return (
              <Button key={report.evaluation_id} type="button" variant="ghost" aria-pressed={selected} onClick={() => onReportSelect(report.evaluation_id)} className={cn('h-auto gap-2.5 rounded-full py-1.5 pl-1.5 pr-4', selected ? 'bg-muted' : 'text-muted-foreground')}>
                <ScoreRing score={judgeAverage(report)} scale={10} size="size-[42px]" />
                <span className="text-sm font-bold">{identities[index].name}</span>
              </Button>
            )
          })}
        </div>
      </div>

      <div className="grid min-w-0 gap-6 border-t border-border p-6 @4xl:grid-cols-[14rem_minmax(0,1fr)]">
        <div className="min-w-0">
          <ScoreRing score={judgeAverage(selectedReport)} scale={10} size="size-32" />
          <p className="mt-4 text-xl font-black tracking-[-0.02em]">{identity.name}</p>
          <p className="text-sm font-medium text-muted-foreground">{firstText(identity.role, selectedReport.judge_title, 'Judge')}</p>
          <p className={cn('mt-2 text-sm font-bold', backs ? 'text-success' : 'text-foreground')}>{backs ? 'Would back this pitch' : 'Not convinced yet'}</p>
          <Button type="button" variant="link" size="sm" className="mt-1 h-auto px-0 text-muted-foreground" onClick={onOpenProfile}>About this judge</Button>
        </div>

        <ul className="min-w-0 divide-y divide-border" aria-label={`${identity.name}'s scores by area`}>
          {areas.map((area) => {
            const finding = showReasoning ? areaFinding(area) : null
            return (
              <li key={area.id} className="py-3.5 first:pt-0 last:pb-0">
                <div className="grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-x-4 gap-y-1.5 @2xl:grid-cols-[11rem_minmax(0,1fr)_2.5rem]">
                  <span className="text-sm font-bold">{area.name}</span>
                  <span aria-hidden="true" className="order-last col-span-2 h-1.5 overflow-hidden rounded-full bg-border @2xl:order-none @2xl:col-span-1">
                    <span className={cn('block h-full rounded-full', typeof area.score === 'number' && area.score >= STRONG_CATEGORY_SCORE ? 'bg-primary' : 'bg-foreground/70')} style={{ width: `${scorePercent(area.score, 10)}%` }} />
                  </span>
                  <strong className="text-right text-sm tabular-nums">{formatScore(area.score)}</strong>
                </div>
                {finding ? <p className="mt-1.5 text-sm font-medium leading-5 text-muted-foreground @2xl:pl-[12rem]">{finding}</p> : null}
              </li>
            )
          })}
        </ul>
      </div>

      {improvements.length ? (
        <div className="border-t border-border p-6">
          <h2 id="action-plan" className="text-lg font-bold">What to fix before your next version</h2>
          <ol className="mt-3 space-y-3">
            {improvements.map((improvement, index) => (
              <li key={improvement.id} className="grid grid-cols-[1.5rem_minmax(0,1fr)] gap-2 text-sm leading-5">
                <span className="font-bold tabular-nums text-muted-foreground">{index + 1}.</span>
                <div className="min-w-0">
                  <p className="font-bold">{improvement.action} <span className="font-medium text-muted-foreground">· {improvement.categoryName}</span></p>
                  {improvement.nextStep || improvement.reason ? <p className="mt-0.5 font-medium text-muted-foreground">{improvement.nextStep || improvement.reason}</p> : null}
                </div>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  )
}

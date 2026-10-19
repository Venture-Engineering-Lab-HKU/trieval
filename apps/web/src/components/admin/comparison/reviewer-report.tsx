import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import type { ReviewerResult } from '@/lib/workspace/comparison/contracts'
import { compactFeedback, getCriterionRows, formatCriterionLabel, formatScore } from '@/lib/workspace/comparison/read'

export function OverallDeckScorePanel({
  score,
  passCount,
  failCount,
  assignmentCount,
  failedCount,
}: {
  score?: number | null
  passCount: number
  failCount: number
  assignmentCount: number
  failedCount: number
}) {
  return (
    <section className="rounded-[var(--radius-panel)] bg-primary p-5 text-primary-foreground">
      <div className="text-sm font-semibold text-primary-foreground/55">Deck average</div>
      <div className="mt-5 flex justify-center">
        <ScoreDonut score={score || 0} sizeClassName="size-40" valueClassName="text-4xl" />
      </div>
      <div className="mt-5 grid min-w-0 grid-cols-2 gap-2">
        <DarkMetric label="Pass" value={passCount} />
        <DarkMetric label="Review" value={failCount} />
        <DarkMetric label="Jobs" value={assignmentCount} />
        <DarkMetric label="Failed" value={failedCount} />
      </div>
    </section>
  )
}

function DarkMetric({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-[var(--radius-control)] bg-card/10 px-3 py-2">
      <div className="text-[11px] font-semibold uppercase text-primary-foreground/55">{label}</div>
      <div className="mt-1 text-lg font-semibold text-primary-foreground">{value}</div>
    </div>
  )
}

export function ReportGraphPanel({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <section className="rounded-[var(--radius-panel)] bg-muted/40 p-5">
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mt-1 text-xs font-semibold leading-5 text-muted-foreground">{subtitle}</p>
      <div className="mt-4">{children}</div>
    </section>
  )
}

export function EvaluationReportWorkspace({ evaluation }: { evaluation: ReviewerResult }) {
  return (
    <section className="@container min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-5">
      <div className="flex flex-col gap-4 border-b border-border pb-5 @3xl:flex-row @3xl:items-center @3xl:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-semibold">{evaluation.judgeName}</h3>
            <Badge variant={evaluation.passFail ? 'secondary' : 'outline'} className="rounded-full px-3 py-1 font-semibold">
              {evaluation.passFail ? 'Recommended' : 'Needs review'}
            </Badge>
            <Badge variant="outline" className="rounded-full px-3 py-1 font-semibold">
              {evaluation.recommendVote ? `Vote ${evaluation.recommendVote}` : 'No vote'}
            </Badge>
          </div>
          <p className="mt-1 max-w-3xl text-sm font-semibold text-muted-foreground">{evaluation.judgeSubtitle}</p>
        </div>
        {evaluation.createdAt ? (
          <div className="text-xs font-bold text-muted-foreground">{new Date(evaluation.createdAt).toLocaleString()}</div>
        ) : null}
      </div>

      <div className="pt-5">
        <EvaluationSummary evaluation={evaluation} />
        <div className="grid min-w-0 gap-4 @4xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] @4xl:items-start">
          <ReviewerScorePanel evaluation={evaluation} />
          <div className="space-y-4">
            <CriteriaOverview scores={evaluation.criterionScores} />
            <div className="grid min-w-0 gap-4 @4xl:grid-cols-3">
              <ReportText title="Strengths" value={evaluation.pros || evaluation.comments} />
              <ReportText title="Concerns" value={evaluation.cons} />
              <ReportText title="Recommendations" value={evaluation.recommendations} />
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

function EvaluationSummary({ evaluation }: { evaluation: ReviewerResult }) {
  const rows = getCriterionRows(evaluation.criterionScores)
  const strongest = rows[0]
  const weakest = rows[rows.length - 1]
  const average = rows.length
    ? rows.reduce((sum, [, value]) => sum + Number(value), 0) / rows.length
    : null

  return (
    <section className="mb-4 rounded-[var(--radius-panel)] bg-muted/40 p-4">
      <div className="text-sm font-semibold text-muted-foreground">Evaluation summary</div>
      <div className="mt-3 grid min-w-0 gap-3 @xl:grid-cols-2 @4xl:grid-cols-4">
        <MetricSummary label="Decision" value={evaluation.passFail ? 'Recommended' : 'Not recommended'} />
        <MetricSummary label="Criteria average" value={formatScore(average)} />
        <MetricSummary label="Strongest signal" value={strongest ? formatCriterionLabel(strongest[0]) : '-'} />
        <MetricSummary label="Needs review" value={weakest ? formatCriterionLabel(weakest[0]) : '-'} />
      </div>
    </section>
  )
}

function ReviewerScorePanel({ evaluation }: { evaluation: ReviewerResult }) {
  return (
    <div className="rounded-[var(--radius-panel)] bg-primary p-6 text-primary-foreground">
      <div className="text-sm font-semibold text-primary-foreground/55">Overall score</div>
      <div className="mt-5 flex justify-center">
        <ScoreDonut score={evaluation.overallScore} sizeClassName="size-44" valueClassName="text-5xl" />
      </div>
      <Badge className="mt-5 bg-primary text-success hover:bg-primary">
        {evaluation.passFail ? 'Recommended' : 'Not recommended'}
      </Badge>
      <div className="mt-5 space-y-2 text-sm font-bold text-primary-foreground/70">
        <div>{evaluation.judgeName}</div>
        <div>{evaluation.judgeSubtitle}</div>
      </div>
    </div>
  )
}

function CriteriaOverview({ scores }: { scores?: Record<string, number> | null }) {
  const rows = getCriterionRows(scores).slice(0, 6)

  if (rows.length === 0) {
    return (
      <div className="rounded-[var(--radius-panel)] bg-muted/40 p-5">
        <div className="text-sm font-semibold text-muted-foreground">Criteria scores</div>
        <p className="mt-2 text-sm font-semibold text-muted-foreground">No criterion breakdown is available for this report.</p>
      </div>
    )
  }

  return (
    <div className="rounded-[var(--radius-panel)] bg-muted/40 p-5">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-muted-foreground">Criteria scores</div>
        <div className="text-xs font-bold text-muted-foreground">out of 10</div>
      </div>
      <div className="mt-5 grid min-w-0 gap-3 @lg:grid-cols-2 xl:grid-cols-3">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-h-24 items-center gap-4 rounded-[var(--radius-panel)] bg-card p-4">
            <ScoreDonut score={Number(value)} sizeClassName="size-16 shrink-0" valueClassName="text-base" />
            <div className="min-w-0">
              <div className="break-words text-sm font-semibold capitalize text-foreground">
                {formatCriterionLabel(label)}
              </div>
              <div className="mt-1 text-xs font-bold text-muted-foreground">
                {Number(value) >= 7 ? 'Strong signal' : Number(value) >= 5 ? 'Moderate signal' : 'Needs review'}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function ScoreDonut({
  score,
  sizeClassName,
  valueClassName,
}: {
  score: number
  sizeClassName: string
  valueClassName: string
}) {
  const safeScore = Number.isFinite(score) ? Math.max(0, Math.min(10, score)) : 0
  const degrees = safeScore * 36

  return (
    <div
      role="img"
      aria-label={`Score ${safeScore.toFixed(1)} out of 10`}
      className={`grid min-w-0 place-items-center rounded-full ${sizeClassName}`}
      style={{ background: `conic-gradient(var(--primary) 0deg ${degrees}deg, color-mix(in srgb, var(--card) 16%, transparent) ${degrees}deg 360deg)` }}
    >
      <div className="grid min-w-0 size-[72%] place-items-center rounded-full bg-primary text-primary-foreground">
        <div className={`font-semibold leading-none ${valueClassName}`}>{safeScore.toFixed(1)}</div>
      </div>
    </div>
  )
}

function MetricSummary({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-card p-3">
      <div className="text-xs font-semibold uppercase text-muted-foreground">{label}</div>
      <div className="mt-1 break-words text-sm font-semibold capitalize text-foreground">{value}</div>
    </div>
  )
}

function ReportText({ title, value }: { title: string; value?: string | null }) {
  return (
    <section className="min-h-36 rounded-[var(--radius-panel)] bg-muted/40 p-5">
      <div className="text-xs font-semibold uppercase text-muted-foreground">{title}</div>
      <p className="mt-3 text-sm font-semibold leading-6 text-foreground">
        {compactFeedback(value, 420)}
      </p>
    </section>
  )
}

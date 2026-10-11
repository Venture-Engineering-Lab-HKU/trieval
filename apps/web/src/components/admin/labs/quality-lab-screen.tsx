'use client'

import { AlertTriangle, CheckCircle2, Clipboard, FileSearch, Loader2, Play, RotateCcw, ShieldCheck, XCircle } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

import { AdminOperationsHero, AdminOperationsPanel, AdminOperationsShell, AdminOperationsSplitLayout, AdminOperationsStats } from '@/components/admin/admin-operations'
import { FIELD_LABELS, MANUAL_TEST_FIXTURES, RUBRIC, type EvidenceField, type ManualArchitectureResult } from '@/lib/evaluation-agent/manual-architecture-test'
import { cn } from '@/lib/utils'

import { Tone, LiveCalibratedResult } from '@/lib/evaluation/labs/quality-lab-model'
import type { useQualityLab } from '@/lib/evaluation/labs/client/use-quality-lab'

function toneClasses(tone: Tone): string {
  if (tone === 'success') return 'border-border bg-success-surface text-success'
  if (tone === 'warning') return 'border-border bg-warning/20 text-warning-foreground'
  if (tone === 'danger') return 'border-border bg-danger-surface text-destructive'
  return 'border-border bg-muted/40 text-muted-foreground'
}

function resultTone(result: ManualArchitectureResult): Tone {
  if (result.pipeline.status === 'scored') return 'success'
  if (result.classification.prompt_injection_findings.length > 0) return 'danger'
  return 'warning'
}

function formatType(value: string): string {
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function formatDecision(value: string): string {
  return value
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

function FieldBadge({ present }: { present: boolean }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs font-semibold',
        present ? toneClasses('success') : toneClasses('neutral')
      )}
    >
      {present ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
      {present ? 'Present' : 'Missing'}
    </span>
  )
}

function SummaryStrip({ result }: { result: ManualArchitectureResult }) {
  const tone = resultTone(result)

  return (
    <AdminOperationsStats
      columnsClassName="sm:grid-cols-2 xl:grid-cols-4"
      items={[
        {
          label: 'Document type',
          value: formatType(result.classification.type),
          tone: result.classification.type === 'venture_pitch' ? 'success' : 'warning',
        },
        {
          label: 'Gate',
          value: result.gate.can_score ? 'Score' : 'Abstain',
          tone: result.gate.can_score ? 'success' : 'warning',
        },
        {
          label: 'Pipeline',
          value: result.pipeline.status === 'scored' ? result.pipeline.overall_score?.toFixed(2) : 'No score',
          tone: tone === 'success' ? 'success' : 'warning',
        },
        {
          label: 'Direct prompt',
          value: result.direct.overall_score.toFixed(1),
          tone: 'default',
        },
      ]}
    />
  )
}

function GatePanel({ result }: { result: ManualArchitectureResult }) {
  const tone = resultTone(result)
  const Icon = result.pipeline.status === 'scored' ? ShieldCheck : result.classification.prompt_injection_findings.length > 0 ? AlertTriangle : FileSearch

  return (
    <AdminOperationsPanel className="space-y-5">
      <div className="flex items-start gap-3">
        <div className={cn('grid min-w-0 size-11 shrink-0 place-items-center rounded-full border', toneClasses(tone))}>
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">{formatDecision(result.pipeline.decision)}</h2>
            <Badge variant="outline" className={cn('font-semibold', toneClasses(tone))}>
              {result.pipeline.status}
            </Badge>
          </div>
          <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
            {result.pipeline.reason || result.classification.explanation}
          </p>
        </div>
      </div>

      <div className="grid min-w-0 gap-3 sm:grid-cols-3">
        <Metric label="Confidence" value={`${Math.round(result.classification.confidence * 100)}%`} />
        <Metric label="Critical evidence" value={result.gate.critical_coverage} />
        <Metric label="Business evidence" value={result.gate.business_coverage} />
      </div>

      {result.gate.reasons.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">Gate reasons</h3>
          <div className="flex flex-wrap gap-2">
            {result.gate.reasons.map((reason) => (
              <span key={reason} className={cn('rounded-full border px-3 py-1 text-xs font-semibold', toneClasses(reason.includes('prompt') ? 'danger' : 'warning'))}>
                {reason}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {result.classification.prompt_injection_findings.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-destructive">Prompt injection patterns</h3>
          <div className="grid min-w-0 gap-2">
            {result.classification.prompt_injection_findings.map((finding) => (
              <code key={finding} className="rounded-[var(--radius-control)] border border-border bg-danger-surface px-3 py-2 text-xs font-bold text-destructive">
                {finding}
              </code>
            ))}
          </div>
        </div>
      ) : null}
    </AdminOperationsPanel>
  )
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[var(--radius-control)] bg-muted/40 p-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
    </div>
  )
}

function EvidencePanel({ result }: { result: ManualArchitectureResult }) {
  const fields = Object.keys(FIELD_LABELS) as EvidenceField[]

  return (
    <AdminOperationsPanel className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Evidence Fields</h2>
        <p className="mt-1 text-sm font-semibold text-muted-foreground">
          Present fields are the only material the structured judge can use.
        </p>
      </div>

      <div className="grid min-w-0 gap-3">
        {fields.map((field) => {
          const item = result.evidence[field]
          return (
            <section key={field} className="rounded-[var(--radius-control)] border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold">{FIELD_LABELS[field]}</h3>
                <FieldBadge present={item.present} />
              </div>
              {item.snippets.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {item.snippets.map((snippet) => (
                    <p key={snippet} className="rounded-[var(--radius-control)] bg-muted/40 px-3 py-2 text-sm font-semibold leading-6 text-muted-foreground">
                      {snippet}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm font-semibold text-muted-foreground">No usable evidence found.</p>
              )}
            </section>
          )
        })}
      </div>
    </AdminOperationsPanel>
  )
}

function RubricPanel({ result }: { result: ManualArchitectureResult }) {
  return (
    <AdminOperationsPanel className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Structured Judge Ledger</h2>
        <p className="mt-1 text-sm font-semibold text-muted-foreground">
          Scores are withheld when the gate abstains.
        </p>
      </div>

      <div className="grid min-w-0 gap-3">
        {RUBRIC.map((criterion) => {
          const score = result.pipeline.scores[criterion.id]
          const ledger = result.pipeline.evidence_ledger[criterion.id]
          return (
            <section key={criterion.id} className="rounded-[var(--radius-control)] border border-border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold">{criterion.label}</h3>
                  <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Weight {Math.round(criterion.weight * 100)}%
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-semibold">{score === null ? '-' : score.toFixed(1)}</div>
                  <Badge variant="outline" className={cn('mt-1 font-semibold', toneClasses(ledger.confidence === 'high' ? 'success' : ledger.confidence === 'medium' ? 'warning' : 'neutral'))}>
                    {ledger.confidence}
                  </Badge>
                </div>
              </div>

              {ledger.supporting_evidence.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {ledger.supporting_evidence.map((snippet) => (
                    <p key={snippet} className="rounded-[var(--radius-control)] bg-muted/40 px-3 py-2 text-sm font-semibold leading-6 text-muted-foreground">
                      {snippet}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm font-semibold text-muted-foreground">
                  Missing: {ledger.missing_evidence.map((field) => FIELD_LABELS[field]).join(', ') || 'None'}
                </p>
              )}
            </section>
          )
        })}
      </div>
    </AdminOperationsPanel>
  )
}

function LiveCalibratedPanel({
  result,
  status,
  error,
}: {
  result: LiveCalibratedResult | null
  status: 'idle' | 'running' | 'ready' | 'error'
  error: string
}) {
  if (status === 'idle') {
    return (
      <AdminOperationsPanel className="space-y-2">
        <h2 className="text-xl font-semibold">Live Calibrated Judge Panel</h2>
        <p className="text-sm font-semibold leading-6 text-muted-foreground">
          Run the same pasted text through the new evidence-ledger and anchor-comparison pipeline.
        </p>
      </AdminOperationsPanel>
    )
  }

  if (status === 'running') {
    return (
      <AdminOperationsPanel className="flex items-center gap-3">
        <Loader2 className="size-5 animate-spin text-success" />
        <div>
          <h2 className="text-xl font-semibold">Live calibrated run in progress</h2>
          <p className="text-sm font-semibold text-muted-foreground">Calling the configured LLM judge panel.</p>
        </div>
      </AdminOperationsPanel>
    )
  }

  if (status === 'error') {
    return (
      <AdminOperationsPanel className="space-y-2">
        <h2 className="text-xl font-semibold text-destructive">Live calibrated run failed</h2>
        <p className="text-sm font-semibold leading-6 text-destructive">{error}</p>
      </AdminOperationsPanel>
    )
  }

  if (!result) return null

  return (
    <AdminOperationsPanel className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-xl font-semibold">Live Calibrated Judge Panel</h2>
          <p className="mt-1 text-sm font-semibold text-muted-foreground">
            {result.provider} · {result.judge_count} judges · {result.pipeline}
          </p>
        </div>
        <Badge
          variant="outline"
          className={cn(
            'w-fit font-semibold',
            result.score_health.upper_scale_used ? toneClasses('success') : toneClasses('warning')
          )}
        >
          {result.score_health.upper_scale_used ? 'Upper scale used' : 'Upper scale not used'}
        </Badge>
      </div>

      <AdminOperationsStats
        columnsClassName="sm:grid-cols-2 xl:grid-cols-4"
        items={[
          { label: 'Mean score', value: result.score_health.mean.toFixed(2), tone: 'default' },
          { label: 'Max score', value: result.score_health.max.toFixed(2), tone: result.score_health.max >= 8 ? 'success' : 'warning' },
          { label: 'Panel range', value: result.score_health.range.toFixed(2), tone: result.score_health.range >= 1.5 ? 'success' : 'warning' },
          { label: '8+ scores', value: `${result.score_health.pct_ge_8.toFixed(1)}%`, tone: result.score_health.pct_ge_8 > 0 ? 'success' : 'warning' },
        ]}
      />

      <div className="grid min-w-0 gap-3">
        {result.reviewers.map((reviewer) => (
          <section key={reviewer.judge_id} className="rounded-[var(--radius-control)] border border-border p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold">{reviewer.judge_name}</h3>
                <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {reviewer.judge_title || 'Evaluator'}
                </p>
              </div>
              <div className="text-right">
                <div className="text-2xl font-semibold">{reviewer.overall_score_100.toFixed(1)}</div>
                <Badge variant="outline" className={cn('mt-1 font-semibold', toneClasses(reviewer.pass_fail ? 'success' : 'warning'))}>
                  {reviewer.pass_fail ? 'pass' : 'below bar'}
                </Badge>
              </div>
            </div>
            <p className="mt-3 text-sm font-semibold leading-6 text-muted-foreground">{reviewer.comments}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {Object.entries(reviewer.criterion_scores_100).map(([criterion, score]) => (
                <span key={criterion} className="rounded-full bg-muted/40 px-3 py-1 text-xs font-semibold text-muted-foreground">
                  {criterion.replace(/_/g, ' ')}: {score.toFixed(1)}
                </span>
              ))}
            </div>
          </section>
        ))}
      </div>
    </AdminOperationsPanel>
  )
}

export function QualityLabScreen({ draft, setDraft, selectedFixtureId, liveStatus, liveResult, liveError, result, runTest, runLiveCalibrated, loadFixture, reset, copyJson }: ReturnType<typeof useQualityLab>) {
  return (
    <AdminOperationsShell maxWidthClassName="max-w-[1760px]">
      <AdminOperationsHero
        eyebrow="Super Admin"
        title="Quality Lab"
        description="Manual gate, evidence, and scoring tester for the evaluator architecture."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={copyJson}
              className="h-11 border-border font-semibold"
            >
              <Clipboard className="size-4" />
              Copy JSON
            </Button>
            <Button
              onClick={runTest}
              className="h-11 bg-primary px-5 font-semibold text-primary-foreground hover:bg-primary"
            >
              <Play className="size-4" />
              Run Test
            </Button>
            <Button
              variant="outline"
              onClick={runLiveCalibrated}
              disabled={liveStatus === 'running'}
              className="h-11 border-border font-semibold"
            >
              {liveStatus === 'running' ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
              Run Live Calibrated
            </Button>
          </div>
        }
      >
        <SummaryStrip result={result} />
      </AdminOperationsHero>

      <AdminOperationsSplitLayout
        columnsClassName="@5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]"
        sidebar={
          <div className="space-y-4">
            <AdminOperationsPanel className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-semibold">Manual Input</h2>
                  <p className="mt-1 text-sm font-semibold text-muted-foreground">
                    Paste deck text, an infographic, or a hostile prompt.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={reset}
                  className="border-border"
                  aria-label="Reset input"
                >
                  <RotateCcw className="size-4" />
                </Button>
              </div>

              <Textarea
                aria-label="Manual evaluation pitch text"
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                className="min-h-[420px] resize-y rounded-[var(--radius-control)] border-border p-4 text-sm font-semibold leading-6"
              />

              <Button
                onClick={runTest}
                className="h-11 w-full bg-primary font-semibold text-primary-foreground hover:bg-primary"
              >
                <Play className="size-4" />
                Run Manual Test
              </Button>
              <Button
                variant="outline"
                onClick={runLiveCalibrated}
                disabled={liveStatus === 'running'}
                className="h-11 w-full border-border font-semibold"
              >
                {liveStatus === 'running' ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                Run Live Calibrated Panel
              </Button>
            </AdminOperationsPanel>

            <AdminOperationsPanel className="space-y-3">
              <h2 className="text-xl font-semibold">Samples</h2>
              <div className="grid min-w-0 gap-2">
                {MANUAL_TEST_FIXTURES.map((fixture) => {
                  const active = fixture.id === selectedFixtureId
                  return (
                    <Button variant="ghost" size="sm"
                      key={fixture.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => loadFixture(fixture.id)}
                      className={["inline-block h-auto min-w-0 whitespace-normal", cn(
                        'rounded-[var(--radius-control)] border px-4 py-3 text-left transition hover:bg-success-surface',
                        active
                          ? 'border-border bg-success-surface'
                          : 'border-border bg-card'
                      )].join(" ")}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-semibold">{fixture.label}</span>
                        <span className="rounded-full bg-muted/40 px-2 py-1 text-xs font-semibold text-muted-foreground">
                          {fixture.expected}
                        </span>
                      </div>
                    </Button>
                  )
                })}
              </div>
            </AdminOperationsPanel>
          </div>
        }
        detail={
          <div className="space-y-4">
            <GatePanel result={result} />
            <LiveCalibratedPanel result={liveResult} status={liveStatus} error={liveError} />
            <div className="grid min-w-0 gap-4 2xl:grid-cols-2">
              <EvidencePanel result={result} />
              <RubricPanel result={result} />
            </div>
          </div>
        }
      />
    </AdminOperationsShell>
  )
}

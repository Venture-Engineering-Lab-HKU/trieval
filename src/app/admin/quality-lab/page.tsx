'use client'

import { useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, Clipboard, FileSearch, Loader2, Play, RotateCcw, ShieldCheck, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import {
  AdminOperationsHero,
  AdminOperationsPanel,
  AdminOperationsShell,
  AdminOperationsSplitLayout,
  AdminOperationsStats,
} from '@/components/admin/admin-operations'
import {
  FIELD_LABELS,
  MANUAL_TEST_FIXTURES,
  RUBRIC,
  runManualArchitectureTest,
  type EvidenceField,
  type ManualArchitectureResult,
} from '@/lib/evaluation-agent/manual-architecture-test'
import { cn } from '@/lib/utils'

type Tone = 'success' | 'warning' | 'danger' | 'neutral'

type LiveCalibratedReviewer = {
  judge_id: string
  judge_name: string
  judge_title?: string
  overall_score: number
  overall_score_100: number
  pass_fail: boolean
  criterion_scores_100: Record<string, number>
  comments: string
  pros: string[]
  cons: string[]
  recommendations: string[]
}

type LiveCalibratedResult = {
  ok: boolean
  pipeline: string
  provider: string
  judge_count: number
  score_health: {
    mean: number
    max: number
    range: number
    pct_ge_7: number
    pct_ge_8: number
    upper_scale_used: boolean
  }
  reviewers: LiveCalibratedReviewer[]
}

function toneClasses(tone: Tone): string {
  if (tone === 'success') return 'border-[#b6df9c] bg-[#e2f6d5] text-[#163300]'
  if (tone === 'warning') return 'border-[#f1dc8a] bg-[#fff7d6] text-[#5a4700]'
  if (tone === 'danger') return 'border-[#efb8b8] bg-[#fff0f0] text-[#7a1d1d]'
  return 'border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] text-[#454745]'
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
        'inline-flex items-center gap-1 rounded-full border px-2 py-1 text-xs font-black',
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
        <div className={cn('grid size-11 shrink-0 place-items-center rounded-full border', toneClasses(tone))}>
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-black">{formatDecision(result.pipeline.decision)}</h2>
            <Badge variant="outline" className={cn('font-black', toneClasses(tone))}>
              {result.pipeline.status}
            </Badge>
          </div>
          <p className="mt-2 text-sm font-semibold leading-6 text-[#454745]">
            {result.pipeline.reason || result.classification.explanation}
          </p>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Confidence" value={`${Math.round(result.classification.confidence * 100)}%`} />
        <Metric label="Critical evidence" value={result.gate.critical_coverage} />
        <Metric label="Business evidence" value={result.gate.business_coverage} />
      </div>

      {result.gate.reasons.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-sm font-black uppercase tracking-wide text-[#454745]">Gate reasons</h3>
          <div className="flex flex-wrap gap-2">
            {result.gate.reasons.map((reason) => (
              <span key={reason} className={cn('rounded-full border px-3 py-1 text-xs font-black', toneClasses(reason.includes('prompt') ? 'danger' : 'warning'))}>
                {reason}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {result.classification.prompt_injection_findings.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-sm font-black uppercase tracking-wide text-[#7a1d1d]">Prompt injection patterns</h3>
          <div className="grid gap-2">
            {result.classification.prompt_injection_findings.map((finding) => (
              <code key={finding} className="rounded-[10px] border border-[#efb8b8] bg-[#fff0f0] px-3 py-2 text-xs font-bold text-[#7a1d1d]">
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
    <div className="rounded-[18px] bg-[#fbfcf8] p-4">
      <div className="text-xs font-black uppercase tracking-wide text-[#454745]">{label}</div>
      <div className="mt-2 text-2xl font-black">{value}</div>
    </div>
  )
}

function EvidencePanel({ result }: { result: ManualArchitectureResult }) {
  const fields = Object.keys(FIELD_LABELS) as EvidenceField[]

  return (
    <AdminOperationsPanel className="space-y-4">
      <div>
        <h2 className="text-xl font-black">Evidence Fields</h2>
        <p className="mt-1 text-sm font-semibold text-[#454745]">
          Present fields are the only material the structured judge can use.
        </p>
      </div>

      <div className="grid gap-3">
        {fields.map((field) => {
          const item = result.evidence[field]
          return (
            <section key={field} className="rounded-[18px] border border-[rgba(14,15,12,0.10)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-black">{FIELD_LABELS[field]}</h3>
                <FieldBadge present={item.present} />
              </div>
              {item.snippets.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {item.snippets.map((snippet) => (
                    <p key={snippet} className="rounded-[12px] bg-[#fbfcf8] px-3 py-2 text-sm font-semibold leading-6 text-[#454745]">
                      {snippet}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm font-semibold text-[#7a7f78]">No usable evidence found.</p>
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
        <h2 className="text-xl font-black">Structured Judge Ledger</h2>
        <p className="mt-1 text-sm font-semibold text-[#454745]">
          Scores are withheld when the gate abstains.
        </p>
      </div>

      <div className="grid gap-3">
        {RUBRIC.map((criterion) => {
          const score = result.pipeline.scores[criterion.id]
          const ledger = result.pipeline.evidence_ledger[criterion.id]
          return (
            <section key={criterion.id} className="rounded-[18px] border border-[rgba(14,15,12,0.10)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-black">{criterion.label}</h3>
                  <p className="mt-1 text-xs font-black uppercase tracking-wide text-[#454745]">
                    Weight {Math.round(criterion.weight * 100)}%
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-2xl font-black">{score === null ? '-' : score.toFixed(1)}</div>
                  <Badge variant="outline" className={cn('mt-1 font-black', toneClasses(ledger.confidence === 'high' ? 'success' : ledger.confidence === 'medium' ? 'warning' : 'neutral'))}>
                    {ledger.confidence}
                  </Badge>
                </div>
              </div>

              {ledger.supporting_evidence.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {ledger.supporting_evidence.map((snippet) => (
                    <p key={snippet} className="rounded-[12px] bg-[#fbfcf8] px-3 py-2 text-sm font-semibold leading-6 text-[#454745]">
                      {snippet}
                    </p>
                  ))}
                </div>
              ) : (
                <p className="mt-3 text-sm font-semibold text-[#7a7f78]">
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
        <h2 className="text-xl font-black">Live Calibrated Judge Panel</h2>
        <p className="text-sm font-semibold leading-6 text-[#454745]">
          Run the same pasted text through the new evidence-ledger and anchor-comparison pipeline.
        </p>
      </AdminOperationsPanel>
    )
  }

  if (status === 'running') {
    return (
      <AdminOperationsPanel className="flex items-center gap-3">
        <Loader2 className="size-5 animate-spin text-[#163300]" />
        <div>
          <h2 className="text-xl font-black">Live calibrated run in progress</h2>
          <p className="text-sm font-semibold text-[#454745]">Calling the configured LLM judge panel.</p>
        </div>
      </AdminOperationsPanel>
    )
  }

  if (status === 'error') {
    return (
      <AdminOperationsPanel className="space-y-2">
        <h2 className="text-xl font-black text-[#7a1d1d]">Live calibrated run failed</h2>
        <p className="text-sm font-semibold leading-6 text-[#7a1d1d]">{error}</p>
      </AdminOperationsPanel>
    )
  }

  if (!result) return null

  return (
    <AdminOperationsPanel className="space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <h2 className="text-xl font-black">Live Calibrated Judge Panel</h2>
          <p className="mt-1 text-sm font-semibold text-[#454745]">
            {result.provider} · {result.judge_count} judges · {result.pipeline}
          </p>
        </div>
        <Badge
          variant="outline"
          className={cn(
            'w-fit font-black',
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

      <div className="grid gap-3">
        {result.reviewers.map((reviewer) => (
          <section key={reviewer.judge_id} className="rounded-[18px] border border-[rgba(14,15,12,0.10)] p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-black">{reviewer.judge_name}</h3>
                <p className="mt-1 text-xs font-black uppercase tracking-wide text-[#454745]">
                  {reviewer.judge_title || 'Evaluator'}
                </p>
              </div>
              <div className="text-right">
                <div className="text-2xl font-black">{reviewer.overall_score_100.toFixed(1)}</div>
                <Badge variant="outline" className={cn('mt-1 font-black', toneClasses(reviewer.pass_fail ? 'success' : 'warning'))}>
                  {reviewer.pass_fail ? 'pass' : 'below bar'}
                </Badge>
              </div>
            </div>
            <p className="mt-3 text-sm font-semibold leading-6 text-[#454745]">{reviewer.comments}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {Object.entries(reviewer.criterion_scores_100).map(([criterion, score]) => (
                <span key={criterion} className="rounded-full bg-[#fbfcf8] px-3 py-1 text-xs font-black text-[#454745]">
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

export default function AdminQualityLabPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const [draft, setDraft] = useState(MANUAL_TEST_FIXTURES[0].text)
  const [selectedFixtureId, setSelectedFixtureId] = useState(MANUAL_TEST_FIXTURES[0].id)
  const [runText, setRunText] = useState(MANUAL_TEST_FIXTURES[0].text)
  const [liveStatus, setLiveStatus] = useState<'idle' | 'running' | 'ready' | 'error'>('idle')
  const [liveResult, setLiveResult] = useState<LiveCalibratedResult | null>(null)
  const [liveError, setLiveError] = useState('')

  const result = useMemo(() => runManualArchitectureTest(runText), [runText])

  const runTest = () => {
    const nextText = draft.trim()
    if (!nextText) {
      toast.error('Paste text before running the lab')
      return
    }
    setRunText(nextText)
    setSelectedFixtureId('')
  }

  const runLiveCalibrated = async () => {
    const nextText = draft.trim()
    if (nextText.length < 80) {
      toast.error('Paste at least 80 characters before running live calibrated judges')
      return
    }

    setLiveStatus('running')
    setLiveError('')
    setLiveResult(null)

    try {
      const response = await fetch('/api/dev/calibrated-evaluation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: nextText,
          provider: 'openai-gpt-oss-120b',
          judge_count: 4,
        }),
      })
      const payload = await response.json()
      if (!response.ok) throw new Error(payload.error || 'Live calibrated evaluation failed')
      setLiveResult(payload as LiveCalibratedResult)
      setLiveStatus('ready')
      setRunText(nextText)
      setSelectedFixtureId('')
    } catch (error) {
      setLiveError(error instanceof Error ? error.message : 'Live calibrated evaluation failed')
      setLiveStatus('error')
    }
  }

  const loadFixture = (fixtureId: string) => {
    const fixture = MANUAL_TEST_FIXTURES.find((item) => item.id === fixtureId)
    if (!fixture) return
    setDraft(fixture.text)
    setRunText(fixture.text)
    setSelectedFixtureId(fixture.id)
  }

  const reset = () => {
    loadFixture(MANUAL_TEST_FIXTURES[0].id)
  }

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2))
      toast.success('Result JSON copied')
    } catch {
      toast.error('Could not copy JSON')
    }
  }

  if (checking) return <PageLoader label="Opening Quality Lab" />
  if (!authorized) return null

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
              className="h-11 border-[rgba(14,15,12,0.14)] font-semibold"
            >
              <Clipboard className="size-4" />
              Copy JSON
            </Button>
            <Button
              onClick={runTest}
              className="h-11 bg-[#0e0f0c] px-5 font-semibold text-white hover:bg-[#0e0f0c]"
            >
              <Play className="size-4" />
              Run Test
            </Button>
            <Button
              variant="outline"
              onClick={runLiveCalibrated}
              disabled={liveStatus === 'running'}
              className="h-11 border-[rgba(14,15,12,0.14)] font-semibold"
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
        columnsClassName="xl:grid-cols-[520px_minmax(0,1fr)]"
        sidebar={
          <div className="space-y-4">
            <AdminOperationsPanel className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-black">Manual Input</h2>
                  <p className="mt-1 text-sm font-semibold text-[#454745]">
                    Paste deck text, an infographic, or a hostile prompt.
                  </p>
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={reset}
                  className="border-[rgba(14,15,12,0.14)]"
                  aria-label="Reset input"
                >
                  <RotateCcw className="size-4" />
                </Button>
              </div>

              <Textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                className="min-h-[420px] resize-y rounded-[18px] border-[rgba(14,15,12,0.14)] p-4 text-sm font-semibold leading-6"
              />

              <Button
                onClick={runTest}
                className="h-11 w-full bg-[#0e0f0c] font-semibold text-white hover:bg-[#0e0f0c]"
              >
                <Play className="size-4" />
                Run Manual Test
              </Button>
              <Button
                variant="outline"
                onClick={runLiveCalibrated}
                disabled={liveStatus === 'running'}
                className="h-11 w-full border-[rgba(14,15,12,0.14)] font-semibold"
              >
                {liveStatus === 'running' ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                Run Live Calibrated Panel
              </Button>
            </AdminOperationsPanel>

            <AdminOperationsPanel className="space-y-3">
              <h2 className="text-xl font-black">Samples</h2>
              <div className="grid gap-2">
                {MANUAL_TEST_FIXTURES.map((fixture) => {
                  const active = fixture.id === selectedFixtureId
                  return (
                    <button
                      key={fixture.id}
                      type="button"
                      onClick={() => loadFixture(fixture.id)}
                      className={cn(
                        'rounded-[16px] border px-4 py-3 text-left transition hover:bg-[#e2f6d5]',
                        active
                          ? 'border-[#b6df9c] bg-[#e2f6d5]'
                          : 'border-[rgba(14,15,12,0.10)] bg-white'
                      )}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-sm font-black">{fixture.label}</span>
                        <span className="rounded-full bg-[#fbfcf8] px-2 py-1 text-xs font-black text-[#454745]">
                          {fixture.expected}
                        </span>
                      </div>
                    </button>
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
            <div className="grid gap-4 2xl:grid-cols-2">
              <EvidencePanel result={result} />
              <RubricPanel result={result} />
            </div>
          </div>
        }
      />
    </AdminOperationsShell>
  )
}

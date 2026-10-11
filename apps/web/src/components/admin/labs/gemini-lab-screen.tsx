'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, CheckCircle2, ClipboardCheck, FileText, Loader2, MessageSquareText, RotateCcw, Send, SlidersHorizontal, UploadCloud, UserRound } from 'lucide-react'

import { AdminOperationsHero, AdminOperationsPanel, AdminOperationsShell, AdminOperationsStats } from '@/components/admin/admin-operations'

import { ReportWorkspace } from '@/components/submissions/submission-report-workspace'
import type { ReportViewMode } from '@/components/submissions/submission-report-workspace'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

import { cn } from '@/lib/utils'

import { ReviewRow, LabResult, RUBRICS, JUDGES, formatDuration, toneForScore, formatScore, averageScore, buildProductionPreviewBranch, judgeMeta, judgeDisplayName } from '@/lib/evaluation/labs/gemini-lab-model'
import type { useGeminiLab } from '@/lib/evaluation/labs/client/use-gemini-lab'

function ToggleCard({
  checked,
  title,
  subtitle,
  onChange,
}: {
  checked: boolean
  title: string
  subtitle: string
  onChange: () => void
}) {
  return (
    <Button variant="ghost" size="sm"
      type="button"
      aria-pressed={checked}
      onClick={onChange}
      className={["inline-block h-auto min-w-0 whitespace-normal", cn(
        'min-h-[98px] rounded-[var(--radius-control)] border p-4 text-left transition hover:shadow-sm',
        checked
          ? 'border-primary bg-success-surface text-foreground'
          : 'border-border bg-muted/40 text-muted-foreground'
      )].join(" ")}
    >
      <span className="flex items-start justify-between gap-3">
        <span className="min-w-0">
          <span className="block text-sm font-semibold text-foreground">{title}</span>
          <span className="mt-1 block text-xs font-bold leading-5 text-muted-foreground">{subtitle}</span>
        </span>
        {checked ? <CheckCircle2 className="size-5 shrink-0 text-success" /> : <span className="size-5 shrink-0 rounded-full border border-border" />}
      </span>
    </Button>
  )
}

function JudgeSummaryCard({
  judgeName,
  rows,
  active,
  onClick,
}: {
  judgeName: string
  rows: ReviewRow[]
  active: boolean
  onClick: () => void
}) {
  const average = averageScore(rows)
  const meta = judgeMeta(rows[0]?.judge_id || '')
  const validCount = rows.filter((row) => !row.error).length

  return (
    <Button variant="ghost" size="sm"
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={["inline-block h-auto min-w-0 whitespace-normal", cn(
        'rounded-[var(--radius-panel)] border p-5 text-left transition hover:shadow-sm',
        active ? 'border-primary bg-card shadow-sm' : 'border-border bg-muted/40'
      )].join(" ")}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="grid min-w-0 size-10 shrink-0 place-items-center rounded-full bg-success-surface text-success">
              <UserRound className="size-5" />
            </div>
            <div className="min-w-0">
              <h3 className="break-words text-base font-semibold">{judgeName}</h3>
              <p className="mt-0.5 break-words text-xs font-bold text-muted-foreground">{meta ? `${meta.title} - ${meta.posture}` : 'Judge'}</p>
            </div>
          </div>
        </div>
        <div className={cn('rounded-[var(--radius-control)] border px-3 py-2 text-center', toneForScore(average ?? undefined))}>
          <div className="text-[10px] font-semibold uppercase">Avg /100</div>
          <div className="text-xl font-semibold tabular-nums">{formatScore(average)}</div>
        </div>
      </div>
      <div className="mt-4 grid min-w-0 grid-cols-2 gap-2">
        {rows.map((row) => (
          <div key={`${row.rubric_id}-${row.judge_id}`} className="rounded-[var(--radius-control)] bg-card px-3 py-2">
            <div className="break-words text-[11px] font-semibold uppercase text-muted-foreground">{row.rubric_name}</div>
            <div className="mt-1 text-sm font-semibold tabular-nums">{row.error ? 'Error' : formatScore(row.overall_score)}</div>
          </div>
        ))}
      </div>
      <div className="mt-3 text-xs font-bold text-muted-foreground">{validCount} valid / {rows.length} results</div>
    </Button>
  )
}

function RubricResultBlock({ row }: { row: ReviewRow }) {
  const score = row.overall_score
  const reasoning = Object.entries(row.criterion_reasoning || {})
  const slideReferences = row.slide_references || []
  const criterionScores = Object.entries(row.scores || {})

  return (
    <section className="rounded-[var(--radius-panel)] border border-border bg-card p-5">
      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-xl font-semibold">{row.rubric_name}</h3>
            <Badge variant="outline" className="font-semibold capitalize">{row.recommendation || 'No recommendation'}</Badge>
            {row.repaired_json ? (
              <Badge variant="outline" className="border-border bg-warning/20 font-semibold text-warning-foreground">
                JSON repaired
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-sm font-semibold text-muted-foreground">{row.judge_specific_take || row.recommendation || 'No judge note returned.'}</p>
        </div>
        <div className={cn('rounded-[var(--radius-control)] border px-4 py-3 text-center', toneForScore(score))}>
          <div className="text-xs font-semibold uppercase">Score /100</div>
          <div className="text-2xl font-semibold tabular-nums">{typeof score === 'number' ? score.toFixed(1) : 'Error'}</div>
        </div>
      </div>

      {row.error ? (
        <div className="rounded-[var(--radius-control)] border border-border bg-danger-surface p-4 text-sm font-bold text-destructive">
          {row.error}
        </div>
      ) : (
        <>
          {(row.strengths?.length || row.concerns?.length || row.recommendations?.length) ? (
            <div className="grid min-w-0 gap-3 lg:grid-cols-3">
              <div className="rounded-[var(--radius-control)] bg-muted/40 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Strength</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-foreground">{row.strengths?.[0] || 'Not returned.'}</p>
              </div>
              <div className="rounded-[var(--radius-control)] bg-muted/40 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Concern</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-foreground">{row.concerns?.[0] || 'Not returned.'}</p>
              </div>
              <div className="rounded-[var(--radius-control)] bg-muted/40 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Action</div>
                <p className="mt-2 text-sm font-semibold leading-6 text-foreground">{row.recommendations?.[0] || 'Not returned.'}</p>
              </div>
            </div>
          ) : null}

          {criterionScores.length > 0 ? (
            <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {criterionScores.map(([key, value]) => (
                <div key={key} className="rounded-[var(--radius-control)] bg-muted/40 p-4">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{key.replaceAll('_', ' ')}</div>
                  <div className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                    {typeof value === 'number' ? value.toFixed(1) : 'N/A'}
                    <span className="text-sm text-muted-foreground">/10</span>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <div className="rounded-[var(--radius-control)] bg-muted/40 p-4">
            <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Visual grounding</div>
            <p className="mt-2 text-sm font-semibold leading-6 text-foreground">{row.overall_visual_grounding || 'Not returned.'}</p>
          </div>

          {reasoning.length > 0 ? (
            <div className="grid min-w-0 gap-2">
              {reasoning.map(([key, value]) => (
                <div key={key} className="rounded-[var(--radius-control)] border border-border px-3 py-2">
                  <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{key.replaceAll('_', ' ')}</div>
                  <p className="mt-1 text-sm font-semibold leading-6 text-foreground">{value}</p>
                </div>
              ))}
            </div>
          ) : null}

          {slideReferences.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {slideReferences.slice(0, 8).map((slide, index) => (
                <span key={`${slide.slide_number}-${index}`} className="rounded-full border border-border bg-card px-3 py-1 text-xs font-bold text-muted-foreground">
                  Slide {slide.slide_number ?? '?'}: {slide.reason || 'Referenced'}
                </span>
              ))}
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}

function JudgeResultPanel({
  judgeName,
  rows,
}: {
  judgeName: string
  rows: ReviewRow[]
}) {
  const average = averageScore(rows)
  const meta = judgeMeta(rows[0]?.judge_id || '')

  return (
    <AdminOperationsPanel className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-semibold">{judgeName}</h2>
            {meta ? <Badge variant="outline" className="font-semibold">{meta.title}</Badge> : null}
          </div>
          <p className="mt-2 max-w-3xl text-sm font-semibold leading-6 text-muted-foreground">
            {meta ? `${meta.role} - ${meta.posture}` : 'Judge'} result view for the uploaded PDF. This mirrors the normal submission review structure: judge first, then rubric scores and reasoning.
          </p>
        </div>
        <div className={cn('rounded-[var(--radius-control)] border px-5 py-4 text-center', toneForScore(average ?? undefined))}>
          <div className="text-xs font-semibold uppercase">Judge average /100</div>
          <div className="text-3xl font-semibold tabular-nums">{formatScore(average)}</div>
        </div>
      </div>

      <div className="grid min-w-0 gap-4">
        {rows.map((row) => (
          <RubricResultBlock key={`${row.rubric_id}-${row.judge_id}`} row={row} />
        ))}
      </div>
    </AdminOperationsPanel>
  )
}

function ProductionReportPreview({ result }: { result: LabResult }) {
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null)
  const [reportViewMode, setReportViewMode] = useState<ReportViewMode>(result.run_mode === 'full' ? 'detailed' : 'compact')
  const branch = useMemo(() => buildProductionPreviewBranch(result), [result])
  const selectedReport = branch.reports.find((report) => report.evaluation_id === selectedReportId) || branch.reports[0] || null

  useEffect(() => {
    setReportViewMode(result.run_mode === 'full' ? 'detailed' : 'compact')
    setSelectedReportId(null)
  }, [result])

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-4 rounded-[var(--radius-panel)] bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-xl font-semibold">Production report preview</h2>
          <p className="mt-1 text-sm font-semibold text-muted-foreground">
            Same submission report component. Compact view keeps all five scores visible and shortens evidence detail.
          </p>
        </div>
        <div className="flex w-full gap-2 rounded-[var(--radius-control)] bg-muted/40 p-2 sm:w-auto">
          {(['compact', 'detailed'] as ReportViewMode[]).map((mode) => (
            <Button variant="ghost" size="sm"
              key={mode}
              type="button"
              aria-pressed={reportViewMode === mode}
              onClick={() => setReportViewMode(mode)}
              className={["inline-block h-auto min-w-0 whitespace-normal", cn(
                'flex-1 rounded-[var(--radius-control)] px-4 py-2 text-sm font-semibold capitalize transition sm:flex-none',
                reportViewMode === mode
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:bg-success-surface hover:text-foreground'
              )].join(" ")}
            >
              {mode === 'compact' ? 'Compact' : 'Detailed'}
            </Button>
          ))}
        </div>
      </div>
      <ReportWorkspace
        branch={branch}
        selectedReport={selectedReport}
        selectedReportId={selectedReportId}
        onReportSelect={setSelectedReportId}
        viewMode={reportViewMode}
      />
    </div>
  )
}

export function GeminiLabScreen({ file, model, setModel, runMode, setRunMode, selectedRubrics, selectedJudges, running, result, setResult, error, plannedCells, judgeGroups, effectiveActiveJudgeId, activeJudgeGroup, setActiveJudgeId, toggleRubric, toggleJudge, handleFileChange, selectFullPanel, selectFastCheck, runLab }: ReturnType<typeof useGeminiLab>) {
  return (
    <AdminOperationsShell>
      <AdminOperationsHero
        eyebrow="Stage 2 Manual Test"
        title="Gemini PDF Lab"
        description="Run Gemini direct judging against one uploaded PDF deck and inspect the panel output before production integration."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setResult(null)} disabled={running || !result}>
              <RotateCcw className="size-4" />
              Clear
            </Button>
            <Button type="button" onClick={runLab} disabled={running || !file || plannedCells === 0}>
              {running ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              {running ? 'Running' : `Run ${plannedCells} ${runMode} cells`}
            </Button>
          </div>
        }
      >
        <AdminOperationsStats
          columnsClassName="sm:grid-cols-2 xl:grid-cols-5"
          items={[
            { label: 'Run mode', value: runMode },
            { label: 'Selected rubrics', value: selectedRubrics.length },
            { label: 'Selected judges', value: selectedJudges.length },
            { label: 'Judge cells', value: plannedCells, tone: plannedCells > 8 ? 'warning' : 'default' },
            { label: 'Model', value: model || 'Default' },
          ]}
        />
      </AdminOperationsHero>

      <div className="grid min-w-0 gap-5 @5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]">
        <div className="space-y-5">
          <AdminOperationsPanel className="space-y-5">
            <div className="flex items-start gap-3">
              <div className="grid min-w-0 size-11 shrink-0 place-items-center rounded-full bg-success-surface">
                <UploadCloud className="size-5 text-success" />
              </div>
              <div>
                <h2 className="text-xl font-semibold">Upload</h2>
                <p className="mt-1 text-sm font-semibold text-muted-foreground">
                  {file ? file.name : 'No PDF selected'}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="deck-file" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">PDF deck</Label>
              <Input id="deck-file" type="file" accept="application/pdf,.pdf" onChange={handleFileChange} disabled={running} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="gemini-model" className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Gemini model</Label>
              <Input id="gemini-model" value={model} onChange={(event) => setModel(event.target.value)} disabled={running} />
            </div>

            {file ? (
              <div className="rounded-[var(--radius-control)] border border-border bg-muted/40 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <FileText className="size-4" />
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </div>
              </div>
            ) : null}
          </AdminOperationsPanel>

          <AdminOperationsPanel className="space-y-4">
            <div>
              <h2 className="text-xl font-semibold">Evaluation mode</h2>
              <p className="mt-1 text-sm font-semibold leading-6 text-muted-foreground">
                This changes what Gemini is asked to generate. Both modes keep all selected rubric scores.
              </p>
            </div>
            <div className="grid min-w-0 gap-2">
              <ToggleCard
                checked={runMode === 'fast'}
                title="Fast mode"
                subtitle="Scores plus short strengths, concerns, recommendations. No subcriteria or heavy evidence."
                onChange={() => setRunMode('fast')}
              />
              <ToggleCard
                checked={runMode === 'full'}
                title="Full mode"
                subtitle="One call per judge/rubric cell with subcriteria, visual grounding, slide refs, and criterion reasoning."
                onChange={() => setRunMode('full')}
              />
            </div>
          </AdminOperationsPanel>

          <AdminOperationsPanel className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="grid min-w-0 size-10 place-items-center rounded-full bg-primary/10">
                  <SlidersHorizontal className="size-5 text-primary" />
                </div>
                <h2 className="text-xl font-semibold">Scope</h2>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={selectFastCheck} disabled={running}>Small</Button>
                <Button type="button" variant="outline" size="sm" onClick={selectFullPanel} disabled={running}>All</Button>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Rubrics</h3>
              <div className="grid min-w-0 gap-2">
                {RUBRICS.map((rubric) => (
                  <ToggleCard
                    key={rubric.id}
                    checked={selectedRubrics.includes(rubric.id)}
                    title={rubric.name}
                    subtitle={rubric.purpose}
                    onChange={() => toggleRubric(rubric.id)}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Judges</h3>
              <div className="grid min-w-0 gap-2">
                {JUDGES.map((judge) => (
                  <ToggleCard
                    key={judge.id}
                    checked={selectedJudges.includes(judge.id)}
                    title={judgeDisplayName(judge)}
                    subtitle={`${judge.title} - ${judge.posture}`}
                    onChange={() => toggleJudge(judge.id)}
                  />
                ))}
              </div>
            </div>
          </AdminOperationsPanel>
        </div>

        <div className="space-y-5">
          {running ? (
            <AdminOperationsPanel className="grid min-w-0 min-h-[360px] place-items-center text-center">
              <div>
                <div className="mx-auto grid min-w-0 size-16 place-items-center rounded-full bg-success-surface">
                  <Loader2 className="size-8 animate-spin text-success" />
                </div>
                <h2 className="mt-5 text-2xl font-semibold">Gemini is reviewing the PDF</h2>
                <p className="mt-2 text-sm font-semibold text-muted-foreground">{plannedCells} judge cells queued against the uploaded deck.</p>
              </div>
            </AdminOperationsPanel>
          ) : null}

          {error ? (
            <AdminOperationsPanel className="border-border bg-danger-surface">
              <div className="flex items-start gap-3 text-destructive">
                <AlertTriangle className="mt-1 size-5 shrink-0" />
                <div>
                  <h2 className="text-xl font-semibold">Run failed</h2>
                  <p className="mt-2 text-sm font-bold leading-6">{error}</p>
                </div>
              </div>
            </AdminOperationsPanel>
          ) : null}

          {!running && !result && !error ? (
              <AdminOperationsPanel className="grid min-w-0 min-h-[360px] place-items-center text-center">
              <div>
                <div className="mx-auto grid min-w-0 size-16 place-items-center rounded-full bg-primary/10">
                  <ClipboardCheck className="size-8 text-primary" />
                </div>
                <h2 className="mt-5 text-2xl font-semibold">No run yet</h2>
                <p className="mt-2 text-sm font-semibold text-muted-foreground">Upload a PDF and run the selected panel.</p>
              </div>
            </AdminOperationsPanel>
          ) : null}

          {result ? (
            <>
              <AdminOperationsPanel className="space-y-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div>
                    <h2 className="text-2xl font-semibold">{result.file_name}</h2>
                    <p className="mt-1 text-sm font-semibold text-muted-foreground">
                      {result.model} - {result.run_mode} mode - {formatDuration(result.duration_ms)}
                    </p>
                  </div>
                  <Badge variant="outline" className={cn('font-semibold', result.summary.error_count > 0 ? 'border-border bg-warning/20 text-warning-foreground' : 'border-border bg-success-surface text-success')}>
                    {result.summary.error_count > 0 ? `${result.summary.error_count} errors` : 'Clean run'}
                  </Badge>
                </div>

                <AdminOperationsStats
                  columnsClassName="sm:grid-cols-2 xl:grid-cols-4"
                  items={[
                    { label: 'Panel average /100', value: result.summary.mean },
                    { label: 'Max /100', value: result.summary.max ?? 'N/A', tone: (result.summary.max || 0) >= 80 ? 'success' : 'default' },
                    { label: 'Valid judge results', value: `${result.summary.valid_count}/${result.rows.length}` },
                    { label: 'Runtime', value: formatDuration(result.duration_ms) },
                  ]}
                />
              </AdminOperationsPanel>

              <ProductionReportPreview result={result} />

              <AdminOperationsPanel className="space-y-4">
                <div className="flex items-center gap-3">
                  <div className="grid min-w-0 size-10 place-items-center rounded-full bg-success-surface text-success">
                    <MessageSquareText className="size-5" />
                  </div>
                  <div>
                    <h2 className="text-xl font-semibold">Judges</h2>
                    <p className="mt-1 text-sm font-semibold text-muted-foreground">Select a judge to inspect their full result.</p>
                  </div>
                </div>
                <div className="grid min-w-0 gap-3 xl:grid-cols-2">
                  {judgeGroups.map((group) => (
                    <JudgeSummaryCard
                      key={group.judgeId}
                      judgeName={group.judgeName}
                      rows={group.rows}
                      active={group.judgeId === effectiveActiveJudgeId}
                      onClick={() => setActiveJudgeId(group.judgeId)}
                    />
                  ))}
                </div>
              </AdminOperationsPanel>

              {activeJudgeGroup ? (
                <JudgeResultPanel judgeName={activeJudgeGroup.judgeName} rows={activeJudgeGroup.rows} />
              ) : null}
            </>
          ) : null}
        </div>
      </div>
    </AdminOperationsShell>
  )
}

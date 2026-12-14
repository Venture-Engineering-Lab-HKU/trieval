'use client'

import type { ReactNode } from 'react'
import { AlertTriangle, ClipboardCheck, Clipboard, FileText, Loader2, Play, RotateCcw } from 'lucide-react'

import {
  AdminOperationsHero,
  AdminOperationsPanel,
  AdminOperationsSection,
  AdminOperationsShell,
  AdminOperationsSplitLayout,
  AdminOperationsStats,
} from '@/components/admin/admin-operations'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SegmentedFilter } from '@/components/ui/segmented-filter'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'

import { cn } from '@/lib/utils'

import {
  AGREEMENT_LABELS,
  FACT_JUDGE_LAB_TONES,
  agreementTone,
  backingCount,
  confidenceLabel,
  confidenceTone,
  factsBySection,
  failedCalls,
  formatDuration,
  formatMegabytes,
  formatPercent,
  formatScore,
  jevLetter,
  judgeSettingsRows,
  quotesVerifiedShare,
  rankedVerdicts,
  readerName,
  recommendationMeta,
  sectionName,
  verdictLabel,
  verdictTone,
  voteLetters,
  type FactJudgeLabResult,
  type FactJudgeLabTone,
} from '@/lib/evaluation/labs/fact-judge-lab-model'
import type { useFactJudgeLab } from '@/lib/evaluation/labs/client/use-fact-judge-lab'

type LabState = ReturnType<typeof useFactJudgeLab>

const FIELD_LABEL = 'text-xs font-semibold uppercase tracking-wide text-muted-foreground'

function ToneBadge({ tone, children }: { tone: FactJudgeLabTone; children: ReactNode }) {
  return <Badge variant="outline" className={cn('font-semibold', FACT_JUDGE_LAB_TONES[tone])}>{children}</Badge>
}

function NoteList({ items }: { items: string[] }) {
  if (!items.length) return <span className="text-muted-foreground">—</span>
  return <span className="whitespace-normal">{items.join(', ')}</span>
}

function DeckPanel(state: LabState) {
  const { mode, changeMode, file, handleFileChange, text, setText, deckName, setDeckName, runs, setRuns, config, configError, maxPdfBytes, running } = state
  return (
    <AdminOperationsPanel className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold">Deck</h2>
        <p className="mt-1 text-sm font-semibold text-muted-foreground">PDF up to {formatMegabytes(maxPdfBytes)}, or paste the text.</p>
      </div>

      <SegmentedFilter
        label="Deck input"
        value={mode}
        onChange={(value) => changeMode(value === 'text' ? 'text' : 'pdf')}
        options={[{ value: 'pdf', label: 'PDF' }, { value: 'text', label: 'Paste text' }]}
      />

      {mode === 'pdf' ? (
        <div className="space-y-2">
          <Label htmlFor="fact-lab-file" className={FIELD_LABEL}>PDF deck</Label>
          <Input id="fact-lab-file" type="file" accept="application/pdf,.pdf" onChange={handleFileChange} disabled={running} />
          {file ? (
            <p className="flex items-center gap-2 text-sm font-semibold">
              <FileText className="size-4" />
              <span className="min-w-0 break-words">{file.name} · {formatMegabytes(file.size)}</span>
            </p>
          ) : null}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="fact-lab-name" className={FIELD_LABEL}>Deck name</Label>
            <Input id="fact-lab-name" value={deckName} onChange={(event) => setDeckName(event.target.value)} disabled={running} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="fact-lab-text" className={FIELD_LABEL}>Deck text</Label>
            <Textarea id="fact-lab-text" rows={12} value={text} onChange={(event) => setText(event.target.value)} disabled={running} />
            <p className="text-xs font-semibold text-muted-foreground">{text.trim().length.toLocaleString('en-US')} characters</p>
          </div>
        </div>
      )}

      <div className="space-y-2">
        <span className={FIELD_LABEL}>Runs per reader</span>
        <SegmentedFilter
          label="Runs per reader"
          value={String(runs)}
          onChange={(value) => setRuns(Number(value))}
          options={[...(config?.runOptions ?? [3, 1])].sort((left, right) => right - left).map((count) => ({
            value: String(count),
            label: count === 1 ? '1 run (quick)' : `${count} runs`,
          }))}
        />
      </div>

      <div className="space-y-2">
        <span className={FIELD_LABEL}>Readers</span>
        {configError ? <p className="text-sm font-semibold text-destructive">{configError}</p> : null}
        {!config && !configError ? <p className="text-sm font-semibold text-muted-foreground">Checking server keys</p> : null}
        {config?.readers.map((reader) => (
          <div key={reader.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] bg-muted/40 px-3 py-2 text-sm font-semibold">
            <span>{reader.name} · {reader.model}</span>
            <ToneBadge tone={reader.configured ? 'success' : 'danger'}>{reader.configured ? 'Key set' : `Set ${reader.envKey}`}</ToneBadge>
          </div>
        ))}
      </div>

      {config?.tieBreaker ? (
        <div className="space-y-2">
          <span className={FIELD_LABEL}>Tie-breaker</span>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] bg-muted/40 px-3 py-2 text-sm font-semibold">
            <span>{config.tieBreaker.name} · {config.tieBreaker.model}</span>
            <ToneBadge tone={config.tieBreaker.configured ? 'success' : 'warning'}>
              {config.tieBreaker.configured ? 'Key set' : `Optional: set ${config.tieBreaker.envKey}`}
            </ToneBadge>
          </div>
        </div>
      ) : null}
    </AdminOperationsPanel>
  )
}

function MethodPanel() {
  const steps = [
    'Claude and DeepSeek answer the same 20 fact questions, 3 times each.',
    'Every answer needs a quote from the deck. Quote not found: one step down.',
    'Readers disagree: the fact is marked Disputed and Jev picks the answer nearest its own reading. Without Jev, the lower answer counts.',
    'Judges are settings, not prompts: fact weights, deal-breakers and a back-it bar.',
    'DeepSeek writes recommendations for the facts that cost the most points. No score depends on them.',
  ]
  return (
    <AdminOperationsPanel className="space-y-3">
      <h2 className="text-xl font-semibold">How it scores</h2>
      <ol className="space-y-2 text-sm font-semibold text-muted-foreground">
        {steps.map((step, index) => (
          <li key={step} className="flex gap-2">
            <span className="text-foreground">{index + 1}.</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </AdminOperationsPanel>
  )
}

function SummaryPanel({ result }: { result: FactJudgeLabResult }) {
  const { stats } = result.sheet
  const verified = quotesVerifiedShare(result)
  const details = [
    result.input.pages ? `${result.input.pages} pages` : null,
    `${result.input.usedCharacters.toLocaleString('en-US')} characters`,
    `${result.runsPerReader} ${result.runsPerReader === 1 ? 'run' : 'runs'} per reader`,
    formatDuration(result.durationMs),
  ].filter(Boolean).join(' · ')
  return (
    <AdminOperationsPanel className="space-y-5">
      <div>
        <h2 className="break-words text-2xl font-semibold">{result.input.name || 'Pasted deck text'}</h2>
        <p className="mt-1 text-sm font-semibold text-muted-foreground">{details}</p>
      </div>
      {result.warnings.length ? (
        <ul className={cn('space-y-1 rounded-[var(--radius-control)] border p-3 text-sm font-semibold', FACT_JUDGE_LAB_TONES.warning)}>
          {result.warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      ) : null}
      <AdminOperationsStats
        columnsClassName="sm:grid-cols-3 xl:grid-cols-6"
        items={[
          { label: 'Facts agreed', value: `${stats.agreed}/${stats.facts}`, tone: stats.agreed >= stats.facts * 0.75 ? 'success' : 'warning' },
          { label: 'Disputed', value: stats.settledByJev ? `${stats.disputed} (Jev chose ${stats.settledByJev})` : stats.disputed, tone: stats.disputed > 0 ? 'warning' : 'default' },
          { label: 'Quotes verified', value: verified === null ? '—' : formatPercent(verified) },
          { label: 'Judges backing', value: `${backingCount(result)}/${result.verdicts.length}` },
          { label: 'Neutral score', value: formatScore(result.sheet.score) },
          { label: "Jev's own score", value: formatScore(result.sheet.jevScore) },
        ]}
      />
    </AdminOperationsPanel>
  )
}

function JudgesSection({ result }: { result: FactJudgeLabResult }) {
  return (
    <AdminOperationsSection title="Judges" description="Same facts, each judge's own weights. Scores run from 1 to 10.">
      <Table scrollLabel="Judge verdicts">
        <TableHeader>
          <TableRow>
            <TableHead>Judge</TableHead>
            <TableHead>Score</TableHead>
            <TableHead>Bar</TableHead>
            <TableHead>Verdict</TableHead>
            <TableHead>Confidence</TableHead>
            <TableHead>Deal-breakers hit</TableHead>
            <TableHead>Biggest gaps</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rankedVerdicts(result).map((verdict) => (
            <TableRow key={verdict.judgeId}>
              <TableCell>
                <div className="font-semibold">{verdict.name}</div>
                <div className="text-xs font-semibold text-muted-foreground">{verdict.role}</div>
              </TableCell>
              <TableCell className="text-base font-semibold tabular-nums">
                {formatScore(verdict.score)}
                {verdict.score !== verdict.uncappedScore ? (
                  <span className="ml-1 text-xs text-muted-foreground">(was {formatScore(verdict.uncappedScore)})</span>
                ) : null}
              </TableCell>
              <TableCell className="tabular-nums">{formatScore(verdict.backingBar)}</TableCell>
              <TableCell><ToneBadge tone={verdictTone(verdict)}>{verdictLabel(verdict)}</ToneBadge></TableCell>
              <TableCell>
                <ToneBadge tone={confidenceTone(verdict.confidence)}>
                  {confidenceLabel(verdict.confidence)} · {formatPercent(verdict.confidence)}
                </ToneBadge>
              </TableCell>
              <TableCell className="min-w-[10rem]"><NoteList items={verdict.dealBreakers.map((item) => item.label)} /></TableCell>
              <TableCell className="min-w-[14rem]"><NoteList items={verdict.gaps.map((item) => item.label)} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </AdminOperationsSection>
  )
}

function RecommendationsSection({ result }: { result: FactJudgeLabResult }) {
  const { recommendations } = result
  if (!recommendations) return null
  return (
    <AdminOperationsSection
      title="Recommendations"
      description={`Written by ${recommendations.writer} for the facts that cost this deck the most points across the judges. No score depends on them.`}
    >
      {recommendations.ok ? (
        <ol className="space-y-3">
          {recommendations.items.map((item, index) => (
            <li key={item.factId} className="flex gap-3 rounded-[var(--radius-control)] bg-muted/40 p-3">
              <span className="text-lg font-semibold tabular-nums">{index + 1}</span>
              <div className="min-w-0 space-y-1">
                <p className="break-words font-semibold">{item.title}</p>
                <p className="break-words text-sm">{item.action}</p>
                <p className="text-xs font-semibold text-muted-foreground">{recommendationMeta(item)}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className={cn('break-words rounded-[var(--radius-control)] border p-3 text-sm font-semibold', FACT_JUDGE_LAB_TONES.danger)}>
          {recommendations.error}
        </p>
      )}
    </AdminOperationsSection>
  )
}

function FactsSection({ result }: { result: FactJudgeLabResult }) {
  return (
    <AdminOperationsSection
      title="Fact sheet"
      description="Letters are each run's answer after the quote check, A worst. Jev shows its most likely letter and its confidence. The kept answer is what every judge scores."
    >
      <div className="space-y-6">
        {factsBySection(result).map((section) => (
          <div key={section.id} className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-lg font-semibold">{section.name}</h3>
              <span className="text-sm font-semibold tabular-nums text-muted-foreground">Neutral {formatScore(section.score)}</span>
            </div>
            <Table scrollLabel={`${section.name} facts`}>
              <TableHeader>
                <TableRow>
                  <TableHead>Fact</TableHead>
                  <TableHead>Kept answer</TableHead>
                  <TableHead>Readers</TableHead>
                  {result.sheet.readers.map((reader) => <TableHead key={reader}>{readerName(reader)}</TableHead>)}
                  {result.jev ? <TableHead>{result.jev.name}</TableHead> : null}
                  <TableHead>Quote</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {section.facts.map((fact) => (
                  <TableRow key={fact.id}>
                    <TableCell className="font-semibold">{fact.label}</TableCell>
                    <TableCell className="min-w-[14rem] whitespace-normal">{fact.answer ?? '—'}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <ToneBadge tone={agreementTone(fact.agreement)}>{AGREEMENT_LABELS[fact.agreement]}</ToneBadge>
                        {fact.settledBy === 'jev' ? <ToneBadge tone="muted">Jev chose</ToneBadge> : null}
                        {fact.surelyAbsent ? <ToneBadge tone="danger">Surely absent</ToneBadge> : null}
                      </div>
                    </TableCell>
                    {result.sheet.readers.map((reader) => (
                      <TableCell key={reader} className="font-mono tabular-nums">{voteLetters(fact, reader)}</TableCell>
                    ))}
                    {result.jev ? <TableCell className="whitespace-nowrap font-mono tabular-nums">{jevLetter(fact)}</TableCell> : null}
                    <TableCell className="min-w-[16rem] whitespace-normal text-muted-foreground">
                      {fact.quote ? <q>{fact.quote}</q> : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ))}
      </div>
    </AdminOperationsSection>
  )
}

function CallsSection({ result }: { result: FactJudgeLabResult }) {
  const failures = failedCalls(result)
  return (
    <AdminOperationsSection title="Reading calls">
      <div className="space-y-4">
        <Table scrollLabel="Reading calls by reader">
          <TableHeader>
            <TableRow>
              <TableHead>Reader</TableHead>
              <TableHead>Model</TableHead>
              <TableHead>Calls</TableHead>
              <TableHead>Failed</TableHead>
              <TableHead>Tokens in</TableHead>
              <TableHead>Tokens out</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {result.readers.map((reader) => (
              <TableRow key={reader.id}>
                <TableCell className="font-semibold">{reader.name}</TableCell>
                <TableCell>{reader.model}</TableCell>
                <TableCell className="tabular-nums">{reader.calls}</TableCell>
                <TableCell className="tabular-nums">{reader.failedCalls}</TableCell>
                <TableCell className="tabular-nums">{reader.inputTokens.toLocaleString('en-US')}</TableCell>
                <TableCell className="tabular-nums">{reader.outputTokens.toLocaleString('en-US')}</TableCell>
              </TableRow>
            ))}
            {result.recommendations ? (
              <TableRow>
                <TableCell className="font-semibold">{result.recommendations.writer} (recommendations)</TableCell>
                <TableCell>{result.recommendations.model}</TableCell>
                <TableCell className="tabular-nums">1</TableCell>
                <TableCell className="tabular-nums">{result.recommendations.ok ? 0 : 1}</TableCell>
                <TableCell className="tabular-nums">{(result.recommendations.usage?.inputTokens ?? 0).toLocaleString('en-US')}</TableCell>
                <TableCell className="tabular-nums">{(result.recommendations.usage?.outputTokens ?? 0).toLocaleString('en-US')}</TableCell>
              </TableRow>
            ) : null}
            {result.jev ? (
              <TableRow>
                <TableCell className="font-semibold">{result.jev.name} (tie-breaker)</TableCell>
                <TableCell>{result.jev.model}</TableCell>
                <TableCell className="tabular-nums">1</TableCell>
                <TableCell className="tabular-nums">{result.jev.ok ? 0 : 1}</TableCell>
                <TableCell className="tabular-nums">{result.jev.inputTokens.toLocaleString('en-US')}</TableCell>
                <TableCell className="tabular-nums">{result.jev.outputTokens.toLocaleString('en-US')}</TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        {failures.length ? (
          <ul className={cn('space-y-1 rounded-[var(--radius-control)] border p-3 text-sm font-semibold', FACT_JUDGE_LAB_TONES.danger)}>
            {failures.map((run) => (
              <li key={`${run.reader}-${run.run}-${run.section}`} className="break-words">
                {readerName(run.reader)} run {run.run}, {sectionName(run.section)}: {run.error}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </AdminOperationsSection>
  )
}

function JudgeSettingsSection() {
  return (
    <AdminOperationsSection title="Judge settings" description="Each judge is data, not a prompt. Deal-breakers cap the score at 5.5 when every reading says the fact is absent.">
      <Table scrollLabel="Judge settings">
        <TableHeader>
          <TableRow>
            <TableHead>Judge</TableHead>
            <TableHead>Back-it bar</TableHead>
            <TableHead>Deal-breakers (weight 9)</TableHead>
            <TableHead>Also weighs (weight 3)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {judgeSettingsRows().map((judge) => (
            <TableRow key={judge.id}>
              <TableCell>
                <div className="font-semibold">{judge.name}</div>
                <div className="text-xs font-semibold text-muted-foreground">{judge.role}</div>
              </TableCell>
              <TableCell className="tabular-nums">{formatScore(judge.backingBar)}</TableCell>
              <TableCell className="min-w-[14rem]"><NoteList items={judge.dealBreakers} /></TableCell>
              <TableCell className="min-w-[14rem]"><NoteList items={judge.important} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </AdminOperationsSection>
  )
}

function StatusPanel({ icon, title, description, tone }: { icon: ReactNode; title: string; description: string; tone?: FactJudgeLabTone }) {
  return (
    <AdminOperationsPanel className={cn('grid min-h-[280px] place-items-center text-center', tone ? FACT_JUDGE_LAB_TONES[tone] : null)}>
      <div>
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-muted/40">{icon}</div>
        <h2 className="mt-4 text-xl font-semibold">{title}</h2>
        <p className="mt-2 break-words text-sm font-semibold">{description}</p>
      </div>
    </AdminOperationsPanel>
  )
}

export function FactJudgeLabScreen(state: LabState) {
  const { runs, config, configError, missingKeys, callCount, canRun, running, result, error, runLab, clear, copyJson } = state
  const keysValue = config ? (missingKeys.length ? `Missing ${missingKeys.length}` : 'Ready') : configError ? 'Unavailable' : 'Checking'
  return (
    <AdminOperationsShell>
      <AdminOperationsHero
        eyebrow="Quality lab"
        title="Fact-sheet judges"
        description="Two AI readers check the same facts and Jev settles the facts they dispute. Code turns the facts into each judge's score, and DeepSeek writes the recommendations."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={copyJson} disabled={!result}>
              <Clipboard className="size-4" />
              Copy JSON
            </Button>
            <Button type="button" variant="outline" onClick={clear} disabled={running || (!result && !error)}>
              <RotateCcw className="size-4" />
              Clear
            </Button>
            <Button type="button" onClick={runLab} disabled={!canRun}>
              {running ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
              {running ? 'Reading' : `Run ${callCount} calls`}
            </Button>
          </div>
        }
      >
        <AdminOperationsStats
          items={[
            { label: 'Readers', value: config?.tieBreaker?.configured ? 'Claude + DeepSeek, Jev' : 'Claude + DeepSeek' },
            { label: 'Runs per reader', value: runs },
            { label: 'Reading calls', value: callCount },
            { label: 'Server keys', value: keysValue, tone: config && !missingKeys.length ? 'success' : config || configError ? 'warning' : 'default' },
          ]}
        />
      </AdminOperationsHero>

      <AdminOperationsSplitLayout
        sidebar={(
          <div className="min-w-0 space-y-5">
            <DeckPanel {...state} />
            <MethodPanel />
          </div>
        )}
        detail={(
          <div className="min-w-0 space-y-5">
            {running ? (
              <StatusPanel
                icon={<Loader2 className="size-7 animate-spin text-success" />}
                title="Reading the deck"
                description={`${callCount} reading calls. Results appear when they finish, within four minutes.`}
              />
            ) : null}
            {error && !running ? (
              <StatusPanel icon={<AlertTriangle className="size-7" />} title="Run failed" description={error} tone="danger" />
            ) : null}
            {!running && !result && !error ? (
              <StatusPanel
                icon={<ClipboardCheck className="size-7 text-primary" />}
                title="No run yet"
                description="Add a deck and run the readers."
              />
            ) : null}
            {result && !running ? (
              <>
                <SummaryPanel result={result} />
                <JudgesSection result={result} />
                <RecommendationsSection result={result} />
                <FactsSection result={result} />
                <CallsSection result={result} />
              </>
            ) : null}
            <JudgeSettingsSection />
          </div>
        )}
      />
    </AdminOperationsShell>
  )
}

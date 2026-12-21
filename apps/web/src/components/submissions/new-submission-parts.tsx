'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, RotateCcw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { ProgressBar } from '@/components/ui/score'
import { SubmissionJudgeCard } from '@/components/submissions/submission-judge-card'
import { activeStepIndex } from '@/components/submissions/submission-creation-progress'
import { cn } from '@/lib/utils'

// Presentation for the one-page New submission (owner-approved redesign,
// 21 December 2026). The page owns uploads, commands and polling.

export type EvaluationMode = 'ai' | 'human' | 'hybrid'
const MODE_LABELS: Record<EvaluationMode, string> = { ai: 'AI judges', human: 'People', hybrid: 'AI, then people' }
export const evaluationModeLabel = (mode: EvaluationMode) => MODE_LABELS[mode]

export function ScoringOption({ title, children, last = false }: { title: string; children: ReactNode; last?: boolean }) {
  return (
    <div className={cn('grid min-w-0 gap-2.5 py-4.5', !last && 'border-b border-border')}>
      <h3 className="text-sm font-extrabold leading-5">{title}</h3>
      {children}
    </div>
  )
}

export function ModeSwitch({ value, onChange }: { value: EvaluationMode; onChange: (mode: EvaluationMode) => void }) {
  return (
    <div role="group" aria-label="Who scores" className="inline-flex max-w-full flex-wrap gap-1 justify-self-start rounded-[0.875rem] bg-muted p-1">
      {(['ai', 'human', 'hybrid'] as const).map((mode) => (
        <button key={mode} type="button" aria-pressed={value === mode} onClick={() => onChange(mode)}
          className={cn('h-10 rounded-[0.625rem] px-4 text-sm font-bold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', value === mode ? 'bg-foreground text-background' : 'text-foreground hover:bg-card')}>
          {MODE_LABELS[mode]}
        </button>
      ))}
    </div>
  )
}

/** The first few judge names, then how many more. */
export function JudgeNames({ names, shown = 4 }: { names: string[]; shown?: number }) {
  if (!names.length) return null
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {names.slice(0, shown).map((name) => <span key={name} className="rounded-full bg-muted px-2.5 py-1.5 text-xs font-bold leading-none">{name}</span>)}
      {names.length > shown ? <span className="px-1 text-xs font-bold text-muted-foreground">and {names.length - shown} more</span> : null}
    </div>
  )
}

export type PickableJudge = Parameters<typeof SubmissionJudgeCard>[0]['judge'] & { reviewer_id: string }

export function JudgePickerDialog({ judges, selectedIds, onToggle, onClose }: {
  judges: PickableJudge[]
  selectedIds: string[]
  onToggle: (id: string) => void
  onClose: () => void
}) {
  const enough = selectedIds.length >= 3
  return (
    <Dialog label="Choose judges" onClose={onClose} closeOnBackdrop size="large" className="flex max-h-[min(46rem,calc(100dvh-2rem))] flex-col overflow-hidden">
      <header className="flex min-w-0 items-start justify-between gap-3 border-b border-border px-6 py-5">
        <div className="min-w-0">
          <h2 className="text-xl font-black tracking-[-0.02em]">Choose judges</h2>
          <p className="mt-1 text-sm font-semibold text-muted-foreground">Pick at least 3. Every judge scores each deck.</p>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X className="size-4" /></Button>
      </header>
      <div className="grid min-h-0 flex-1 gap-2 overflow-y-auto p-6 sm:grid-cols-2">
        {judges.map((judge) => (
          <SubmissionJudgeCard key={judge.reviewer_id} judge={judge} selected={selectedIds.includes(judge.reviewer_id)} disabled={false} compact showCustomBadge onToggle={() => onToggle(judge.reviewer_id)} />
        ))}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-6 py-4">
        <span role="status" className="text-sm font-bold text-muted-foreground">{enough ? `${selectedIds.length} of ${judges.length} judges chosen` : `${selectedIds.length} chosen. Pick ${3 - selectedIds.length} more.`}</span>
        <Button type="button" className="h-11" onClick={onClose} disabled={!enough}>Done</Button>
      </footer>
    </Dialog>
  )
}

export type ScoringRun = {
  deckId: string
  name: string
  submissionId: string | null
  jobId: string | null
  status: 'queued' | 'running' | 'completed' | 'failed' | 'partial'
  currentStep: string | null
  messages: string[]
  error: string | null
}

export const runDone = (run: ScoringRun) => run.status === 'completed' || run.status === 'partial'
export const runFailed = (run: ScoringRun) => run.status === 'failed'

const RUN_STEPS = ['Reading deck', 'Judges scoring', 'Writing report'] as const
const RUN_STEPS_DONE = ['Deck read', 'Judges scored', 'Report ready'] as const

function StepDot({ label, state }: { label: string; state: 'done' | 'now' | 'next' | 'failed' }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 text-sm leading-5', state === 'now' || state === 'failed' ? 'font-extrabold' : 'font-semibold', state === 'next' && 'text-muted-foreground', state === 'failed' && 'text-destructive')}>
      <span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-full', state === 'done' ? 'bg-primary-foreground' : state === 'now' ? 'bg-primary' : state === 'failed' ? 'bg-destructive' : 'bg-neutral-surface')} />
      {label}
    </span>
  )
}

/** One row per deck being scored: real steps on the row itself. */
export function ScoringRunList({ runs, retryingId, onRetry }: { runs: ScoringRun[]; retryingId: string | null; onRetry: (run: ScoringRun) => void }) {
  return (
    <ul aria-label="Decks being scored" className="min-w-0 rounded-[1.25rem] border border-border bg-card px-6 py-1.5">
      {runs.map((run) => {
        const done = runDone(run), failed = runFailed(run)
        // The four saved steps (read, evidence, judges, report) shown as three.
        const saved = activeStepIndex(run.currentStep, run.messages)
        const active = done ? 3 : saved === 0 ? 0 : saved === 3 ? 2 : 1
        const percent = done ? 100 : [10, 55, 90][Math.min(active, 2)]
        return (
          <li key={run.deckId || run.name} className="flex min-w-0 flex-wrap items-center gap-x-6 gap-y-3 border-b border-border py-5 last:border-b-0" aria-busy={!done && !failed}>
            <div className="min-w-0 flex-[3_1_20rem]">
              <strong className="block break-words text-base font-extrabold leading-6">{run.name}</strong>
              <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1" role={failed ? 'alert' : 'status'}>
                {RUN_STEPS.map((label, index) => (
                  <StepDot key={label} label={index < active ? RUN_STEPS_DONE[index] : label} state={index < active ? 'done' : index === active ? (failed ? 'failed' : 'now') : 'next'} />
                ))}
              </div>
              <ProgressBar className="mt-3" value={percent} max={100} label={`${run.name}: ${done ? 'report ready' : failed ? 'scoring failed' : RUN_STEPS[Math.min(active, 2)].toLowerCase()}`} />
              {failed ? <p className="mt-2 text-xs font-semibold text-muted-foreground">{run.error || 'Scoring stopped before the report was ready.'}</p> : null}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              {done && run.submissionId ? <Button asChild className="h-10"><Link href={`/user/submissions/${run.submissionId}`}><ArrowRight className="size-4" />View report</Link></Button>
                : failed && run.jobId ? <Button type="button" variant="outline" className="h-10 font-bold" disabled={retryingId === run.jobId} onClick={() => onRetry(run)}><RotateCcw className="size-4" />{retryingId === run.jobId ? 'Trying again' : 'Try again'}</Button>
                : failed ? <span className="text-[0.8125rem] font-bold text-destructive">Could not start</span>
                : <span className="text-[0.8125rem] font-bold text-muted-foreground">{run.status === 'queued' ? 'Starting' : 'Scoring'}</span>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

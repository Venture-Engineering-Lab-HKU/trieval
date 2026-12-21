'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Plus, RefreshCw, X } from 'lucide-react'
import type { ProfileEditorController } from '@/lib/profiles/client/use-profile-editor'
import type { ProfileDraft, ProfileJudgeDraft, ProfilesPayload } from '@/lib/profiles/editor-contracts'
import type { QuestionImportance, TemplateQuestion, TemplateQuestions, TemplateQuestionsRead } from '@/lib/profiles/template-questions'
import { linesToSubcriteria, orderedMetrics, subcriteriaToLines } from '@/lib/profiles/editor-draft'
import { authFetch } from '@/lib/api-client'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { NativeSelect } from '@/components/ui/native-select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'

// The template editor's three tabs (owner-approved redesign, 21 December
// 2026): scoring parts, judges, and the questions Trieval wrote on save.
// A template has no prompt to write; the editor controller owns every change.

const panel = 'min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-7 py-6'
const heading = 'text-lg font-black leading-6 tracking-[-0.02em]'
const smallLabel = 'text-[0.8125rem] font-bold'

// ─── Scoring parts ────────────────────────────────────────────────────────────

type PartsProps = Pick<ProfileEditorController, 'totalWeight' | 'lockedSystem' | 'setDraft' | 'updateMetric' | 'addMetric' | 'removeMetric'> & { draft: ProfileDraft }

export function TemplatePartsTab({ draft, totalWeight, lockedSystem, setDraft, updateMetric, addMetric, removeMetric }: PartsProps) {
  const metrics = useMemo(() => orderedMetrics(draft.metrics), [draft.metrics])
  const balanced = Math.abs(totalWeight - 100) <= 0.01
  return (
    <>
      <section aria-labelledby="template-basics" className={panel}>
        <h2 id="template-basics" className={cn(heading, 'mb-4')}>Basics</h2>
        <div className="flex min-w-0 flex-wrap gap-4">
          <Field label="Name" required labelClassName={smallLabel} className="min-w-[min(16rem,100%)] max-w-90 flex-1 space-y-1.5">
            {control => <Input {...control} value={draft.name} disabled={lockedSystem} onChange={event => setDraft({ ...draft, name: event.target.value })} className="h-11" />}
          </Field>
          <Field label="What it judges" hint="One or two sentences. Every judge reads this." labelClassName={smallLabel} hintClassName="text-xs font-semibold" className="min-w-[min(22rem,100%)] flex-[2] space-y-1.5">
            {control => <Textarea {...control} rows={2} value={draft.purpose} disabled={lockedSystem} onChange={event => setDraft({ ...draft, purpose: event.target.value })} />}
          </Field>
        </div>
      </section>

      <section aria-labelledby="template-parts" className={panel}>
        <div className="mb-4 flex min-w-0 flex-wrap items-baseline justify-between gap-3">
          <h2 id="template-parts" className={heading}>Scoring parts</h2>
          <span className="text-[0.8125rem] font-semibold text-muted-foreground">3 to 6 parts work best. These become the leaderboard columns.</span>
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[53.75rem]">
            <div aria-hidden="true" className="flex gap-2.5 pb-1.5 text-xs font-bold text-muted-foreground">
              <div className="flex-[1.3_1_0]">Name</div><div className="flex-[2.6_1_0]">What it checks</div><div className="flex-[2.2_1_0]">Signals to look for (optional, one per line)</div><div className="w-21 shrink-0">Weight</div><div className="w-11 shrink-0" />
            </div>
            {metrics.map((metric, index) => {
              const label = metric.name || `Part ${index + 1}`
              return (
                <div key={metric.id} className="flex items-start gap-2.5 border-b border-border py-2.5 last:border-b-0">
                  <div className="min-w-0 flex-[1.3_1_0]"><Input aria-label={`Part ${index + 1} name`} placeholder="Name" value={metric.name} disabled={lockedSystem} onChange={event => updateMetric(metric.id, { name: event.target.value })} className="h-11" /></div>
                  <div className="min-w-0 flex-[2.6_1_0]"><Textarea aria-label={`${label}: what it checks`} placeholder="What it checks" rows={1} value={metric.description} disabled={lockedSystem} onChange={event => updateMetric(metric.id, { description: event.target.value })} className="min-h-11" /></div>
                  <div className="min-w-0 flex-[2.2_1_0]"><Textarea aria-label={`${label}: signals to look for`} placeholder="Optional" rows={1} value={subcriteriaToLines(metric.subcriteria)} disabled={lockedSystem} onChange={event => updateMetric(metric.id, { subcriteria: linesToSubcriteria(event.target.value) })} className="min-h-11" /></div>
                  <div className="flex w-21 shrink-0 items-center gap-1.5">
                    <Input type="number" inputMode="numeric" min={0} max={100} aria-label={`${label}: weight in percent`} value={metric.weight} disabled={lockedSystem}
                      onChange={event => {
                        const input = event.currentTarget
                        const normalized = input.value.replace(/^0+(?=\d)/, '')
                        // React keeps numerically equivalent number-input text, including leading zeros.
                        if (input.value !== normalized) input.value = normalized
                        updateMetric(metric.id, { weight: Number(normalized) || 0 })
                      }} className="h-11 px-2 text-right font-extrabold" />
                    <span aria-hidden="true" className="text-sm font-bold text-muted-foreground">%</span>
                  </div>
                  {lockedSystem ? <div className="w-11 shrink-0" /> : <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground" aria-label={`Remove ${label}`} onClick={() => removeMetric(metric.id)}><X className="size-[1.125rem]" /></Button>}
                </div>
              )
            })}
          </div>
        </div>
        <div className="mt-3.5 flex min-w-0 flex-wrap items-center justify-between gap-3">
          {lockedSystem ? <span /> : <Button type="button" variant="outline" className="h-10 font-bold" onClick={addMetric}><Plus className="size-4" />Add a part</Button>}
          <p role="status" className="flex flex-wrap items-center gap-3">
            <span className="text-[0.8125rem] font-semibold text-muted-foreground">Weights add up to</span>
            <span className={cn('text-xl font-black leading-none tracking-[-0.03em] tabular-nums', !balanced && 'text-destructive')}>{Number(totalWeight.toFixed(2))}%</span>
            {!balanced ? <span className="text-[0.8125rem] font-bold text-destructive">They must add up to 100%.</span> : null}
          </p>
        </div>
      </section>
    </>
  )
}

// ─── Judges ───────────────────────────────────────────────────────────────────

type JudgesProps = Pick<ProfileEditorController, 'lockedSystem' | 'addBlankJudge' | 'addTemplateJudge' | 'updateJudge' | 'removeJudge'> & { draft: ProfileDraft; payload: ProfilesPayload }

function Scale({ label, value, onChange, low, high }: { label: string; value: string; onChange: (value: string) => void; low: string; high: string }) {
  return (
    <fieldset className="min-w-[min(17.5rem,100%)] flex-1">
      <legend className={smallLabel}>{label}</legend>
      <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
        <span className="text-xs font-semibold text-muted-foreground">{low}</span>
        <div className="inline-flex gap-1 rounded-[0.875rem] bg-muted p-1">
          {[1, 2, 3, 4, 5].map(option => (
            <button key={option} type="button" aria-pressed={Number(value) === option} aria-label={`${label} ${option} of 5`} onClick={() => onChange(String(option))}
              className={cn('h-10 w-11 rounded-[0.625rem] text-sm font-extrabold outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', Number(value) === option ? 'bg-foreground text-background' : 'hover:bg-card')}>{option}</button>
          ))}
        </div>
        <span className="text-xs font-semibold text-muted-foreground">{high}</span>
      </div>
    </fieldset>
  )
}

function JudgeForm({ judge, index, updateJudge, removeJudge }: { judge: ProfileJudgeDraft; index: number } & Pick<ProfileEditorController, 'updateJudge' | 'removeJudge'>) {
  const set = (updates: Partial<ProfileJudgeDraft>) => updateJudge(index, updates)
  return (
    <div className="flex min-w-0 flex-col gap-4 pb-5.5 pt-1">
      <div className="flex min-w-0 flex-wrap gap-4">
        <Field label="Name" required labelClassName={smallLabel} className="min-w-[min(15rem,100%)] max-w-80 flex-1 space-y-1.5">
          {control => <Input {...control} value={judge.name} onChange={event => set({ name: event.target.value })} className="h-11" />}
        </Field>
        <Field label="Lens" hint="The one thing this judge cares about most." labelClassName={smallLabel} hintClassName="text-xs font-semibold" className="min-w-[min(22rem,100%)] flex-[2] space-y-1.5">
          {control => <Input {...control} value={judge.role_label} onChange={event => set({ role_label: event.target.value })} className="h-11" />}
        </Field>
      </div>
      <div className="flex min-w-0 flex-wrap gap-4">
        <Field label="Background and expertise" labelClassName={smallLabel} className="min-w-[min(20rem,100%)] flex-1 space-y-1.5">
          {control => <Textarea {...control} rows={2} value={judge.expertise} onChange={event => set({ expertise: event.target.value })} />}
        </Field>
        <Field label="How they judge" labelClassName={smallLabel} className="min-w-[min(20rem,100%)] flex-1 space-y-1.5">
          {control => <Textarea {...control} rows={2} value={judge.investment_strategy} onChange={event => set({ investment_strategy: event.target.value })} />}
        </Field>
      </div>
      <div className="flex min-w-0 flex-wrap gap-6">
        <Scale label="Strictness" value={judge.strictness} onChange={value => set({ strictness: value })} low="Lenient" high="Strict" />
        <Scale label="Risk tolerance" value={judge.risk_tolerance} onChange={value => set({ risk_tolerance: value })} low="Careful" high="Bold" />
      </div>
      <Field label="Extra instructions (optional)" labelClassName={smallLabel} className="space-y-1.5">
        {control => <Textarea {...control} rows={2} value={judge.prompt_override} placeholder="Anything this judge should always or never do." onChange={event => set({ prompt_override: event.target.value })} />}
      </Field>
      <div><Button type="button" variant="ghost" className="h-9 px-2.5 font-bold" onClick={() => removeJudge(index)}>Remove judge</Button></div>
    </div>
  )
}

export function TemplateJudgesTab({ payload, draft, lockedSystem, addBlankJudge, addTemplateJudge, updateJudge, removeJudge }: JudgesProps) {
  const onPanel = new Map(draft.judges.map((judge, index) => [judge.source_judge_id, index] as const).filter(([id]) => Boolean(id)))
  const added = lockedSystem ? payload.systemJudges.length : payload.systemJudges.filter(judge => onPanel.has(judge.judge_id)).length
  return (
    <>
      <section aria-labelledby="ready-judges" className="space-y-3">
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
          <h2 id="ready-judges" className="text-lg font-extrabold leading-6 tracking-[-0.01em]">Ready-made judges</h2>
          <span className="text-[0.8125rem] font-semibold text-muted-foreground">{added} of {payload.systemJudges.length} on the panel</span>
        </div>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(11.875rem,1fr))] gap-2.5">
          {payload.systemJudges.map(judge => {
            const index = onPanel.get(judge.judge_id)
            const on = lockedSystem || index !== undefined
            return (
              <button key={judge.judge_id} type="button" aria-pressed={on} disabled={lockedSystem}
                onClick={() => { if (index !== undefined) removeJudge(index); else addTemplateJudge(judge) }}
                className={cn('flex min-w-0 flex-col items-start gap-1 rounded-2xl border px-4 py-3.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-default', on ? 'border-transparent bg-secondary' : 'border-input bg-card hover:bg-muted')}>
                <span className="break-words text-[0.9375rem] font-extrabold leading-5">{judge.name || 'Judge'}</span>
                <span className={cn('break-words text-[0.8125rem] font-semibold leading-[1.3]', !on && 'text-muted-foreground')}>{judge.role_label || judge.title || 'Ready-made judge'}</span>
                <span className="mt-2 text-xs font-extrabold leading-none">{on ? 'On the panel' : 'Add'}</span>
              </button>
            )
          })}
        </div>
      </section>

      {lockedSystem ? null : (
        <section aria-labelledby="panel-judges" className="space-y-3">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
            <h2 id="panel-judges" className="text-lg font-extrabold leading-6 tracking-[-0.01em]">Your panel <span className="font-bold text-muted-foreground">{draft.judges.length}</span></h2>
            <Button type="button" variant="outline" className="h-9 px-4 font-bold" onClick={addBlankJudge}><Plus className="size-4" />Write a judge</Button>
          </div>
          {draft.judges.length ? (
            <div className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card px-7 py-1">
              {draft.judges.map((judge, index) => (
                <details key={`${judge.custom_judge_id || judge.source_judge_id || 'new'}-${index}`} open={!judge.source_judge_id && !judge.custom_judge_id} className="group border-b border-border last:border-b-0">
                  <summary className="flex min-h-14 cursor-pointer list-none flex-wrap items-center gap-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                    <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
                    <span className="break-words text-base font-extrabold">{judge.name || 'New judge'}</span>
                    <span className="break-words text-[0.8125rem] font-semibold text-muted-foreground">{judge.role_label}</span>
                    <Badge variant="neutral" className="ml-auto font-extrabold">{judge.source_judge_id ? 'Ready-made' : 'Yours'}</Badge>
                  </summary>
                  <JudgeForm judge={judge} index={index} updateJudge={updateJudge} removeJudge={removeJudge} />
                </details>
              ))}
            </div>
          ) : <p className="rounded-[var(--radius-panel)] border border-border bg-card px-7 py-5 text-sm font-semibold text-muted-foreground">No judges yet. Add ready-made judges above, or write your own.</p>}
        </section>
      )}
    </>
  )
}

// ─── Questions ────────────────────────────────────────────────────────────────

type QuestionsState = { state: 'loading' } | { state: 'unavailable' } | TemplateQuestionsRead

const IMPORTANCE: Record<QuestionImportance, { label: string; variant: 'default' | 'secondary' | 'neutral' | 'outline' }> = {
  critical: { label: 'Critical', variant: 'default' }, important: { label: 'Important', variant: 'secondary' }, minor: { label: 'Minor', variant: 'neutral' }, ignore: { label: 'Not counted', variant: 'outline' },
}

function QuestionBlock({ question }: { question: TemplateQuestion }) {
  return (
    <div className="border-b border-border py-4.5 last:border-b-0">
      <p className="text-xs font-bold leading-none text-muted-foreground">{question.label}</p>
      <p className="mt-1.5 break-words text-base font-extrabold leading-[1.35]">{question.question}</p>
      <ol aria-label="Answer levels, worst to best" className="mt-2.5">
        {question.levels.map((level, index) => (
          <li key={index} className="flex items-start gap-2.5 py-1.5">
            <span aria-hidden="true" className={cn('grid size-[1.375rem] shrink-0 place-items-center rounded-full text-xs font-extrabold', index === question.levels.length - 1 ? 'bg-primary text-primary-foreground' : 'bg-muted')}>{index + 1}</span>
            <span className="break-words text-sm font-medium leading-[1.45]">{level}</span>
          </li>
        ))}
      </ol>
    </div>
  )
}

function QuestionsView({ questions }: { questions: TemplateQuestions }) {
  const [judgeId, setJudgeId] = useState(questions.judges[0]?.id ?? '')
  const judge = questions.judges.find(item => item.id === judgeId) || questions.judges[0]
  return (
    <div className="flex min-w-0 flex-wrap items-start gap-5">
      <section aria-labelledby="shared-questions" className={cn(panel, 'min-w-[min(32.5rem,100%)] flex-[3] pb-2')}>
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-3">
          <h2 id="shared-questions" className={heading}>Shared questions <span className="font-bold text-muted-foreground">{questions.shared.length}</span></h2>
          <span className="text-[0.8125rem] font-semibold text-muted-foreground">Every judge uses these. Answers run from worst (1) to best.</span>
        </div>
        <div className="mt-2">
          {questions.parts.map((part, index) => {
            const own = questions.shared.filter(question => question.part === part.id)
            return (
              <details key={part.id} open={index === 0} className="group border-b border-border last:border-b-0">
                <summary className="flex h-14 cursor-pointer list-none items-center gap-3 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                  <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-90" />
                  <span className="break-words text-base font-extrabold">{part.name}</span>
                  <span className="ml-auto shrink-0 text-[0.8125rem] font-semibold text-muted-foreground">{own.length} {own.length === 1 ? 'question' : 'questions'}</span>
                </summary>
                <div className="pl-7">{own.map(question => <QuestionBlock key={question.id} question={question} />)}</div>
              </details>
            )
          })}
        </div>
      </section>

      {judge ? (
        <section aria-labelledby="judge-view" className={cn(panel, 'min-w-[min(21.25rem,100%)] max-w-[28.75rem] flex-[2] px-6 pb-3')}>
          <h2 id="judge-view" className={cn(heading, 'mb-3')}>One judge&apos;s view</h2>
          <NativeSelect aria-label="Judge" value={judge.id} onChange={event => setJudgeId(event.target.value)} className="font-bold">
            {questions.judges.map(item => <option key={item.id} value={item.id}>{item.name}{item.lens ? ` · ${item.lens}` : ''}</option>)}
          </NativeSelect>
          <h3 className="mt-5.5 text-xs font-bold leading-4 text-muted-foreground">How much each shared question matters to {judge.name}</h3>
          <ul>
            {questions.shared.map(question => {
              const importance = IMPORTANCE[judge.importance[question.id] ?? 'ignore']
              return <li key={question.id} className="flex items-center justify-between gap-3 border-b border-border py-3 last:border-b-0"><span className="break-words text-sm font-semibold leading-[1.3]">{question.label}</span><Badge variant={importance.variant} className="font-extrabold">{importance.label}</Badge></li>
            })}
          </ul>
          <h3 className="mt-5.5 text-xs font-bold leading-4 text-muted-foreground">Questions only {judge.name} asks · {judge.own.length}</h3>
          <ul>
            {judge.own.map(question => <li key={question.id} className="border-b border-border py-3 last:border-b-0"><span className="block break-words text-sm font-bold leading-[1.3]">{question.label}</span><span className="mt-0.5 block break-words text-xs font-semibold leading-[1.4] text-muted-foreground">{question.question}</span></li>)}
          </ul>
        </section>
      ) : null}
    </div>
  )
}

/** The questions of the saved template. `savedKey` changes after each save, so they are read again. */
export function TemplateQuestionsTab({ profileId, savedKey }: { profileId: string | null; savedKey: number }) {
  const [read, setRead] = useState<QuestionsState>({ state: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!profileId) return
    let current = true
    setRead({ state: 'loading' })
    authFetch(`/api/user/evaluation-profiles/questions?profile_id=${encodeURIComponent(profileId)}`, { cache: 'no-store' })
      .then(async response => {
        const payload = await response.json().catch(() => null) as TemplateQuestionsRead | null
        if (!response.ok || !payload || (payload.state !== 'ready' && payload.state !== 'not-written')) throw new Error('Unavailable')
        if (current) setRead(payload)
      })
      .catch(() => { if (current) setRead({ state: 'unavailable' }) })
    return () => { current = false }
  }, [profileId, savedKey, attempt])

  const note = (text: string, action?: React.ReactNode) => (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-4 rounded-[var(--radius-panel)] bg-muted py-4 pl-6 pr-5">
      <p className="text-sm font-bold leading-[1.45]">{text}</p>{action}
    </div>
  )
  const retry = <Button type="button" variant="outline" className="h-10 font-bold" onClick={() => setAttempt(value => value + 1)}><RefreshCw className="size-4" />Check again</Button>

  if (!profileId) return note('Save the template first. Trieval then writes its questions, which takes about a minute.')
  if (read.state === 'loading') {
    return (
      <div role="status" aria-label="Loading the questions" className="space-y-5">
        <Skeleton className="h-16 w-full rounded-[var(--radius-panel)]" />
        <div className="rounded-[var(--radius-panel)] border border-border px-7 py-4">{Array.from({ length: 4 }, (_, index) => <div key={index} className="space-y-2 border-b border-border py-4 last:border-b-0"><Skeleton className="h-3 w-28" /><Skeleton className="h-4 w-3/5" /><Skeleton className="h-3 w-4/5" /></div>)}</div>
      </div>
    )
  }
  if (read.state === 'unavailable') return <div role="alert">{note('Could not load the questions.', retry)}</div>
  if (read.state === 'not-written') return note('The questions are not written yet. Trieval writes them after you save, which takes about a minute. The first deck also writes any that are missing.', retry)

  return (
    <>
      {note('Trieval wrote these questions when you saved. Every deck gets the same ones, so scores can be compared. Changing the scoring parts or judges writes them again.')}
      <QuestionsView questions={read.questions} />
      <p className="text-[0.8125rem] font-semibold leading-5 text-muted-foreground">A judge&apos;s score comes from the shared questions, weighted by how much each matters to them, and from their own questions.</p>
    </>
  )
}

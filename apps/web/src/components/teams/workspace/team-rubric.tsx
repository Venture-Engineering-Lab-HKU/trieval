'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { RubricBoard, RubricBoardRow } from '@/lib/workspace/blind-rubric/contracts'

// The team's blind rubric study: one row per startup with the AI's mean score
// on each criterion (names hidden, several calls per deck) and the imported
// human scores beside it, plus how closely the two rank the startups.

const one = (value: number | null | undefined) => (typeof value === 'number' ? value.toFixed(1) : '–')
const two = (value: number | null | undefined) => (typeof value === 'number' ? value.toFixed(2) : '–')

const cell = 'px-3 py-2.5 align-middle'
const head = 'px-3 py-2 text-left text-[0.6875rem] font-bold uppercase tracking-wide text-muted-foreground'

/** Keys of the human scores, in first-seen order. */
export function benchmarkKeys(rows: RubricBoardRow[]): string[] {
  const keys: string[] = []
  for (const row of rows) for (const key of Object.keys(row.benchmark?.scores ?? {})) if (!keys.includes(key)) keys.push(key)
  return keys
}

const keyLabel = (key: string) => key.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase())

/** The programme line the model is told; editable until the team has scores. */
export function RubricContext({ board, onSave }: { board: RubricBoard; onSave: (context: string | null) => Promise<string | null> }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const save = async (value: string | null) => {
    setSaving(true)
    setProblem(null)
    const failure = await onSave(value)
    setSaving(false)
    if (failure) setProblem(failure)
    else setDraft(null)
  }
  return (
    <div className="mb-3 rounded-[var(--radius-control)] border border-border p-3 text-sm">
      <p className="text-xs font-semibold text-muted-foreground">AI is told each deck is</p>
      {draft === null ? (
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <p className="font-semibold">{board.context}{board.customContext ? '' : ' (default)'}</p>
          {board.contextLocked
            ? <span className="text-xs text-muted-foreground">Locked: decks already scored</span>
            : <Button type="button" size="sm" variant="outline" onClick={() => setDraft(board.customContext ? board.context : '')}>Edit</Button>}
        </div>
      ) : (
        <div className="mt-1 grid gap-2">
          <textarea
            className="min-h-16 w-full rounded-[var(--radius-control)] border border-border bg-background p-2 text-sm"
            aria-label="Programme context"
            maxLength={400}
            value={draft}
            placeholder="an early-stage venture in a startup accelerator in Thailand in 2022"
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={saving || !draft.trim()} onClick={() => void save(draft)}>{saving ? 'Saving…' : 'Save'}</Button>
            {board.customContext ? <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => void save(null)}>Use default</Button> : null}
            <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => { setDraft(null); setProblem(null) }}>Cancel</Button>
          </div>
        </div>
      )}
      {problem ? <p className="mt-1 text-xs text-destructive" role="alert">{problem}</p> : null}
    </div>
  )
}

export function RubricSummary({ board }: { board: RubricBoard }) {
  const scored = board.rows.filter((row) => row.calls > 0).length
  const orders = Object.entries(board.orderMeans)
  return (
    <div className="grid gap-3 @3xl:grid-cols-[1fr_1.4fr]">
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-[var(--radius-control)] border border-border p-3">
          <dt className="text-xs font-semibold text-muted-foreground">Decks scored</dt>
          <dd className="text-xl font-black tabular-nums">{scored}/{board.rows.length}</dd>
        </div>
        <div className="rounded-[var(--radius-control)] border border-border p-3">
          <dt className="text-xs font-semibold text-muted-foreground">Calls per deck</dt>
          <dd className="text-xl font-black tabular-nums">{board.runsPerDeck}</dd>
        </div>
        {orders.map(([order, value]) => (
          <div key={order} className="rounded-[var(--radius-control)] border border-border p-3">
            <dt className="text-xs font-semibold text-muted-foreground">Overall, {order === 'A' ? 'asked last' : order === 'B' ? 'asked first' : `order ${order}`}</dt>
            <dd className="text-xl font-black tabular-nums">{two(value)}</dd>
          </div>
        ))}
      </dl>
      {board.benchmarkSources.length ? (
        <div className="rounded-[var(--radius-control)] border border-border p-3">
          <p className="text-xs font-semibold text-muted-foreground">Rank agreement with {board.benchmarkSources.join(', ')} (Spearman, 1 = same order)</p>
          <table className="mt-2 w-full text-sm">
            <caption className="sr-only">Rank correlation between AI and human scores</caption>
            <tbody>
              {board.comparisons.map((pair) => (
                <tr key={pair.label} className="border-t border-border first:border-t-0">
                  <th scope="row" className="py-1.5 pr-3 text-left font-semibold">{pair.label}</th>
                  <td className="py-1.5 text-right font-black tabular-nums">{two(pair.spearman)}</td>
                  <td className="py-1.5 pl-3 text-right text-xs text-muted-foreground tabular-nums">n={pair.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No human scores imported yet. Import them to see how closely the AI ranks the startups.</p>
      )}
    </div>
  )
}

export function RubricTable({ board }: { board: RubricBoard }) {
  const keys = benchmarkKeys(board.rows)
  const rows = [...board.rows].sort((a, b) => (b.means.overall ?? -1) - (a.means.overall ?? -1) || a.startup.localeCompare(b.startup))
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] border-collapse text-sm">
        <caption className="sr-only">AI rubric scores with names hidden, and human scores</caption>
        <thead>
          <tr className="border-b border-border">
            <th scope="col" className={head}>Startup</th>
            {board.criteria.map((criterion) => <th key={criterion.id} scope="col" className={cn(head, 'text-center')}>{criterion.label}</th>)}
            <th scope="col" className={cn(head, 'text-center')}>Calls</th>
            {keys.map((key) => <th key={key} scope="col" className={cn(head, 'border-l border-border text-center')}>{keyLabel(key)}</th>)}
            {keys.length ? <th scope="col" className={cn(head, 'text-center')}>Recommended</th> : null}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.deckId} className="border-b border-border last:border-b-0">
              <th scope="row" className={cn(cell, 'max-w-[18rem] text-left font-semibold')}>
                <span className="block truncate" title={row.startup}>{row.startup}</span>
                {row.leftover.length ? <span className="block text-xs font-normal text-muted-foreground">Name may show: {row.leftover.join(', ')}</span> : null}
              </th>
              {board.criteria.map((criterion) => (
                <td key={criterion.id} className={cn(cell, 'text-center tabular-nums', criterion.id === 'overall' && 'font-black')}>{one(row.means[criterion.id])}</td>
              ))}
              <td className={cn(cell, 'text-center tabular-nums text-muted-foreground')}>
                {row.calls}/{board.runsPerDeck}{row.failed ? <span className="block text-xs text-destructive">{row.failed} failed</span> : null}
              </td>
              {keys.map((key) => <td key={key} className={cn(cell, 'border-l border-border text-center tabular-nums')}>{one(row.benchmark?.scores[key])}</td>)}
              {keys.length ? <td className={cn(cell, 'text-center font-semibold')}>{row.benchmark?.recommended === true ? 'Yes' : row.benchmark?.recommended === false ? 'No' : '–'}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

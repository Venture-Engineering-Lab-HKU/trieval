'use client'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Badge } from '@/components/ui/badge'
import { ContentState } from '@/components/layout/content-state'
import { AdminOperationsHero, AdminOperationsSection, AdminOperationsShell, AdminOperationsStats } from '../admin-operations'
import type { DirectoryReadState, ShortlistResponse } from '@/lib/workspace/submissions/directory-contracts'

export function ShortlistDirectoryScreen({ readState, data, selectedCount, quotaInput, trackInput, onQuotaChange, onTrackChange, onRecompute, onExport }: {
  readState: DirectoryReadState; data: ShortlistResponse | null; selectedCount: number
  quotaInput: string; trackInput: string
  onQuotaChange: (value: string) => void; onTrackChange: (value: string) => void
  onRecompute: () => void; onExport: () => void
}) {
  const count = (value: number) => readState === 'ready' ? value : readState === 'loading' ? 'Loading' : 'Unavailable'
  return <AdminOperationsShell>
    <AdminOperationsHero eyebrow="Admin shortlist" title="Stage 2 shortlist" description="Recommendation-first ranking using 3Y, 2Y, and 1Y tier rules.">
      <AdminOperationsStats items={[{ label: 'Applications', value: count(data?.totals.applications || 0) }, { label: 'Tier 1', value: count(data?.totals.tier1 || 0), tone: 'success' }, { label: 'Tier 2', value: count(data?.totals.tier2 || 0) }, { label: 'Selected', value: count(selectedCount), tone: 'warning' }]} />
    </AdminOperationsHero>
    <AdminOperationsSection title="Selection controls" description="Changes regenerate the shortlist automatically. Recompute runs the current controls again.">
      <div className="grid min-w-0 gap-4 @xl:grid-cols-2">
        <Field label="Selection quota" hint="Minimum 1. An empty or zero value uses the existing default of 30.">{control => <Input {...control} type="number" min="1" value={quotaInput} onChange={event => onQuotaChange(event.target.value)} />}</Field>
        <Field label="Track (optional)" hint="Exact track name; leave empty to include all tracks.">{control => <Input {...control} value={trackInput} onChange={event => onTrackChange(event.target.value)} />}</Field>
      </div>
      <div className="mt-5 flex flex-wrap gap-2">
        <Button type="button" onClick={onRecompute} aria-busy={readState === 'loading'}>Recompute</Button>
        <Button type="button" onClick={onExport} variant="outline" disabled={readState !== 'ready' || !data?.rows.length}>Export CSV</Button>
      </div>
    </AdminOperationsSection>
    <AdminOperationsSection title="Ranked teams" description="Shortlist output ordered by selection rules, vote pattern, and average score.">
      {readState === 'loading' ? <ContentState kind="loading" description="Generating shortlist…" /> : readState === 'unavailable' ? (
        <ContentState kind="unavailable" title="Shortlist unavailable" description="The current selection could not be generated. Your controls have been kept." action={<Button type="button" variant="outline" onClick={onRecompute}>Retry shortlist</Button>} />
      ) : !data?.rows.length ? <ContentState kind="empty" title="No ranked teams in this scope" description="No completed team decks were returned for these controls. Change the track or try again after evaluations complete." /> : <>
        <p className="mb-4 text-sm text-muted-foreground">Generated quota: {data.quota}. Track: {data.track || 'All tracks'}.</p>
        <div role="region" aria-label="Ranked shortlist" tabIndex={0} className="min-w-0 overflow-x-auto rounded-[var(--radius-control)] border border-border outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <table className="w-full text-sm">
            <caption className="sr-only">Shortlist selection, vote counts, scores, and evaluation counts</caption>
            <thead><tr className="border-b border-border bg-muted/40">{['Rank', 'Selected', 'Team', 'Track', 'Tier', 'Votes', 'Avg Score', 'Evaluations'].map(label => <th key={label} scope="col" className="px-3 py-3 text-left font-semibold">{label}</th>)}</tr></thead>
            <tbody>{data.rows.map(row => <tr key={row.deck_id} className="border-b border-border last:border-0">
              <td className="px-3 py-3">{row.rank ?? '-'}</td>
              <td className="px-3 py-3"><Badge variant="secondary" className={row.selected ? 'bg-success-surface text-success' : undefined} aria-label={row.selected ? 'Selected' : 'Not selected'}>{row.selected ? 'Y' : 'N'}</Badge></td>
              <th scope="row" className="break-words px-3 py-3 text-left font-semibold">{row.team_name}</th>
              <td className="break-words px-3 py-3">{row.track}</td>
              <td className="px-3 py-3"><Badge variant={row.tier === 0 ? 'secondary' : 'outline'} className="whitespace-normal">{row.tier === 0 ? 'Not Qualified' : `Tier ${row.tier}`}</Badge></td>
              <td className="px-3 py-3">{row.yes_votes}Y / {row.no_votes}N</td>
              <td className="px-3 py-3">{row.average_score.toFixed(2)}</td>
              <td className="px-3 py-3">{row.evaluations_count}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </>}
    </AdminOperationsSection>
  </AdminOperationsShell>
}

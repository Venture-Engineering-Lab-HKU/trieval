'use client'

import Link from 'next/link'
import { Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { ContentState } from '@/components/layout/content-state'
import type { AccessibleDeckRow } from '@/lib/workspace/submissions/personal-directory-contracts'
import type { DirectoryReadState } from '@/lib/workspace/submissions/directory-contracts'
import { SubmissionsHero, SubmissionsPageShell, SubmissionsSection, SubmissionsStatsGrid } from '../submissions-overview'
import { AccessibleDeckCard } from './accessible-deck-card'

export function AccessibleSubmissionDirectoryScreen({ filtered, summary, readState, query, statusFilter, onQueryChange, onStatusChange, onRetry }: {
  filtered: AccessibleDeckRow[]; summary: { total: number; completed: number; inReview: number }
  readState: DirectoryReadState; query: string; statusFilter: string
  onQueryChange: (value: string) => void; onStatusChange: (value: string) => void; onRetry: () => void
}) {
  const count = (value: number) => readState === 'ready' ? value : readState === 'loading' ? 'Loading' : 'Unavailable'
  return <SubmissionsPageShell>
    <SubmissionsHero eyebrow="Accessible materials" title="Submissions" description="Materials from teams you can access and your own submissions." actions={<Button asChild><Link href="/user/new-submission">New submission</Link></Button>}>
      <SubmissionsStatsGrid items={[{ label: 'Versions', value: count(summary.total) }, { label: 'Completed', value: count(summary.completed), tone: 'success' }, { label: 'In review', value: count(summary.inReview) }]} />
    </SubmissionsHero>
    <SubmissionsSection title="Submission list" description={readState === 'ready' ? `${filtered.length} ${filtered.length === 1 ? 'result' : 'results'}` : 'Accessible materials and evaluation status.'}>
      <div className="mb-5 grid min-w-0 gap-4 @xl:grid-cols-2">
        <Field label="Search accessible submissions">{control => <div className="relative"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input {...control} value={query} onChange={event => onQueryChange(event.target.value)} placeholder="Search team or submission…" className="pl-10" /></div>}</Field>
        <Field label="Submission status">{control => <NativeSelect {...control} value={statusFilter} onChange={event => onStatusChange(event.target.value)}><option value="all">All status</option><option value="uploaded">Ready</option><option value="assigned">Queued</option><option value="evaluating">Evaluating</option><option value="completed">Report ready</option><option value="failed">Failed</option></NativeSelect>}</Field>
      </div>
      {readState === 'loading' ? <ContentState kind="loading" description="Loading submissions…" /> : readState === 'unavailable' ? (
        <ContentState kind="unavailable" title="Submissions unavailable" description="The accessible directory could not be read. Your filters have been kept." action={<Button type="button" variant="outline" onClick={onRetry}>Try again</Button>} />
      ) : filtered.length === 0 ? <ContentState kind={summary.total === 0 ? 'empty' : 'no-matches'} title={summary.total === 0 ? 'No accessible submissions yet' : 'No matching submissions'} description={summary.total === 0 ? 'Materials you submit or can access through a team will appear here.' : 'Change your search or status filter to see existing materials.'} /> : (
        <ul className="grid min-w-0 gap-3">{filtered.map(deck => <li key={deck.deck_id} className="min-w-0"><AccessibleDeckCard deck={deck} /></li>)}</ul>
      )}
    </SubmissionsSection>
  </SubmissionsPageShell>
}

'use client'

import Link from 'next/link'
import { Plus, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { ContentState } from '@/components/layout/content-state'
import { CohortSelector } from '@/components/teams/cohort-selector'
import { formatVersionStatus } from '@/lib/versions/version-format'
import { displayScore10, scoreLabel } from '@/lib/workspace/submissions/directory-model'
import type { AdminSubmissionRow, DeckWithTeamAndScore, DirectoryReadState, ModeFilter, StatusFilter } from '@/lib/workspace/submissions/directory-contracts'
import { SubmissionCard, SubmissionsHero, SubmissionsPageShell, SubmissionsSection, SubmissionsStatsGrid } from './submissions-overview'

export function AdminSubmissionDirectoryScreen({ readState, rows, filteredDecks, filteredCount, summary, query, statusFilter, modeFilter, cohortFilter, exporting, currentPage, pageSize, totalPages, firstItem, lastItem, onQueryChange, onStatusChange, onModeChange, onCohortChange, onPageSizeChange, onPrevious, onNext, onExport, onRetry }: {
  readState: DirectoryReadState
  rows: AdminSubmissionRow[]
  filteredDecks: DeckWithTeamAndScore[]
  filteredCount: number
  summary: { submissions: number; versions: number; readyReports: number }
  query: string; statusFilter: StatusFilter; modeFilter: ModeFilter; cohortFilter: string | null
  exporting: boolean; currentPage: number; pageSize: number; totalPages: number; firstItem: number; lastItem: number
  onQueryChange: (value: string) => void
  onStatusChange: (value: StatusFilter) => void
  onModeChange: (value: ModeFilter) => void
  onCohortChange: (value: string | null) => void
  onPageSizeChange: (value: number) => void
  onPrevious: () => void; onNext: () => void; onExport: () => void; onRetry: () => void
}) {
  const hasFilters = statusFilter !== 'all' || modeFilter !== 'all' || !!cohortFilter || !!query
  const count = (value: number) => readState === 'ready' ? value : readState === 'loading' ? 'Loading' : 'Unavailable'
  const create = <Button asChild><Link href="/admin/new-submission"><Plus aria-hidden="true" className="size-4" />New submission</Link></Button>
  return (
    <SubmissionsPageShell>
      <SubmissionsHero title="Submissions" description="Manage pitch materials, versions, scores, and reports from one place." actions={create}>
        <SubmissionsStatsGrid items={[{ label: 'Submissions', value: count(summary.submissions) }, { label: 'Versions', value: count(summary.versions) }, { label: 'Reports ready', value: count(summary.readyReports), tone: 'success' }]} />
      </SubmissionsHero>
      <SubmissionsSection title="Submission list" description={readState === 'ready' ? `${filteredCount} ${filteredCount === 1 ? 'result' : 'results'}${hasFilters ? ' (filtered)' : ''}` : 'Submission directory and read-only export controls.'}>
        <div className="grid min-w-0 gap-4 @xl:grid-cols-2 @6xl:grid-cols-4">
          <Field label="Search submissions">{control => <div className="relative"><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input {...control} value={query} onChange={event => onQueryChange(event.target.value)} placeholder="Search submission or team…" className="pl-10" /></div>}</Field>
          <Field label="Submission status">{control => <NativeSelect {...control} value={statusFilter} onChange={event => onStatusChange(event.target.value as StatusFilter)}>
            <option value="all">All status</option><option value="uploaded">Ready</option><option value="assigned">Queued</option><option value="evaluating">Evaluating</option><option value="completed">Report ready</option><option value="failed">Needs attention</option>
          </NativeSelect>}</Field>
          <Field label="Review type">{control => <NativeSelect {...control} value={modeFilter} onChange={event => onModeChange(event.target.value as ModeFilter)}>
            <option value="all">All review types</option><option value="ai">AI</option><option value="human">Human</option><option value="hybrid">AI + Human</option>
          </NativeSelect>}</Field>
          <Field label="Team">{control => <CohortSelector {...control} value={cohortFilter} onChange={onCohortChange} placeholder="All teams" includeAll className="w-full" />}</Field>
        </div>
        <div className="my-5 flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={onExport} disabled={exporting} aria-busy={exporting}>{exporting ? 'Exporting...' : 'Export CSV'}</Button>
          <p className="text-sm text-muted-foreground">Exports all accessible evaluations, not this filtered list.</p>
        </div>
        {readState === 'loading' ? <ContentState kind="loading" description="Loading submissions…" /> : readState === 'unavailable' ? (
          <ContentState kind="unavailable" title="Submissions unavailable" description="The directory could not be read. Your filters have been kept." action={<Button type="button" variant="outline" onClick={onRetry}>Retry submissions</Button>} />
        ) : rows.length === 0 ? (
          <ContentState kind={summary.submissions === 0 ? 'empty' : 'no-matches'} title={summary.submissions === 0 ? 'No submissions in this scope' : 'No matching submissions'} description={summary.submissions === 0 ? 'Add pitch materials or choose another team scope.' : 'Change your search, status, or review-type filters to see existing submissions.'} action={summary.submissions === 0 ? create : undefined} />
        ) : <ul className="space-y-3">{rows.map(row => {
          const latestBranch = row.branches[row.branches.length - 1]
          const latestDeck = filteredDecks.find(deck => deck.deck_id === row.latest_deck_id)
          return <li key={row.submission_id}><SubmissionCard href={`/admin/decks/${row.latest_deck_id}/results`} title={row.title} track={row.track} versionCount={row.branches.length} latestVersionLabel={latestBranch?.branch_name} statusLabel={formatVersionStatus(row.latest_status)} scoreLabel={latestDeck ? scoreLabel(latestDeck) : row.latest_score === null ? 'Not scored' : displayScore10(row.latest_score).toFixed(1)} updatedAt={new Date(row.updated_at).toLocaleDateString()} /></li>
        })}</ul>}
        {readState === 'ready' && filteredCount > 0 ? <nav aria-label="Submission pagination" className="mt-5 flex min-w-0 flex-wrap items-end justify-between gap-4 border-t border-border pt-4">
          <div className="flex min-w-0 flex-wrap items-end gap-3">
            <Field label="Rows per page">{control => <NativeSelect {...control} value={pageSize} onChange={event => onPageSizeChange(Number(event.target.value))}><option value={10}>10</option><option value={20}>20</option><option value={50}>50</option></NativeSelect>}</Field>
            <p className="py-3 text-sm text-muted-foreground">Showing {firstItem}-{lastItem} of {filteredCount}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" onClick={onPrevious} disabled={currentPage === 1}>Previous</Button>
            <span className="text-sm font-semibold" aria-live="polite">Page {currentPage} of {totalPages}</span>
            <Button type="button" variant="outline" onClick={onNext} disabled={currentPage === totalPages}>Next</Button>
          </div>
        </nav> : null}
      </SubmissionsSection>
    </SubmissionsPageShell>
  )
}

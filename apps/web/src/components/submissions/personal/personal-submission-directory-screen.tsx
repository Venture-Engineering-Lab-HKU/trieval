'use client'

import Link from 'next/link'
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContentState } from '@/components/layout/content-state'
import { DirectoryToolbar } from '@/components/layout/directory-toolbar'
import { DataList, DataListItem, DataListItems } from '@/components/ui/data-list'
import { SubmissionDirectoryRow } from '@/components/submissions/directory/submission-directory-row'
import { formatBranchStatus } from '@/lib/workspace/branches'
import { displayScore10 } from '@/lib/workspace/submissions/directory-model'
import type { PersonalSubmissionRow } from '@/lib/workspace/submissions/personal-directory-contracts'
import type { DirectoryReadState } from '@/lib/workspace/submissions/directory-contracts'
import type { OwnSubmissionStatusFilter } from '@/lib/workspace/submissions/personal-directory-model'
import { SubmissionsHero, SubmissionsPageShell } from '../submissions-overview'

const noop = () => {}

export function PersonalSubmissionDirectoryScreen({
  rows,
  stats,
  readState,
  loadError,
  onRetry,
  query = '',
  statusFilter = 'all',
  filterCounts = { all: stats.submissions, evaluating: 0, completed: 0, failed: 0 },
  filteredCount = rows.length,
  currentPage = 0,
  totalPages = 1,
  firstItem = rows.length ? 1 : 0,
  lastItem = rows.length,
  onQueryChange = noop,
  onStatusChange = noop,
  onPrevious = noop,
  onNext = noop,
}: {
  rows: PersonalSubmissionRow[]
  stats: { submissions: number; versions: number; readyReports: number }
  readState: DirectoryReadState; loadError: string | null; onRetry: () => void
  query?: string
  statusFilter?: OwnSubmissionStatusFilter
  filterCounts?: Record<OwnSubmissionStatusFilter, number>
  filteredCount?: number
  currentPage?: number
  totalPages?: number
  firstItem?: number
  lastItem?: number
  onQueryChange?: (value: string) => void
  onStatusChange?: (value: OwnSubmissionStatusFilter) => void
  onPrevious?: () => void
  onNext?: () => void
}) {
  const create = <Button asChild><Link href="/user/new-submission"><Plus aria-hidden="true" className="size-4" />New submission</Link></Button>
  const sourceEmpty = stats.submissions === 0 || (rows.length === 0 && query.length === 0 && statusFilter === 'all')

  return <SubmissionsPageShell>
    <SubmissionsHero title="Submissions" variant="plain" actions={<div className="xl:hidden">{create}</div>} />
    <DirectoryToolbar
      query={query}
      onQueryChange={onQueryChange}
      searchLabel="Search submissions"
      activeFilter={statusFilter}
      onFilterChange={(value) => onStatusChange(value as OwnSubmissionStatusFilter)}
      filters={[
        { value: 'all', label: 'All', count: filterCounts.all },
        { value: 'evaluating', label: 'Evaluating', count: filterCounts.evaluating },
        { value: 'completed', label: 'Completed', count: filterCounts.completed },
        { value: 'failed', label: 'Failed', count: filterCounts.failed },
      ]}
    />
    <h2 className="sr-only">Your submissions</h2>
    <DataList viewportFill footer={readState === 'ready' && stats.submissions ? <>
      <span>{firstItem}–{lastItem} of {filteredCount}</span>
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" size="icon-sm" aria-label="Previous submissions page" disabled={currentPage === 0} onClick={onPrevious}><ChevronLeft className="size-4" /></Button>
        <Button type="button" variant="outline" size="icon-sm" aria-label="Next submissions page" disabled={currentPage >= totalPages - 1} onClick={onNext}><ChevronRight className="size-4" /></Button>
      </div>
    </> : undefined}>
      {readState === 'loading' ? <ContentState kind="loading" description="Loading submissions…" /> : readState === 'unavailable' ? (
        <ContentState kind="unavailable" title="Submissions could not be loaded" description={loadError || 'The directory could not be read.'} action={<Button type="button" variant="outline" onClick={onRetry}>Try again</Button>} />
      ) : sourceEmpty ? (
        <ContentState kind="empty" title="Create your first submission" description="Submit a document, image, video, or link, then compare new versions as the material changes." action={create} />
      ) : rows.length === 0 ? (
        <ContentState kind="no-matches" title="No matching submissions" description="Try another search or status filter." />
      ) : <DataListItems label="Your submissions">{rows.map(row => {
        const latestBranch = row.branches[row.branches.length - 1]
        return <DataListItem key={row.submission_id}><SubmissionDirectoryRow href={`/user/submissions/${row.submission_id}`} title={row.title} track={row.track} versionCount={row.branches.length} latestVersionLabel={latestBranch?.branch_name} statusLabel={formatBranchStatus(row.latest_status)} scoreLabel={row.latest_score === null ? 'Not scored' : displayScore10(row.latest_score).toFixed(1)} updatedAt={new Date(row.updated_at).toLocaleDateString()} contextLabel={row.team_context?.name ? `Team: ${row.team_context.name}` : 'Independent'} /></DataListItem>
      })}</DataListItems>}
    </DataList>
  </SubmissionsPageShell>
}

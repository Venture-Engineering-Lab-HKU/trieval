'use client'

import Link from 'next/link'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContentState } from '@/components/layout/content-state'
import { formatBranchStatus } from '@/lib/workspace/branches'
import type { PersonalSubmissionRow } from '@/lib/workspace/submissions/personal-directory-contracts'
import type { DirectoryReadState } from '@/lib/workspace/submissions/directory-contracts'
import { SubmissionCard, SubmissionsHero, SubmissionsPageShell, SubmissionsSection, SubmissionsStatsGrid } from '../submissions-overview'

export function PersonalSubmissionDirectoryScreen({ rows, stats, readState, loadError, onRetry }: {
  rows: PersonalSubmissionRow[]
  stats: { submissions: number; versions: number; readyReports: number }
  readState: DirectoryReadState; loadError: string | null; onRetry: () => void
}) {
  const count = (value: number) => readState === 'ready' ? value : readState === 'loading' ? 'Loading' : 'Unavailable'
  const create = <Button asChild><Link href="/user/new-submission"><Plus aria-hidden="true" className="size-4" />New submission</Link></Button>
  return <SubmissionsPageShell>
    <SubmissionsHero title="Submissions" description="Track submitted materials, evaluation progress, versions, and completed reports." actions={create}>
      <SubmissionsStatsGrid items={[{ label: 'Submissions', value: count(stats.submissions) }, { label: 'Versions', value: count(stats.versions) }, { label: 'Reports ready', value: count(stats.readyReports), tone: 'success' }]} />
    </SubmissionsHero>
    <SubmissionsSection title="Your submissions" description="Materials submitted by you, grouped with their versions.">
      {readState === 'loading' ? <ContentState kind="loading" description="Loading submissions…" /> : readState === 'unavailable' ? (
        <ContentState kind="unavailable" title="Submissions could not be loaded" description={loadError || 'The directory could not be read.'} action={<Button type="button" variant="outline" onClick={onRetry}>Try again</Button>} />
      ) : rows.length === 0 ? (
        <ContentState kind="empty" title="Create your first submission" description="Submit a document, image, video, or link, then compare new versions as the material changes." action={create} />
      ) : <ul className="grid min-w-0 gap-4">{rows.map(row => {
        const latestBranch = row.branches[row.branches.length - 1]
        return <li key={row.submission_id} className="min-w-0"><SubmissionCard href={`/user/submissions/${row.submission_id}`} title={row.title} track={row.track} versionCount={row.branches.length} latestVersionLabel={latestBranch?.branch_name} statusLabel={formatBranchStatus(row.latest_status)} scoreLabel={row.latest_score === null ? 'Not scored' : row.latest_score.toFixed(2)} updatedAt={new Date(row.updated_at).toLocaleDateString()} contextLabel={row.team_context?.name ? `Team: ${row.team_context.name}` : 'Independent'} /></li>
      })}</ul>}
    </SubmissionsSection>
  </SubmissionsPageShell>
}

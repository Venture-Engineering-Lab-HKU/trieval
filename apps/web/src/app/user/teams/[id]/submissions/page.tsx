'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { FilePlus2, Search } from 'lucide-react'
import { TeamSubmissionRow } from '@/components/teams/workspace/team-submission-row'
import { Button } from '@/components/ui/button'
import { StatStrip } from '@/components/ui/stat-strip'
import { Input } from '@/components/ui/input'
import { ContentState } from '@/components/layout/content-state'
import {
  ExportCsvButton,
  Panel,
  TeamDataError,
  TeamDetailShell,
  TeamNotFound,
  TeamPageSkeleton,
} from '../_components/team-detail-ui'
import { useTeamWorkspace } from '../_components/team-workspace-provider'

export default function TeamSubmissionsPage() {
  const [query, setQuery] = useState('')
  const {
    cohort,
    cohortLoading,
    cohortError,
    submissions,
    submissionsLoading,
    submissionsError,
    submissionsReady,
    loadCohort,
    loadSubmissions,
  } = useTeamWorkspace()

  useEffect(() => {
    void loadSubmissions()
  }, [loadSubmissions])

  const summary = useMemo(() => {
    const reportReady = submissions.filter((submission) => (
      submission.status === 'completed' || typeof submission.average_score === 'number'
    )).length
    const inProgress = submissions.filter((submission) => (
      submission.status === 'assigned' || submission.status === 'evaluating'
    )).length
    const failed = submissions.filter((submission) => submission.status === 'failed').length
    return { total: submissions.length, reportReady, inProgress, failed }
  }, [submissions])
  const filteredSubmissions = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return submissions
    return submissions.filter(submission => (
      [submission.team_name, submission.branch_name, submission.status, submission.requested_evaluation_mode]
        .some(value => value?.toLowerCase().includes(normalized))
    ))
  }, [query, submissions])

  if (cohortLoading) return <TeamPageSkeleton label="Loading team submissions" />
  if (!cohort) return <TeamNotFound message={cohortError ?? undefined} onRetry={() => void loadCohort(true)} />

  return (
    <TeamDetailShell
      cohort={cohort}
      active="submissions"
      actions={
        <div className="grid gap-2 sm:flex sm:flex-wrap">
          {cohort.can_manage ? <ExportCsvButton cohortId={cohort.cohort_id} /> : null}
          <Button asChild>
            <Link href={`/user/new-submission?team_id=${encodeURIComponent(cohort.cohort_id)}`}>
              <FilePlus2 className="size-4" />
              New submission
            </Link>
          </Button>
        </div>
      }
    >
      {submissionsReady && !submissionsError ? <StatStrip items={[
        { label: 'Submissions', value: summary.total, detail: 'all materials' },
        { label: 'In progress', value: summary.inProgress, detail: 'assigned or evaluating' },
        { label: 'Reports ready', value: summary.reportReady },
        { label: 'Needs attention', value: summary.failed, detail: 'failed evaluations', tone: summary.failed ? 'danger' : 'default' },
      ]} /> : null}

      {submissionsLoading && submissionsReady ? <ContentState kind="loading" description="Refreshing submissions…" /> : null}

      {submissionsError ? (
        <TeamDataError message={submissions.length ? `${submissionsError}. Previously loaded submissions may be out of date.` : submissionsError} onRetry={() => void loadSubmissions(true)} />
      ) : null}

      <Panel title="All submissions" actions={(
        <div className="relative w-[17.5rem] max-w-full">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={event => setQuery(event.target.value)} aria-label="Search submissions" placeholder="Search submissions" className="h-10 pl-10" />
        </div>
      )}>
        {submissionsError && submissions.length === 0 ? null : !submissionsReady ? (
          <ContentState kind="loading" description="Loading submissions…" />
        ) : submissions.length === 0 ? (
          <ContentState
            kind="empty"
            title="No submissions yet"
            description="Start a submission to evaluate a document, image, video, or other supported material."
            action={
              <Button asChild>
                <Link href={`/user/new-submission?team_id=${encodeURIComponent(cohort.cohort_id)}`}>
                  <FilePlus2 className="size-4" />
                  New submission
                </Link>
              </Button>
            }
          />
          ) : filteredSubmissions.length === 0 ? (
            <ContentState kind="no-matches" description="No submissions match this search." />
          ) : (
          <div className="grid gap-3">
            {filteredSubmissions.map(submission => <TeamSubmissionRow key={submission.deck_id} cohortId={cohort.cohort_id} submission={submission} />)}
          </div>
        )}
      </Panel>
    </TeamDetailShell>
  )
}

'use client'

import Link from 'next/link'
import { useEffect, useMemo } from 'react'
import { FilePlus2 } from 'lucide-react'
import { TeamSubmissionRow } from '@/components/teams/workspace/team-submission-row'
import { Button } from '@/components/ui/button'
import { ContentState } from '@/components/layout/content-state'
import {
  ExportCsvButton,
  MetricTile,
  Panel,
  SectionHeader,
  TeamDataError,
  TeamDetailShell,
  TeamNotFound,
  TeamPageSkeleton,
} from '../_components/team-detail-ui'
import { useTeamWorkspace } from '../_components/team-workspace-provider'

export default function TeamSubmissionsPage() {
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
      <SectionHeader
        title="Submissions"
        description="Documents, images, videos, and other submitted materials with their evaluation progress."
      />

      {submissionsReady && !submissionsError ? <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile label="Submissions" value={summary.total} detail="All materials" tone="accent" />
        <MetricTile label="In progress" value={summary.inProgress} detail="Assigned or evaluating" />
        <MetricTile label="Reports ready" value={summary.reportReady} detail="Results available" />
        <MetricTile label="Needs attention" value={summary.failed} detail="Failed evaluations" />
      </section> : null}

      {submissionsLoading && submissionsReady ? <ContentState kind="loading" description="Refreshing submissions…" /> : null}

      {submissionsError ? (
        <TeamDataError message={submissions.length ? `${submissionsError}. Previously loaded submissions may be out of date.` : submissionsError} onRetry={() => void loadSubmissions(true)} />
      ) : null}

      <Panel>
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
        ) : (
          <div className="grid gap-3">
            {submissions.map(submission => <TeamSubmissionRow key={submission.deck_id} cohortId={cohort.cohort_id} submission={submission} />)}
          </div>
        )}
      </Panel>
    </TeamDetailShell>
  )
}

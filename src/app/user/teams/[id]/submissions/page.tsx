'use client'

import Link from 'next/link'
import { useEffect, useMemo } from 'react'
import { ArrowUpRight, FilePlus2 } from 'lucide-react'
import { formatVersionName } from '@/lib/versions/version-format'
import { Button } from '@/components/ui/button'
import {
  EmptyState,
  ExportCsvButton,
  MetricTile,
  Panel,
  SectionHeader,
  StatePill,
  TeamDataError,
  TeamDetailShell,
  TeamNotFound,
  TeamPageSkeleton,
  deckMaterialLabel,
  deckTeamName,
  formatDate,
  formatScore,
  reviewModeLabel,
  submissionStatusLabel,
  submissionStatusTone,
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
        <div className="flex flex-wrap gap-2">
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

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Submissions" value={summary.total} detail="All materials" tone="accent" />
        <MetricTile label="In progress" value={summary.inProgress} detail="Assigned or evaluating" />
        <MetricTile label="Reports ready" value={summary.reportReady} detail="Results available" />
        <MetricTile label="Needs attention" value={summary.failed} detail="Failed evaluations" />
      </section>

      {submissionsError ? (
        <TeamDataError message={submissionsError} onRetry={() => void loadSubmissions(true)} />
      ) : null}

      <Panel>
        {submissionsLoading && submissions.length === 0 ? (
          <EmptyState message="Loading submissions…" />
        ) : submissions.length === 0 ? (
          <div className="rounded-[20px] border border-dashed border-[rgba(14,15,12,0.16)] bg-[#fbfcf8] p-8 text-center">
            <h2 className="text-xl font-black">No submissions yet</h2>
            <p className="mx-auto mt-2 max-w-lg text-sm font-semibold leading-6 text-[#454745]">
              Start a submission to evaluate a document, image, video, or other supported material.
            </p>
            <Button asChild className="mt-4">
              <Link href={`/user/new-submission?team_id=${encodeURIComponent(cohort.cohort_id)}`}>
                <FilePlus2 className="size-4" />
                New submission
              </Link>
            </Button>
          </div>
        ) : (
          <div className="grid gap-3">
            {submissions.map((submission) => (
              <article
                key={submission.deck_id}
                className="grid gap-4 rounded-[20px] bg-[#fbfcf8] p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center xl:grid-cols-[minmax(0,1.2fr)_150px_150px_150px_90px_auto]"
              >
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-black">{deckTeamName(submission)}</h2>
                  <p className="mt-1 text-xs font-semibold text-[#454745]">
                    {deckMaterialLabel(submission)} · {formatVersionName(submission.branch_name, submission.branch_order)} · Added {formatDate(submission.created_at)}
                  </p>
                </div>

                <div>
                  <div className="text-[10px] font-black uppercase tracking-wide text-[#6b6f68]">Status</div>
                  <StatePill tone={submissionStatusTone(submission.status)}>
                    {submissionStatusLabel(submission.status)}
                  </StatePill>
                </div>

                <div>
                  <div className="text-[10px] font-black uppercase tracking-wide text-[#6b6f68]">Review mode</div>
                  <div className="mt-1 text-sm font-black">{reviewModeLabel(submission.requested_evaluation_mode)}</div>
                </div>

                <div>
                  <div className="text-[10px] font-black uppercase tracking-wide text-[#6b6f68]">Result</div>
                  <div className="mt-1 text-sm font-black">
                    {typeof submission.average_score === 'number'
                      ? `${formatScore(submission.average_score)} / ${submission.scale_max ?? 10}`
                      : 'Not ready'}
                  </div>
                </div>

                <div className="hidden xl:block">
                  <div className="text-[10px] font-black uppercase tracking-wide text-[#6b6f68]">Reviews</div>
                  <div className="mt-1 text-sm font-black">{submission.evaluation_count ?? 0}</div>
                </div>

                <Button asChild size="icon" className="justify-self-start sm:justify-self-end" aria-label="Open submission">
                  <Link href={`/user/teams/${cohort.cohort_id}/submissions/${submission.deck_id}`}>
                    <ArrowUpRight className="size-4" />
                  </Link>
                </Button>
              </article>
            ))}
          </div>
        )}
      </Panel>
    </TeamDetailShell>
  )
}

'use client'

import Link from 'next/link'
import { useEffect, useMemo } from 'react'
import { ArrowRight, BarChart3, FilePlus2, Settings2, UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { formatVersionName } from '@/lib/versions/version-format'
import { formatEvaluationMode } from '@/lib/workspace/branches'
import {
  EmptyState,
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
  submissionStatusLabel,
  submissionStatusTone,
} from './_components/team-detail-ui'
import { useTeamWorkspace } from './_components/team-workspace-provider'

function accessDescription(role?: string | null) {
  if (role === 'evaluator') return 'You can open team submissions and complete review work assigned to you.'
  if (role === 'entrepreneur') return 'You can create submissions, follow evaluation progress, and open completed reports.'
  return 'You can open team submissions and follow shared evaluation progress.'
}

export default function UserTeamOverviewPage() {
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
    const reports = submissions.filter((submission) => (
      submission.status === 'completed' || typeof submission.average_score === 'number'
    )).length
    const inProgress = submissions.filter((submission) => (
      submission.status === 'assigned' || submission.status === 'evaluating'
    )).length
    const needsAttention = submissions.filter((submission) => submission.status === 'failed').length
    return { total: submissions.length, reports, inProgress, needsAttention }
  }, [submissions])

  if (cohortLoading) return <TeamPageSkeleton label="Loading team overview" />
  if (!cohort) return <TeamNotFound message={cohortError ?? undefined} onRetry={() => void loadCohort(true)} />

  const reviewMode = cohort.evaluation_mode_policy === 'locked' && cohort.locked_evaluation_mode
    ? formatEvaluationMode(cohort.locked_evaluation_mode)
    : 'Chosen per submission'

  return (
    <TeamDetailShell
      cohort={cohort}
      active="overview"
      actions={
        <Button asChild>
          <Link href={`/user/new-submission?team_id=${encodeURIComponent(cohort.cohort_id)}`}>
            <FilePlus2 className="size-4" />
            New submission
          </Link>
        </Button>
      }
    >
      <SectionHeader
        title="Overview"
        description="The quickest view of this team’s submissions and current work."
      />

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricTile label="Submissions" value={summary.total} detail="All team materials" tone="accent" />
        <MetricTile label="In progress" value={summary.inProgress} detail="Assigned or evaluating" />
        <MetricTile label="Reports ready" value={summary.reports} detail="Results available" />
        <MetricTile label="Needs attention" value={summary.needsAttention} detail="Failed evaluations" />
      </section>

      {submissionsError ? (
        <TeamDataError message={submissionsError} onRetry={() => void loadSubmissions(true)} />
      ) : null}

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(320px,0.75fr)]">
        <Panel
          title="Recent submissions"
          description="Latest materials added to this team."
          actions={
            <Button asChild variant="outline" size="sm">
              <Link href={`/user/teams/${cohort.cohort_id}/submissions`}>
                View all
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          }
        >
          {submissionsLoading && submissions.length === 0 ? (
            <EmptyState message="Loading submissions…" />
          ) : submissions.length === 0 ? (
            <div className="rounded-[20px] border border-dashed border-[rgba(14,15,12,0.16)] bg-[#fbfcf8] p-6 text-center">
              <h3 className="text-lg font-black">No submissions yet</h3>
              <p className="mx-auto mt-2 max-w-lg text-sm font-semibold leading-6 text-[#454745]">
                Add a document, image, video, or other supported material to begin an evaluation.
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
              {submissions.slice(0, 5).map((submission) => (
                <Link
                  key={submission.deck_id}
                  href={`/user/teams/${cohort.cohort_id}/submissions/${submission.deck_id}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-[18px] bg-[#fbfcf8] p-3.5 transition hover:bg-[#f2f4ee] sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:p-4"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-black">{deckTeamName(submission)}</div>
                    <div className="mt-1 text-xs font-semibold text-[#454745]">
                      {deckMaterialLabel(submission)} · {formatVersionName(submission.branch_name, submission.branch_order)}
                      <span className="sm:hidden"> · {formatDate(submission.created_at)}</span>
                    </div>
                  </div>
                  <StatePill tone={submissionStatusTone(submission.status)}>
                    {submissionStatusLabel(submission.status)}
                  </StatePill>
                  <span className="hidden text-xs font-bold text-[#454745] sm:block">{formatDate(submission.created_at)}</span>
                </Link>
              ))}
            </div>
          )}
        </Panel>

        <div className="grid content-start gap-4">
          <Panel title="Team workflow" description="Rules applied when new materials are submitted.">
            <dl className="grid gap-3">
              <div className="rounded-[16px] bg-[#fbfcf8] p-3">
                <dt className="text-[11px] font-black uppercase tracking-wide text-[#6b6f68]">Evaluation mode</dt>
                <dd className="mt-1 text-sm font-black">{reviewMode}</dd>
              </div>
              <div className="rounded-[16px] bg-[#fbfcf8] p-3">
                <dt className="text-[11px] font-black uppercase tracking-wide text-[#6b6f68]">People</dt>
                <dd className="mt-1 text-sm font-black">{cohort.member_count ?? 0} team members</dd>
              </div>
            </dl>
          </Panel>

          {cohort.can_manage ? (
            <Panel className="hidden md:block" title="Manage this team" description="Manager tools stay separate from everyday submission work.">
              <div className="grid gap-2">
                <Button asChild variant="outline" className="justify-between">
                  <Link href={`/user/teams/${cohort.cohort_id}/analysis`}>
                    <span className="inline-flex items-center gap-2"><BarChart3 className="size-4" />Analysis</span>
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button asChild variant="outline" className="justify-between">
                  <Link href={`/user/teams/${cohort.cohort_id}/members`}>
                    <span className="inline-flex items-center gap-2"><UsersRound className="size-4" />People</span>
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button asChild variant="outline" className="justify-between">
                  <Link href={`/user/teams/${cohort.cohort_id}/settings`}>
                    <span className="inline-flex items-center gap-2"><Settings2 className="size-4" />Setup</span>
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
              </div>
            </Panel>
          ) : (
            <Panel title="Your team access">
              <p className="text-sm font-semibold leading-6 text-[#454745]">{accessDescription(cohort.access_role)}</p>
            </Panel>
          )}
        </div>
      </section>
    </TeamDetailShell>
  )
}

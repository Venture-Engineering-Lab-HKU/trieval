'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, BarChart3, FilePlus2, Settings2, UsersRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { StatStrip } from '@/components/ui/stat-strip'
import { ContentState } from '@/components/layout/content-state'
import { TeamSubmissionRow } from '@/components/teams/workspace/team-submission-row'
import { TeamSubmitLink } from '@/components/teams/workspace/team-submit-link'
import { formatEvaluationMode } from '@/lib/workspace/branches'
import {
  Panel,
  TeamDataError,
  TeamDetailShell,
  TeamNotFound,
  TeamPageSkeleton,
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
    submissionsReady,
    loadCohort,
    loadSubmissions,
    setCohort,
  } = useTeamWorkspace()
  const [origin, setOrigin] = useState('')
  useEffect(() => { setOrigin(window.location.origin) }, [])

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
      {cohort.can_manage ? (
        <TeamSubmitLink
          cohort={cohort}
          origin={origin}
          onSaved={(saved) => setCohort((current) => current ? { ...current, ...saved } : current)}
        />
      ) : null}

      {submissionsReady && !submissionsError ? <StatStrip items={[
        { label: 'Submissions', value: summary.total, detail: 'all team materials' },
        { label: 'In progress', value: summary.inProgress, detail: 'assigned or evaluating' },
        { label: 'Reports ready', value: summary.reports },
        { label: 'Needs attention', value: summary.needsAttention, detail: 'failed evaluations', tone: summary.needsAttention ? 'danger' : 'default' },
      ]} /> : null}

      {submissionsLoading && submissionsReady ? <ContentState kind="loading" description="Refreshing submissions…" /> : null}

      {submissionsError ? (
        <TeamDataError message={submissions.length ? `${submissionsError}. Previously loaded submissions may be out of date.` : submissionsError} onRetry={() => void loadSubmissions(true)} />
      ) : null}

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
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
          {submissionsError && submissions.length === 0 ? null : !submissionsReady ? (
            <ContentState kind="loading" description="Loading submissions…" />
          ) : submissions.length === 0 ? (
            <ContentState
              kind="empty"
              title="No submissions yet"
              description="Add a document, image, video, or other supported material to begin an evaluation."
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
              {submissions.slice(0, 5).map(submission => <TeamSubmissionRow key={submission.deck_id} cohortId={cohort.cohort_id} submission={submission} compact />)}
            </div>
          )}
        </Panel>

        <div className="grid content-start gap-4">
          <Panel title="Team workflow">
            <dl className="divide-y divide-border">
              <div className="flex items-center justify-between gap-4 py-3"><dt className="text-sm font-semibold text-muted-foreground">Evaluation mode</dt><dd className="text-right text-sm font-bold">{reviewMode}</dd></div>
              <div className="flex items-center justify-between gap-4 py-3"><dt className="text-sm font-semibold text-muted-foreground">Template</dt><dd className="text-right text-sm font-bold"><Link href={`/user/teams/${cohort.cohort_id}/settings`}>View setup</Link></dd></div>
              <div className="flex items-center justify-between gap-4 py-3"><dt className="text-sm font-semibold text-muted-foreground">Submission window</dt><dd className="text-right text-sm font-bold">{cohort.submission_opens_at ? new Date(cohort.submission_opens_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : 'Open'} to {cohort.submission_closes_at ? new Date(cohort.submission_closes_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : 'open'}</dd></div>
              <div className="flex items-center justify-between gap-4 py-3"><dt className="text-sm font-semibold text-muted-foreground">People</dt><dd className="text-right text-sm font-bold">{cohort.member_count ?? '—'} team members</dd></div>
            </dl>
          </Panel>

          {cohort.can_manage ? (
            <Panel className="hidden md:block" title="Manage this team">
              <div className="divide-y divide-border">
                {[
                  { href: `/user/teams/${cohort.cohort_id}/analysis`, label: 'Analysis', description: 'Scores and patterns from reports', Icon: BarChart3 },
                  { href: `/user/teams/${cohort.cohort_id}/members`, label: 'People', description: 'Invite submitters and evaluators', Icon: UsersRound },
                  { href: `/user/teams/${cohort.cohort_id}/settings`, label: 'Setup', description: 'Template, review type and dates', Icon: Settings2 },
                ].map(({ href, label, description, Icon }) => (
                  <Link key={href} href={href} className="flex items-center justify-between gap-4 py-3 hover:bg-muted/40">
                    <span className="min-w-0">
                      <span className="flex items-center gap-2 text-sm font-bold"><Icon className="sr-only size-4" />{label}</span>
                      <span className="mt-0.5 block text-xs font-semibold text-muted-foreground">{description}</span>
                    </span>
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary"><ArrowRight className="size-4 -rotate-45" /></span>
                  </Link>
                ))}
              </div>
            </Panel>
          ) : (
            <Panel title="Your team access">
              <p className="text-sm font-semibold leading-6 text-muted-foreground">{accessDescription(cohort.access_role)}</p>
            </Panel>
          )}
        </div>
      </section>
    </TeamDetailShell>
  )
}

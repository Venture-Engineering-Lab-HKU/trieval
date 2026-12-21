'use client'

import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { PageLoader } from '@/components/layout/page-loader'
import { PageLoadingSkeleton, SkeletonPanel } from '@/components/layout/page-loading-skeleton'
import { PageFrame } from '@/components/layout/page-frame'
import { PageState } from '@/components/layout/page-state'
import { StandaloneTeamSubmissionHeader, ScopedTeamSubmissionHeader } from './team-submission-headers'
import { TeamSubmissionWorkspace } from './team-submission-workspace'
import { useTeamSubmissionDetail } from '@/lib/workspace/submissions/client/use-team-submission-detail'
import { teamSubmissionBackHref, type TeamSubmissionContext } from '@/lib/workspace/submissions/team-submission-detail'

export function TeamSubmissionDetailScreen({ deckId, checking, authorized, context, actorId, onStartupRenamed, showRawData }: {
  deckId: string
  checking: boolean
  authorized: boolean
  context: TeamSubmissionContext
  actorId?: string
  onStartupRenamed?: () => void
  showRawData?: boolean
}) {
  const controller = useTeamSubmissionDetail({ deckId, authorized, context, onStartupRenamed })
  const backHref = teamSubmissionBackHref(context)
  if (checking) return <PageLoader label="Opening submission" />
  if (!authorized) return null
  if (controller.loading) {
    return (
      <PageLoadingSkeleton label="Loading submission" width="wide" statCount={4} actionCount={3}>
        <SkeletonPanel rows={4} />
      </PageLoadingSkeleton>
    )
  }
  if (!controller.submission) {
    return (
        <PageState kind="unavailable"
          title="Submission not found"
          description="This submission could not be loaded or is no longer available."
          action={<Button asChild variant="outline"><Link href={backHref}>Back to submissions</Link></Button>}
        />
    )
  }

  const workspace = <TeamSubmissionWorkspace controller={controller} context={context} actorId={actorId} />
  return (
    <PageFrame width="wide">
      {context.kind === 'team' ? (
        <ScopedTeamSubmissionHeader controller={controller} backHref={backHref} canManageSubmission={context.canManage} />
      ) : <StandaloneTeamSubmissionHeader controller={controller} backHref={backHref} showRawData={showRawData} />}
      {workspace}
    </PageFrame>
  )
}

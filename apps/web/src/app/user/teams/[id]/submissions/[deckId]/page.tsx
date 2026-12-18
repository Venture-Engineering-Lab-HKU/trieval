'use client'

import { use } from 'react'
import { useRequireRole } from '@/hooks/use-require-role'
import { TeamSubmissionDetailScreen } from '@/components/submissions/team-submission-detail-screen'
import { useAuth } from '@/components/layout/auth-provider'
import { useTeamWorkspace } from '../../_components/team-workspace-provider'

export default function UserTeamSubmissionDetailPage({ params }: { params: Promise<{ id: string; deckId: string }> }) {
  const { id, deckId } = use(params)
  const { user } = useAuth()
  const { checking, authorized } = useRequireRole(['user', 'entrepreneur', 'evaluator', 'team_admin', 'admin', 'super_admin'])
  const { cohort, submissionsReady, leaderboardReady, loadSubmissions, loadLeaderboard } = useTeamWorkspace()
  // Lists already loaded in this team show the new startup name when reopened.
  const refreshLists = () => {
    if (submissionsReady) void loadSubmissions(true)
    if (leaderboardReady) void loadLeaderboard(true)
  }
  return (
    <TeamSubmissionDetailScreen
      deckId={deckId}
      checking={checking}
      authorized={authorized}
      actorId={user?.id}
      context={{ kind: 'team', cohortId: id, canManage: Boolean(cohort?.can_manage) }}
      onStartupRenamed={refreshLists}
    />
  )
}

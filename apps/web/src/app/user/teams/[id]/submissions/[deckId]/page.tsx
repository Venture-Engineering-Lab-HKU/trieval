'use client'

import { use } from 'react'
import { useRequireRole } from '@/hooks/use-require-role'
import { TeamSubmissionDetailScreen } from '@/components/submissions/team-submission-detail-screen'
import { useTeamWorkspace } from '../../_components/team-workspace-provider'

export default function UserTeamSubmissionDetailPage({ params }: { params: Promise<{ id: string; deckId: string }> }) {
  const { id, deckId } = use(params)
  const { checking, authorized } = useRequireRole(['user', 'entrepreneur', 'evaluator', 'team_admin', 'admin', 'super_admin'])
  const { cohort } = useTeamWorkspace()
  return (
    <TeamSubmissionDetailScreen
      deckId={deckId}
      checking={checking}
      authorized={authorized}
      context={{ kind: 'team', cohortId: id, canManage: Boolean(cohort?.can_manage) }}
    />
  )
}

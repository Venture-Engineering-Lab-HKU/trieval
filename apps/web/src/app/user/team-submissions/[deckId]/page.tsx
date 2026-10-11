'use client'

import { use } from 'react'
import { useRequireRole } from '@/hooks/use-require-role'
import { TeamSubmissionDetailScreen } from '@/components/submissions/team-submission-detail-screen'

export default function UserTeamSubmissionPage({ params }: { params: Promise<{ deckId: string }> }) {
  const { deckId } = use(params)
  const { checking, authorized } = useRequireRole(['user', 'team_admin', 'admin', 'super_admin'])
  return (
    <TeamSubmissionDetailScreen
      deckId={deckId}
      checking={checking}
      authorized={authorized}
      context={{ kind: 'standalone' }}
    />
  )
}

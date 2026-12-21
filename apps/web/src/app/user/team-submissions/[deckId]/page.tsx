'use client'

import { use } from 'react'
import { useRequireRole } from '@/hooks/use-require-role'
import { TeamSubmissionDetailScreen } from '@/components/submissions/team-submission-detail-screen'
import { useAuth } from '@/components/layout/auth-provider'

export default function UserTeamSubmissionPage({ params }: { params: Promise<{ deckId: string }> }) {
  const { deckId } = use(params)
  const { user, profile } = useAuth()
  const { checking, authorized } = useRequireRole(['user', 'team_admin', 'admin', 'super_admin'])
  return (
    <TeamSubmissionDetailScreen
      deckId={deckId}
      checking={checking}
      authorized={authorized}
      actorId={user?.id}
      context={{ kind: 'standalone' }}
      showRawData={profile?.role === 'super_admin'}
    />
  )
}

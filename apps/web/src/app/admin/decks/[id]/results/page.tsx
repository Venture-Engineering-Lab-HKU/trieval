'use client'

import { use } from 'react'
import { useSearchParams } from 'next/navigation'
import { useRequireRole } from '@/hooks/use-require-role'
import { AdminResultsScreen } from '@/components/admin/results/admin-results-screen'
import { useAuth } from '@/components/layout/auth-provider'

export default function ResultsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { user } = useAuth()
  const { checking, authorized } = useRequireRole(['super_admin'])
  const autoGenerateRequested = useSearchParams().get('auto_generate') === '1'
  return <AdminResultsScreen deckId={id} checking={checking} authorized={authorized} autoGenerateRequested={autoGenerateRequested} actorId={user?.id} />
}

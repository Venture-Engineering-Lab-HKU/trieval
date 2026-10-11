'use client'

import { use } from 'react'
import { useRequireRole } from '@/hooks/use-require-role'
import { ComparisonGroupScreen } from '@/components/admin/comparison/comparison-group-screen'

export default function ComparisonGroupDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { checking, authorized } = useRequireRole(['super_admin'])
  return <ComparisonGroupScreen groupId={id} checking={checking} authorized={authorized} />
}

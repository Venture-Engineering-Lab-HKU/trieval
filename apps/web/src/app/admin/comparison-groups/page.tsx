'use client'

import { useRequireRole } from '@/hooks/use-require-role'
import { ComparisonGroupsScreen } from '@/components/admin/comparison/comparison-groups-screen'

export default function ComparisonGroupsPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  return <ComparisonGroupsScreen checking={checking} authorized={authorized} />
}

'use client'

import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/page-loader'

export default function TeamAdminLayout({ children }: { children: React.ReactNode }) {
  const { checking, authorized } = useRequireRole(['team_admin', 'admin'])

  if (checking) return <PageLoader label="Loading your workspace" />
  if (!authorized) return null

  return <>{children}</>
}

'use client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { useQualityLab } from '@/lib/evaluation/labs/client/use-quality-lab'
import { QualityLabScreen } from '@/components/admin/labs/quality-lab-screen'

export default function AdminQualityLabPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const state = useQualityLab()
  if (checking) return <PageLoader label="Opening Quality Lab" />
  if (!authorized) return null
  return <QualityLabScreen {...state} />
}

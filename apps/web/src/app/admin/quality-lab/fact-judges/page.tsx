'use client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { useFactJudgeLab } from '@/lib/evaluation/labs/client/use-fact-judge-lab'
import { FactJudgeLabScreen } from '@/components/admin/labs/fact-judge-lab-screen'

export default function FactJudgeLabPage() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const state = useFactJudgeLab({ enabled: authorized })
  if (checking) return <PageLoader label="Opening fact-sheet judges" />
  if (!authorized) return null
  return <FactJudgeLabScreen {...state} />
}

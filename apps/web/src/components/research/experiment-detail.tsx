'use client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { useResearchDetail } from '@/lib/research/client/use-research-detail'
import { ResearchDetailScreen } from './research-detail-screen'
import { ResearchReadState } from './research-read-state'

export function ExperimentDetail({ experimentId }: { experimentId: string }) {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const state = useResearchDetail(experimentId, !checking && authorized)
  if (checking) return <PageLoader label="Opening experiment" />
  if (!authorized) return null
  if (!state.data) return <ResearchReadState title="Experiment" loading={state.loading} error={state.error} onRetry={state.retry} />
  return <ResearchDetailScreen {...state} data={state.data} />
}

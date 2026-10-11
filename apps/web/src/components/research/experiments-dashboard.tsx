'use client'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import { useResearchCatalog } from '@/lib/research/client/use-research-catalog'
import { ResearchCatalogScreen } from './research-catalog-screen'
import { ResearchReadState } from './research-read-state'

export function ExperimentsDashboard() {
  const { checking, authorized } = useRequireRole(['super_admin'])
  const state = useResearchCatalog(!checking && authorized)
  if (checking) return <PageLoader label="Opening experiment library" />
  if (!authorized) return null
  if (!state.data) return <ResearchReadState title="Experiment library" loading={state.loading} error={state.error} onRetry={state.retry} />
  return <ResearchCatalogScreen {...state} data={state.data} />
}


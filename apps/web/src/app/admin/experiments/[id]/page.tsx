import { ExperimentDetail } from '@/components/research/experiment-detail'

export default async function ExperimentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  return <ExperimentDetail experimentId={decodeURIComponent(id)} />
}


import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader } from '@/components/layout/page-header'
import { ContentState } from '@/components/layout/content-state'
import { Button } from '@/components/ui/button'

export function ResearchReadState({ title, loading, error, onRetry }: { title: string; loading: boolean; error: string; onRetry: () => void }) {
  return <PageFrame width="wide"><PageHeader eyebrow="Research" title={title} />
    <ContentState kind={loading ? 'loading' : 'unavailable'} description={loading ? 'Loading the current published research selection.' : error}
      action={!loading ? <Button type="button" variant="outline" onClick={onRetry}>Retry research read</Button> : undefined} />
  </PageFrame>
}

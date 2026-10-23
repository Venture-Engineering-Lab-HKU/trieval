import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { DeckRow } from '@/lib/workspace/comparison/contracts'
import { formatScore } from '@/lib/workspace/comparison/read'
import { StatusPill } from './workspace-ui'

export function SubmissionCard({
  deck,
  onPreview,
  onResults,
}: {
  deck: DeckRow
  onPreview: () => void
  onResults: () => void
}) {
  return (
    <article className="grid gap-4 rounded-[var(--radius-panel)] border border-border bg-muted/40 p-4 transition hover:border-primary @3xl:grid-cols-[minmax(0,1fr)_auto] @3xl:items-center">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="rounded-full px-2.5 py-1 text-[11px] font-semibold">
            PDF
          </Badge>
          <StatusPill status={deck.status} />
          {deck.rank ? (
            <Badge variant="secondary" className="rounded-full px-2.5 py-1 text-[11px] font-semibold">
              Summary rank #{deck.rank}
            </Badge>
          ) : null}
        </div>

        <h3 className="break-words text-xl font-semibold leading-tight tracking-normal md:text-lg">
          {deck.team_name || 'Untitled submission'}
        </h3>

        <div className="flex flex-wrap gap-2 text-sm font-bold text-muted-foreground">
          <span>Added {new Date(deck.created_at).toLocaleDateString()}</span>
          <span className="text-muted-foreground">/</span>
          <span>Score {formatScore(deck.average_score)}</span>
          <span className="text-muted-foreground">/</span>
          <span>Pass/fail {deck.pass_votes}/{deck.fail_votes}</span>
          <span className="text-muted-foreground">/</span>
          <span>{deck.evaluations_count} evaluations</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 @3xl:justify-end">
        <Button type="button" variant="outline" size="sm" onClick={onPreview} className="rounded-full font-semibold">
          Preview
        </Button>
        <Button type="button" size="sm" onClick={onResults} className="rounded-full font-semibold">
          Results
        </Button>
      </div>
    </article>
  )
}

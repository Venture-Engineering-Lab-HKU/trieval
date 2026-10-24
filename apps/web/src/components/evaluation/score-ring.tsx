import { cn } from '@/lib/utils'
import { formatScore, scorePercent, scoreScale } from '@/lib/evaluation/reports/results-view'

export function ScoreRing({
  score,
  scale = scoreScale(score),
  size = 'size-32',
  dark = false,
}: {
  score?: number | null
  scale?: number
  size?: string
  dark?: boolean
}) {
  const degrees = scorePercent(score, scale) * 3.6
  const track = 'var(--border)'
  const isCompact = size === 'size-[42px]'
  const showCaption = size === 'size-32' || size === 'size-36'
  const textClass = size === 'size-32' || size === 'size-36'
    ? 'text-2xl'
    : size === 'size-24'
      ? 'text-lg'
      : isCompact
        ? 'text-[0.8125rem]'
        : 'text-sm'

  return (
    <div
      className={cn('grid shrink-0 place-items-center rounded-full', size)}
      role="img" aria-label={typeof score === 'number' && Number.isFinite(score) ? `Score ${formatScore(score)} out of ${scale}` : 'Score unavailable'}
      style={{ background: `conic-gradient(var(--primary) 0deg ${degrees}deg, ${track} ${degrees}deg 360deg)` }}
    >
      <div className="grid size-[78%] place-items-center rounded-full bg-card">
        <div className="flex h-full min-h-0 flex-col items-center justify-center text-center">
          <div className={cn('font-semibold leading-none', dark ? 'text-success' : 'text-foreground', textClass)}>
            {formatScore(score)}
          </div>
          {showCaption ? (
            <div className="mt-1.5 text-[10px] font-semibold uppercase leading-none text-muted-foreground">
              Score
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

import { cn } from '@/lib/utils'

// Shared score marks: a ring for one headline score, a pill in rows and a thin
// progress bar. A score is lime once it reaches `strongFrom` (7 by default).

export function ScoreRing({ score, size = 'md', strongFrom = 7, label = 'Score' }: {
  score: number
  size?: 'sm' | 'md'
  strongFrom?: number
  label?: string
}) {
  const radius = 15
  const circumference = 2 * Math.PI * radius
  const filled = (Math.min(Math.max(score, 0), 10) / 10) * circumference
  return (
    <span role="img" aria-label={`${label} ${score.toFixed(1)} out of 10`} className={cn('relative inline-grid shrink-0 place-items-center', size === 'sm' ? 'size-11' : 'size-14')}>
      <svg viewBox="0 0 36 36" aria-hidden="true" className="absolute inset-0 size-full -rotate-90">
        <circle cx="18" cy="18" r={radius} fill="none" strokeWidth="3.5" className="stroke-neutral-surface" />
        <circle cx="18" cy="18" r={radius} fill="none" strokeWidth="3.5" strokeLinecap="round" strokeDasharray={`${filled} ${circumference}`} className={score >= strongFrom ? 'stroke-primary' : 'stroke-muted-foreground/50'} />
      </svg>
      <span aria-hidden="true" className={cn('relative font-black tabular-nums tracking-[-0.03em]', size === 'sm' ? 'text-sm' : 'text-base')}>{score.toFixed(1)}</span>
    </span>
  )
}

export function ScorePill({ score, strongFrom = 7, className }: { score: number; strongFrom?: number; className?: string }) {
  return (
    <span className={cn('inline-block min-w-11 rounded-full px-2 py-1 text-center text-[0.9375rem] font-black leading-none tabular-nums', score >= strongFrom ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground', className)}>
      {score.toFixed(1)}
    </span>
  )
}

export function ProgressBar({ value, max, label, className }: { value: number; max: number; label: string; className?: string }) {
  const percent = max > 0 ? Math.round((Math.min(Math.max(value, 0), max) / max) * 100) : 0
  return (
    <span role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(Math.max(value, 0), max)} className={cn('block h-1.5 w-full overflow-hidden rounded-[2px] bg-muted', className)}>
      <span className="block h-full rounded-[2px] bg-primary" style={{ width: `${percent}%` }} />
    </span>
  )
}

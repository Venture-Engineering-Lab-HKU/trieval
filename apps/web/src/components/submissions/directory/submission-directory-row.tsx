import { useId } from 'react'
import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { cn } from '@/lib/utils'

export type SubmissionDirectoryRowProps = {
  href: string
  title: string
  track?: string | null
  versionCount: number
  latestVersionLabel?: string | null
  statusLabel: string
  scoreLabel: string
  updatedAt: string
  contextLabel?: string
}

function resultTone(statusLabel: string) {
  if (statusLabel === 'Needs attention') return 'text-destructive'
  if (statusLabel === 'Report ready') return 'text-foreground'
  return 'text-muted-foreground'
}

export function SubmissionDirectoryRow({
  href,
  title,
  track,
  versionCount,
  latestVersionLabel,
  statusLabel,
  scoreLabel,
  updatedAt,
  contextLabel,
}: SubmissionDirectoryRowProps) {
  const id = useId()
  const resultLabel = scoreLabel === 'Not scored' ? statusLabel : scoreLabel
  const visibleContext = contextLabel?.replace(/^Team:\s*/, '') || 'Independent'

  return (
    <Link
      href={href}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-details`}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_2rem] items-center gap-x-4 gap-y-1 rounded-[0.875rem] px-3 py-2.5 text-foreground transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:grid-cols-[minmax(12rem,1fr)_minmax(8rem,0.5fr)_6rem_minmax(5rem,auto)_2rem] xl:min-h-13 xl:grid-cols-[minmax(16rem,1fr)_minmax(10rem,0.55fr)_6.5rem_minmax(5.5rem,auto)_2rem]"
    >
      <h3 id={`${id}-title`} className="col-start-1 min-w-0 break-words text-sm font-bold md:col-auto">{title}</h3>
      <span className="col-start-1 min-w-0 break-words text-xs font-semibold text-muted-foreground md:col-auto">{visibleContext}</span>
      <span className="col-start-1 min-w-0 text-xs font-semibold text-muted-foreground md:col-auto">{versionCount} {versionCount === 1 ? 'version' : 'versions'}</span>
      <span className={cn('col-start-1 min-w-0 text-xs font-bold md:col-auto md:text-right', resultTone(statusLabel))}>{resultLabel}</span>
      <span className="col-start-2 row-start-1 row-end-5 inline-flex size-8 items-center justify-center self-center justify-self-end rounded-full bg-primary text-primary-foreground md:col-auto md:row-auto">
        <ArrowUpRight aria-hidden="true" className="size-4" />
      </span>
      <span id={`${id}-details`} className="sr-only">
        {track ? `${track}. ` : ''}
        {contextLabel ? `${contextLabel}. ` : ''}
        {latestVersionLabel ? `Latest version: ${latestVersionLabel}. ` : ''}
        Status: {statusLabel}. Score: {scoreLabel}. Updated: {updatedAt}.
      </span>
    </Link>
  )
}

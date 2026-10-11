import type { ReactNode } from 'react'
import { BranchLoaderIcon } from './page-loader'
import { cn } from '@/lib/utils'

export type ContentStateKind = 'empty' | 'no-matches' | 'unavailable' | 'error' | 'forbidden' | 'loading'

// An interior state, not another page shell or h1. The data owner must choose
// the real state; unavailable reads are never inferred to be successful empty.
export function ContentState({ kind, title, description, action, className, level = 3 }: {
  kind: ContentStateKind
  title?: string
  description: ReactNode
  action?: ReactNode
  className?: string
  level?: 2 | 3
}) {
  const Heading = level === 2 ? 'h2' : 'h3'
  return (
    <section
      data-state={kind}
      role={kind === 'loading' ? 'status' : kind === 'error' || kind === 'unavailable' ? 'alert' : undefined}
      aria-live={kind === 'loading' ? 'polite' : undefined}
      aria-busy={kind === 'loading' ? true : undefined}
      className={cn('min-w-0 rounded-[var(--radius-panel)] border border-border bg-muted/40 p-6 text-foreground', className)}
    >
      {title ? <Heading className="mb-2 text-lg font-semibold">{title}</Heading> : null}
      {kind === 'loading' ? <div className="flex items-center gap-3 text-sm text-muted-foreground"><BranchLoaderIcon sizeClassName="size-5" /><span>{description}</span></div> : (
        <>
          <div className="text-sm leading-6 text-muted-foreground">{description}</div>
        </>
      )}
      {action ? <div className="mt-4 flex flex-wrap gap-2">{action}</div> : null}
    </section>
  )
}

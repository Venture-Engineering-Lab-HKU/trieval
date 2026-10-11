import type { ReactNode } from 'react'
import { PageFrame } from './page-frame'

type StateKind = 'empty' | 'no-matches' | 'unavailable' | 'error' | 'forbidden'

// The caller supplies the actual state; a failed read is never converted to empty.
export function PageState({ kind, title, description, action }: {
  kind: StateKind; title: string; description: ReactNode; action?: ReactNode
}) {
  return (
    <PageFrame width="reading">
      <section data-state={kind} role={kind === 'error' ? 'alert' : undefined} className="rounded-[var(--radius-panel)] border border-border bg-card p-6 text-card-foreground">
        <h1 className="trieval-page-title">{title}</h1>
        <div className="mt-3 max-w-prose text-base leading-6 text-muted-foreground">{description}</div>
        {action ? <div className="mt-6 flex flex-wrap gap-2">{action}</div> : null}
      </section>
    </PageFrame>
  )
}

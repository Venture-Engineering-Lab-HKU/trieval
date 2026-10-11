'use client'

import { Component, Suspense, lazy, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react'
import { Button } from './button'
import { cn } from '@/lib/utils'

export type ChartLoader<P extends object> = () => Promise<{ default: ComponentType<P> }>

// The feature owns its values/table. Failure of an optional plotting chunk must
// not replace the page, hide its data or force another database/provider request.
export class ChartErrorBoundary extends Component<{
  children: ReactNode; label: string; onRetry: () => void
}, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <div role="status" className="flex h-full min-w-0 flex-col items-center justify-center gap-3 p-3 text-center text-sm text-muted-foreground">
      <p>{this.props.label} visual is unavailable. The data table remains available below.</p>
      <Button type="button" variant="outline" size="sm" aria-label={`Retry ${this.props.label} chart`} onClick={this.props.onRetry}>Retry chart</Button>
    </div>
  }
}

function ChartLoading({ label }: { label: string }) {
  return <div role="status" className="flex h-full items-center justify-center p-3 text-center text-sm text-muted-foreground">Loading {label} visual…</div>
}

export function DeferredChart<P extends object>({ load, chartProps, label, className }: {
  load: ChartLoader<P>; chartProps: P; label: string; className: string
}) {
  const [mounted, setMounted] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // React.lazy caches a rejected load. Retrying requires a fresh lazy identity.
  const Chart = useMemo(() => { void attempt; return lazy(load) }, [load, attempt])
  useEffect(() => { setMounted(true) }, [])
  return <div className={cn('min-w-0 overflow-hidden', className)}>
    <ChartErrorBoundary key={attempt} label={label} onRetry={() => setAttempt(current => current + 1)}>
      <Suspense fallback={<ChartLoading label={label} />}>
        {mounted ? <div aria-hidden="true" className="h-full min-w-0"><Chart {...chartProps} /></div> : <ChartLoading label={label} />}
      </Suspense>
    </ChartErrorBoundary>
  </div>
}

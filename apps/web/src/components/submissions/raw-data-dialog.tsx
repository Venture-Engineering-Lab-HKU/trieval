'use client'

import { Copy } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SubmissionDetailModal } from './submission-detail'

export function RawDataDialog({ description, json, metadata, onClose }: {
  description: string
  json: string
  metadata: Array<{ label: string; value: string | number }>
  onClose: () => void
}) {
  return <SubmissionDetailModal title="Raw data" onClose={onClose} maxWidthClassName="max-w-[1080px]" alignClassName="items-center p-4 sm:p-8">
    <div className="flex max-h-[min(42rem,calc(100dvh-2rem))] flex-col overflow-hidden rounded-[var(--radius-panel)] bg-card">
      <header className="flex items-start justify-between gap-4 border-b border-border p-6 pr-16">
        <div><h2 className="text-xl font-bold">Raw data</h2><p className="mt-1 text-sm font-medium text-muted-foreground">{description}</p></div>
        <Button type="button" variant="outline" onClick={() => navigator.clipboard.writeText(json)}><Copy className="size-4" />Copy</Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto p-6">
        <dl className="flex flex-wrap gap-x-10 gap-y-3">{metadata.map(item => <div key={item.label}><dt className="text-xs font-semibold text-muted-foreground">{item.label}</dt><dd className="mt-0.5 text-base font-bold">{item.value}</dd></div>)}</dl>
        <pre role="region" aria-label="Raw evaluation data" tabIndex={0} className="mt-5 max-h-[30rem] overflow-auto rounded-[var(--radius-control)] bg-muted/50 p-5 text-xs leading-relaxed text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">{json}</pre>
      </div>
    </div>
  </SubmissionDetailModal>
}

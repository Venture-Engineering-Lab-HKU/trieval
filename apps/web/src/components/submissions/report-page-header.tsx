import Link from 'next/link'
import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { PageHeader } from '@/components/layout/page-header'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'

// Shared reading-page geometry, not a merged access or command policy.
export function ReportPageHeader({ title, backHref, backLabel, description, metadata, actions, children }: {
  title: string
  backHref: string
  backLabel: string
  description?: ReactNode
  metadata?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <PageHeader title={title} description={description} actions={actions} eyebrow={
      <Button asChild variant="link" className="min-h-11 px-0 text-sm font-normal normal-case"><Link href={backHref}><ArrowLeft className="size-4" aria-hidden="true" />{backLabel}</Link></Button>
    }>
      {metadata ? <div className="flex min-w-0 flex-wrap items-center gap-2 [&_[data-slot=badge]]:max-w-full [&_[data-slot=badge]]:whitespace-normal [&_[data-slot=badge]]:break-words">{metadata}</div> : null}
      {children ? <div className="mt-4">{children}</div> : null}
    </PageHeader>
  )
}

export function SubmissionStateBadge({ status, label = status }: { status: string; label?: string }) {
  const tone = status === 'completed' ? 'bg-success-surface text-success' : status === 'failed' ? 'bg-danger-surface text-foreground' : status === 'evaluating' || status === 'assigned' ? 'bg-warning text-warning-foreground' : 'bg-muted text-foreground'
  return <Badge variant="outline" className={`border-transparent ${tone}`}>{label}</Badge>
}

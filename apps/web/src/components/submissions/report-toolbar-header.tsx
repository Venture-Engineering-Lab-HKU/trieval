import Link from 'next/link'
import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function ReportToolbarHeader({ title, backHref, status, metadata, actions }: {
  title: string
  backHref: string
  status?: ReactNode
  metadata?: ReactNode
  actions: ReactNode
}) {
  return <header className="mb-5 flex min-w-0 flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
    <div className="flex min-w-0 items-start gap-3 xl:flex-1">
      <Button asChild type="button" variant="ghost" size="icon" className="mt-0.5 shrink-0"><Link href={backHref} aria-label="Back"><ArrowLeft className="size-4" /></Link></Button>
      <div className="min-w-0"><h1 className="truncate text-[1.875rem] font-black leading-9 tracking-[-0.035em]" title={title}>{title}</h1><div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-muted-foreground">{status ? <span className="text-success">{status}</span> : null}{metadata}</div></div>
    </div>
    <div className="flex max-w-full flex-wrap items-center gap-2 xl:shrink-0 xl:flex-nowrap">{actions}</div>
  </header>
}

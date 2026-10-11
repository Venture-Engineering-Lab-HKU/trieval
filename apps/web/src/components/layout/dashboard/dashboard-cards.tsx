'use client'

import { useId, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'

export function DashboardNavigationCard({ title, description, href, icon }: {
  title: string; description: string; href: string; icon: ReactNode
}) {
  const id = useId()
  return (
    <Link href={href} aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
      className="group block min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4 text-card-foreground outline-none transition hover:border-primary/50 hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <div aria-hidden="true" className="flex items-start justify-between gap-4">
        <div className="grid size-11 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">{icon}</div>
        <ArrowUpRight className="size-5 shrink-0 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
      </div>
      <h3 id={`${id}-title`} className="mt-4 break-words text-lg font-semibold">{title}</h3>
      <p id={`${id}-description`} className="mt-1 break-words text-sm leading-6 text-muted-foreground">{description}</p>
    </Link>
  )
}

export function DashboardWorkItem({ title, detail, href, status }: {
  title: string; detail: string; href: string; status: string
}) {
  const id = useId()
  return (
    <Link href={href} aria-labelledby={`${id}-title`} aria-describedby={`${id}-detail ${id}-status`}
      className="@container group block min-w-0 rounded-[var(--radius-control)] border border-border bg-muted/40 p-4 text-foreground outline-none transition hover:border-primary/50 hover:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <div className="grid min-w-0 gap-3 @sm:grid-cols-[minmax(0,1fr)_minmax(0,0.45fr)] @sm:items-center">
        <div className="min-w-0">
          <h3 id={`${id}-title`} className="break-words text-base font-semibold">{title}</h3>
          <p id={`${id}-detail`} className="mt-1 break-words text-sm text-muted-foreground">{detail}</p>
        </div>
        <span id={`${id}-status`} className="min-w-0 max-w-full justify-self-start whitespace-normal break-words rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-muted-foreground">{status}</span>
      </div>
    </Link>
  )
}

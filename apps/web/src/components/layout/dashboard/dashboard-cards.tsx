'use client'

import { useId, type ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, Copy, Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// Home's building blocks. They show what the page's reads hold; none of them
// fetch or decide access.

export function HomePanel({ children, className, labelledBy }: { children: ReactNode; className?: string; labelledBy?: string }) {
  return <section aria-labelledby={labelledBy} className={cn('min-w-0 rounded-[1.25rem] border border-border bg-card', className)}>{children}</section>
}

export function HomeSectionHeading({ id, title, href, linkLabel }: { id: string; title: string; href?: string; linkLabel?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h2 id={id} className="text-lg font-extrabold leading-6 tracking-[-0.01em]">{title}</h2>
      {href && linkLabel ? <Link href={href} className="text-[0.8125rem] font-bold underline underline-offset-[3px] hover:text-primary-foreground">{linkLabel}</Link> : null}
    </div>
  )
}

export function HomeBigStat({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="min-w-[6.875rem] flex-1 border-l border-border px-5.5">
      <dd className="text-[2.5rem] font-black leading-none tracking-[-0.05em] tabular-nums">{value}</dd>
      <dt className="mt-2 text-[0.8125rem] font-semibold leading-4 text-muted-foreground">{label}</dt>
    </div>
  )
}

/** The founder submit link of a team, copied to the clipboard. */
export function CopySubmitLinkButton({ token, label = 'Copy submit link', size = 'lg' }: { token: string; label?: string; size?: 'sm' | 'lg' }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/submit/${token}`)
      toast.success('Submit link copied')
    } catch {
      toast.error('Could not copy the link')
    }
  }
  return (
    <Button type="button" variant="outline" onClick={() => { void copy() }} className={cn('font-bold', size === 'lg' ? 'h-11' : 'h-9 px-4')}>
      {size === 'lg' ? <Copy className="size-4" /> : null}{label}
    </Button>
  )
}

/** One place to start scoring: the whole card opens New submission. */
export function ScoreDeckCard() {
  return (
    <Link href="/user/new-submission" className="group flex min-w-0 flex-col items-start gap-3 rounded-3xl border-2 border-dashed border-foreground/40 bg-muted/60 px-6.5 py-6 outline-none transition-colors hover:border-foreground/70 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
      <span aria-hidden="true" className="grid size-12 place-items-center rounded-full bg-primary text-primary-foreground"><Upload className="size-[1.375rem]" /></span>
      <span className="text-[1.375rem] font-black leading-7 tracking-[-0.03em]">Score a deck</span>
      <span className="text-sm font-semibold leading-5 text-muted-foreground">Add a pitch deck and the AI judges read it in about a minute.</span>
      <span className="inline-flex h-11 items-center rounded-[var(--radius-control)] bg-primary px-4.5 text-sm font-extrabold text-primary-foreground transition-transform group-hover:scale-[1.03]">Choose files</span>
    </Link>
  )
}

export function NeedsRow({ count, title, detail, action, tone = 'default' }: {
  count: number
  title: string
  detail: string
  action: ReactNode
  tone?: 'default' | 'danger'
}) {
  return (
    <li className="flex min-w-0 items-center gap-3.5 border-b border-border py-3.5 last:border-b-0">
      <span className={cn('w-8 shrink-0 text-[1.75rem] font-black leading-none tracking-[-0.05em] tabular-nums', tone === 'danger' && 'text-destructive')}>{count}</span>
      <span className="min-w-0 flex-1">
        <strong className="block break-words text-sm font-bold leading-5">{title}</strong>
        <span className="mt-0.5 block break-words text-xs font-semibold leading-4 text-muted-foreground">{detail}</span>
      </span>
      {action}
    </li>
  )
}

export function LeadingRow({ rank, name, score }: { rank: number; name: string; score: ReactNode }) {
  return (
    <li className="flex min-w-0 items-center gap-4 border-t border-border py-2.5">
      <span className="w-5 shrink-0 text-sm font-black tabular-nums">{rank}</span>
      <span className="min-w-0 flex-1 break-words text-[0.9375rem] font-bold leading-5">{name}</span>
      {score}
    </li>
  )
}

/** A whole-row link: title, a middle fact, a right fact and an arrow. */
export function HomeRowLink({ href, lead, title, detail, middle, right }: {
  href: string
  lead?: ReactNode
  title: ReactNode
  detail?: string
  middle?: ReactNode
  right?: ReactNode
}) {
  const id = useId()
  return (
    <Link href={href} aria-labelledby={`${id}-title`}
      className={cn('group grid min-w-0 items-center gap-x-4 border-b border-border py-4 text-foreground outline-none last:border-b-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2', lead ? 'grid-cols-[auto_minmax(0,1fr)_auto]' : 'grid-cols-[minmax(0,1fr)_auto]')}>
      {lead}
      <span className="flex min-w-0 flex-wrap items-center gap-x-4.5 gap-y-1">
        <span className="min-w-0 flex-[2_1_16rem]">
          <span id={`${id}-title`} className="flex min-w-0 flex-wrap items-center gap-2.5 text-[0.9375rem] font-extrabold leading-5">{title}</span>
          {detail ? <span className="mt-1 block break-words text-sm leading-5 text-muted-foreground">{detail}</span> : null}
        </span>
        {middle ? <span className="min-w-0 flex-[1.5_1_12rem] text-[0.8125rem] font-bold">{middle}</span> : null}
        {right ? <span className="w-30 shrink-0 text-[0.8125rem] font-semibold text-muted-foreground">{right}</span> : null}
      </span>
      <ArrowRight aria-hidden="true" className="size-[1.0625rem] shrink-0 transition-transform group-hover:translate-x-0.5" />
    </Link>
  )
}

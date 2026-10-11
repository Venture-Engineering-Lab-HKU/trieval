'use client'

import type { ReactNode } from 'react'
import { Layers3 } from 'lucide-react'
import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader, type PageHeaderProps } from '@/components/layout/page-header'
import { cn } from '@/lib/utils'
import { UserPageHeaderStats } from '@/components/layout/user-page-header'
import { SectionHeading } from '@/components/layout/section-heading'

export function AdminOperationsShell({ children, maxWidthClassName }: { children: ReactNode; maxWidthClassName?: string }) {
  return <PageFrame width="wide" maxWidthClassName={maxWidthClassName}>{children}</PageFrame>
}

export function AdminOperationsHero(props: PageHeaderProps) {
  return <PageHeader {...props} />
}

export function AdminOperationsStats({
  items,
  columnsClassName = 'sm:grid-cols-2 xl:grid-cols-4',
}: {
  items: Array<{ label: string; value: ReactNode; tone?: 'default' | 'success' | 'warning' }>
  columnsClassName?: string
}) {
  return <UserPageHeaderStats items={items} columnsClassName={columnsClassName} />
}

export function AdminOperationsSection({
  title,
  description,
  actions,
  children,
}: {
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="@container min-w-0 rounded-[var(--radius-panel)] border border-border bg-card">
      <SectionHeading title={title} description={description} actions={actions} className="border-b border-border px-5 py-4 md:px-6" />
      <div className="min-w-0 p-5 md:p-6">{children}</div>
    </section>
  )
}

export function AdminOperationsSplitLayout({
  sidebar,
  detail,
  columnsClassName = '@5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)]',
}: {
  sidebar: ReactNode
  detail: ReactNode
  columnsClassName?: string
}) {
  return <div className={cn('grid min-w-0 gap-5', columnsClassName)}>{sidebar}{detail}</div>
}

export function AdminOperationsPanel({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <section className={cn('min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-5', className)}>{children}</section>
}

export function AdminOperationsEmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="grid min-h-[280px] place-items-center px-6 text-center">
      <div>
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-success-surface">
          <Layers3 className="size-7 text-success" />
        </div>
        <h3 className="mt-4 text-xl font-semibold">{title}</h3>
        <p className="mt-2 text-sm font-semibold text-muted-foreground">{description}</p>
        {action ? <div className="mt-5">{action}</div> : null}
      </div>
    </div>
  )
}

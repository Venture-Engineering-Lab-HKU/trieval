'use client'

import type { ReactNode } from 'react'
import { Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader, type PageHeaderProps } from '@/components/layout/page-header'
import { cn } from '@/lib/utils'
import { UserPageHeaderStats } from '@/components/layout/user-page-header'
import { SectionHeading } from '@/components/layout/section-heading'

export function TeamManagementShell({ children, maxWidthClassName }: { children: ReactNode; maxWidthClassName?: string }) {
  return <PageFrame width="editor" maxWidthClassName={maxWidthClassName}>{children}</PageFrame>
}

export function TeamManagementHero(props: PageHeaderProps) {
  return <PageHeader {...props} />
}

export function TeamManagementStats({
  items,
  columnsClassName = 'grid-cols-3',
}: {
  items: Array<{ label: string; value: ReactNode; tone?: 'default' | 'success' }>
  columnsClassName?: string
}) {
  return <UserPageHeaderStats items={items} columnsClassName={columnsClassName} />
}

export function TeamManagementSection({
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
    <section className="@container min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4 sm:rounded-[var(--radius-panel)] sm:p-6">
      <SectionHeading title={title} description={description} actions={actions} />
      <div className="mt-5 min-w-0">{children}</div>
    </section>
  )
}

export function TeamManagementEmptyState({
  title,
  description,
  action,
}: {
  title: string
  description: string
  action?: ReactNode
}) {
  return (
    <div className="rounded-[var(--radius-control)] border border-dashed border-border bg-muted/40 p-7 text-center sm:rounded-[var(--radius-panel)] sm:p-10">
      <div className="mx-auto grid size-12 place-items-center rounded-full bg-success-surface">
        <Users className="size-6 text-success" />
      </div>
      <h3 className="mt-4 text-lg font-semibold">{title}</h3>
      <p className="mt-2 text-sm font-semibold text-muted-foreground">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

export function TeamRoleBadge({
  role,
}: {
  role: 'entrepreneur' | 'evaluator' | string
}) {
  const entrepreneur = role === 'entrepreneur'
  return (
    <Badge
      className={cn(
        'w-fit rounded-full text-xs font-semibold capitalize',
        entrepreneur
          ? 'bg-success-surface text-success hover:bg-success-surface'
          : 'bg-foreground text-background hover:bg-foreground'
      )}
    >
      {entrepreneur ? 'Entrepreneur' : role}
    </Badge>
  )
}

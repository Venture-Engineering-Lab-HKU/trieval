'use client'

import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { UserPageHeader, UserPageHeaderStats } from '@/components/layout/user-page-header'
import { PageFrame } from '@/components/layout/page-frame'
import { SectionHeading } from '@/components/layout/section-heading'
import { cn } from '@/lib/utils'

export function SettingsPageShell({ children, maxWidthClassName }: { children: ReactNode; maxWidthClassName?: string }) {
  return <PageFrame width="editor" maxWidthClassName={maxWidthClassName} contentClassName="@container min-w-0">{children}</PageFrame>
}

export function SettingsHero({
  eyebrow,
  title,
  description,
  actions,
  children,
}: {
  eyebrow?: string
  title: string
  description: string
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <UserPageHeader
      eyebrow={eyebrow}
      title={title}
      description={description}
      actions={actions}
    >
      {children}
    </UserPageHeader>
  )
}

export function SettingsStatsGrid({
  items,
  columnsClassName = 'grid-cols-3',
}: {
  items: Array<{ label: string; value: ReactNode; tone?: 'default' | 'success' }>
  columnsClassName?: string
}) {
  return <UserPageHeaderStats items={items} columnsClassName={columnsClassName} />
}

export function SettingsWorkspace({
  sidebar,
  children,
}: {
  sidebar: ReactNode
  children: ReactNode
}) {
  return (
    <div className="grid min-w-0 items-start gap-5 @4xl:grid-cols-[minmax(0,0.5fr)_minmax(0,1.5fr)]">
      {sidebar}
      {children}
    </div>
  )
}

export function SettingsSidebar({
  children,
}: {
  children: ReactNode
}) {
  return <aside aria-label="Settings sections" className="rounded-[var(--radius-panel)] border border-border bg-card p-4">{children}</aside>
}

export function SettingsSidebarButton({
  active,
  icon,
  label,
  description,
  onClick,
}: {
  active: boolean
  icon: ReactNode
  label: string
  description?: string
  onClick: () => void
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'mb-2 h-auto min-h-11 w-full items-start justify-start gap-3 whitespace-normal break-words px-4 py-3 text-left',
        active ? 'bg-foreground text-background hover:bg-foreground hover:text-background' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
      )}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        {description ? (
          <span className={cn('block text-xs font-semibold', active ? 'text-background/75' : 'text-muted-foreground')}>
            {description}
          </span>
        ) : null}
      </span>
    </Button>
  )
}

export function SettingsSurface({
  children,
}: {
  children: ReactNode
}) {
  return <section className="@container min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4 sm:rounded-[var(--radius-panel)] sm:p-5 md:p-6">{children}</section>
}

export function SettingsSectionHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle: string
  action?: ReactNode
}) {
  return <SectionHeading title={title} description={subtitle} actions={action} className="border-b border-border pb-5" />
}

export function SettingsChoiceCard({
  title,
  value,
  children,
}: {
  title: string
  value: string
  children: ReactNode
}) {
  return (
    <div className="rounded-[var(--radius-panel)] bg-muted/40 p-4">
      <div className="text-xs font-semibold uppercase text-muted-foreground">{title}</div>
      <div className="mt-1 text-xl font-semibold">{value}</div>
      <div className="mt-4">{children}</div>
    </div>
  )
}

export function SettingsStatusBadge({
  active,
  activeLabel,
  inactiveLabel,
}: {
  active: boolean
  activeLabel: string
  inactiveLabel: string
}) {
  return (
    <Badge
      className={cn(
        'ml-2 rounded-full text-xs font-semibold',
        active
          ? 'bg-success-surface text-success hover:bg-secondary'
          : 'border border-border bg-muted/40 text-muted-foreground hover:bg-muted/40'
      )}
    >
      {active ? activeLabel : inactiveLabel}
    </Badge>
  )
}

export function SettingsActionRow({
  children,
}: {
  children: ReactNode
}) {
  return <div className="flex flex-wrap gap-3 border-t border-border pt-2">{children}</div>
}

export function SettingsSaveButton({
  saving,
  label,
  icon,
  onClick,
  disabled,
}: {
  saving: boolean
  label: string
  icon: ReactNode
  onClick: () => void
  disabled?: boolean
}) {
  return (
    <Button onClick={onClick} disabled={saving || disabled} type="button">
      {icon}
      {label}
    </Button>
  )
}

export function SettingsFormSection({ title, description, children }: {
  title: string
  description?: ReactNode
  children: ReactNode
}) {
  return <section className="@container min-w-0 space-y-4 rounded-[var(--radius-panel)] border border-border bg-muted/40 p-4 sm:p-5">
    <SectionHeading level={3} title={title} description={description} />
    {children}
  </section>
}

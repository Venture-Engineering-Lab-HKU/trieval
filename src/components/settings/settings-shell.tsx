'use client'

import type { ReactNode } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { UserPageHeader, UserPageHeaderStats } from '@/components/layout/user-page-header'
import { cn } from '@/lib/utils'

export function SettingsPageShell({
  children,
  maxWidthClassName = 'max-w-[1760px]',
}: {
  children: ReactNode
  maxWidthClassName?: string
}) {
  return (
    <div className="min-h-screen bg-[#fbfcf8] px-3 py-3 text-[#0e0f0c] sm:px-6 sm:py-5 lg:px-10">
      <main className={cn('mx-auto w-full space-y-4', maxWidthClassName)}>{children}</main>
    </div>
  )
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
    <div className="grid gap-5 xl:grid-cols-[280px_minmax(0,1fr)]">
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
  return <aside className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-4">{children}</aside>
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
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'mb-2 flex w-full items-start gap-3 rounded-[18px] px-4 py-3 text-left transition',
        active ? 'bg-[#0e0f0c] text-white' : 'text-[#454745] hover:bg-[#e2f6d5] hover:text-[#0e0f0c]'
      )}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span>
        <span className="block text-sm font-black">{label}</span>
        {description ? (
          <span className={cn('block text-xs font-semibold', active ? 'text-white/60' : 'text-[#454745]')}>
            {description}
          </span>
        ) : null}
      </span>
    </button>
  )
}

export function SettingsSurface({
  children,
}: {
  children: ReactNode
}) {
  return <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-4 sm:rounded-[28px] sm:p-5 md:p-6">{children}</section>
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
  return (
    <div className="flex flex-col gap-3 border-b border-[rgba(14,15,12,0.10)] pb-5 lg:flex-row lg:items-start lg:justify-between">
      <div>
        <h2 className="text-2xl font-black sm:text-3xl">{title}</h2>
        <p className="mt-1 max-w-3xl text-sm font-semibold text-[#454745]">{subtitle}</p>
      </div>
      {action}
    </div>
  )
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
    <div className="rounded-[24px] bg-[#fbfcf8] p-4">
      <div className="text-xs font-black uppercase text-[#454745]">{title}</div>
      <div className="mt-1 text-xl font-black">{value}</div>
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
        'ml-2 rounded-full text-xs font-black',
        active
          ? 'bg-[#e2f6d5] text-[#163300] hover:bg-[#e2f6d5]'
          : 'border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] text-[#454745] hover:bg-[#fbfcf8]'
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
  return <div className="flex flex-wrap gap-3 border-t border-[rgba(14,15,12,0.08)] pt-2">{children}</div>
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
    <Button onClick={onClick} disabled={saving || disabled} className="font-semibold text-white" style={{ backgroundColor: '#163300' }}>
      {icon}
      {label}
    </Button>
  )
}

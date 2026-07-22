'use client'

import type { ReactNode } from 'react'
import { Users } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

export function TeamManagementShell({
  children,
  maxWidthClassName = 'max-w-[1440px]',
}: {
  children: ReactNode
  maxWidthClassName?: string
}) {
  return (
    <div className="min-h-screen bg-[#fbfcf8] px-3 py-3 text-[#0e0f0c] sm:px-6 sm:py-5 lg:px-10">
      <main className={cn('mx-auto w-full space-y-5', maxWidthClassName)}>{children}</main>
    </div>
  )
}

export function TeamManagementHero({
  eyebrow,
  title,
  description,
  actions,
  children,
}: {
  eyebrow?: string
  title: string
  description?: ReactNode
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <header className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-4 sm:rounded-[28px] sm:p-6 md:p-7">
      <div className="flex flex-col gap-5 xl:flex-row xl:items-end xl:justify-between">
        <div>
          {eyebrow ? (
            <p className="text-xs font-black uppercase tracking-widest text-[#454745]">{eyebrow}</p>
          ) : null}
          <h1 className="mt-2 text-2xl font-black leading-tight sm:text-3xl md:text-4xl">{title}</h1>
          {description ? (
            <div className="mt-2 text-sm font-semibold leading-6 text-[#454745]">{description}</div>
          ) : null}
        </div>
        {actions}
      </div>
      {children ? <div className="mt-6">{children}</div> : null}
    </header>
  )
}

export function TeamManagementStats({
  items,
  columnsClassName = 'grid-cols-3',
}: {
  items: Array<{ label: string; value: ReactNode; tone?: 'default' | 'success' }>
  columnsClassName?: string
}) {
  return (
    <div className={cn('grid gap-3', columnsClassName)}>
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            'rounded-[16px] p-3 sm:rounded-[20px] sm:p-4',
            item.tone === 'success' ? 'bg-[#e2f6d5]' : 'bg-[#fbfcf8]'
          )}
        >
          <div
            className={cn(
              'text-xs font-black uppercase tracking-wider',
              item.tone === 'success' ? 'text-[#163300]' : 'text-[#454745]'
            )}
          >
            {item.label}
          </div>
          <div className="mt-1.5 text-2xl font-black sm:mt-2 sm:text-3xl">{item.value}</div>
        </div>
      ))}
    </div>
  )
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
    <section className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-4 sm:rounded-[28px] sm:p-6">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-lg font-black sm:text-xl md:text-2xl">{title}</h2>
          {description ? <p className="mt-1 text-sm font-semibold text-[#454745]">{description}</p> : null}
        </div>
        {actions}
      </div>
      <div className="mt-5">{children}</div>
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
    <div className="rounded-[20px] border border-dashed border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] p-7 text-center sm:rounded-[22px] sm:p-10">
      <div className="mx-auto grid size-12 place-items-center rounded-full bg-[#e2f6d5]">
        <Users className="size-6 text-[#163300]" />
      </div>
      <h3 className="mt-4 text-lg font-black">{title}</h3>
      <p className="mt-2 text-sm font-semibold text-[#454745]">{description}</p>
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
        'w-fit rounded-full text-xs font-black capitalize',
        entrepreneur
          ? 'bg-[#e2f6d5] text-[#163300] hover:bg-[#e2f6d5]'
          : 'bg-[#0e0f0c] text-white hover:bg-[#0e0f0c]'
      )}
    >
      {entrepreneur ? 'Entrepreneur' : role}
    </Badge>
  )
}

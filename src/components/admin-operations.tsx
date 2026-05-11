'use client'

import type { ReactNode } from 'react'
import { Layers3 } from 'lucide-react'
import { cn } from '@/lib/utils'

export function AdminOperationsShell({
  children,
  maxWidthClassName = 'max-w-[1760px]',
}: {
  children: ReactNode
  maxWidthClassName?: string
}) {
  return (
    <div className="min-h-screen bg-[#fbfcf8] px-4 py-4 text-[#0e0f0c] sm:px-6 lg:px-8">
      <main className={cn('mx-auto w-full space-y-4', maxWidthClassName)}>{children}</main>
    </div>
  )
}

export function AdminOperationsHero({
  eyebrow,
  title,
  description,
  actions,
  children,
}: {
  eyebrow: string
  title: string
  description?: string
  actions?: ReactNode
  children?: ReactNode
}) {
  return (
    <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white p-5 md:p-6">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <p className="text-xs font-black uppercase tracking-wide text-[#454745]">{eyebrow}</p>
          <h1 className="mt-1 text-3xl font-black leading-none md:text-4xl">{title}</h1>
          {description ? <p className="mt-2 text-sm font-semibold text-[#454745]">{description}</p> : null}
        </div>
        {actions}
      </div>
      {children ? <div className="mt-5">{children}</div> : null}
    </section>
  )
}

export function AdminOperationsStats({
  items,
  columnsClassName = 'sm:grid-cols-2 xl:grid-cols-4',
}: {
  items: Array<{ label: string; value: ReactNode; tone?: 'default' | 'success' | 'warning' }>
  columnsClassName?: string
}) {
  return (
    <div className={cn('grid gap-3', columnsClassName)}>
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            'rounded-[20px] p-4',
            item.tone === 'success'
              ? 'bg-[#e2f6d5]'
              : item.tone === 'warning'
                ? 'bg-[#fff7d6]'
                : 'bg-[#fbfcf8]'
          )}
        >
          <div
            className={cn(
              'text-xs font-black uppercase tracking-wider',
              item.tone === 'success'
                ? 'text-[#163300]'
                : item.tone === 'warning'
                  ? 'text-[#5a4700]'
                  : 'text-[#454745]'
            )}
          >
            {item.label}
          </div>
          <div className="mt-2 text-2xl font-black">{item.value}</div>
        </div>
      ))}
    </div>
  )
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
    <section className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white">
      <div className="flex flex-col gap-3 border-b border-[rgba(14,15,12,0.10)] px-5 py-4 md:flex-row md:items-end md:justify-between md:px-6">
        <div>
          <h2 className="text-2xl font-black">{title}</h2>
          {description ? <p className="mt-1 text-sm font-semibold text-[#454745]">{description}</p> : null}
        </div>
        {actions}
      </div>
      <div className="p-5 md:p-6">{children}</div>
    </section>
  )
}

export function AdminOperationsSplitLayout({
  sidebar,
  detail,
  columnsClassName = 'xl:grid-cols-[420px_minmax(0,1fr)]',
}: {
  sidebar: ReactNode
  detail: ReactNode
  columnsClassName?: string
}) {
  return <div className={cn('grid gap-5', columnsClassName)}>{sidebar}{detail}</div>
}

export function AdminOperationsPanel({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return <section className={cn('rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5', className)}>{children}</section>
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
        <div className="mx-auto grid size-14 place-items-center rounded-full bg-[#e2f6d5]">
          <Layers3 className="size-7 text-[#163300]" />
        </div>
        <h3 className="mt-4 text-xl font-black">{title}</h3>
        <p className="mt-2 text-sm font-semibold text-[#454745]">{description}</p>
        {action ? <div className="mt-5">{action}</div> : null}
      </div>
    </div>
  )
}

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

type HeaderTone = 'light' | 'dark'

export function UserPageHeader({
  eyebrow,
  title,
  description,
  actions,
  children,
  tone = 'light',
}: {
  eyebrow?: ReactNode
  title: string
  description?: string
  actions?: ReactNode
  children?: ReactNode
  tone?: HeaderTone
}) {
  const isDark = tone === 'dark'
  const hasStatsAndActions = Boolean(children && actions)

  return (
    <header
      className={cn(
        'relative overflow-hidden rounded-[30px] border p-4 md:p-5',
        isDark
          ? 'border-white/10 bg-[#0d0f0c] text-white'
          : 'border-[rgba(14,15,12,0.10)] bg-white'
      )}
    >
      {isDark ? (
        <>
          <div className="pointer-events-none absolute -right-16 -top-20 size-48 rounded-full bg-[#9fe870]/[0.16] blur-3xl" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[#9fe870]/40 to-transparent" />
        </>
      ) : null}

      <div
        className={cn(
          'relative grid gap-4',
          hasStatsAndActions && 'xl:grid-cols-[minmax(240px,0.8fr)_minmax(360px,1fr)_auto] xl:items-center',
          children && !actions && 'lg:grid-cols-[minmax(260px,0.8fr)_minmax(360px,1fr)] lg:items-center',
          !children && actions && 'lg:grid-cols-[minmax(260px,1fr)_auto] lg:items-center'
        )}
      >
        <div className="min-w-0">
          {eyebrow ? (
            <p
              className={cn(
                'text-[10px] font-black uppercase tracking-[0.14em]',
                isDark ? 'text-white/55' : 'text-[#454745]'
              )}
            >
              {eyebrow}
            </p>
          ) : null}
          <h1
            className={cn(
              'break-words text-[1.55rem] font-black leading-tight tracking-normal sm:text-[1.75rem] md:text-[2rem] md:leading-tight lg:text-[2.25rem]',
              eyebrow && 'mt-1.5'
            )}
            title={title}
          >
            {title}
          </h1>
          {description ? (
            <p
              className={cn(
                'mt-1.5 max-w-2xl text-sm font-semibold leading-5',
                isDark ? 'text-white/70' : 'text-[#454745]'
              )}
            >
              {description}
            </p>
          ) : null}
        </div>
        {children ? <div className="min-w-0">{children}</div> : null}
        {actions ? <div className="grid shrink-0 gap-2 sm:flex sm:flex-wrap xl:justify-end">{actions}</div> : null}
      </div>
    </header>
  )
}

export function UserPageHeaderStats({
  items,
  columnsClassName = 'grid-cols-3',
  tone = 'light',
}: {
  items: Array<{ label: string; value: ReactNode; tone?: 'default' | 'success' }>
  columnsClassName?: string
  tone?: HeaderTone
}) {
  const isDark = tone === 'dark'

  return (
    <div className={cn('grid gap-2', columnsClassName)}>
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            'rounded-[16px] px-3 py-2',
            isDark && item.tone === 'success' && 'bg-[#9fe870] text-[#163300]',
            isDark && item.tone !== 'success' && 'border border-white/10 bg-white/[0.08] text-white',
            !isDark && item.tone === 'success' && 'bg-[#e2f6d5]',
            !isDark && item.tone !== 'success' && 'bg-[#f6f8f3]'
          )}
        >
          <div
            className={cn(
              'text-[10px] font-black uppercase tracking-wide',
              isDark && item.tone === 'success' && 'text-[#163300]',
              isDark && item.tone !== 'success' && 'text-white/58',
              !isDark && item.tone === 'success' && 'text-[#163300]',
              !isDark && item.tone !== 'success' && 'text-[#545752]'
            )}
          >
            {item.label}
          </div>
          <div className="mt-0.5 truncate text-lg font-black leading-none">{item.value}</div>
        </div>
      ))}
    </div>
  )
}

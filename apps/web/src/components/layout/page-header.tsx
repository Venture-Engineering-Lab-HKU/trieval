import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

export type PageHeaderProps = {
  eyebrow?: ReactNode
  title: string
  description?: ReactNode
  actions?: ReactNode
  children?: ReactNode
  tone?: 'light' | 'dark'
  variant?: 'surface' | 'plain'
}

export function PageHeader({ eyebrow, title, description, actions, children, tone = 'light', variant = 'surface' }: PageHeaderProps) {
  return (
    <header className={cn(
      'trieval-page-header',
      tone === 'dark' && 'trieval-page-header--dark',
      variant === 'plain' && 'border-0 bg-transparent p-0 [&_.trieval-page-title]:text-[1.625rem] [&_.trieval-page-title]:font-black [&_.trieval-page-title]:leading-8'
    )}>
      <div className="flex min-w-0 flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          {eyebrow ? <div className="mb-2 text-xs font-semibold uppercase tracking-wide">{eyebrow}</div> : null}
          <h1 className="trieval-page-title break-words" title={title}>{title}</h1>
          {description ? <div className="trieval-page-description mt-2 max-w-prose text-base leading-6">{description}</div> : null}
        </div>
        {actions ? <div className="flex max-w-full shrink-0 flex-wrap items-center gap-2 lg:max-w-[50%]">{actions}</div> : null}
      </div>
      {children ? <div className="mt-6 min-w-0">{children}</div> : null}
    </header>
  )
}

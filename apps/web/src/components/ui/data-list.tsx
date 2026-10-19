import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowUpRight } from 'lucide-react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const dataListVariants = cva(
  'flex min-w-0 flex-col overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card',
  {
    variants: {
      viewportFill: {
        true: 'xl:min-h-[calc(100dvh-10.625rem)]',
        false: '',
      },
    },
    defaultVariants: { viewportFill: false },
  }
)

export function DataList({ children, footer, className, viewportFill }: {
  children: ReactNode
  footer?: ReactNode
  className?: string
} & VariantProps<typeof dataListVariants>) {
  return (
    <section className={cn(dataListVariants({ viewportFill }), className)}>
      <div className="min-w-0">{children}</div>
      {footer ? <footer className="mt-auto flex min-h-13 items-center justify-between gap-4 border-t border-border px-5.5 py-2 text-xs font-semibold text-muted-foreground">{footer}</footer> : null}
    </section>
  )
}

export function DataListItems({ children, className, label }: {
  children: ReactNode
  className?: string
  label?: string
}) {
  return <ul aria-label={label} className={cn('min-w-0 divide-y divide-border px-2.5', className)}>{children}</ul>
}

export function DataListItem({ children, className }: { children: ReactNode; className?: string }) {
  return <li className={cn('min-w-0', className)}>{children}</li>
}

const dataListRowVariants = cva(
  'grid min-w-0 grid-cols-[minmax(0,1fr)_2rem] items-center gap-x-4 gap-y-1 rounded-[0.875rem] px-3 py-2.5 text-foreground transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:min-h-13',
  {
    variants: {
      columns: {
        1: 'md:grid-cols-[minmax(12rem,1fr)_minmax(7rem,auto)_2rem]',
        2: 'md:grid-cols-[minmax(12rem,1fr)_minmax(7rem,0.55fr)_minmax(6rem,auto)_2rem]',
        3: 'md:grid-cols-[minmax(12rem,1fr)_minmax(7rem,0.5fr)_minmax(6rem,0.45fr)_minmax(6rem,auto)_2rem]',
        4: 'md:grid-cols-[minmax(12rem,1fr)_minmax(7rem,0.5fr)_minmax(6rem,0.45fr)_minmax(6rem,0.45fr)_minmax(6rem,auto)_2rem]',
      },
    },
    defaultVariants: { columns: 3 },
  }
)

const dataListValueVariants = cva('col-start-1 min-w-0 break-words text-xs font-semibold md:col-auto', {
  variants: {
    tone: {
      default: 'text-foreground',
      muted: 'text-muted-foreground',
      success: 'text-success',
      danger: 'text-destructive',
    },
    align: {
      start: '',
      end: 'md:text-right',
    },
  },
  defaultVariants: { tone: 'muted', align: 'start' },
})

export type DataListRowValue = {
  label: string
  value: ReactNode
  tone?: 'default' | 'muted' | 'success' | 'danger'
  align?: 'start' | 'end'
}

export function DataListRow({ href, title, description, values, actionLabel = 'Open', className }: {
  href: string
  title: ReactNode
  description?: ReactNode
  values: DataListRowValue[]
  actionLabel?: string
  className?: string
}) {
  const columns = Math.min(4, Math.max(1, values.length)) as 1 | 2 | 3 | 4
  return (
    <Link href={href} aria-label={`${actionLabel} ${typeof title === 'string' ? title : ''}`.trim()} className={cn(dataListRowVariants({ columns }), className)}>
      <DataListRowContent title={title} description={description} values={values} />
    </Link>
  )
}

export function DataListButtonRow({ title, description, values, actionLabel = 'Open', className, onClick, selected }: {
  title: ReactNode
  description?: ReactNode
  values: DataListRowValue[]
  actionLabel?: string
  className?: string
  onClick: () => void
  selected?: boolean
}) {
  const columns = Math.min(4, Math.max(1, values.length)) as 1 | 2 | 3 | 4
  return (
    <button type="button" aria-label={`${actionLabel} ${typeof title === 'string' ? title : ''}`.trim()} aria-pressed={selected} onClick={onClick} className={cn(dataListRowVariants({ columns }), 'w-full text-left', className)}>
      <DataListRowContent title={title} description={description} values={values} />
    </button>
  )
}

function DataListRowContent({ title, description, values }: { title: ReactNode; description?: ReactNode; values: DataListRowValue[] }) {
  return <>
    <span className="col-start-1 min-w-0 md:col-auto">
      <strong className="block break-words text-sm font-bold">{title}</strong>
      {description ? <span className="mt-0.5 block break-words text-[0.6875rem] font-medium text-muted-foreground">{description}</span> : null}
    </span>
    {values.slice(0, 4).map((item) => (
      <span key={item.label} className={dataListValueVariants({ tone: item.tone, align: item.align })}>
        <span className="sr-only">{item.label}: </span>{item.value}
      </span>
    ))}
    <span className="col-start-2 row-start-1 row-end-[span_5] inline-flex size-8 items-center justify-center self-center justify-self-end rounded-full bg-primary text-primary-foreground md:col-auto md:row-auto" aria-hidden="true">
      <ArrowUpRight className="size-4" />
    </span>
  </>
}

export { dataListVariants, dataListRowVariants, dataListValueVariants }

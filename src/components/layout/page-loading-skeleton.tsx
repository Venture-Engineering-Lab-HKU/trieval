import type { ReactNode } from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

export function PageLoadingSkeleton({
  label,
  maxWidthClassName = 'max-w-[1680px]',
  statCount = 3,
  actionCount = 1,
  children,
}: {
  label: string
  maxWidthClassName?: string
  statCount?: number
  actionCount?: number
  children: ReactNode
}) {
  return (
    <div
      className="min-h-screen bg-[#fbfcf8] px-3 py-3 text-[#0e0f0c] sm:px-6 sm:py-5 lg:px-10"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <span className="sr-only">{label}</span>
      <div className={cn('mx-auto w-full space-y-4', maxWidthClassName)}>
        <header className="overflow-hidden rounded-[30px] border border-[rgba(14,15,12,0.10)] bg-white p-4 md:p-5">
          <div className="grid gap-4 xl:grid-cols-[minmax(240px,0.8fr)_minmax(360px,1fr)_auto] xl:items-center">
            <div className="min-w-0 space-y-2.5">
              <Skeleton className="h-2.5 w-20 rounded-full" />
              <Skeleton className="h-9 w-full max-w-[360px]" />
              <Skeleton className="h-4 w-full max-w-[520px]" />
            </div>

            {statCount > 0 ? (
              <div className={cn('grid gap-2', statCount === 4 ? 'sm:grid-cols-2 xl:grid-cols-4' : statCount === 2 ? 'grid-cols-2' : 'sm:grid-cols-3')}>
                {Array.from({ length: statCount }).map((_, index) => (
                  <div key={index} className="rounded-[16px] bg-[#f6f8f3] px-3 py-2.5">
                    <Skeleton className="h-2.5 w-16 rounded-full" />
                    <Skeleton className="mt-2 h-5 w-10" />
                  </div>
                ))}
              </div>
            ) : null}

            {actionCount > 0 ? (
              <div className="flex flex-wrap gap-2 xl:justify-end">
                {Array.from({ length: actionCount }).map((_, index) => (
                  <Skeleton key={index} className="h-10 w-28 rounded-full" />
                ))}
              </div>
            ) : null}
          </div>
        </header>

        {children}
      </div>
    </div>
  )
}

export function SkeletonCardGrid({
  count = 4,
  className,
}: {
  count?: number
  className?: string
}) {
  return (
    <div className={cn('grid gap-4 md:grid-cols-2 xl:grid-cols-4', className)} aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white p-4">
          <div className="flex items-start justify-between gap-4">
            <Skeleton className="size-11 rounded-full" />
            <Skeleton className="size-5 rounded-full" />
          </div>
          <Skeleton className="mt-4 h-5 w-2/3" />
          <Skeleton className="mt-2 h-3.5 w-full" />
          <Skeleton className="mt-2 h-3.5 w-4/5" />
        </div>
      ))}
    </div>
  )
}

export function SkeletonList({
  rows = 3,
  columns = 4,
}: {
  rows?: number
  columns?: number
}) {
  return (
    <div className="grid gap-4" aria-hidden="true">
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <div key={rowIndex} className="rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5">
          <div
            className={cn(
              'grid gap-4 lg:items-center',
              columns === 2
                ? 'lg:grid-cols-[minmax(0,1fr)_130px_44px]'
                : 'lg:grid-cols-[minmax(0,1fr)_repeat(3,150px)_44px]'
            )}
          >
            <div>
              <Skeleton className="h-6 w-full max-w-[320px]" />
              <Skeleton className="mt-3 h-3.5 w-full max-w-[230px]" />
            </div>
            {Array.from({ length: columns - 1 }).map((_, columnIndex) => (
              <div key={columnIndex} className="space-y-2">
                <Skeleton className="h-2.5 w-16 rounded-full" />
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
            <Skeleton className="size-11 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function SkeletonPanel({
  rows = 3,
  className,
}: {
  rows?: number
  className?: string
}) {
  return (
    <section className={cn('rounded-[28px] border border-[rgba(14,15,12,0.10)] bg-white p-5 md:p-7', className)} aria-hidden="true">
      <div className="flex items-center justify-between gap-4">
        <div className="w-full max-w-[360px]">
          <Skeleton className="h-6 w-44" />
          <Skeleton className="mt-2 h-3.5 w-full" />
        </div>
        <Skeleton className="h-10 w-24 rounded-full" />
      </div>
      <div className="mt-5 grid gap-3">
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="rounded-[18px] border border-[rgba(14,15,12,0.08)] bg-[#fbfcf8] p-4">
            <Skeleton className="h-5 w-full max-w-[300px]" />
            <Skeleton className="mt-2 h-3.5 w-full max-w-[440px]" />
          </div>
        ))}
      </div>
    </section>
  )
}

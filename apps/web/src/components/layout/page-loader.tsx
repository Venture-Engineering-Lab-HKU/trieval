'use client'

import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

// A page that is opening shows its shape: the menu stays (it lives in the
// shell), and grey shapes hold the place of the title and content. The
// full-screen mark is only for the public pages, which have no shell.
export function PageLoader({
  label = 'Loading',
  className,
  variant = 'page',
}: {
  label?: string
  className?: string
  variant?: 'page' | 'screen'
}) {
  if (variant === 'screen') {
    return (
      <div role="status" aria-live="polite" aria-busy="true" className={cn('flex min-h-[var(--app-content-height,100dvh)] items-center justify-center bg-background px-6', className)}>
        <div className="flex flex-col items-center gap-5">
          <BranchLoaderIcon />
          <p className="text-sm font-semibold text-foreground">{label}</p>
        </div>
      </div>
    )
  }
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={cn('trieval-page-frame text-foreground', className)}>
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="trieval-width-standard mx-auto w-full min-w-0 space-y-6">
        <div className="space-y-2.5">
          <Skeleton className="h-9 w-full max-w-64" />
          <Skeleton className="h-3.5 w-full max-w-80" />
        </div>
        <div className="rounded-[var(--radius-panel)] border border-border px-6 py-2">
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className="flex items-center justify-between gap-6 border-b border-border py-4.5 last:border-b-0">
              <div className="min-w-0 flex-1 space-y-2"><Skeleton className="h-3.5 w-2/5" /><Skeleton className="h-2.5 w-3/5" /></div>
              <Skeleton className="h-9 w-24" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function InlineLoader({ label = 'Loading' }: { label?: string }) {
  return (
    <span role="status" aria-live="polite" className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground">
      <span className="grid min-w-0 size-5 place-items-center">
        <BranchLoaderIcon sizeClassName="size-5" />
      </span>
      {label}
    </span>
  )
}

export function BranchLoaderIcon({ sizeClassName = 'size-24' }: { sizeClassName?: string }) {
  return (
    <svg className={cn('trieval-loader', sizeClassName)} width={240} height={240} viewBox="0 0 240 240" aria-hidden="true" focusable="false">
      <circle className="trieval-loader__ring trieval-loader__ring--a" cx={120} cy={120} r={105} fill="none" stroke="currentColor" strokeWidth={20} strokeDasharray="0 660" strokeDashoffset={-330} strokeLinecap="round" />
      <circle className="trieval-loader__ring trieval-loader__ring--b" cx={120} cy={120} r={35} fill="none" stroke="currentColor" strokeWidth={20} strokeDasharray="0 220" strokeDashoffset={-110} strokeLinecap="round" />
      <circle className="trieval-loader__ring trieval-loader__ring--c" cx={85} cy={120} r={70} fill="none" stroke="currentColor" strokeWidth={20} strokeDasharray="0 440" strokeDashoffset={0} strokeLinecap="round" />
      <circle className="trieval-loader__ring trieval-loader__ring--d" cx={155} cy={120} r={70} fill="none" stroke="currentColor" strokeWidth={20} strokeDasharray="0 440" strokeDashoffset={0} strokeLinecap="round" />

      <style>{`
        .trieval-loader {
          color: #0e0f0c;
          display: block;
        }

        .trieval-loader__ring {
          animation: trieval-ring-a 2s linear infinite;
        }

        .trieval-loader__ring--b {
          animation-name: trieval-ring-b;
        }

        .trieval-loader__ring--c {
          animation-name: trieval-ring-c;
        }

        .trieval-loader__ring--d {
          animation-name: trieval-ring-d;
        }

        @keyframes trieval-ring-a {
          from,
          4% {
            stroke-dasharray: 0 660;
            stroke-width: 20;
            stroke-dashoffset: -330;
          }

          12% {
            stroke-dasharray: 60 600;
            stroke-width: 30;
            stroke-dashoffset: -335;
          }

          32% {
            stroke-dasharray: 60 600;
            stroke-width: 30;
            stroke-dashoffset: -595;
          }

          40%,
          54% {
            stroke-dasharray: 0 660;
            stroke-width: 20;
            stroke-dashoffset: -660;
          }

          62% {
            stroke-dasharray: 60 600;
            stroke-width: 30;
            stroke-dashoffset: -665;
          }

          82% {
            stroke-dasharray: 60 600;
            stroke-width: 30;
            stroke-dashoffset: -925;
          }

          90%,
          to {
            stroke-dasharray: 0 660;
            stroke-width: 20;
            stroke-dashoffset: -990;
          }
        }

        @keyframes trieval-ring-b {
          from,
          12% {
            stroke-dasharray: 0 220;
            stroke-width: 20;
            stroke-dashoffset: -110;
          }

          20% {
            stroke-dasharray: 20 200;
            stroke-width: 30;
            stroke-dashoffset: -115;
          }

          40% {
            stroke-dasharray: 20 200;
            stroke-width: 30;
            stroke-dashoffset: -195;
          }

          48%,
          62% {
            stroke-dasharray: 0 220;
            stroke-width: 20;
            stroke-dashoffset: -220;
          }

          70% {
            stroke-dasharray: 20 200;
            stroke-width: 30;
            stroke-dashoffset: -225;
          }

          90% {
            stroke-dasharray: 20 200;
            stroke-width: 30;
            stroke-dashoffset: -305;
          }

          98%,
          to {
            stroke-dasharray: 0 220;
            stroke-width: 20;
            stroke-dashoffset: -330;
          }
        }

        @keyframes trieval-ring-c {
          from {
            stroke-dasharray: 0 440;
            stroke-width: 20;
            stroke-dashoffset: 0;
          }

          8% {
            stroke-dasharray: 40 400;
            stroke-width: 30;
            stroke-dashoffset: -5;
          }

          28% {
            stroke-dasharray: 40 400;
            stroke-width: 30;
            stroke-dashoffset: -175;
          }

          36%,
          58% {
            stroke-dasharray: 0 440;
            stroke-width: 20;
            stroke-dashoffset: -220;
          }

          66% {
            stroke-dasharray: 40 400;
            stroke-width: 30;
            stroke-dashoffset: -225;
          }

          86% {
            stroke-dasharray: 40 400;
            stroke-width: 30;
            stroke-dashoffset: -395;
          }

          94%,
          to {
            stroke-dasharray: 0 440;
            stroke-width: 20;
            stroke-dashoffset: -440;
          }
        }

        @keyframes trieval-ring-d {
          from,
          8% {
            stroke-dasharray: 0 440;
            stroke-width: 20;
            stroke-dashoffset: 0;
          }

          16% {
            stroke-dasharray: 40 400;
            stroke-width: 30;
            stroke-dashoffset: -5;
          }

          36% {
            stroke-dasharray: 40 400;
            stroke-width: 30;
            stroke-dashoffset: -175;
          }

          44%,
          50% {
            stroke-dasharray: 0 440;
            stroke-width: 20;
            stroke-dashoffset: -220;
          }

          58% {
            stroke-dasharray: 40 400;
            stroke-width: 30;
            stroke-dashoffset: -225;
          }

          78% {
            stroke-dasharray: 40 400;
            stroke-width: 30;
            stroke-dashoffset: -395;
          }

          86%,
          to {
            stroke-dasharray: 0 440;
            stroke-width: 20;
            stroke-dashoffset: -440;
          }
        }
      `}</style>
    </svg>
  )
}

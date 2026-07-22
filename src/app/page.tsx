'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowRight, CheckCircle2, FileStack, Gauge, Layers3, UsersRound } from 'lucide-react'
import { useAuth } from '@/components/layout/auth-provider'
import { PageLoader } from '@/components/layout/page-loader'
import { ROLE_HOME_ROUTE } from '@/lib/auth'

export default function HomePage() {
  const { loading, user, profile } = useAuth()
  const dashboardHref = profile?.role === 'super_admin'
    ? ROLE_HOME_ROUTE.super_admin
    : profile?.active_role
      ? ROLE_HOME_ROUTE[profile.active_role]
      : profile?.role
        ? ROLE_HOME_ROUTE[profile.role]
        : null

  if (loading) {
    return <PageLoader label="Opening TriEval" />
  }

  return (
    <section className="min-h-screen bg-[#fbfcf8] text-[#0e0f0c]">
      <MobileTabletLanding signedIn={Boolean(user && dashboardHref)} dashboardHref={dashboardHref} />
      <DesktopLanding signedIn={Boolean(user && dashboardHref)} dashboardHref={dashboardHref} />
    </section>
  )
}

function MobileTabletLanding({ signedIn, dashboardHref }: LandingVariantProps) {
  return (
    <div className="relative isolate flex min-h-[100svh] flex-col overflow-hidden px-4 py-4 sm:px-8 sm:py-6 xl:hidden">
      <div className="pointer-events-none absolute -left-32 top-16 -z-10 size-80 rounded-[100px] bg-[#e2f6d5]/80 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 bottom-16 -z-10 size-72 rounded-[100px] bg-[#cdffad]/45 blur-3xl" />

      <header className="flex min-h-11 items-center">
        <Link href="/" className="text-[1.75rem] font-black leading-none tracking-normal sm:text-3xl">
          TriEval
        </Link>
      </header>

      <main className="flex flex-1 items-center py-7 sm:py-10">
        <div className="mx-auto w-full max-w-[840px]">
          <div className="text-center">
            <h1 className="trieval-display mx-auto max-w-[780px] text-[2.8rem] sm:text-[4.2rem] md:text-[5rem]">
              Evaluations you can defend.
            </h1>

            <p className="mx-auto mt-4 max-w-[680px] text-sm font-semibold leading-6 text-[#454745] sm:mt-5 sm:text-lg sm:leading-7">
              Turn documents, images, video, and other submissions into clear decisions backed by evidence, reviewers, and a consistent rubric.
            </p>

            <div className="mt-6 flex items-center justify-center gap-4">
              {signedIn && dashboardHref ? (
                <LandingButton href={dashboardHref}>Open workspace</LandingButton>
              ) : (
                <>
                  <LandingButton href="/auth/signup">Get started</LandingButton>
                  <Link
                    href="/auth/login"
                    className="inline-flex h-11 items-center border-b-2 border-[#0e0f0c] px-1 text-sm font-black text-[#0e0f0c] transition-colors hover:border-[#163300] hover:text-[#163300] sm:h-12 sm:text-base"
                  >
                    I have an account
                  </Link>
                </>
              )}
            </div>
          </div>

          <MobileTabletPreview />
        </div>
      </main>
    </div>
  )
}

function MobileTabletPreview() {
  const steps = [
    { number: '01', icon: FileStack, label: 'Submit', detail: 'Any material' },
    { number: '02', icon: UsersRound, label: 'Review', detail: 'AI + people' },
    { number: '03', icon: Layers3, label: 'Decide', detail: 'Clear evidence' },
  ]

  return (
    <div className="mx-auto mt-8 grid w-full max-w-[780px] gap-3 sm:mt-10 md:grid-cols-[minmax(0,1.55fr)_minmax(220px,0.75fr)] md:gap-4">
      <div className="relative min-w-0 overflow-hidden rounded-[26px] bg-[#0e0f0c] p-4 text-left text-white shadow-[rgba(14,15,12,0.12)_0_0_0_1px] sm:rounded-[32px] sm:p-5">
        <div className="absolute right-0 top-0 h-14 w-14 rounded-bl-[26px] bg-[#9fe870] sm:h-20 sm:w-20 sm:rounded-bl-[36px]" />

        <div className="relative flex min-h-44 flex-col justify-between gap-5 sm:min-h-48">
          <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.14em] text-white/55 sm:text-xs">
            <Gauge className="size-4 text-[#9fe870]" />
            Decision preview
          </div>

          <div className="grid grid-cols-[86px_minmax(0,1fr)] items-end gap-4 sm:grid-cols-[112px_minmax(0,1fr)] sm:gap-6">
            <div className="rounded-[16px] bg-[#e2f6d5] px-3 py-4 text-center text-[#163300] sm:rounded-[20px] sm:px-4 sm:py-5">
              <div className="text-4xl font-black leading-none sm:text-5xl">8.7</div>
              <div className="mt-1 text-[9px] font-black uppercase tracking-wider sm:text-[10px]">Overall</div>
            </div>
            <div className="min-w-0 space-y-4">
              <MetricBar label="Evidence" value="86%" width="86%" />
              <MetricBar label="Agreement" value="78%" width="78%" />
            </div>
          </div>

          <div className="flex items-center gap-2 border-t border-white/15 pt-3 text-xs font-black sm:text-sm">
            <CheckCircle2 className="size-4 text-[#9fe870]" />
            Decision pack ready for review
          </div>
        </div>
      </div>

      <div className="grid grid-cols-3 overflow-hidden rounded-[22px] border border-[rgba(14,15,12,0.12)] bg-white shadow-[rgba(14,15,12,0.12)_0_0_0_1px] md:grid-cols-1 md:rounded-[30px]">
        {steps.map(({ number, icon: Icon, label, detail }, index) => (
          <div
            key={number}
            className={`min-w-0 p-3 text-left sm:p-4 md:flex md:items-center md:gap-3 ${
              index < steps.length - 1
                ? 'border-r border-[rgba(14,15,12,0.10)] md:border-b md:border-r-0'
                : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 md:shrink-0">
              <span className="grid size-8 place-items-center rounded-[10px] bg-[#e2f6d5] text-[#163300]">
                <Icon className="size-4" />
              </span>
              <span className="text-[9px] font-black text-[#868685] md:hidden">{number}</span>
            </div>
            <div className="mt-2 min-w-0 md:mt-0">
              <div className="text-xs font-black sm:text-sm">{label}</div>
              <div className="mt-0.5 truncate text-[9px] font-semibold text-[#868685] sm:text-xs">{detail}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function DesktopLanding({ signedIn, dashboardHref }: LandingVariantProps) {
  return (
    <div className="hidden min-h-[100svh] xl:grid xl:grid-cols-[minmax(0,58%)_minmax(440px,42%)]">
      <div className="flex min-w-0 flex-col px-14 py-6 2xl:px-20">
        <header className="flex items-center justify-between gap-4">
          <Link href="/" className="text-3xl font-black leading-none tracking-normal">
            TriEval
          </Link>
        </header>

        <main className="flex flex-1 items-center">
          <div className="w-full max-w-[820px] py-10">
            <h1 className="trieval-display max-w-5xl text-[7rem] 2xl:text-[8rem]">
              Evaluations you can defend.
            </h1>

            <p className="mt-7 max-w-2xl text-2xl font-semibold leading-8 text-[#454745]">
              TriEval turns documents, images, video, and other submissions into clear, rubric-backed decisions across AI review, human panels, and final selection.
            </p>

            <div className="mt-9 flex flex-wrap items-center gap-4">
              {signedIn && dashboardHref ? (
                <LandingButton href={dashboardHref}>Open workspace</LandingButton>
              ) : (
                <>
                  <LandingButton href="/auth/signup">Start an evaluation</LandingButton>
                  <Link
                    href="/auth/login"
                    className="inline-flex min-h-12 items-center justify-center rounded-full border border-[rgba(14,15,12,0.16)] bg-white px-7 py-3.5 text-base font-black text-[#0e0f0c] transition-transform hover:scale-[1.05] hover:bg-[#e2f6d5] active:scale-[0.95]"
                  >
                    Sign in
                  </Link>
                </>
              )}
            </div>

            <div className="mt-14 grid max-w-2xl grid-cols-3 gap-5 border-t border-[rgba(14,15,12,0.12)] pt-8">
              {[
                ['Upload', 'Documents, images, and video'],
                ['Review', 'AI, human, or hybrid panels'],
                ['Decide', 'Scores, evidence, and exports'],
              ].map(([label, text]) => (
                <div key={label} className="min-w-0">
                  <div className="text-lg font-black text-[#0e0f0c]">{label}</div>
                  <p className="mt-1 text-sm font-semibold leading-6 text-[#454745]">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </main>
      </div>

      <aside className="relative hidden min-w-0 flex-col overflow-hidden bg-[#0e0f0c] px-12 py-8 xl:flex">
        <header className="flex justify-end">
          {signedIn && dashboardHref ? (
            <LandingButton href={dashboardHref} compact>
              Open workspace
            </LandingButton>
          ) : null}
        </header>

        <div className="flex flex-1 items-center justify-center py-10">
          <EvaluationReportPreview />
        </div>
      </aside>
    </div>
  )
}

function LandingButton({ href, children, compact = false }: { href: string; children: ReactNode; compact?: boolean }) {
  return (
    <Link
      href={href}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#9fe870] font-black text-[#163300] transition-transform hover:scale-[1.05] active:scale-[0.95] ${
        compact ? 'h-10 px-3.5 text-xs sm:h-11 sm:px-4 sm:text-sm' : 'h-11 px-4 text-sm sm:h-12 sm:px-6 sm:text-base'
      }`}
    >
      {children}
      <ArrowRight className="size-4 sm:size-5" />
    </Link>
  )
}

function EvaluationReportPreview() {
  return (
    <div className="relative w-full max-w-[520px]">
      <div className="absolute right-0 top-10 hidden size-36 translate-x-1/2 rounded-[40px] bg-[#9fe870] xl:block" />
      <div className="absolute bottom-0 left-0 hidden h-36 w-48 -translate-x-1/4 translate-y-1/4 rounded-[40px] border border-[#9fe870]/35 xl:block" />

      <div className="relative rounded-[40px] bg-[#0e0f0c] p-5 shadow-[rgba(0,0,0,0.35)_0_26px_90px]">
        <div className="overflow-hidden rounded-[32px] bg-[#fbfcf8]">
          <div className="grid gap-6 p-8">
            <div className="flex items-start justify-between gap-5">
              <div>
                <p className="text-sm font-bold text-[#454745]">Panel-ready evaluation</p>
                <h2 className="mt-2 text-4xl font-black leading-none text-[#0e0f0c]">
                  Clear signal,
                  <br />
                  not noise.
                </h2>
              </div>
              <div className="flex size-12 shrink-0 items-center justify-center rounded-[14px] bg-[#9fe870] text-[#163300]">
                <Gauge className="size-6" />
              </div>
            </div>

            <div className="grid grid-cols-[150px_minmax(0,1fr)] gap-6 border-y border-[rgba(14,15,12,0.12)] py-6">
              <div className="relative grid size-36 place-items-center rounded-full bg-[conic-gradient(#9fe870_0_312deg,#e8ebe6_312deg_360deg)]">
                <div className="grid size-[106px] place-items-center rounded-full bg-[#fbfcf8]">
                  <div className="text-center">
                    <div className="text-5xl font-black leading-none text-[#163300]">8.7</div>
                    <div className="mt-1 text-xs font-bold uppercase text-[#454745]">weighted</div>
                  </div>
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-center gap-5">
                <MetricBar label="Evidence quality" value="High" width="86%" light />
                <MetricBar label="Panel agreement" value="Strong" width="78%" light />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-5">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-black text-[#0e0f0c]">
                  <UsersRound className="size-5 text-[#163300]" />
                  Review panel
                </div>
                <p className="text-sm font-semibold leading-6 text-[#454745]">
                  AI scoring and human feedback are merged into one defensible view.
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-black text-[#0e0f0c]">
                  <Layers3 className="size-5 text-[#163300]" />
                  Rubric trace
                </div>
                <p className="text-sm font-semibold leading-6 text-[#454745]">
                  Every recommendation maps back to weighted criteria and rejection reasons.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-[#9fe870] px-8 py-6 text-[#163300]">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="size-6" />
              <div className="text-xl font-black">Selection pack ready</div>
            </div>
            <p className="mt-2 max-w-sm text-sm font-bold leading-6">
              Ranked results, reviewer notes, and export files are ready for presentation.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

function MetricBar({
  label,
  value,
  width,
  light = false,
}: {
  label: string
  value: string
  width: string
  light?: boolean
}) {
  return (
    <div>
      <div className={`flex items-center justify-between gap-3 text-xs font-black ${light ? 'text-[#0e0f0c]' : 'text-white'}`}>
        <span>{label}</span>
        <span>{value}</span>
      </div>
      <div className={`mt-2 h-2 overflow-hidden rounded-[2px] ${light ? 'bg-[#e8ebe6]' : 'bg-white/15'}`}>
        <div className="h-full bg-[#9fe870]" style={{ width }} />
      </div>
    </div>
  )
}

type LandingVariantProps = {
  signedIn: boolean
  dashboardHref: string | null
}

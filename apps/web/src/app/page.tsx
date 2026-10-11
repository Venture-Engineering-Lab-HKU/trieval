'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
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
    <section className="min-h-screen bg-muted/40 text-foreground">
      <MobileTabletLanding signedIn={Boolean(user && dashboardHref)} dashboardHref={dashboardHref} />
      <DesktopLanding signedIn={Boolean(user && dashboardHref)} dashboardHref={dashboardHref} />
    </section>
  )
}

function MobileTabletLanding({ signedIn, dashboardHref }: LandingVariantProps) {
  return (
    <div className="relative isolate flex min-h-[100svh] flex-col overflow-hidden px-4 py-4 sm:px-8 sm:py-6 xl:hidden">
      <div className="pointer-events-none absolute -left-32 top-16 -z-10 size-80 rounded-[100px] bg-success-surface/80 blur-3xl" />
      <div className="pointer-events-none absolute -right-32 bottom-16 -z-10 size-72 rounded-[100px] bg-secondary/45 blur-3xl" />

      <header className="flex min-h-11 items-center">
        <Link href="/" className="text-[1.75rem] font-semibold leading-none tracking-normal sm:text-3xl">
          TriEval
        </Link>
      </header>

      <div className="flex flex-1 items-center py-7 sm:py-10">
        <div className="mx-auto w-full max-w-[840px]">
          <div className="text-center">
            <h1 className="trieval-display mx-auto max-w-[780px] text-[2.8rem] sm:text-[4.2rem] md:text-[5rem]">
              Evaluations you can defend.
            </h1>

            <p className="mx-auto mt-4 max-w-[680px] text-sm font-semibold leading-6 text-muted-foreground sm:mt-5 sm:text-lg sm:leading-7">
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
                    className="inline-flex h-11 items-center border-b-2 border-primary px-1 text-sm font-semibold text-foreground transition-colors hover:border-primary hover:text-success sm:h-12 sm:text-base"
                  >
                    I have an account
                  </Link>
                </>
              )}
            </div>
          </div>

          <MobileTabletPreview />
        </div>
      </div>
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
    <div className="mx-auto mt-8 grid min-w-0 w-full max-w-[780px] gap-3 sm:mt-10 md:grid-cols-[minmax(0,1.55fr)_minmax(0,0.75fr)] md:gap-4">
      <div className="relative min-w-0 overflow-hidden rounded-[var(--radius-panel)] bg-primary p-4 text-left text-primary-foreground shadow-sm sm:rounded-[32px] sm:p-5">
        <div className="absolute right-0 top-0 h-14 w-14 rounded-bl-[26px] bg-primary sm:h-20 sm:w-20 sm:rounded-bl-[36px]" />

        <div className="relative flex min-h-44 flex-col justify-between gap-5 sm:min-h-48">
          <div className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-primary-foreground/55 sm:text-xs">
            <Gauge className="size-4 text-primary-foreground" />
            Decision preview
          </div>

          <div className="grid min-w-0 grid-cols-[86px_minmax(0,1fr)] items-end gap-4 @5xl:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] sm:gap-6">
            <div className="rounded-[var(--radius-control)] bg-success-surface px-3 py-4 text-center text-success sm:rounded-[var(--radius-panel)] sm:px-4 sm:py-5">
              <div className="text-4xl font-semibold leading-none sm:text-5xl">8.7</div>
              <div className="mt-1 text-[9px] font-semibold uppercase tracking-wider sm:text-[10px]">Overall</div>
            </div>
            <div className="min-w-0 space-y-4">
              <MetricBar label="Evidence" value="86%" width="86%" />
              <MetricBar label="Agreement" value="78%" width="78%" />
            </div>
          </div>

          <div className="flex items-center gap-2 border-t border-primary-foreground/15 pt-3 text-xs font-semibold sm:text-sm">
            <CheckCircle2 className="size-4 text-primary-foreground" />
            Decision pack ready for review
          </div>
        </div>
      </div>

      <div className="grid min-w-0 grid-cols-3 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card shadow-sm md:grid-cols-1 md:rounded-[var(--radius-panel)]">
        {steps.map(({ number, icon: Icon, label, detail }, index) => (
          <div
            key={number}
            className={`min-w-0 p-3 text-left sm:p-4 md:flex md:items-center md:gap-3 ${
              index < steps.length - 1
                ? 'border-r border-border md:border-b md:border-r-0'
                : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 md:shrink-0">
              <span className="grid min-w-0 size-8 place-items-center rounded-[var(--radius-control)] bg-success-surface text-success">
                <Icon className="size-4" />
              </span>
              <span className="text-[9px] font-semibold text-muted-foreground md:hidden">{number}</span>
            </div>
            <div className="mt-2 min-w-0 md:mt-0">
              <div className="text-xs font-semibold sm:text-sm">{label}</div>
              <div className="mt-0.5 break-words text-[9px] font-semibold text-muted-foreground sm:text-xs">{detail}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function DesktopLanding({ signedIn, dashboardHref }: LandingVariantProps) {
  return (
    <div className="hidden min-h-[100svh] xl:grid min-w-0 xl:grid-cols-[minmax(0,58%)_minmax(0,42%)]">
      <div className="flex min-w-0 flex-col px-14 py-6 2xl:px-20">
        <header className="flex items-center justify-between gap-4">
          <Link href="/" className="text-3xl font-semibold leading-none tracking-normal">
            TriEval
          </Link>
        </header>

        <div className="flex flex-1 items-center">
          <div className="w-full max-w-[820px] py-10">
            <h1 className="trieval-display max-w-5xl text-[7rem] 2xl:text-[8rem]">
              Evaluations you can defend.
            </h1>

            <p className="mt-7 max-w-2xl text-2xl font-semibold leading-8 text-muted-foreground">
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
                    className="inline-flex min-h-12 items-center justify-center rounded-full border border-border bg-card px-7 py-3.5 text-base font-semibold text-foreground transition-transform hover:scale-[1.05] hover:bg-success-surface active:scale-[0.95]"
                  >
                    Sign in
                  </Link>
                </>
              )}
            </div>

            <div className="mt-14 grid min-w-0 max-w-2xl grid-cols-3 gap-5 border-t border-border pt-8">
              {[
                ['Upload', 'Documents, images, and video'],
                ['Review', 'AI, human, or hybrid panels'],
                ['Decide', 'Scores, evidence, and exports'],
              ].map(([label, text]) => (
                <div key={label} className="min-w-0">
                  <div className="text-lg font-semibold text-foreground">{label}</div>
                  <p className="mt-1 text-sm font-semibold leading-6 text-muted-foreground">{text}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <aside className="relative hidden min-w-0 flex-col overflow-hidden bg-primary px-12 py-8 xl:flex">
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
    <Button asChild size={compact ? 'sm' : 'lg'} className="max-w-full whitespace-normal rounded-full">
      <Link href={href}>{children}<ArrowRight className="size-4" /></Link>
    </Button>
  )
}

function EvaluationReportPreview() {
  return (
    <div className="relative w-full max-w-[520px]">
      <div className="absolute right-0 top-10 hidden size-36 translate-x-1/2 rounded-[40px] bg-primary xl:block" />
      <div className="absolute bottom-0 left-0 hidden h-36 w-48 -translate-x-1/4 translate-y-1/4 rounded-[40px] border border-primary/35 xl:block" />

      <div className="relative rounded-[40px] bg-primary p-5 shadow-sm">
        <div className="overflow-hidden rounded-[32px] bg-muted/40">
          <div className="grid min-w-0 gap-6 p-8">
            <div className="flex items-start justify-between gap-5">
              <div>
                <p className="text-sm font-bold text-muted-foreground">Panel-ready evaluation</p>
                <h2 className="mt-2 text-4xl font-semibold leading-none text-foreground">
                  Clear signal,
                  <br />
                  not noise.
                </h2>
              </div>
              <div className="flex size-12 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-primary text-success">
                <Gauge className="size-6" />
              </div>
            </div>

            <div className="grid min-w-0 grid-cols-[150px_minmax(0,1fr)] gap-6 border-y border-border py-6">
              <div className="relative grid min-w-0 size-36 place-items-center rounded-full bg-[conic-gradient(#9fe870_0_312deg,#e8ebe6_312deg_360deg)]">
                <div className="grid min-w-0 size-[106px] place-items-center rounded-full bg-muted/40">
                  <div className="text-center">
                    <div className="text-5xl font-semibold leading-none text-success">8.7</div>
                    <div className="mt-1 text-xs font-bold uppercase text-muted-foreground">weighted</div>
                  </div>
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-center gap-5">
                <MetricBar label="Evidence quality" value="High" width="86%" light />
                <MetricBar label="Panel agreement" value="Strong" width="78%" light />
              </div>
            </div>

            <div className="grid min-w-0 grid-cols-2 gap-5">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <UsersRound className="size-5 text-success" />
                  Review panel
                </div>
                <p className="text-sm font-semibold leading-6 text-muted-foreground">
                  AI scoring and human feedback are merged into one defensible view.
                </p>
              </div>

              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <Layers3 className="size-5 text-success" />
                  Rubric trace
                </div>
                <p className="text-sm font-semibold leading-6 text-muted-foreground">
                  Every recommendation maps back to weighted criteria and rejection reasons.
                </p>
              </div>
            </div>
          </div>

          <div className="bg-primary px-8 py-6 text-success">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="size-6" />
              <div className="text-xl font-semibold">Selection pack ready</div>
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
      <div className={`flex items-center justify-between gap-3 text-xs font-semibold ${light ? 'text-foreground' : 'text-primary-foreground'}`}>
        <span>{label}</span>
        <span>{value}</span>
      </div>
      <div className={`mt-2 h-2 overflow-hidden rounded-[2px] ${light ? 'bg-muted' : 'bg-card/15'}`}>
        <div className="h-full bg-primary" style={{ width }} />
      </div>
    </div>
  )
}

type LandingVariantProps = {
  signedIn: boolean
  dashboardHref: string | null
}

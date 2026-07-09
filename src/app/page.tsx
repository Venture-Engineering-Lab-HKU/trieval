'use client'

import Link from 'next/link'
import { ArrowRight, CheckCircle2, Gauge, Layers3, UsersRound } from 'lucide-react'
import { useAuth } from '@/components/layout/auth-provider'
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
    return (
      <section className="flex min-h-screen items-center justify-center bg-[#fbfcf8]">
        <p className="text-sm font-semibold text-[#163300]">Loading...</p>
      </section>
    )
  }

  return (
    <section className="min-h-screen bg-[#fbfcf8] text-[#0e0f0c]">
      <div className="grid min-h-screen lg:grid-cols-[minmax(0,58%)_minmax(440px,42%)]">
        <div className="flex min-w-0 flex-col px-5 py-6 sm:px-8 lg:px-10 xl:px-14 2xl:px-20">
          <header className="flex items-center justify-between gap-4">
            <Link href="/" className="text-3xl font-black leading-none tracking-normal">
              TriEval
            </Link>
            {user && dashboardHref ? (
              <Link
                href={dashboardHref}
                className="inline-flex items-center gap-2 rounded-full bg-[#9fe870] px-5 py-2.5 text-sm font-black text-[#163300] transition-all hover:scale-[1.05] active:scale-[0.95] lg:hidden"
              >
                Open Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : null}
          </header>

          <main className="flex flex-1 items-center">
            <div className="w-full max-w-[820px] py-10">
              <h1 className="trieval-display max-w-5xl text-6xl sm:text-7xl lg:text-[7rem] xl:text-[8rem]">
                Pitch evaluations you can defend.
              </h1>

              <p className="mt-7 max-w-2xl text-xl font-semibold leading-8 text-[#454745] sm:text-2xl">
                TriEval turns startup submissions into clear, rubric-backed decisions across AI review, human panels, and final selection.
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-4">
                {user && dashboardHref ? (
                  <Link
                    href={dashboardHref}
                    className="inline-flex items-center gap-2 rounded-full bg-[#9fe870] px-7 py-3.5 text-base font-black text-[#163300] transition-all hover:scale-[1.05] active:scale-[0.95]"
                  >
                    Open Workspace
                    <ArrowRight className="h-5 w-5" />
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/auth/signup"
                      className="inline-flex items-center gap-2 rounded-full bg-[#9fe870] px-7 py-3.5 text-base font-black text-[#163300] transition-all hover:scale-[1.05] active:scale-[0.95]"
                    >
                      Start a submission
                      <ArrowRight className="h-5 w-5" />
                    </Link>
                    <Link
                      href="/auth/login"
                      className="inline-flex items-center rounded-full border border-[rgba(14,15,12,0.16)] bg-white px-7 py-3.5 text-base font-black text-[#0e0f0c] transition-all hover:scale-[1.05] hover:bg-[#e2f6d5] active:scale-[0.95]"
                    >
                      Sign In
                    </Link>
                  </>
                )}
              </div>

              <div className="mt-14 grid max-w-2xl gap-5 border-t border-[rgba(14,15,12,0.12)] pt-8 sm:grid-cols-3">
                {[
                  ['Upload', 'PDF and video pitches'],
                  ['Review', 'AI and human panels'],
                  ['Decide', 'Scores, reasons, exports'],
                ].map(([label, text]) => (
                  <div key={label}>
                    <div className="text-lg font-black text-[#0e0f0c]">{label}</div>
                    <p className="mt-1 text-sm font-semibold leading-6 text-[#454745]">{text}</p>
                  </div>
                ))}
              </div>
            </div>
          </main>
        </div>

        <aside className="relative flex min-w-0 flex-col overflow-hidden bg-[#0e0f0c] px-6 py-8 sm:px-10 lg:px-8 xl:px-12">
          <header className="flex justify-end">
            {user && dashboardHref ? (
              <Link
                href={dashboardHref}
                className="inline-flex items-center gap-2 rounded-full bg-[#9fe870] px-5 py-2.5 text-sm font-black text-[#163300] transition-all hover:scale-[1.05] active:scale-[0.95]"
              >
                Open Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : null}
          </header>

          <div className="flex flex-1 items-center justify-center py-10">
            <EvaluationReportPreview />
          </div>
        </aside>
      </div>
    </section>
  )
}

function EvaluationReportPreview() {
  return (
    <div className="relative w-full max-w-[520px]">
      <div className="absolute right-0 top-10 hidden size-36 translate-x-1/2 rounded-full bg-[#9fe870] xl:block" />
      <div className="absolute bottom-0 left-0 hidden h-36 w-48 -translate-x-1/4 translate-y-1/4 rounded-[40px] border border-[#9fe870]/35 xl:block" />

      <div className="relative rounded-[40px] bg-[#0e0f0c] p-5 shadow-[rgba(0,0,0,0.35)_0_26px_90px]">
        <div className="overflow-hidden rounded-[32px] bg-[#fbfcf8]">
          <div className="grid gap-6 p-6 sm:p-7 xl:p-8">
            <div className="flex items-start justify-between gap-5">
              <div>
                <p className="text-sm font-bold text-[#454745]">Panel-ready report</p>
                <h2 className="mt-2 text-4xl font-black leading-none text-[#0e0f0c]">
                  Clear signal,
                  <br />
                  not noise.
                </h2>
              </div>
              <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#9fe870] text-[#163300]">
                <Gauge className="size-6" />
              </div>
            </div>

            <div className="grid gap-6 border-y border-[rgba(14,15,12,0.12)] py-6 xl:grid-cols-[150px_minmax(0,1fr)]">
              <div className="relative grid size-36 place-items-center rounded-full bg-[conic-gradient(#9fe870_0_312deg,#e8ebe6_312deg_360deg)]">
                <div className="grid size-[106px] place-items-center rounded-full bg-[#fbfcf8]">
                  <div className="text-center">
                    <div className="text-5xl font-black leading-none text-[#163300]">8.7</div>
                    <div className="mt-1 text-xs font-bold uppercase text-[#454745]">weighted</div>
                  </div>
                </div>
              </div>

              <div className="flex min-w-0 flex-col justify-center gap-5">
                <MetricBar label="Evidence strength" value="High" width="86%" />
                <MetricBar label="Panel agreement" value="Strong" width="78%" />
              </div>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-black text-[#0e0f0c]">
                  <UsersRound className="size-5 text-[#163300]" />
                  Review panel
                </div>
                <p className="text-sm font-semibold leading-6 text-[#454745]">
                  AI scoring and human comments are merged into one defensible view.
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

          <div className="bg-[#9fe870] px-6 py-6 text-[#163300] sm:px-7 xl:px-8">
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

function MetricBar({ label, value, width }: { label: string; value: string; width: string }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-sm font-black text-[#0e0f0c]">
        <span>{label}</span>
        <span>{value}</span>
      </div>
      <div className="mt-2 h-3 rounded-full bg-[#e8ebe6]">
        <div className="h-full rounded-full bg-[#9fe870]" style={{ width }} />
      </div>
    </div>
  )
}

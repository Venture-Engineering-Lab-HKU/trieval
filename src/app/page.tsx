'use client'

import Link from 'next/link'
import { ArrowRight, CheckCircle2, Gauge, Layers3, UsersRound } from 'lucide-react'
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
      <div className="grid min-h-[100svh] xl:grid-cols-[minmax(0,58%)_minmax(440px,42%)]">
        <div className="flex min-w-0 flex-col px-4 py-5 sm:px-8 sm:py-6 lg:px-10 xl:px-14 2xl:px-20">
          <header className="flex items-center justify-between gap-4">
            <Link href="/" className="text-3xl font-black leading-none tracking-normal">
              TriEval
            </Link>
            {user && dashboardHref ? (
              <Link
                href={dashboardHref}
                className="inline-flex items-center gap-2 rounded-full bg-[#9fe870] px-5 py-2.5 text-sm font-black text-[#163300] transition-all hover:scale-[1.05] active:scale-[0.95] xl:hidden"
              >
                <span className="sm:hidden">Workspace</span>
                <span className="hidden sm:inline">Open Workspace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : null}
          </header>

          <main className="flex flex-1 items-center">
            <div className="w-full max-w-[980px] py-8 sm:py-10 xl:max-w-[820px]">
              <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(280px,0.72fr)] md:items-center md:gap-8 xl:block">
                <div>
                  <h1 className="trieval-display max-w-5xl text-[3.25rem] sm:text-6xl md:text-[4rem] lg:text-[4.5rem] xl:text-[7rem] 2xl:text-[8rem]">
                    Evaluations you can defend.
                  </h1>

                  <p className="mt-5 max-w-2xl text-lg font-semibold leading-7 text-[#454745] sm:mt-6 sm:text-xl sm:leading-8 xl:mt-7 xl:text-2xl">
                    TriEval turns documents, images, video, and other submissions into clear, rubric-backed decisions across AI review, human panels, and final selection.
                  </p>

                  <div className="mt-7 grid gap-3 sm:flex sm:flex-wrap sm:items-center sm:gap-4 xl:mt-9">
                    {user && dashboardHref ? (
                      <Link
                        href={dashboardHref}
                        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#9fe870] px-7 py-3.5 text-base font-black text-[#163300] transition-all hover:scale-[1.03] active:scale-[0.98] sm:w-auto"
                      >
                        Open Workspace
                        <ArrowRight className="h-5 w-5" />
                      </Link>
                    ) : (
                      <>
                        <Link
                          href="/auth/signup"
                          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#9fe870] px-7 py-3.5 text-base font-black text-[#163300] transition-all hover:scale-[1.03] active:scale-[0.98] sm:w-auto"
                        >
                          Start an evaluation
                          <ArrowRight className="h-5 w-5" />
                        </Link>
                        <Link
                          href="/auth/login"
                          className="inline-flex min-h-12 items-center justify-center rounded-full border border-[rgba(14,15,12,0.16)] bg-white px-7 py-3.5 text-base font-black text-[#0e0f0c] transition-all hover:scale-[1.03] hover:bg-[#e2f6d5] active:scale-[0.98] sm:w-auto"
                        >
                          Sign in
                        </Link>
                      </>
                    )}
                  </div>
                </div>

                <div className="mt-8 md:mt-0 xl:hidden">
                  <CompactEvaluationReportPreview />
                </div>
              </div>

              <div className="mt-8 grid grid-cols-3 gap-2 border-t border-[rgba(14,15,12,0.12)] pt-6 sm:mt-10 sm:gap-5 sm:pt-7 xl:mt-14 xl:max-w-2xl xl:pt-8">
                {[
                  ['Upload', 'Documents, images, and video'],
                  ['Review', 'AI, human, or hybrid panels'],
                  ['Decide', 'Scores, evidence, and exports'],
                ].map(([label, text]) => (
                  <div key={label} className="min-w-0">
                    <div className="text-sm font-black text-[#0e0f0c] sm:text-lg">{label}</div>
                    <p className="mt-1 text-xs font-semibold leading-4 text-[#454745] sm:text-sm sm:leading-6">{text}</p>
                  </div>
                ))}
              </div>
            </div>
          </main>
        </div>

        <aside className="relative hidden min-w-0 flex-col overflow-hidden bg-[#0e0f0c] px-12 py-8 xl:flex">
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

function CompactEvaluationReportPreview() {
  return (
    <div className="overflow-hidden rounded-[28px] bg-[#0e0f0c] p-3 shadow-[rgba(14,15,12,0.18)_0_18px_48px]">
      <div className="rounded-[21px] bg-[#fbfcf8] p-4 sm:p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-[#545752]">Panel-ready evaluation</p>
            <h2 className="mt-1 text-xl font-black leading-tight text-[#0e0f0c] sm:text-2xl">
              Clear signal, not noise.
            </h2>
          </div>
          <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#9fe870] text-[#163300]">
            <Gauge className="size-5" />
          </div>
        </div>

        <div className="mt-4 grid grid-cols-[84px_minmax(0,1fr)] items-center gap-4 border-t border-[rgba(14,15,12,0.10)] pt-4">
          <div className="rounded-[18px] bg-[#e2f6d5] px-3 py-4 text-center text-[#163300]">
            <div className="text-3xl font-black leading-none">8.7</div>
            <div className="mt-1 text-[9px] font-black uppercase tracking-wide">Score</div>
          </div>
          <div className="space-y-3">
            <MetricBar label="Evidence" value="High" width="86%" />
            <MetricBar label="Agreement" value="Strong" width="78%" />
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 px-3 pb-1 pt-3 text-sm font-black text-[#9fe870]">
        <CheckCircle2 className="size-5 shrink-0" />
        Selection pack ready
      </div>
    </div>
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
                <p className="text-sm font-bold text-[#454745]">Panel-ready evaluation</p>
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
                <MetricBar label="Evidence quality" value="High" width="86%" />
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

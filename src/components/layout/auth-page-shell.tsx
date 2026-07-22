import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2, FileSearch, Scale, Sparkles } from 'lucide-react'

export function AuthPageShell({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section className="grid min-h-[100svh] bg-[#fbfcf8] text-[#0e0f0c] lg:grid-cols-[minmax(420px,0.92fr)_minmax(520px,1.08fr)]">
      <aside className="relative hidden min-w-0 flex-col overflow-hidden bg-[#0e0f0c] px-12 py-9 text-white lg:flex xl:px-16">
        <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-[#9fe870]/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 -left-24 size-80 rounded-full border border-[#9fe870]/25" />

        <Link href="/" className="relative w-fit text-3xl font-black leading-none tracking-normal">
          TriEval
        </Link>

        <div className="relative flex flex-1 items-center py-10 lg:py-14">
          <div className="w-full max-w-[620px]">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.07] px-4 py-2 text-xs font-black uppercase tracking-[0.14em] text-white/72">
              <Sparkles className="size-4 text-[#9fe870]" />
              {eyebrow}
            </p>
            <h1 className="mt-6 max-w-[560px] text-4xl font-black leading-[0.96] sm:text-5xl xl:text-6xl">
              {title}
            </h1>
            <p className="mt-5 max-w-[560px] text-base font-semibold leading-7 text-white/65 sm:text-lg">
              {description}
            </p>

            <div className="mt-9 grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              <AuthStage icon={<FileSearch className="size-5" />} label="Materials" detail="Bring the evidence" />
              <AuthStage icon={<Scale className="size-5" />} label="Evaluate" detail="Apply the rubric" />
              <AuthStage icon={<CheckCircle2 className="size-5" />} label="Decide" detail="Share the reasoning" />
            </div>
          </div>
        </div>

        <p className="relative text-xs font-bold uppercase tracking-[0.14em] text-white/42">
          Rubric-backed · traceable · team-ready
        </p>
      </aside>

      <div className="flex min-w-0 flex-col px-4 py-4 sm:px-8 sm:py-6 lg:px-12 lg:py-9 xl:px-16">
        <div className="flex items-center justify-between gap-4 lg:justify-end">
          <Link href="/" className="text-2xl font-black leading-none tracking-normal lg:hidden">
            TriEval
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[rgba(14,15,12,0.12)] bg-white px-3.5 text-sm font-black text-[#454745] transition hover:border-[#9fe870] hover:bg-[#e2f6d5] hover:text-[#0e0f0c] sm:min-h-11 sm:px-4"
          >
            <ArrowLeft className="size-4" />
            <span className="sm:hidden">Home</span>
            <span className="hidden sm:inline">Back to home</span>
          </Link>
        </div>
        <div className="flex flex-1 items-start justify-center py-5 sm:items-center sm:py-8 lg:py-12">
          <div className="w-full max-w-[560px]">
            <div className="mb-3 overflow-hidden rounded-[20px] bg-[#0e0f0c] px-4 py-3 text-white shadow-[rgba(14,15,12,0.15)_0_14px_36px] sm:mb-4 sm:rounded-[24px] sm:px-5 sm:py-4 lg:hidden">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#9fe870]">{eyebrow}</p>
                  <p className="mt-1 text-sm font-black sm:text-base">Evidence in. Clear decisions out.</p>
                </div>
                <Sparkles className="size-5 shrink-0 text-[#9fe870]" />
              </div>
              <div className="mt-3 grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-2 text-center text-[10px] font-black uppercase tracking-wide text-white/65 sm:text-xs">
                <span>Submit</span><span className="h-px bg-white/20" /><span>Evaluate</span><span className="h-px bg-white/20" /><span>Decide</span>
              </div>
            </div>
            {children}
          </div>
        </div>
      </div>
    </section>
  )
}

export function AuthFormSurface({
  eyebrow,
  title,
  description,
  children,
  footer,
}: {
  eyebrow: string
  title: string
  description: string
  children: ReactNode
  footer: ReactNode
}) {
  return (
    <div className="w-full max-w-[560px] overflow-hidden rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-white shadow-[rgba(14,15,12,0.08)_0_16px_48px] sm:rounded-[30px] lg:max-w-[520px] lg:rounded-[32px] lg:shadow-[rgba(14,15,12,0.10)_0_24px_70px]">
      <div className="p-5 sm:p-8 lg:p-10">
        <p className="text-xs font-black uppercase tracking-[0.14em] text-[#52713d]">{eyebrow}</p>
        <h2 className="mt-2.5 text-3xl font-black leading-none sm:mt-3 sm:text-4xl lg:text-5xl">{title}</h2>
        <p className="mt-4 text-sm font-semibold leading-6 text-[#545752] sm:text-base">{description}</p>
        <div className="mt-6 sm:mt-8">{children}</div>
      </div>
      <div className="border-t border-[rgba(14,15,12,0.08)] bg-[#f6f8f3] px-5 py-4 text-sm font-semibold text-[#545752] sm:px-8 sm:py-5 lg:px-10">
        {footer}
      </div>
    </div>
  )
}

function AuthStage({
  icon,
  label,
  detail,
}: {
  icon: ReactNode
  label: string
  detail: string
}) {
  return (
    <div className="rounded-[22px] border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
      <div className="grid size-10 place-items-center rounded-full bg-[#9fe870] text-[#163300]">{icon}</div>
      <div className="mt-4 text-base font-black">{label}</div>
      <div className="mt-1 text-sm font-semibold text-white/52">{detail}</div>
    </div>
  )
}

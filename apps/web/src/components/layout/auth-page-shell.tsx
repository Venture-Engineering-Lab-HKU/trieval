import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft, CheckCircle2, FileSearch, Scale } from 'lucide-react'

export function AuthPageShell({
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
            <h1 className="max-w-[560px] text-4xl font-black leading-[0.96] sm:text-5xl xl:text-6xl">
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

      <div className="relative flex min-w-0 items-center justify-center px-4 py-20 sm:px-8 sm:py-24 lg:px-12 lg:py-20 xl:px-16">
        <div className="absolute inset-x-4 top-4 flex items-center justify-between gap-4 sm:inset-x-8 sm:top-6 lg:inset-x-12 lg:top-9 lg:justify-end xl:inset-x-16">
          <Link href="/" className="text-2xl font-black leading-none tracking-normal lg:hidden">
            TriEval
          </Link>
          <Link
            href="/"
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-[rgba(14,15,12,0.12)] bg-white px-3.5 text-sm font-black text-[#454745] transition hover:scale-[1.05] hover:border-[#9fe870] hover:bg-[#e2f6d5] hover:text-[#0e0f0c] active:scale-[0.95] sm:min-h-11 sm:px-4"
          >
            <ArrowLeft className="size-4" />
            <span className="sm:hidden">Home</span>
            <span className="hidden sm:inline">Back to home</span>
          </Link>
        </div>
        {children}
      </div>
    </section>
  )
}

export function AuthFormSurface({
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
    <div className="w-full max-w-[560px] overflow-hidden rounded-[20px] border border-[rgba(14,15,12,0.10)] bg-white shadow-[rgba(14,15,12,0.06)_0_12px_36px] sm:rounded-[30px] lg:max-w-[520px] lg:rounded-[32px] lg:shadow-[rgba(14,15,12,0.10)_0_24px_70px]">
      <div className="p-5 sm:p-8 lg:p-10">
        <h2 className="text-[1.7rem] font-black leading-tight sm:text-3xl lg:text-4xl">{title}</h2>
        <p className="mt-3 hidden text-sm font-semibold leading-6 text-[#545752] sm:block sm:text-base">{description}</p>
        <div className="mt-5 sm:mt-8">{children}</div>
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

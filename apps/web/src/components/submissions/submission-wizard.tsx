'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { ArrowLeft, Check, UploadCloud } from 'lucide-react'
import { PageFrame } from '@/components/layout/page-frame'
import { SectionHeading } from '@/components/layout/section-heading'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// Preserve older import paths without making the framing owner also own media IO.
export { PitchSourceSelector, VideoSourceSelector, type VideoSource } from './submission-source-selectors'
export { OptionCards as SubmissionOptionCards } from '@/components/ui/option-cards'

type WizardStep = { label: string; detail: string }

export function SubmissionWizardPage({ sidebar, children, className }: {
  sidebar: ReactNode; children: ReactNode; className?: string
}) {
  return <PageFrame width="wide" contentClassName="@container min-w-0">
    <div className={cn('grid min-w-0 gap-5', className)}>{sidebar}{children}</div>
  </PageFrame>
}

export function SubmissionWizardSidebar({ eyebrow, title, description, steps, currentStep = 1, stepCount, tone = 'dark', compactOnMobile = false, backHref }: {
  eyebrow: string; title: string; description: string; steps: WizardStep[]; currentStep?: number; stepCount?: number; tone?: 'dark' | 'green'; compactOnMobile?: boolean; backHref?: string
}) {
  const count = stepCount || steps.length
  return <section className="min-w-0" data-tone={tone} data-compact={compactOnMobile || undefined}>
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        {backHref ? <Button asChild variant="ghost" size="icon" className="mt-0.5 shrink-0"><Link href={backHref} aria-label="Back to submissions"><ArrowLeft className="size-5" /></Link></Button> : null}
        <div className="min-w-0"><h1 className="text-[1.75rem] font-black leading-[2.125rem] tracking-[-0.03em]">{eyebrow}</h1><p className="mt-1 text-sm font-semibold text-muted-foreground">{title}</p></div>
      </div>
      {steps.length ? <ol aria-label="Submission progress" className="flex shrink-0 items-center gap-2.5">{steps.slice(0, count).map((step, index) => {
        const stepNumber = index + 1
        const active = currentStep === stepNumber
        const complete = stepNumber < currentStep
        return <li key={step.label} className="flex items-center gap-2.5"><span className={cn('grid size-[1.625rem] place-items-center rounded-full border text-[0.6875rem] font-extrabold transition-colors duration-150', active ? 'border-foreground bg-foreground text-background' : complete ? 'border-primary bg-primary text-primary-foreground' : 'border-input bg-card text-muted-foreground')} aria-current={active ? 'step' : undefined} title={step.detail}>{complete ? <Check className="size-3.5" /> : stepNumber}</span><span className={cn('hidden text-xs font-bold lg:inline', active ? 'text-foreground' : 'text-muted-foreground')}>{step.label}</span>{stepNumber < count ? <span className="h-px w-5 bg-border" aria-hidden="true" /> : null}</li>
      })}</ol> : null}
      {steps.length ? <span className="sr-only">Step {currentStep} of {count}</span> : null}
    </div>
    <p className="sr-only">{description}</p>
  </section>
}

export function SubmissionWizardSurface({ eyebrow, title, description, actions, children, variant = 'panel' }: {
  eyebrow: string; title: string; description?: string; actions?: ReactNode; children: ReactNode; variant?: 'panel' | 'plain'
}) {
  return <section className={cn('@container min-w-0 text-card-foreground', variant === 'panel' && 'rounded-[var(--radius-panel)] border border-border bg-card p-4 sm:p-6')}>
    {variant === 'plain' ? null : <>
    <p className="mb-2 text-xs font-semibold text-muted-foreground">{eyebrow}</p>
    <SectionHeading title={title} description={description} actions={actions} />
    </>}
    <div className={cn('min-w-0', variant === 'panel' && 'mt-6')}>{children}</div>
  </section>
}

export function SubmissionWizardPanel({ title, description, meta, children, className }: {
  title: string; description?: string; meta?: ReactNode; children: ReactNode; className?: string
}) {
  return <section className={cn('min-w-0 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card', className)}>
    <header className="flex min-w-0 flex-wrap items-start justify-between gap-2 px-5 pb-3 pt-5 sm:px-6"><div><h2 className="text-[1.0625rem] font-extrabold leading-[1.375rem]">{title}</h2>{description ? <p className="mt-1 text-sm font-semibold text-muted-foreground">{description}</p> : null}</div>{meta ? <div className="text-xs font-bold text-muted-foreground">{meta}</div> : null}</header>
    <div className="min-w-0 px-5 pb-5 sm:px-6 sm:pb-6">{children}</div>
  </section>
}

export function SubmissionWizardFooter({ status, children }: { status?: ReactNode; children: ReactNode }) {
  return <footer className="flex min-w-0 flex-col gap-3 rounded-[1.125rem] border border-border bg-card px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
    <div className="min-w-0 text-sm font-semibold text-muted-foreground">{status}</div>
    <div className="flex min-w-0 flex-wrap items-center justify-end gap-2.5">{children}</div>
  </footer>
}

export function SubmissionWizardStats({ items }: { items: Array<{ label: string; value: ReactNode; tone?: 'neutral' | 'success' }> }) {
  return <dl className="grid min-w-0 grid-cols-3 gap-2">{items.map(item => <div key={item.label} className={cn('min-w-0 rounded-[var(--radius-control)] p-3', item.tone === 'success' ? 'bg-success-surface text-success' : 'bg-muted/40')}><dt className="break-words text-xs font-semibold">{item.label}</dt><dd className="mt-1 break-words text-xl font-semibold tabular-nums">{item.value}</dd></div>)}</dl>
}

export function SubmissionFormSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return <section className="min-w-0 space-y-3"><SectionHeading level={3} title={title} description={description} />{children}</section>
}

export function SubmissionUploadDropzone({ title, description, fileLabel, actionLabel = 'Choose PDF files', onClick }: { title: string; description: string; fileLabel?: string; actionLabel?: string; onClick: () => void }) {
  return <Button type="button" variant="outline" onClick={onClick} className="h-auto min-h-28 w-full flex-wrap justify-start whitespace-normal rounded-[var(--radius-panel)] border-dashed bg-muted/40 p-4 text-left">
    <UploadCloud className="size-6 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1"><span className="block break-words text-base font-semibold">{fileLabel || title}</span><span className="mt-2 block text-sm font-normal leading-6 text-muted-foreground">{description}</span></span><span className="max-w-full break-words rounded-[var(--radius-control)] bg-primary px-3 py-2 text-sm text-primary-foreground">{actionLabel}</span>
  </Button>
}

export function SubmissionHelperCard({ title, body }: { title: string; body: ReactNode }) {
  return <section className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-muted/40 p-5"><h3 className="text-sm font-semibold">{title}</h3><div className="mt-3 text-sm leading-6 text-muted-foreground">{body}</div></section>
}

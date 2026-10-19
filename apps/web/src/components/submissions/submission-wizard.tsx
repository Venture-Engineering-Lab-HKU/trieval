'use client'

import type { ReactNode } from 'react'
import { UploadCloud } from 'lucide-react'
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
    <div className={cn('grid min-w-0 gap-6', className)}>{sidebar}{children}</div>
  </PageFrame>
}

export function SubmissionWizardSidebar({ eyebrow, title, description, steps, currentStep, stepCount, tone = 'dark', compactOnMobile = false }: {
  eyebrow: string; title: string; description: string; steps: WizardStep[]; currentStep?: number; stepCount?: number; tone?: 'dark' | 'green'; compactOnMobile?: boolean
}) {
  const count = stepCount || steps.length
  return <section className="min-w-0" data-tone={tone} data-compact={compactOnMobile || undefined}>
    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between"><div><h1 className="text-2xl font-bold md:text-3xl">{eyebrow}</h1><p className="mt-1 text-sm font-semibold text-muted-foreground">{title}</p></div>{currentStep ? <p role="status" aria-live="polite" className="text-xs font-semibold text-muted-foreground">Step {currentStep} of {count}</p> : null}</div>
    <p className="sr-only">{description}</p>
    {steps.length ? <ol className="mt-5 grid min-w-0 gap-2 sm:grid-cols-3">{steps.slice(0, count).map((step, index) => {
      const stepNumber = index + 1
      const active = currentStep === stepNumber
      const complete = Boolean(currentStep && stepNumber < currentStep)
      return <li key={step.label} className={cn('flex min-w-0 items-center gap-3 border-t-2 pt-3', active ? 'border-foreground' : complete ? 'border-primary' : 'border-border')}><span className={cn('grid size-7 shrink-0 place-items-center rounded-full text-xs font-bold', active || complete ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')} aria-hidden="true">{stepNumber}</span><div className="min-w-0"><p className={cn('truncate text-sm font-bold', !active && !complete && 'text-muted-foreground')}>{step.label}</p><p className="truncate text-xs font-medium text-muted-foreground">{step.detail}</p></div></li>
    })}</ol> : null}
  </section>
}

export function SubmissionWizardSurface({ eyebrow, title, description, actions, children }: {
  eyebrow: string; title: string; description?: string; actions?: ReactNode; children: ReactNode
}) {
  return <section className="@container min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4 text-card-foreground sm:p-6">
    <p className="mb-2 text-xs font-semibold text-muted-foreground">{eyebrow}</p>
    <SectionHeading title={title} description={description} actions={actions} />
    <div className="mt-6 min-w-0">{children}</div>
  </section>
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

'use client'

import type { ReactNode } from 'react'
import { UploadCloud } from 'lucide-react'
import { PageFrame } from '@/components/layout/page-frame'
import { PageHeader } from '@/components/layout/page-header'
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
    <div className={cn('grid min-w-0 items-start gap-6 @6xl:grid-cols-[minmax(0,0.65fr)_minmax(0,1.35fr)]', className)}>{sidebar}{children}</div>
  </PageFrame>
}

export function SubmissionWizardSidebar({ eyebrow, title, description, steps, currentStep, stepCount, tone = 'dark', compactOnMobile = false }: {
  eyebrow: string; title: string; description: string; steps: WizardStep[]; currentStep?: number; stepCount?: number; tone?: 'dark' | 'green'; compactOnMobile?: boolean
}) {
  const count = stepCount || steps.length
  return <section className="min-w-0 space-y-4" data-tone={tone} data-compact={compactOnMobile || undefined}>
    <PageHeader eyebrow={eyebrow} title={title} description={description}>
      {currentStep ? <p role="status" aria-live="polite" className="text-sm font-semibold text-muted-foreground">Step {currentStep} of {count}</p> : null}
    </PageHeader>
    {steps.length ? <details className="min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4 text-card-foreground">
      <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Workflow overview</summary>
      {/* These are explanatory/job stages, not necessarily the numbered wizard
          phases (some callers pass four stages for a three-phase wizard). */}
      <ol className="mt-3 space-y-3">{steps.map((step, index) => <li key={step.label} className="flex min-w-0 gap-3 rounded-[var(--radius-control)] bg-muted/40 p-3"><span className="grid size-8 shrink-0 place-items-center rounded-full bg-success-surface text-sm font-semibold text-success" aria-hidden="true">{index + 1}</span><div className="min-w-0"><p className="break-words text-sm font-semibold">{step.label}</p><p className="mt-1 break-words text-sm leading-5 text-muted-foreground">{step.detail}</p></div></li>)}</ol>
    </details> : null}
  </section>
}

export function SubmissionWizardSurface({ eyebrow, title, description, actions, children }: {
  eyebrow: string; title: string; description?: string; actions?: ReactNode; children: ReactNode
}) {
  return <section className="@container min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-4 text-card-foreground sm:p-6">
    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{eyebrow}</p>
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

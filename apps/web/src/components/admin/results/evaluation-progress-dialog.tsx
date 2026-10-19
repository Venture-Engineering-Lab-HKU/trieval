'use client'

import { Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { SubmissionDetailModal } from '@/components/submissions/submission-detail'

const STEPS = [
  { title: 'Read the material', detail: 'Extract text, pages, and visuals', state: 'done' },
  { title: 'Build shared evidence', detail: 'Give every judge the same source facts', state: 'running' },
  { title: 'Judges score', detail: 'Run each independent evaluation', state: 'waiting' },
  { title: 'Write the report', detail: 'Assemble opinions, actions, and evidence', state: 'waiting' },
] as const

export function EvaluationProgressDialog({ versionLabel, onClose }: { versionLabel: string; onClose: () => void }) {
  return <SubmissionDetailModal title={`Evaluating ${versionLabel}`} onClose={onClose} maxWidthClassName="max-w-[480px]">
    <div className="p-6">
      <h2 className="text-xl font-bold">Evaluating {versionLabel}</h2>
      <p className="mt-1 text-sm font-medium leading-5 text-muted-foreground">Keep this open or run it in the background. The report updates when it&apos;s ready.</p>
      <div className="mt-6 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full w-2/5 animate-pulse rounded-full bg-primary" /></div>
      <p className="mt-2 flex justify-between text-xs font-semibold text-muted-foreground"><span>Evaluation in progress</span><span>Working</span></p>
      <ol className="mt-5 divide-y divide-border">{STEPS.map((step, index) => <li key={step.title} className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto] items-center gap-3 py-3">
        <span className={`grid size-7 place-items-center rounded-full text-xs font-bold ${step.state === 'done' ? 'bg-primary text-primary-foreground' : step.state === 'running' ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground'}`}>{step.state === 'done' ? <Check className="size-3.5" /> : index + 1}</span>
        <span><strong className="block text-xs">{step.title}</strong><span className="mt-0.5 block text-xs font-medium text-muted-foreground">{step.detail}</span></span>
        <span className="text-xs font-bold text-muted-foreground">{step.state === 'done' ? 'Done' : step.state === 'running' ? 'Running' : 'Waiting'}</span>
      </li>)}</ol>
      <footer className="mt-5 flex items-center justify-between border-t border-border pt-4"><span className="text-xs font-semibold text-muted-foreground">This may take a few minutes</span><Button type="button" variant="outline" onClick={onClose}>Run in background</Button></footer>
    </div>
  </SubmissionDetailModal>
}

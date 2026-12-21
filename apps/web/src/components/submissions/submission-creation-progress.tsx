import { Check } from 'lucide-react'

const evaluationSteps = [
  ['Read the material', 'Text, visuals and missing information'],
  ['Build shared evidence', 'Three passes so every judge sees the same facts'],
  ['Judges score', 'The selected judges score every rubric'],
  ['Write the report', 'Opinions, actions and evidence'],
] as const

export function activeStepIndex(currentStep: string | null | undefined, messages: string[]) {
  const signal = [currentStep || '', ...messages].join(' ').toLowerCase()
  if (/report|writ/.test(signal)) return 3
  if (/review|judge|scor/.test(signal)) return 2
  if (/evidence|extract|analy/.test(signal)) return 1
  return 0
}

// Only the tracked job is represented here; a completed/partial first job is not
// evidence that every submission in a batch has finished.
export function SubmissionCreationProgress({ job, events, title = 'submission', workingLabel = 'Running', completeLabel = 'Report ready' }: {
  job: { status: string; current_step?: string | null } | null
  events: Array<{ event_id: string; status: string; message: string }>
  title?: string
  workingLabel?: string
  completeLabel?: string
}) {
  const done = job?.status === 'completed' || job?.status === 'partial'
  const failed = job?.status === 'failed'
  const activeIndex = done ? evaluationSteps.length : activeStepIndex(job?.current_step, events.map(event => event.message))
  const progress = done ? 100 : failed ? Math.max(10, activeIndex * 25) : [10, 35, 70, 90][activeIndex]
  const activeLabel = done ? completeLabel : failed ? 'Evaluation stopped' : evaluationSteps[Math.min(activeIndex, evaluationSteps.length - 1)][0]

  return (
    <section className="min-w-0" aria-busy={!done && !failed}>
      <h2 className="break-words text-[1.75rem] font-black leading-8 tracking-[-0.035em]">
        {done ? completeLabel : failed ? 'Evaluation stopped' : `Evaluating ${title}`}
      </h2>
      <p className="mt-2 max-w-xl text-sm font-semibold leading-5 text-muted-foreground">
        {failed
          ? 'The run needs attention. You can retry it without creating another submission.'
          : done
            ? 'The report is ready on the submission page.'
            : 'You can leave this page. The report keeps building and appears on the submission when it is ready.'}
      </p>

      <div className="mt-6" role={failed ? 'alert' : 'status'} aria-live={failed ? 'assertive' : 'polite'}>
        <div className="h-2 overflow-hidden rounded-full bg-neutral-surface"><span className="block h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${progress}%` }} /></div>
        <div className="mt-2 flex items-center justify-between gap-3 text-xs font-extrabold"><span>{activeLabel}</span><span>{progress}%</span></div>
      </div>

      <ol aria-label="Evaluation events" className="mt-6 divide-y divide-border">
        {evaluationSteps.map(([label, detail], index) => {
          const complete = done || index < activeIndex
          const running = !done && !failed && index === activeIndex
          const error = failed && index === activeIndex
          return (
            <li key={label} className="grid min-w-0 grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 py-3 first:pt-0">
              <span className={complete
                ? 'grid size-7 place-items-center rounded-full bg-primary text-xs font-extrabold text-primary-foreground'
                : running || error
                  ? 'grid size-7 place-items-center rounded-full bg-foreground text-xs font-extrabold text-background'
                  : 'grid size-7 place-items-center rounded-full bg-neutral-surface text-xs font-extrabold text-muted-foreground'}
              >{complete ? <Check className="size-3.5" /> : index + 1}</span>
              <span className="min-w-0"><strong className="block text-sm font-extrabold leading-5">{label}</strong><span className="block break-words text-xs font-semibold leading-4 text-muted-foreground">{detail}</span></span>
              <strong className={error ? 'text-xs text-destructive' : complete ? 'text-xs text-success' : 'text-xs text-muted-foreground'}>{complete ? 'Done' : error ? 'Error' : running ? workingLabel : 'Waiting'}</strong>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

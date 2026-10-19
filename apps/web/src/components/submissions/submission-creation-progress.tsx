import { Check, CheckCircle2 } from 'lucide-react'
import { BranchLoaderIcon } from '@/components/layout/page-loader'

// Only the tracked job is represented here; a completed/partial first job is not
// evidence that every submission in a batch has finished.
export function SubmissionCreationProgress({ job, events, workingLabel = 'Working', completeLabel = 'Report ready' }: {
  job: { status: string; current_step?: string | null } | null
  events: Array<{ event_id: string; status: string; message: string }>
  workingLabel?: string
  completeLabel?: string
}) {
  const done = job?.status === 'completed' || job?.status === 'partial'
  const failed = job?.status === 'failed'
  return (
    <section className="min-w-0 py-8" aria-busy={!done && !failed}>
      <div className="flex flex-col items-center gap-4 text-center">
        {failed ? (
          <span aria-hidden="true" className="grid size-16 place-items-center rounded-full bg-danger-surface text-2xl text-foreground">✕</span>
        ) : done ? (
          <CheckCircle2 className="size-16 text-success" aria-hidden="true" />
        ) : <span className="grid size-20 place-items-center rounded-full border-8 border-muted border-t-primary"><BranchLoaderIcon sizeClassName="size-8" /></span>}
        <div role={failed ? 'alert' : 'status'} aria-live={failed ? 'assertive' : 'polite'}>
          <p className="text-sm font-semibold text-muted-foreground">{failed ? 'Failed' : done ? 'Complete' : 'Running'}</p>
          <p className="mt-2 break-words text-2xl font-bold">
            {done ? completeLabel : failed ? 'Evaluation stopped' : job?.current_step?.replace(/_/g, ' ') || 'Preparing'}
          </p>
        </div>
      </div>
      {events.length ? (
        <ol aria-label="Evaluation events" className="mx-auto mt-10 grid max-w-4xl gap-3 md:grid-cols-3">
          {events.slice(0, 3).map((event, index) => (
            <li key={event.event_id} className="min-w-0 rounded-[var(--radius-control)] border border-border p-4 text-center">
              <span className={`mx-auto grid size-8 place-items-center rounded-full text-xs font-bold ${event.status === 'completed' ? 'bg-primary text-primary-foreground' : event.status === 'failed' ? 'bg-danger-surface text-destructive' : 'bg-foreground text-background'}`}>{event.status === 'completed' ? <Check className="size-4" /> : index + 1}</span>
              <span className="mt-3 block min-w-0 break-words text-sm font-bold leading-5">{event.message}</span>
              <span className={`mt-2 block text-xs font-semibold ${event.status === 'failed' ? 'text-destructive' : event.status === 'completed' ? 'text-success' : 'text-muted-foreground'}`}>
                {event.status === 'completed' ? 'Done' : event.status === 'failed' ? 'Error' : workingLabel}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  )
}

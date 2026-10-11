import { CheckCircle2 } from 'lucide-react'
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
    <section className="min-w-0 space-y-6 py-6" aria-busy={!done && !failed}>
      <div className="flex flex-col items-center gap-4 text-center">
        {failed ? (
          <span aria-hidden="true" className="grid size-16 place-items-center rounded-full bg-danger-surface text-2xl text-foreground">✕</span>
        ) : done ? (
          <CheckCircle2 className="size-16 text-success" aria-hidden="true" />
        ) : <BranchLoaderIcon sizeClassName="size-16" />}
        <div role={failed ? 'alert' : 'status'} aria-live={failed ? 'assertive' : 'polite'}>
          <p className="text-sm font-semibold text-muted-foreground">{failed ? 'Failed' : done ? 'Complete' : 'Running'}</p>
          <p className="mt-2 break-words text-lg font-semibold">
            {done ? completeLabel : failed ? 'Evaluation stopped' : job?.current_step?.replace(/_/g, ' ') || 'Preparing'}
          </p>
        </div>
      </div>
      {events.length ? (
        <ol aria-label="Evaluation events" className="space-y-3">
          {events.map(event => (
            <li key={event.event_id} className="flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-[var(--radius-control)] border border-border p-3">
              <span className="min-w-0 flex-1 break-words text-sm leading-6">{event.message}</span>
              <span className={`text-xs font-semibold ${event.status === 'failed' ? 'text-destructive' : event.status === 'completed' ? 'text-success' : 'text-muted-foreground'}`}>
                {event.status === 'completed' ? 'Done' : event.status === 'failed' ? 'Error' : workingLabel}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  )
}

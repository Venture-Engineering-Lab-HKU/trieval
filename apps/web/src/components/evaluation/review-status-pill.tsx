const STATUS_LABELS: Record<string, string> = {
  uploaded: 'Ready', assigned: 'Assigned', evaluating: 'Evaluating',
  completed: 'Completed', failed: 'Failed', pending: 'Pending',
}

export function ReviewStatusPill({ status }: { status: string }) {
  const tone = status === 'completed' || status === 'assigned' ? 'border-transparent bg-success-surface text-success'
    : status === 'evaluating' || status === 'pending' ? 'border-transparent bg-warning text-warning-foreground'
      : status === 'failed' ? 'border-transparent bg-danger-surface text-foreground' : 'border-border bg-card text-muted-foreground'
  return <span className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${tone}`}>{STATUS_LABELS[status] || status}</span>
}

import type { ReactNode } from 'react'
import { X } from 'lucide-react'
import { statusLabel } from '@/lib/workspace/comparison/read'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'

const STATUS_TONES: Record<string, string> = {
  draft: 'bg-muted text-muted-foreground', running: 'bg-warning text-warning-foreground',
  completed: 'bg-success-surface text-success', failed: 'bg-danger-surface text-foreground',
  uploaded: 'bg-muted text-muted-foreground', assigned: 'bg-muted text-foreground',
  evaluating: 'bg-warning text-warning-foreground', pending: 'bg-muted text-muted-foreground',
  uploading: 'bg-warning text-warning-foreground', success: 'bg-success-surface text-success',
}

// Comparison's queued/assigned tone is deliberately distinct from human assignment management.
export function StatusPill({ status }: { status: string }) {
  return <span className={`inline-flex max-w-full items-center break-words rounded-full border border-transparent px-3 py-1 text-xs font-semibold ${STATUS_TONES[status] || STATUS_TONES.draft}`}>{statusLabel(status)}</span>
}

export function MetricCard({
  label,
  value,
  icon,
}: {
  label: string
  value: string | number
  icon: ReactNode
}) {
  return (
    <div className="rounded-[var(--radius-control)] bg-muted/40 p-4">
      <div className="flex items-center justify-between gap-3 text-muted-foreground">
        <div className="text-xs font-semibold uppercase">{label}</div>
        {icon}
      </div>
      <div className="mt-2 break-words text-2xl font-semibold leading-none">{value}</div>
    </div>
  )
}

export function ChartPanel({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <section className="@container min-w-0 rounded-[var(--radius-panel)] border border-border bg-card p-5">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-sm font-semibold text-muted-foreground">{subtitle}</p>
      <div className="mt-5 min-w-0">{children}</div>
    </section>
  )
}

export function EmptyChart({ label }: { label: string }) {
  return (
    <div className="grid h-[280px] place-items-center rounded-[var(--radius-panel)] bg-muted/40 px-6 text-center text-sm font-semibold text-muted-foreground">
      {label}
    </div>
  )
}

export function ModalShell({
  title,
  subtitle,
  maxWidth = 'max-w-[760px]',
  children,
  onClose,
}: {
  title: string
  subtitle?: string
  maxWidth?: string
  children: ReactNode
  onClose: () => void
}) {
  return (
    <Dialog label={title} onClose={onClose} className={maxWidth}>
      <div className={`relative w-full overflow-hidden rounded-[var(--radius-panel)] bg-card shadow-[rgba(14,15,12,0.28)_0_32px_80px] ${maxWidth}`}>
        <Button variant="outline" size="icon"
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-5 top-5"
        >
          <X className="size-4" />
        </Button>
        <div className="border-b border-border p-7 pr-16">
          <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">Review group</p>
          <h2 className="mt-2 text-2xl font-semibold leading-tight text-foreground">{title}</h2>
          {subtitle ? <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">{subtitle}</p> : null}
        </div>
        <div className="p-7">{children}</div>
      </div>
    </Dialog>
  )
}

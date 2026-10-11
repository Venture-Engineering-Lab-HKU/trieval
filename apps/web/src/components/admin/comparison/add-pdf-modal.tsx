import type { DragEvent, RefObject } from 'react'
import { FileText, ListChecks, UploadCloud, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { SubmissionQueueItem } from '@/lib/workspace/comparison-group-submissions'
import { hasResolvedTeamName } from '@/lib/workspace/comparison/queue'
import { formatPdfSize } from '@/lib/workspace/comparison/read'
import { StatusPill, ModalShell } from './workspace-ui'

export function AddPdfModal({
  queue,
  queueSummary,
  defaultTeamName,
  inputRef,
  uploading,
  onDefaultTeamNameChange,
  onChooseFiles,
  onFiles,
  onDragOver,
  onDrop,
  onQueueItemChange,
  onRemove,
  onClear,
  onSubmit,
  onClose,
}: {
  queue: SubmissionQueueItem[]
  queueSummary: { total: number; readyCount: number; needsTeamCount: number; addedCount: number }
  defaultTeamName: string
  inputRef: RefObject<HTMLInputElement | null>
  uploading: boolean
  onDefaultTeamNameChange: (value: string) => void
  onChooseFiles: () => void
  onFiles: (files: FileList | null) => void
  onDragOver: (event: DragEvent) => void
  onDrop: (event: DragEvent) => void
  onQueueItemChange: (id: string, patch: Partial<SubmissionQueueItem>) => void
  onRemove: (id: string) => void
  onClear: () => void
  onSubmit: () => void
  onClose: () => void
}) {
  return (
    <ModalShell
      title="Add PDFs"
      subtitle="This is a PDF-only intake for the current batch. Confirm names before adding them to the group."
      maxWidth="max-w-[980px]"
      onClose={onClose}
    >
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf,.pdf"
        multiple
        className="hidden"
        onChange={(event) => onFiles(event.target.files)}
      />

      <Button variant="ghost" size="sm"
        type="button"
        onClick={onChooseFiles}
        onDragOver={onDragOver}
        onDrop={onDrop}
        className="inline-block h-auto min-w-0 whitespace-normal flex min-h-[150px] w-full items-center justify-between gap-6 rounded-[var(--radius-panel)] border border-dashed border-border bg-muted/40 p-6 text-left transition hover:border-primary hover:bg-success-surface"
      >
        <div>
          <div className="flex items-center gap-3 text-2xl font-semibold">
            <FileText className="size-7" />
            Choose PDF files
          </div>
          <p className="mt-3 max-w-xl text-sm font-bold leading-6 text-muted-foreground">
            Select one PDF or multiple pitch decks to add to this review group.
          </p>
        </div>
        <div className="grid min-w-0 size-16 shrink-0 place-items-center rounded-full bg-primary text-success">
          <UploadCloud className="size-7" />
        </div>
      </Button>

      <div className="mt-5 grid min-w-0 gap-3 sm:grid-cols-4">
        {[
          ['Queued', queueSummary.total],
          ['Ready', queueSummary.readyCount],
          ['Need names', queueSummary.needsTeamCount],
          ['Added', queueSummary.addedCount],
        ].map(([label, value]) => (
          <div key={label} className="rounded-[var(--radius-control)] bg-muted/40 px-4 py-3">
            <div className="text-xs font-semibold uppercase text-muted-foreground">{label}</div>
            <div className="mt-1 text-2xl font-semibold">{value}</div>
          </div>
        ))}
      </div>

      <div className="mt-5 space-y-2">
        <Label htmlFor="default-submission-name" className="text-sm font-semibold">Default submission name</Label>
        <Input
          id="default-submission-name"
          value={defaultTeamName}
          onChange={(event) => onDefaultTeamNameChange(event.target.value)}
          placeholder="Optional fallback name for PDFs without a clear filename"
          className="h-12 rounded-2xl px-4 font-semibold"
        />
      </div>

      {queue.length > 0 ? (
        <section className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="grid min-w-0 size-10 place-items-center rounded-full bg-success-surface text-success">
                <ListChecks className="size-5" />
              </div>
              <div>
                <h3 className="text-xl font-semibold">Upload queue</h3>
                <p className="text-sm font-semibold text-muted-foreground">Confirm names before adding PDFs.</p>
              </div>
            </div>
            <Button type="button" variant="outline" onClick={onClear} disabled={uploading} className="rounded-full font-semibold">
              Clear queue
            </Button>
          </div>

          <div className="max-h-[380px] space-y-3 overflow-y-auto pr-1">
            {queue.map((item) => (
              <div
                key={item.id}
                className="grid min-w-0 gap-4 rounded-[var(--radius-panel)] border border-border bg-muted/40 p-4 lg:grid-cols-[minmax(0,1fr)_180px_110px]"
              >
                <div className="space-y-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <Badge variant="outline" className="rounded-full px-3 py-1 font-semibold">PDF</Badge>
                    <span className="break-words text-sm font-bold text-muted-foreground">
                      {item.sourceLabel} / {formatPdfSize(item.file)}
                    </span>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-sm font-semibold">Submission name</Label>
                    <Input
                      value={item.teamName}
                      disabled={uploading}
                      className={[
                        'h-12 rounded-2xl px-4 font-semibold',
                        !hasResolvedTeamName(item, defaultTeamName) ? 'border-border bg-danger-surface' : '',
                      ].join(' ')}
                      onChange={(event) =>
                        onQueueItemChange(item.id, {
                          teamName: event.target.value,
                          status: 'pending',
                          error: undefined,
                        })
                      }
                      placeholder="Company or project name"
                    />
                  </div>
                  {item.error ? <p className="text-sm font-bold text-destructive">{item.error}</p> : null}
                </div>

                <div className="rounded-[var(--radius-control)] bg-card p-4">
                  <div className="text-xs font-semibold uppercase text-muted-foreground">Version</div>
                  <div className="mt-2 text-lg font-semibold">Initial pitch</div>
                  <p className="mt-1 text-xs font-semibold leading-5 text-muted-foreground">
                    Review groups use a fixed pitch version.
                  </p>
                </div>

                <div className="flex items-start justify-between gap-3 lg:flex-col lg:items-end">
                  {!hasResolvedTeamName(item, defaultTeamName) ? (
                    <span className="inline-flex items-center rounded-full border border-border bg-danger-surface px-3 py-1 text-xs font-semibold text-destructive">
                      needs name
                    </span>
                  ) : (
                    <StatusPill status={item.status} />
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onRemove(item.id)}
                    disabled={uploading}
                    aria-label={`Remove ${item.sourceLabel}`}
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <div className="mt-7 flex flex-wrap gap-3 border-t border-border pt-5">
        <Button
          type="button"
          onClick={onSubmit}
          disabled={uploading || queue.length === 0 || queueSummary.readyCount === 0}
          className="h-12 px-7 text-base"
        >
          {uploading ? 'Adding PDFs...' : 'Add PDFs to group'}
        </Button>
        <Button type="button" variant="outline" onClick={onClose} className="h-12 px-7 text-base">
          Close
        </Button>
      </div>
    </ModalShell>
  )
}

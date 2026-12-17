import { ArrowUpRight, Download, FileText, X } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import type { DeckRow } from '@/lib/workspace/comparison/contracts'
import { deckEmbedUrl } from '@/lib/workspace/comparison/read'
import { useMaterialUrl } from '@/hooks/use-material-url'
import { MaterialLink } from '@/components/submissions/material-link'

export function PdfPreviewModal({ deck, onClose }: { deck: DeckRow; onClose: () => void }) {
  const fileName = `${deck.team_name || 'pitch-deck'}.pdf`
  // Deck files are private: the preview embeds a signed link, and the open and
  // download buttons sign a fresh one when clicked.
  const previewUrl = deckEmbedUrl(useMaterialUrl(deck.file_url, { refresh: false }))

  return (
    <Dialog label={`PDF preview: ${deck.team_name || 'Pitch'}`} onClose={onClose} size="large">
      <div className="flex min-w-0 flex-col bg-card text-card-foreground">
        <div className="flex flex-col gap-4 border-b border-border px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="size-5 text-muted-foreground" />
              <h2 className="break-words text-lg font-semibold">PDF preview</h2>
            </div>
            <p className="mt-1 break-words text-sm font-semibold text-muted-foreground">
              {deck.team_name}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            {deck.file_url ? (
              <>
                <Button asChild variant="outline">
                  <MaterialLink fileUrl={deck.file_url} target="_blank" rel="noreferrer">
                    <ArrowUpRight className="size-4" />
                    Open
                  </MaterialLink>
                </Button>
                <Button asChild variant="outline">
                  <MaterialLink fileUrl={deck.file_url} downloadName={fileName}>
                    <Download className="size-4" />
                    Download
                  </MaterialLink>
                </Button>
              </>
            ) : null}
            <Button variant="outline" size="icon"
              type="button"
              onClick={onClose}
              aria-label="Close PDF preview"
            >
              <X className="size-5" />
            </Button>
          </div>
        </div>

        {previewUrl ? (
          <div className="min-h-0 flex-1 bg-muted p-4">
            <div className="h-[65dvh] min-h-48 overflow-hidden rounded-[var(--radius-panel)] border border-primary-foreground/10 bg-muted/40">
              <iframe
                title={`${deck.team_name || 'Pitch'} PDF preview`}
                src={previewUrl}
                className="h-full w-full border-0 bg-muted/40"
              />
            </div>
          </div>
        ) : (
          <div className="grid min-w-0 min-h-48 place-items-center p-8 text-center text-sm font-semibold text-muted-foreground">
            No PDF is attached to this submission.
          </div>
        )}
      </div>
    </Dialog>
  )
}

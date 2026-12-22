import { Download, Presentation } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

// A PowerPoint deck cannot be shown inside the page the way a PDF can, so the
// place where the preview would be offers the file itself.
export function PowerPointNotice({ url, fileName, className }: { url: string; fileName?: string; className?: string }) {
  return (
    <div className={cn('grid min-h-[20rem] min-w-0 flex-1 place-items-center bg-muted p-6 sm:p-8', className)}>
      <div className="max-w-md rounded-[var(--radius-panel)] border border-border bg-card p-7 text-center">
        <Presentation aria-hidden="true" className="mx-auto size-8 text-muted-foreground" />
        <h3 className="mt-4 text-lg font-extrabold">PowerPoint deck</h3>
        <p className="mt-2 text-sm font-semibold leading-6 text-muted-foreground">
          A PowerPoint file cannot be shown here. Download it to see the slides. Scoring reads its text, chart numbers and pictures.
        </p>
        <div className="mt-5 flex justify-center">
          <Button asChild><a href={url} download={fileName} target="_blank" rel="noreferrer"><Download className="size-4" />Download deck</a></Button>
        </div>
      </div>
    </div>
  )
}

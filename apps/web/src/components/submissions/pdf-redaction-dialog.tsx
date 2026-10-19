/* eslint-disable @next/next/no-img-element -- Redacted previews are authenticated in-memory images. */
'use client'

import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Check, LoaderCircle, ShieldCheck, X } from 'lucide-react'
import { authFetch } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import { supabase } from '@/lib/supabase'
import {
  countPdfRedactions,
  parsePdfRedactionTerms,
  redactedPdfFileName,
  type PdfRedactionPreview,
  type PdfRedactionSummary,
} from '@/lib/media/pdf-redaction'

type PdfRedactionDialogProps = {
  sourceFile: File
  initialTerms?: string[]
  onApply: (file: File, summary: PdfRedactionSummary) => void
  onClose: () => void
}

export function PdfRedactionDialog({
  sourceFile,
  initialTerms = [],
  onApply,
  onClose,
}: PdfRedactionDialogProps) {
  const [termText, setTermText] = useState(initialTerms.join('\n'))
  const [preview, setPreview] = useState<PdfRedactionPreview | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [reviewed, setReviewed] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const terms = useMemo(() => parsePdfRedactionTerms(termText), [termText])
  const totalRedactions = preview ? countPdfRedactions(preview) : 0
  const canApply = Boolean(preview && preview.unmatchedTerms.length === 0 && reviewed && !preparing)

  useEffect(() => () => {
    for (const page of preview?.pages || []) URL.revokeObjectURL(page.imageUrl)
  }, [preview])

  const preparePreview = async () => {
    setPreparing(true)
    setError(null)
    setPreview(null)
    setReviewed(false)
    const storage = supabase.storage.from('pitch-decks')
    const sourcePath = `customer-submissions/redaction-temp/${crypto.randomUUID()}.pdf`
    let temporaryPaths = [sourcePath]
    const pageUrls: string[] = []
    try {
      const { error: uploadError } = await storage.upload(sourcePath, sourceFile, {
        contentType: 'application/pdf',
        upsert: false,
      })
      if (uploadError) throw new Error('The PDF could not be staged for redaction. Please try again.')

      const response = await authFetch('/api/user/material-redaction', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storage_path: sourcePath, terms }),
      })
      const payload = await response.json().catch(() => ({})) as {
        data?: {
          pdfPath: string
          sha256: string
          pages: Array<{ number: number; path: string; redactions: number }>
          unmatchedTerms: string[]
          counts: PdfRedactionPreview['counts']
          temporaryPaths: string[]
        }
        error?: string
      }
      if (!response.ok || !payload.data) {
        throw new Error(payload.error || 'The redacted preview could not be created.')
      }
      temporaryPaths = [sourcePath, ...payload.data.temporaryPaths]

      const [pdfDownload, ...pageDownloads] = await Promise.all([
        storage.download(payload.data.pdfPath),
        ...payload.data.pages.map((page) => storage.download(page.path)),
      ])
      if (pdfDownload.error || !pdfDownload.data) throw new Error('The protected PDF could not be downloaded for review.')
      const failedPage = pageDownloads.find((download) => download.error || !download.data)
      if (failedPage) throw new Error('One or more redacted preview pages could not be downloaded.')

      const pages = payload.data.pages.map((page, index) => {
        const imageUrl = URL.createObjectURL(pageDownloads[index].data as Blob)
        pageUrls.push(imageUrl)
        return { number: page.number, imageUrl, redactions: page.redactions }
      })
      const protectedFile = new File([pdfDownload.data], redactedPdfFileName(sourceFile.name), {
        type: 'application/pdf',
        lastModified: Date.now(),
      })

      const { error: cleanupError } = await storage.remove(temporaryPaths)
      if (cleanupError) {
        throw new Error('Temporary redaction files could not be deleted, so the protected copy was not released.')
      }
      temporaryPaths = []
      setPreview({
        file: protectedFile,
        sha256: payload.data.sha256,
        pages,
        unmatchedTerms: payload.data.unmatchedTerms,
        counts: payload.data.counts,
      })
    } catch (cause) {
      for (const url of pageUrls) URL.revokeObjectURL(url)
      if (temporaryPaths.length > 0) await storage.remove(temporaryPaths).catch(() => undefined)
      setError(cause instanceof Error ? cause.message : 'The redacted preview could not be created.')
    } finally {
      setPreparing(false)
    }
  }

  const applyPreview = () => {
    if (!preview || !canApply) return
    onApply(preview.file, {
      terms,
      pageCount: preview.pages.length,
      totalRedactions,
      counts: preview.counts,
      sha256: preview.sha256,
    })
  }

  return (
    <Dialog
      label={`Hide information in ${sourceFile.name}`}
      onClose={onClose}
      dismissible={!preparing}
      closeOnBackdrop
      size="large"
      className="flex h-[min(54rem,calc(100dvh-2rem))] flex-col overflow-hidden"
    >
      <header className="flex min-w-0 items-start justify-between gap-4 border-b border-border p-4 sm:p-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-success" aria-hidden="true" />
            <h2 className="break-words text-lg font-extrabold text-foreground">Hide information before upload</h2>
          </div>
          <p className="mt-1 break-words text-sm font-semibold text-muted-foreground">{sourceFile.name}</p>
        </div>
        <Button type="button" variant="ghost" size="icon" onClick={onClose} disabled={preparing} aria-label="Close information-hiding preview">
          <X className="size-4" aria-hidden="true" />
        </Button>
      </header>

      <div className="border-b border-border bg-success-surface/50 px-4 py-3 sm:px-5">
        <p className="text-sm font-semibold leading-5 text-foreground">
          Type the exact names or phrases the AI must not see. Email addresses, phone numbers and web links are also detected automatically.
        </p>
        <p className="mt-1 text-xs font-semibold leading-5 text-muted-foreground">
          A document processor finds matching text and creates a new flattened PDF. Temporary processing files are deleted; only the protected copy is added to the submission or sent to the evaluation model.
        </p>
      </div>

      <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)]">
        <div className="grid gap-3 border-b border-border bg-card p-4 sm:p-5">
          <label htmlFor="pdf-redaction-terms" className="text-sm font-extrabold text-foreground">
            Information to hide <span className="font-semibold text-muted-foreground">(one exact phrase per line)</span>
          </label>
          <Textarea
            id="pdf-redaction-terms"
            value={termText}
            onChange={(event) => {
              setTermText(event.target.value)
              setPreview(null)
              setReviewed(false)
              setError(null)
            }}
            rows={3}
            maxLength={10_000}
            placeholder={'Company name\nFounder name\nConfidential customer'}
            disabled={preparing}
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold text-muted-foreground">
              {terms.length} custom {terms.length === 1 ? 'phrase' : 'phrases'} · every page is checked
            </p>
            <Button type="button" onClick={() => void preparePreview()} disabled={preparing}>
              {preparing ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="size-4" aria-hidden="true" />}
              {preparing ? 'Finding and hiding information…' : preview ? 'Prepare again' : 'Prepare redacted preview'}
            </Button>
          </div>
        </div>

        <div className="min-h-0 overflow-y-auto bg-muted/40 p-4 sm:p-5">
          {preparing ? (
            <div className="grid min-h-64 place-items-center text-center">
              <div>
                <LoaderCircle className="mx-auto size-6 animate-spin text-muted-foreground" aria-hidden="true" />
                <p className="mt-3 text-sm font-semibold text-foreground">Checking every page and creating the protected PDF…</p>
                <p className="mt-1 text-xs font-semibold text-muted-foreground">Scanned or image-heavy decks can take a few minutes.</p>
              </div>
            </div>
          ) : error ? (
            <div className="mx-auto flex max-w-xl gap-3 rounded-[var(--radius-control)] border border-destructive/30 bg-danger-surface p-4 text-sm font-semibold text-destructive" role="alert">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>{error}</p>
            </div>
          ) : preview ? (
            <div className="mx-auto grid max-w-5xl gap-5">
              <div className="rounded-[var(--radius-control)] border border-border bg-card p-4">
                <p className="text-sm font-extrabold text-foreground">
                  {preview.pages.length} {preview.pages.length === 1 ? 'page' : 'pages'} checked · {totalRedactions} {totalRedactions === 1 ? 'match' : 'matches'} hidden
                </p>
                <p className="mt-1 text-xs font-semibold text-muted-foreground">
                  Custom phrases: {preview.counts.terms} · emails: {preview.counts.emails} · phones: {preview.counts.phones} · links: {preview.counts.links}
                </p>
              </div>

              {preview.unmatchedTerms.length > 0 ? (
                <div className="flex gap-3 rounded-[var(--radius-control)] border border-destructive/30 bg-danger-surface p-4 text-sm font-semibold text-destructive" role="alert">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <div>
                    <p>These phrases were not found, so this copy cannot be used yet:</p>
                    <p className="mt-1 break-words">{preview.unmatchedTerms.join(', ')}</p>
                    <p className="mt-1 text-xs">Check the spelling, change the phrase, and prepare the preview again.</p>
                  </div>
                </div>
              ) : null}

              {preview.pages.map((page) => (
                <section key={page.number} className="overflow-hidden rounded-[var(--radius-panel)] border border-border bg-card shadow-sm">
                  <header className="flex items-center justify-between gap-3 border-b border-border px-3 py-2">
                    <h3 className="text-sm font-extrabold text-foreground">Page {page.number}</h3>
                    <span className="text-xs font-semibold text-muted-foreground">
                      {page.redactions} {page.redactions === 1 ? 'item' : 'items'} hidden
                    </span>
                  </header>
                  <div className="overflow-auto bg-neutral-surface p-3 sm:p-4">
                    <img
                      src={page.imageUrl}
                      alt={`Redacted page ${page.number}; ${page.redactions} items hidden`}
                      className="mx-auto block h-auto max-w-full bg-white shadow-sm"
                    />
                  </div>
                </section>
              ))}
            </div>
          ) : (
            <div className="grid min-h-48 place-items-center text-center">
              <p className="max-w-xl text-sm font-semibold leading-6 text-muted-foreground">
                Prepare a preview, then scroll through every page. The protected copy cannot be used until every requested phrase is found and you confirm the pages.
              </p>
            </div>
          )}
        </div>
      </div>

      <footer className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-t border-border bg-card p-4 sm:px-5">
        <label className="flex min-w-0 items-start gap-2 text-sm font-semibold text-foreground">
          <span className="relative mt-0.5 grid size-5 shrink-0 place-items-center rounded border border-border bg-card">
            <input
              type="checkbox"
              className="absolute inset-0 cursor-pointer opacity-0"
              checked={reviewed}
              disabled={!preview || preview.unmatchedTerms.length > 0 || preparing}
              onChange={(event) => setReviewed(event.target.checked)}
            />
            {reviewed ? <Check className="size-3.5" aria-hidden="true" /> : null}
          </span>
          <span>I checked every preview page and the requested information is hidden.</span>
        </label>
        <div className="flex shrink-0 gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={preparing}>Cancel</Button>
          <Button type="button" onClick={applyPreview} disabled={!canApply}>
            <ShieldCheck className="size-4" aria-hidden="true" />
            Use protected PDF
          </Button>
        </div>
      </footer>
    </Dialog>
  )
}

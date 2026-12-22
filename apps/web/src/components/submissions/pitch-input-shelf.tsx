'use client'

import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { toast } from 'sonner'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { Dialog } from '@/components/ui/dialog'
import { Cloud, Eye, FileText, Film, Image as ImageIcon, Link2, Presentation, ShieldCheck, Upload, UploadCloud, X } from 'lucide-react'
import { authFetch } from '@/lib/api-client'
import { isGoogleDriveLink, parseGoogleDriveFolderId } from '@/lib/google-drive'
import { cn } from '@/lib/utils'
import { sanitizeTeamName } from '@/lib/workspace/comparison-group-submissions'
import { SUBMISSION_UPLOAD_ACCEPT, isPresentationFile, isPptxUrl, resolveFileContentType, uploadRefusal } from '@/lib/workspace/materials'
import { GoogleDriveBrowser, type DriveBrowserFile } from '@/components/submissions/google-drive-browser'
import { PdfRedactionDialog } from '@/components/submissions/pdf-redaction-dialog'
import {
  MAX_REDACTED_PDF_BYTES,
  type PdfRedactionSummary,
} from '@/lib/media/pdf-redaction'

// ─── Types ────────────────────────────────────────────────────────────────────

export type ShelfItem =
  | {
      kind: 'pdf-file'
      id: string
      file: File
      sourceFile?: File
      redaction?: PdfRedactionSummary
    }
  | { kind: 'image-file'; id: string; file: File }
  // A PowerPoint deck (.pptx or .ppt): uploaded as it is, then converted to PDF on the site.
  | { kind: 'pptx-file'; id: string; file: File }
  | { kind: 'video-file'; id: string; file: File; audioBlob: Blob | null }
  | { kind: 'url'; id: string; url: string; provider: 'youtube' | 'loom' | 'direct'; resolvedTitle?: string }
  | {
      kind: 'drive'
      id: string
      url: string
      status: 'importing' | 'ready' | 'error'
      name?: string
      fileUrl?: string
      contentType?: 'pdf' | 'image'
      sizeBytes?: number
      error?: string
    }
  | { kind: 'example'; id: string; name: string; fileUrl: string; contentType: 'pdf' | 'image' | 'video' }

type ExtractionState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'importing' }
  | { phase: 'extracting'; progress: number }
  | { phase: 'done'; sizeKb: number }
  | { phase: 'error' }

type PitchInputShelfProps = {
  items: ShelfItem[]
  onChange: (items: ShelfItem[]) => void
  onExtractingChange?: (extracting: boolean) => void
  enableGoogleDrive?: boolean
  /** `open` is New submission's one-page layout: a large drop area, then one row per deck. */
  layout?: 'tabs' | 'open'
  /** Startup names typed over the file names, by item id (open layout). */
  names?: Record<string, string>
  onNameChange?: (id: string, name: string) => void
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function uid(): string {
  return Math.random().toString(36).slice(2)
}

async function fetchOEmbedTitle(url: string, provider: 'youtube' | 'loom'): Promise<string | null> {
  try {
    const endpoint = provider === 'youtube'
      ? `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`
      : `https://www.loom.com/v1/oembed?url=${encodeURIComponent(url)}`
    const res = await fetch(endpoint)
    if (!res.ok) return null
    const data = await res.json()
    return typeof data.title === 'string' && data.title ? data.title : null
  } catch {
    return null
  }
}

// Hiding information rewrites the PDF in the browser, which has its own size ceiling.
function canRedact(item: ShelfItem) {
  return item.kind === 'pdf-file' && (item.sourceFile || item.file).size <= MAX_REDACTED_PDF_BYTES
}

export function getShelfItemName(item: ShelfItem): string {
  if (item.kind === 'pdf-file') {
    return sanitizeTeamName((item.sourceFile || item.file).name)
  }
  if (item.kind === 'image-file' || item.kind === 'pptx-file' || item.kind === 'video-file') {
    return sanitizeTeamName(item.file.name)
  }
  if (item.kind === 'drive') {
    return sanitizeTeamName(item.name || 'Google Drive file')
  }
  if (item.kind === 'example') {
    return item.name
  }
  // url kind
  if (item.resolvedTitle) return item.resolvedTitle
  try {
    const u = new URL(item.url)
    if (item.provider === 'youtube' || item.provider === 'loom') {
      const providerLabel = item.provider === 'youtube' ? 'YouTube' : 'Loom'
      const videoId = u.searchParams.get('v') || u.pathname.split('/').filter(Boolean).pop() || ''
      return videoId ? `${providerLabel} · ${videoId.slice(0, 11)}` : providerLabel
    }
    const pathSegments = u.pathname.split('/').filter(Boolean)
    const last = pathSegments[pathSegments.length - 1]
    if (last) return sanitizeTeamName(last) || u.hostname.replace('www.', '')
    return u.hostname.replace('www.', '')
  } catch {
    return 'Video submission'
  }
}

function detectProvider(url: string): 'youtube' | 'loom' | 'google-drive' | 'direct' {
  if (isGoogleDriveLink(url)) return 'google-drive'
  try {
    const host = new URL(url).hostname.toLowerCase()
    if (host.includes('youtube.com') || host === 'youtu.be') return 'youtube'
    if (host.includes('loom.com')) return 'loom'
  } catch { /* ignore */ }
  return 'direct'
}

// ─── Example data ─────────────────────────────────────────────────────────────

const EXAMPLE_ITEMS = [
  {
    key: 'ex-pitch-1',
    name: 'Example pitch deck',
    description: 'A sample pitch deck to get started quickly',
    fileUrl: '/examples/example-pitch-1.pdf',
    contentType: 'pdf' as const,
  },
  {
    key: 'ex-abraham-grace',
    name: 'Abraham Grace Agency',
    description: 'Agency pitch deck example',
    fileUrl: '/examples/abraham-grace-agency.pdf',
    contentType: 'pdf' as const,
  },
  {
    key: 'ex-blossomtech',
    name: 'BlossomTech',
    description: 'Tech startup pitch deck example',
    fileUrl: '/examples/blossomtech.pdf',
    contentType: 'pdf' as const,
  },
]

// ─── Shelf item card ──────────────────────────────────────────────────────────

function ShelfItemCard({
  item,
  extraction,
  onRemove,
  onPreview,
  onRedact,
  name,
  onNameChange,
}: {
  item: ShelfItem
  extraction?: ExtractionState
  onRemove: () => void
  /** Left out for a file the browser cannot show, such as a PowerPoint deck. */
  onPreview?: () => void
  onRedact?: () => void
  /** When given, the row shows an editable startup name instead of the type badge. */
  name?: string
  onNameChange?: (name: string) => void
}) {
  const isExtracting =
    extraction && (
      extraction.phase === 'loading' ||
      extraction.phase === 'importing' ||
      extraction.phase === 'extracting'
    )

  let icon: React.ReactNode
  let label: string
  let sub: string
  let badgeLabel: string
  let badgeClass: string
  const isProtectedPdf = item.kind === 'pdf-file' && Boolean(item.redaction)
  const redactionCount = item.kind === 'pdf-file' ? item.redaction?.totalRedactions || 0 : 0

  if (item.kind === 'pdf-file') {
    icon = <FileText className="size-4 text-success" />
    label = (item.sourceFile || item.file).name
    sub = isProtectedPdf
      ? `${(item.file.size / 1024 / 1024).toFixed(1)} MB protected upload copy`
      : `${(item.file.size / 1024 / 1024).toFixed(1)} MB`
    badgeLabel = isProtectedPdf ? 'Protected PDF' : 'PDF'
    badgeClass = isProtectedPdf
      ? 'bg-success text-primary-foreground'
      : 'bg-success-surface text-success'
  } else if (item.kind === 'pptx-file') {
    icon = <Presentation className="size-4 text-success" />
    label = item.file.name
    sub = `${(item.file.size / 1024 / 1024).toFixed(1)} MB · converted to PDF when you score`
    badgeLabel = 'PowerPoint'
    badgeClass = 'bg-success-surface text-success'
  } else if (item.kind === 'image-file') {
    icon = <ImageIcon className="size-4 text-success" />
    label = item.file.name
    sub = `${(item.file.size / 1024 / 1024).toFixed(1)} MB`
    badgeLabel = 'Image'
    badgeClass = 'bg-success-surface text-success'
  } else if (item.kind === 'video-file') {
    icon = <Film className="size-4 text-success" />
    label = item.file.name
    sub = `${(item.file.size / 1024 / 1024).toFixed(1)} MB`
    badgeLabel = 'Video'
    badgeClass = 'bg-success-surface text-success'
  } else if (item.kind === 'drive') {
    icon = <Cloud className="size-4 text-primary" />
    label = item.name || 'Google Drive file'
    sub = item.status === 'importing'
      ? 'Checking access and importing the file…'
      : item.status === 'error'
        ? item.error || 'Could not import this Drive file.'
        : `${item.contentType === 'image' ? 'Image' : isPptxUrl(item.fileUrl) ? 'PowerPoint' : 'PDF'} · ${((item.sizeBytes || 0) / 1024 / 1024).toFixed(1)} MB · Ready`
    badgeLabel = item.status === 'error' ? 'Drive error' : 'Google Drive'
    badgeClass = item.status === 'error'
      ? 'bg-danger-surface text-destructive'
      : 'bg-secondary text-secondary-foreground'
  } else if (item.kind === 'url') {
    icon = <Link2 className="size-4 text-success" />
    if (item.resolvedTitle) {
      label = item.resolvedTitle
    } else {
      try {
        const u = new URL(item.url)
        label = u.hostname.replace('www.', '') + (u.pathname.length > 1 ? '…' : '')
      } catch {
        label = item.url
      }
    }
    sub = item.url
    if (item.provider === 'youtube') {
      badgeLabel = 'YouTube'
      badgeClass = 'bg-danger-surface text-destructive'
    } else if (item.provider === 'loom') {
      badgeLabel = 'Loom'
      badgeClass = 'bg-neutral-surface text-subtle-foreground'
    } else {
      badgeLabel = 'Link'
      badgeClass = 'bg-success-surface text-success'
    }
  } else {
    icon =
      item.contentType === 'pdf' ? (
        <FileText className="size-4 text-success" />
      ) : item.contentType === 'image' ? (
        <ImageIcon className="size-4 text-success" />
      ) : (
        <Film className="size-4 text-success" />
      )
    label = item.name
    sub = onNameChange ? 'Example deck' : item.fileUrl
    badgeLabel = item.contentType === 'image' ? 'Image example' : 'Example'
    badgeClass = 'bg-warning/20 text-warning-foreground'
  }

  return (
    <div
      className={cn('flex min-w-0 flex-wrap items-center gap-3 border-b border-border last:border-b-0', onNameChange ? 'py-4' : 'py-3')}
    >
      <div className="grid size-[2.875rem] shrink-0 place-items-center rounded-[var(--radius-control)] bg-neutral-surface text-subtle-foreground">
        {icon}
      </div>

      <div className={cn('min-w-0', onNameChange ? 'flex-[1.2_1_11rem]' : 'flex-1')}>
        <p className="break-words text-sm font-semibold text-foreground">{label}</p>
        <p className="break-words text-xs font-semibold text-muted-foreground">{sub}</p>

        {item.kind !== 'drive' && extraction?.phase === 'loading' && (
          <p className="mt-0.5 text-xs font-semibold text-muted-foreground">Loading ffmpeg…</p>
        )}
        {item.kind !== 'drive' && extraction?.phase === 'extracting' && (
          <div className="mt-1.5">
            <span className="text-xs font-semibold text-muted-foreground">
              Extracting audio… {extraction.progress}%
            </span>
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${extraction.progress}%` }}
              />
            </div>
          </div>
        )}
        {item.kind !== 'drive' && extraction?.phase === 'done' && (
          <p className="mt-0.5 text-xs font-semibold text-success">
            Audio ready · {extraction.sizeKb} KB
          </p>
        )}
        {item.kind !== 'drive' && extraction?.phase === 'error' && (
          <p className="mt-0.5 text-xs font-semibold text-destructive">
            Audio extraction failed — visual-only
          </p>
        )}
        {isProtectedPdf ? (
          <p className="mt-0.5 text-xs font-semibold text-success">
            {redactionCount} {redactionCount === 1 ? 'item' : 'items'} hidden automatically before upload
          </p>
        ) : null}
      </div>

      {item.kind === 'pdf-file' && onRedact ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRedact}
          className="max-w-full whitespace-normal"
        >
          <ShieldCheck className="size-3.5" aria-hidden="true" />
          {item.kind === 'pdf-file' && item.redaction ? 'Edit hidden information' : 'Hide information'}
        </Button>
      ) : null}

      {onNameChange ? (
        <label className="grid min-w-0 flex-[1_1_12.5rem] gap-1.5">
          <span className="text-xs font-bold text-muted-foreground">Startup name</span>
          <Input value={name ?? ''} onChange={(event) => onNameChange(event.target.value)} className="h-11 font-semibold" />
        </label>
      ) : (
        <span className={cn('hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold sm:inline-flex', badgeClass)}>
          {badgeLabel}
        </span>
      )}

      {onPreview ? (
        <Button variant="ghost"
          type="button"
          onClick={onPreview}
          size="icon"
          className="shrink-0 text-muted-foreground"
          aria-label={`Preview ${label}`}
        >
          <Eye className="size-4" />
        </Button>
      ) : null}
      <Button variant="ghost"
        type="button"
        onClick={onRemove}
        disabled={!!isExtracting}
        size="icon"
        className="shrink-0"
        aria-label={`Remove ${label}`}
      >
        <X className="size-3.5" />
      </Button>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export function PitchInputShelf({
  items,
  onChange,
  onExtractingChange,
  enableGoogleDrive = false,
  layout = 'tabs',
  names,
  onNameChange,
}: PitchInputShelfProps) {
  const [openSource, setOpenSource] = useState<'none' | 'link' | 'example'>('none')
  const [activeTab, setActiveTab] = useState<'upload' | 'links' | 'example'>('upload')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewName, setPreviewName] = useState<string>('')
  const [previewExampleFileUrl, setPreviewExampleFileUrl] = useState<string | null>(null)
  const [urlInput, setUrlInput] = useState('')
  const [driveBrowserUrl, setDriveBrowserUrl] = useState<string | null>(null)
  const [redactionItemId, setRedactionItemId] = useState<string | null>(null)
  const [extractionStates, setExtractionStates] = useState<Record<string, ExtractionState>>({})
  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewObjectUrlRef = useRef<string | null>(null)

  // Stable refs for async extraction callbacks
  const itemsRef = useRef<ShelfItem[]>(items)
  useEffect(() => { itemsRef.current = items }, [items])
  const onChangeRef = useRef(onChange)
  useEffect(() => { onChangeRef.current = onChange }, [onChange])
  const onExtractingChangeRef = useRef(onExtractingChange)
  useEffect(() => { onExtractingChangeRef.current = onExtractingChange }, [onExtractingChange])

  const providerBadge = (() => {
    if (!urlInput.trim()) return null
    const p = detectProvider(urlInput.trim())
    if (p === 'youtube') return { label: 'YouTube', className: 'bg-danger-surface text-destructive' }
    if (p === 'loom') return { label: 'Loom', className: 'bg-neutral-surface text-subtle-foreground' }
    if (enableGoogleDrive && p === 'google-drive') {
      return { label: 'Google Drive', className: 'bg-secondary text-secondary-foreground' }
    }
    if (urlInput.trim().startsWith('http'))
      return { label: 'Direct URL', className: 'bg-success-surface text-success' }
    return null
  })()

  const setExtractionAndNotify = (id: string, state: ExtractionState) => {
    setExtractionStates((prev) => {
      const next = { ...prev, [id]: state }
      const anyExtracting = Object.values(next).some(
        (s) => s.phase === 'loading' || s.phase === 'importing' || s.phase === 'extracting'
      )
      onExtractingChangeRef.current?.(anyExtracting)
      return next
    })
  }

  const removeItem = (id: string) => {
    onChange(items.filter((i) => i.id !== id))
    setExtractionStates((prev) => {
      const next = { ...prev }
      delete next[id]
      const anyExtracting = Object.values(next).some(
        (s) => s.phase === 'loading' || s.phase === 'importing' || s.phase === 'extracting'
      )
      onExtractingChangeRef.current?.(anyExtracting)
      return next
    })
  }

  const extractAudio = async (id: string, file: File) => {
    setExtractionAndNotify(id, { phase: 'loading' })
    try {
      const { extractAudioFromVideo } = await import('@/lib/media/audio-extractor')
      const blob = await extractAudioFromVideo(file, {
        onProgress: ({ phase, ratio }: { phase: string; ratio: number }) => {
          if (phase === 'loading') setExtractionAndNotify(id, { phase: 'loading' })
          else if (phase === 'extracting')
            setExtractionAndNotify(id, { phase: 'extracting', progress: Math.round(ratio * 100) })
        },
      })
      setExtractionAndNotify(id, { phase: 'done', sizeKb: Math.round(blob.size / 1024) })
      onChangeRef.current(
        itemsRef.current.map((item) =>
          item.id === id && item.kind === 'video-file' ? { ...item, audioBlob: blob } : item
        )
      )
    } catch {
      setExtractionAndNotify(id, { phase: 'error' })
    }
  }

  const handleFiles = (fileList: FileList | File[]) => {
    const fileArray = Array.from(fileList)
    const newItems: ShelfItem[] = []
    const videoQueue: Array<{ id: string; file: File }> = []

    for (const file of fileArray) {
      const id = uid()
      // A file that cannot be used is never dropped silently: say why.
      const refusal = uploadRefusal(file)
      if (refusal) {
        toast.error(refusal)
        continue
      }
      const contentType = resolveFileContentType(file)
      if (isPresentationFile(file)) {
        newItems.push({ kind: 'pptx-file', id, file })
      } else if (contentType === 'pdf') {
        newItems.push({ kind: 'pdf-file', id, file, sourceFile: file })
      } else if (contentType === 'image') {
        newItems.push({ kind: 'image-file', id, file })
      } else if (contentType === 'video') {
        newItems.push({ kind: 'video-file', id, file, audioBlob: null })
        videoQueue.push({ id, file })
      }
    }

    if (newItems.length > 0) {
      onChange([...items, ...newItems])
      for (const { id, file } of videoQueue) extractAudio(id, file)
    }
  }

  const importDriveItem = async (id: string, url: string) => {
    setExtractionAndNotify(id, { phase: 'importing' })

    try {
      const response = await authFetch('/api/user/drive-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url }),
      })
      const payload = await response.json().catch(() => ({})) as {
        error?: string
        file_url?: string
        name?: string
        content_type?: 'pdf' | 'image'
        size_bytes?: number
      }

      if (
        !response.ok ||
        !payload.file_url ||
        !payload.name ||
        (payload.content_type !== 'pdf' && payload.content_type !== 'image')
      ) {
        throw new Error(payload.error || 'Could not import this Google Drive file.')
      }

      const nextItems = itemsRef.current.map((item): ShelfItem =>
        item.id === id && item.kind === 'drive'
          ? {
              ...item,
              status: 'ready',
              name: payload.name,
              fileUrl: payload.file_url,
              contentType: payload.content_type,
              sizeBytes: payload.size_bytes || 0,
              error: undefined,
            }
          : item
      )
      itemsRef.current = nextItems
      onChangeRef.current(nextItems)
      setExtractionAndNotify(id, { phase: 'idle' })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not import this Google Drive file.'
      const nextItems = itemsRef.current.map((item): ShelfItem =>
        item.id === id && item.kind === 'drive'
          ? { ...item, status: 'error', error: message }
          : item
      )
      itemsRef.current = nextItems
      onChangeRef.current(nextItems)
      setExtractionAndNotify(id, { phase: 'error' })
    }
  }

  const handleAddUrl = () => {
    const url = urlInput.trim()
    if (!url) return
    try { new URL(url) } catch { return }
    const id = uid()
    const provider = detectProvider(url)

    if (enableGoogleDrive && provider === 'google-drive') {
      if (parseGoogleDriveFolderId(url)) {
        setUrlInput('')
        setDriveBrowserUrl(url)
        return
      }
      const nextItems: ShelfItem[] = [...items, { kind: 'drive', id, url, status: 'importing' }]
      itemsRef.current = nextItems
      onChange(nextItems)
      setUrlInput('')
      void importDriveItem(id, url)
      return
    }

    const videoProvider = provider === 'google-drive' ? 'direct' : provider
    onChange([...items, { kind: 'url', id, url, provider: videoProvider }])
    setUrlInput('')
    if (videoProvider === 'youtube' || videoProvider === 'loom') {
      fetchOEmbedTitle(url, videoProvider).then((resolvedTitle) => {
        if (resolvedTitle) {
          onChangeRef.current(
            itemsRef.current.map((i) =>
              i.id === id && i.kind === 'url' ? { ...i, resolvedTitle } : i
            )
          )
        }
      })
    }
  }

  const handleDriveBrowserConfirm = (files: DriveBrowserFile[]) => {
    const existingUrls = new Set(
      itemsRef.current.flatMap((item) => item.kind === 'drive' ? [item.url] : [])
    )
    const additions: ShelfItem[] = files
      .filter((file) => !existingUrls.has(file.url))
      .map((file) => ({
        kind: 'drive' as const,
        id: uid(),
        url: file.url,
        status: 'importing' as const,
        name: file.name,
        sizeBytes: file.size_bytes,
      }))

    setDriveBrowserUrl(null)
    if (additions.length === 0) return

    const nextItems = [...itemsRef.current, ...additions]
    itemsRef.current = nextItems
    onChangeRef.current(nextItems)

    // Keep bulk imports bounded so a large folder does not flood the server or browser.
    let cursor = 0
    const runWorker = async () => {
      while (cursor < additions.length) {
        const item = additions[cursor++]
        if (item.kind === 'drive') await importDriveItem(item.id, item.url)
      }
    }
    void Promise.all(Array.from({ length: Math.min(3, additions.length) }, runWorker))
  }

  const handleAddExample = (example: (typeof EXAMPLE_ITEMS)[0]) => {
    if (items.some((i) => i.kind === 'example' && i.fileUrl === example.fileUrl)) return
    const id = uid()
    onChange([
      ...items,
      { kind: 'example', id, name: example.name, fileUrl: example.fileUrl, contentType: example.contentType },
    ])
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    if (e.dataTransfer.files.length > 0) handleFiles(e.dataTransfer.files)
  }

  const closePreview = () => {
    setPreviewUrl(null)
    setPreviewExampleFileUrl(null)
    if (previewObjectUrlRef.current) {
      URL.revokeObjectURL(previewObjectUrlRef.current)
      previewObjectUrlRef.current = null
    }
  }

  const previewShelfItem = (item: ShelfItem) => {
    if (previewObjectUrlRef.current) URL.revokeObjectURL(previewObjectUrlRef.current)
    previewObjectUrlRef.current = null
    setPreviewExampleFileUrl(null)
    let url = ''
    // The browser cannot show a PowerPoint file, so it has no preview.
    if (item.kind === 'pptx-file') return
    if (item.kind === 'pdf-file' || item.kind === 'image-file' || item.kind === 'video-file') {
      url = URL.createObjectURL(item.file)
      previewObjectUrlRef.current = url
    } else if (item.kind === 'drive') {
      url = item.fileUrl || item.url
    } else if (item.kind === 'example') {
      url = item.fileUrl
      setPreviewExampleFileUrl(item.fileUrl)
    } else {
      url = item.url
    }
    setPreviewName(getShelfItemName(item))
    setPreviewUrl(url)
  }

  const redactionItem = redactionItemId
    ? items.find((item): item is Extract<ShelfItem, { kind: 'pdf-file' }> => (
        item.id === redactionItemId && item.kind === 'pdf-file'
      )) || null
    : null

  const applyPdfRedactions = (file: File, redaction: PdfRedactionSummary) => {
    if (!redactionItem) return
    const sourceFile = redactionItem.sourceFile || redactionItem.file
    const nextItems = itemsRef.current.map((item): ShelfItem => (
      item.id === redactionItem.id && item.kind === 'pdf-file'
        ? { ...item, file, sourceFile, redaction }
        : item
    ))
    itemsRef.current = nextItems
    onChangeRef.current(nextItems)
    setRedactionItemId(null)
  }

  const fileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept={SUBMISSION_UPLOAD_ACCEPT}
      multiple
      className="hidden"
      onChange={(e) => {
        if (e.target.files?.length) {
          handleFiles(e.target.files)
          e.target.value = ''
        }
      }}
    />
  )
  const linkForm = (
            <div className="grid gap-3 rounded-[1.125rem] border border-border bg-muted/30 p-4">
              <Field label={enableGoogleDrive ? 'Google Drive or video URL' : 'Video URL'}>
                {(control) => <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Input {...control} type="url" value={urlInput}
                    onChange={(e) => setUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') { e.preventDefault(); handleAddUrl() }
                    }}
                    placeholder={enableGoogleDrive ? 'Google Drive, YouTube, Loom, or direct video URL' : 'YouTube, Loom, or direct video URL'}
                    className="min-w-0 flex-1" />
                  {providerBadge ? <span className={cn('max-w-full break-words rounded-full px-2.5 py-1 text-xs font-semibold', providerBadge.className)}>{providerBadge.label}</span> : null}
                  <Button type="button" onClick={handleAddUrl} disabled={!urlInput.trim()}>Add link</Button>
                </div>}
              </Field>
              {enableGoogleDrive ? (
                <p className="px-1 text-xs font-semibold leading-5 text-muted-foreground">
                  Paste a file or folder link. Browse folders and select any mix of folders and PDFs. Drive content must use “Anyone with the link” access.
                </p>
              ) : null}
            </div>
  )
  const exampleList = (
            <div className="divide-y divide-border">
              {EXAMPLE_ITEMS.map((example) => {
                const isAdded = items.some(
                  (i) => i.kind === 'example' && i.fileUrl === example.fileUrl
                )
                return (
                  <div
                    key={example.key}
                    className={cn(
                      'flex min-w-0 flex-wrap items-center gap-3 px-1 py-3',
                      isAdded
                        ? 'text-primary-foreground'
                        : 'text-foreground'
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-foreground">
                        {example.name}
                      </p>
                      <p className="text-xs font-semibold text-muted-foreground">
                        {example.description}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button variant="outline"
                        type="button"
                        onClick={() => { setPreviewName(example.name); setPreviewExampleFileUrl(example.fileUrl); setPreviewUrl(example.fileUrl) }}
                        className={cn(
                          'size-11 shrink-0 rounded-[var(--radius-control)]',
                          isAdded
                            ? 'text-success hover:bg-success/10'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        )}
                        aria-label={`Preview ${example.name}`}
                      >
                        <Eye className="size-4" />
                      </Button>
                      <Button variant="outline"
                        type="button"
                        onClick={() => handleAddExample(example)}
                        disabled={isAdded}
                        className={cn(
                          'min-h-11 max-w-full whitespace-normal break-words px-3 py-2 text-sm font-semibold',
                          isAdded
                            ? 'cursor-default border-transparent bg-secondary text-foreground disabled:opacity-100'
                            : 'bg-success-surface text-success hover:bg-primary'
                        )}
                      >
                        {isAdded ? 'Added' : 'Add'}
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
  )
  const dialogs = (
    <>
      {driveBrowserUrl ? (
        <GoogleDriveBrowser
          initialUrl={driveBrowserUrl}
          onClose={() => setDriveBrowserUrl(null)}
          onConfirm={handleDriveBrowserConfirm}
        />
      ) : null}

      {redactionItem ? (
        <PdfRedactionDialog
          sourceFile={redactionItem.sourceFile || redactionItem.file}
          initialTerms={redactionItem.redaction?.terms}
          onApply={applyPdfRedactions}
          onClose={() => setRedactionItemId(null)}
        />
      ) : null}

      {/* Preview modality, Escape and focus restoration share the dialog owner. */}
      {previewUrl && (
        <Dialog label={`Preview ${previewName}`} onClose={closePreview} closeOnBackdrop size="large"
          className="flex h-[min(46rem,calc(100dvh-2rem))] flex-col overflow-hidden">
          <header className="flex min-w-0 items-center justify-between gap-3 border-b border-border p-4">
            <h2 className="min-w-0 break-words text-base font-semibold">{previewName}</h2>
            <Button type="button" variant="ghost" size="icon" onClick={closePreview} aria-label="Close preview">
              <X className="size-4" aria-hidden="true" />
            </Button>
          </header>
          <div className="min-h-0 flex flex-1 overflow-hidden bg-muted/40 p-4">{previewUrl.match(/\.(png|jpe?g|webp)(?:\?|$)/i) ? (
            <div className="flex min-h-0 flex-1 items-center justify-center bg-muted p-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={previewUrl} alt={previewName} className="max-h-full max-w-full object-contain" />
            </div>
          ) : <iframe src={previewUrl} className="h-full min-h-0 w-full flex-1 rounded-[var(--radius-control)] bg-card" title={previewName} />}</div>
          <footer className="flex items-center justify-between gap-3 border-t border-border p-4"><p className="text-xs font-semibold text-muted-foreground">Scroll the document here, or hide the preview to keep editing.</p><div className="flex gap-2"><Button type="button" variant="outline" onClick={closePreview}>Hide preview</Button>{previewExampleFileUrl ? <Button type="button" onClick={() => { const example = EXAMPLE_ITEMS.find(item => item.fileUrl === previewExampleFileUrl); if (example) handleAddExample(example); closePreview() }}>Use this example</Button> : null}</div></footer>
        </Dialog>
      )}
    </>
  )

  if (layout === 'open') {
    const sourceButtons = (
      <>
        <Button type="button" variant="outline" className="h-11 font-bold" aria-expanded={openSource === 'link'} onClick={() => setOpenSource(openSource === 'link' ? 'none' : 'link')}><Link2 className="size-4" />Paste a link</Button>
        <Button type="button" variant="outline" className="h-11 font-bold" aria-expanded={openSource === 'example'} onClick={() => setOpenSource(openSource === 'example' ? 'none' : 'example')}>Try an example</Button>
      </>
    )
    const sourcePanel = openSource === 'none' ? null : <div className="w-full min-w-0 text-left">{openSource === 'link' ? linkForm : exampleList}</div>
    return (
      <>
        {dialogs}
        {fileInput}
        {items.length === 0 ? (
          <section aria-label="Add decks" onDrop={handleDrop} onDragOver={(e) => e.preventDefault()}
            className="flex min-h-[28.75rem] min-w-0 flex-col items-center justify-center gap-4 rounded-3xl border-2 border-dashed border-foreground/40 bg-muted/60 px-7 py-10 text-center">
            <span aria-hidden="true" className="grid size-[4.5rem] place-items-center rounded-full bg-primary text-primary-foreground"><Upload className="size-8" /></span>
            <h2 className="mt-1 text-[1.875rem] font-black leading-[1.15] tracking-[-0.035em]">Drop your pitch decks here</h2>
            <p className="max-w-[26.25rem] text-[0.9375rem] font-semibold leading-6 text-muted-foreground">PDF, PowerPoint, image or video. Add as many as you like; each one gets its own report.</p>
            <div className="mt-1.5 flex flex-wrap justify-center gap-2">
              <Button type="button" className="h-11" onClick={() => fileInputRef.current?.click()}>Choose files</Button>
              {sourceButtons}
            </div>
            {sourcePanel ? <div className="mt-2 w-full max-w-xl">{sourcePanel}</div> : null}
          </section>
        ) : (
          <div className="grid min-w-0 gap-4">
            <section aria-labelledby="shelf-decks-heading" className="min-w-0 rounded-[1.25rem] border border-border bg-card px-6 pb-1.5 pt-5.5">
              <h2 id="shelf-decks-heading" className="text-lg font-black leading-6 tracking-[-0.02em]">{items.length} {items.length === 1 ? 'deck' : 'decks'} ready</h2>
              {items.map((item) => (
                <ShelfItemCard
                  key={item.id}
                  item={item}
                  extraction={extractionStates[item.id]}
                  onRemove={() => removeItem(item.id)}
                  onPreview={item.kind === 'pptx-file' || (item.kind === 'drive' && isPptxUrl(item.fileUrl)) ? undefined : () => previewShelfItem(item)}
                  onRedact={canRedact(item) ? () => setRedactionItemId(item.id) : undefined}
                  name={names?.[item.id] ?? getShelfItemName(item)}
                  onNameChange={onNameChange ? (value) => onNameChange(item.id, value) : undefined}
                />
              ))}
            </section>
            <section aria-label="Add more decks" onDrop={handleDrop} onDragOver={(e) => e.preventDefault()}
              className="flex min-w-0 flex-col gap-3.5 rounded-[1.125rem] border-2 border-dashed border-foreground/40 bg-muted/60 px-5 py-4">
              <div className="flex min-w-0 flex-wrap items-center justify-between gap-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground"><Upload className="size-[1.125rem]" /></span>
                  <strong className="text-[0.9375rem] font-extrabold">Drop more decks here</strong>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" className="h-11 font-bold" onClick={() => fileInputRef.current?.click()}>Choose files</Button>
                  {sourceButtons}
                </div>
              </div>
              {sourcePanel}
            </section>
          </div>
        )}
      </>
    )
  }

  return (
    <>
      {dialogs}

      <div className="min-w-0">
        {/* Tab bar */}
        <div role="group" aria-label="Material source" className="inline-flex max-w-full min-w-0 flex-wrap items-center gap-1 rounded-[var(--radius-navigation)] bg-muted p-1">
          {(['upload', 'links', 'example'] as const).map((tab) => (
            <Button
              key={tab}
              type="button"
              variant="ghost"
              onClick={() => setActiveTab(tab)}
              aria-pressed={activeTab === tab}
              className={cn(
                'min-h-[2.375rem] min-w-[6.5rem] flex-none rounded-[0.6875rem] px-4 py-2 text-sm font-bold transition-[background-color,color,box-shadow] duration-150',
                activeTab === tab
                  ? 'bg-card text-foreground shadow-[inset_0_0_0_1.5px_var(--foreground)]'
                  : 'text-muted-foreground hover:bg-card/60 hover:text-foreground'
              )}
            >
              {tab === 'upload'
                ? 'Upload'
                : tab === 'links'
                  ? enableGoogleDrive ? 'Drive and links' : 'Links'
                  : 'Examples'}
            </Button>
          ))}
        </div>

        {/* Tab content */}
        <div className="pt-4">

          {/* ── Upload tab ── */}
          {activeTab === 'upload' && (
            <>
              {fileInput}
              <Button variant="outline"
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDrop={handleDrop}
                onDragOver={(e) => e.preventDefault()}
                className="h-auto min-h-[9.375rem] w-full flex-col items-center justify-center gap-3 whitespace-normal rounded-[1.125rem] border-dashed border-foreground/25 bg-muted/40 p-5 text-center hover:scale-100"
              >
                <div className="grid size-12 shrink-0 place-items-center rounded-[var(--radius-navigation)] bg-neutral-surface">
                  <UploadCloud className="size-5 text-subtle-foreground" />
                </div>
                <div className="min-w-0">
                  <p className="break-words text-sm font-extrabold text-foreground">Choose files or drag them here</p>
                  <p className="mt-0.5 break-words text-[10px] font-semibold text-muted-foreground sm:text-xs">PDF · PPTX · PNG · JPG · WEBP · MP4 · MOV · WEBM · add several at once</p>
                </div>
              </Button>
            </>
          )}

          {/* ── Links tab ── */}
          {activeTab === 'links' && linkForm}

          {/* ── Example tab ── */}
          {activeTab === 'example' && exampleList}
        </div>
        {items.length > 0 && (
          <div className="mt-4 border-t border-border">
            {items.map((item) => (
              <ShelfItemCard
                key={item.id}
                item={item}
                extraction={extractionStates[item.id]}
                onRemove={() => removeItem(item.id)}
                onPreview={item.kind === 'pptx-file' || (item.kind === 'drive' && isPptxUrl(item.fileUrl)) ? undefined : () => previewShelfItem(item)}
                onRedact={canRedact(item) ? () => setRedactionItemId(item.id) : undefined}
              />
            ))}
          </div>
        )}
      </div>
    </>
  )
}

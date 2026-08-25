'use client'

import { useEffect, useRef, useState } from 'react'
import { Cloud, Eye, FileText, Film, Image as ImageIcon, Link2, UploadCloud, X } from 'lucide-react'
import { authFetch } from '@/lib/api-client'
import { isGoogleDriveLink, parseGoogleDriveFolderId } from '@/lib/google-drive'
import { cn } from '@/lib/utils'
import { sanitizeTeamName } from '@/lib/workspace/comparison-group-submissions'
import { SUBMISSION_UPLOAD_ACCEPT, resolveFileContentType } from '@/lib/workspace/materials'
import { GoogleDriveBrowser, type DriveBrowserFile } from '@/components/submissions/google-drive-browser'

// ─── Types ────────────────────────────────────────────────────────────────────

export type ShelfItem =
  | { kind: 'pdf-file'; id: string; file: File }
  | { kind: 'image-file'; id: string; file: File }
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

export function getShelfItemName(item: ShelfItem): string {
  if (item.kind === 'pdf-file' || item.kind === 'image-file' || item.kind === 'video-file') {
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
}: {
  item: ShelfItem
  extraction?: ExtractionState
  onRemove: () => void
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

  if (item.kind === 'pdf-file') {
    icon = <FileText className="size-4 text-[#163300]" />
    label = item.file.name
    sub = `${(item.file.size / 1024 / 1024).toFixed(1)} MB`
    badgeLabel = 'PDF'
    badgeClass = 'bg-[#e2f6d5] text-[#163300]'
  } else if (item.kind === 'image-file') {
    icon = <ImageIcon className="size-4 text-[#163300]" />
    label = item.file.name
    sub = `${(item.file.size / 1024 / 1024).toFixed(1)} MB`
    badgeLabel = 'Image'
    badgeClass = 'bg-[#e2f6d5] text-[#163300]'
  } else if (item.kind === 'video-file') {
    icon = <Film className="size-4 text-[#163300]" />
    label = item.file.name
    sub = `${(item.file.size / 1024 / 1024).toFixed(1)} MB`
    badgeLabel = 'Video'
    badgeClass = 'bg-[#e2f6d5] text-[#163300]'
  } else if (item.kind === 'drive') {
    icon = <Cloud className="size-4 text-[#1a73e8]" />
    label = item.name || 'Google Drive file'
    sub = item.status === 'importing'
      ? 'Checking access and importing the file…'
      : item.status === 'error'
        ? item.error || 'Could not import this Drive file.'
        : `${item.contentType === 'image' ? 'Image' : 'PDF'} · ${((item.sizeBytes || 0) / 1024 / 1024).toFixed(1)} MB · Ready`
    badgeLabel = item.status === 'error' ? 'Drive error' : 'Google Drive'
    badgeClass = item.status === 'error'
      ? 'bg-red-50 text-red-700'
      : 'bg-blue-50 text-blue-700'
  } else if (item.kind === 'url') {
    icon = <Link2 className="size-4 text-[#163300]" />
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
      badgeClass = 'bg-red-50 text-red-700'
    } else if (item.provider === 'loom') {
      badgeLabel = 'Loom'
      badgeClass = 'bg-violet-50 text-violet-700'
    } else {
      badgeLabel = 'Link'
      badgeClass = 'bg-[#e2f6d5] text-[#163300]'
    }
  } else {
    icon =
      item.contentType === 'pdf' ? (
        <FileText className="size-4 text-[#163300]" />
      ) : item.contentType === 'image' ? (
        <ImageIcon className="size-4 text-[#163300]" />
      ) : (
        <Film className="size-4 text-[#163300]" />
      )
    label = item.name
    sub = item.fileUrl
    badgeLabel = item.contentType === 'image' ? 'Image example' : 'Example'
    badgeClass = 'bg-amber-50 text-amber-700'
  }

  return (
    <div
      className="relative flex items-start gap-3 rounded-[16px] border border-[rgba(14,15,12,0.08)] bg-[#f4f7f0] py-3 pl-3 pr-12 sm:px-4"
      style={{ animation: 'shelfSlideIn 0.22s ease-out' }}
    >
      <div className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-white shadow-sm">
        {icon}
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-black text-[#0e0f0c]">{label}</p>
        <p className="truncate text-xs font-semibold text-[#454745]">{sub}</p>

        {item.kind !== 'drive' && extraction?.phase === 'loading' && (
          <p className="mt-0.5 text-xs font-semibold text-[#454745]">Loading ffmpeg…</p>
        )}
        {item.kind !== 'drive' && extraction?.phase === 'extracting' && (
          <div className="mt-1.5">
            <span className="text-xs font-semibold text-[#454745]">
              Extracting audio… {extraction.progress}%
            </span>
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[rgba(14,15,12,0.10)]">
              <div
                className="h-full rounded-full bg-[#9fe870] transition-all duration-300"
                style={{ width: `${extraction.progress}%` }}
              />
            </div>
          </div>
        )}
        {item.kind !== 'drive' && extraction?.phase === 'done' && (
          <p className="mt-0.5 text-xs font-semibold text-[#163300]">
            Audio ready · {extraction.sizeKb} KB
          </p>
        )}
        {item.kind !== 'drive' && extraction?.phase === 'error' && (
          <p className="mt-0.5 text-xs font-semibold text-red-500">
            Audio extraction failed — visual-only
          </p>
        )}
      </div>

      <span className={cn('mt-0.5 hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-black sm:inline-flex', badgeClass)}>
        {badgeLabel}
      </span>

      <button
        type="button"
        onClick={onRemove}
        disabled={!!isExtracting}
        className="absolute right-1.5 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-full text-[#454745] transition hover:bg-[rgba(14,15,12,0.10)] hover:text-[#0e0f0c] disabled:opacity-30 sm:static sm:mt-0.5 sm:size-8 sm:translate-y-0"
        aria-label="Remove"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}

// ─── Main component ───────────────────────────────────────────────────────────

export function PitchInputShelf({
  items,
  onChange,
  onExtractingChange,
  enableGoogleDrive = false,
}: PitchInputShelfProps) {
  const [activeTab, setActiveTab] = useState<'upload' | 'links' | 'example'>('upload')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewName, setPreviewName] = useState<string>('')
  const [urlInput, setUrlInput] = useState('')
  const [driveBrowserUrl, setDriveBrowserUrl] = useState<string | null>(null)
  const [extractionStates, setExtractionStates] = useState<Record<string, ExtractionState>>({})
  const fileInputRef = useRef<HTMLInputElement>(null)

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
    if (p === 'youtube') return { label: 'YouTube', className: 'bg-red-50 text-red-700' }
    if (p === 'loom') return { label: 'Loom', className: 'bg-violet-50 text-violet-700' }
    if (enableGoogleDrive && p === 'google-drive') {
      return { label: 'Google Drive', className: 'bg-blue-50 text-blue-700' }
    }
    if (urlInput.trim().startsWith('http'))
      return { label: 'Direct URL', className: 'bg-[#e2f6d5] text-[#163300]' }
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
      const contentType = resolveFileContentType(file)
      if (contentType === 'pdf') {
        newItems.push({ kind: 'pdf-file', id, file })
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

  return (
    <>
      <style>{`
        @keyframes shelfSlideIn {
          from { opacity: 0; transform: translateY(-6px); }
          to   { opacity: 1; transform: translateY(0); }
        }
      `}</style>

      {driveBrowserUrl ? (
        <GoogleDriveBrowser
          initialUrl={driveBrowserUrl}
          onClose={() => setDriveBrowserUrl(null)}
          onConfirm={handleDriveBrowserConfirm}
        />
      ) : null}

      {/* File preview modal */}
      {previewUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4"
          onClick={() => setPreviewUrl(null)}
        >
          <div
            className="flex h-[calc(100dvh-1rem)] w-full max-w-4xl flex-col overflow-hidden rounded-[20px] bg-white shadow-2xl sm:h-[85vh] sm:rounded-[24px]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[rgba(14,15,12,0.10)] px-4 py-3 sm:px-6 sm:py-4">
              <div className="flex min-w-0 items-center gap-2">
                {previewUrl.match(/\.(png|jpe?g|webp)(?:\?|$)/i) ? (
                  <ImageIcon className="size-4 shrink-0 text-[#163300]" />
                ) : (
                  <FileText className="size-4 shrink-0 text-[#163300]" />
                )}
                <span className="truncate text-sm font-black text-[#0e0f0c]">{previewName}</span>
              </div>
              <button
                type="button"
                onClick={() => setPreviewUrl(null)}
                className="grid size-11 shrink-0 place-items-center rounded-full text-[#454745] transition hover:bg-[rgba(14,15,12,0.08)] hover:text-[#0e0f0c]"
                aria-label="Close preview"
              >
                <X className="size-4" />
              </button>
            </div>
            {previewUrl.match(/\.(png|jpe?g|webp)(?:\?|$)/i) ? (
              <div className="flex min-h-0 flex-1 items-center justify-center bg-[#0e0f0c] p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={previewUrl} alt={previewName} className="max-h-full max-w-full object-contain" />
              </div>
            ) : (
              <iframe
                src={previewUrl}
                className="flex-1 w-full"
                title={previewName}
              />
            )}
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white">

        {/* Stacked shelf items */}
        {items.length > 0 && (
          <div className="space-y-1.5 border-b border-[rgba(14,15,12,0.08)] p-3">
            {items.map((item) => (
              <ShelfItemCard
                key={item.id}
                item={item}
                extraction={extractionStates[item.id]}
                onRemove={() => removeItem(item.id)}
              />
            ))}
          </div>
        )}

        {/* Tab bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[rgba(14,15,12,0.08)] px-2 py-1.5 sm:gap-2 sm:px-3 sm:py-2.5">
          {(['upload', 'links', 'example'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={cn(
                'min-h-9 shrink-0 rounded-full border px-3 text-xs font-black transition sm:min-h-11 sm:px-4 sm:text-sm',
                activeTab === tab
                  ? 'border-[#163300] bg-[#9fe870] text-[#163300]'
                  : 'border-[rgba(14,15,12,0.13)] bg-white text-[#454745] hover:border-[#9fe870] hover:bg-[#f2fde8] hover:text-[#0e0f0c]'
              )}
            >
              {tab === 'upload'
                ? 'Upload'
                : tab === 'links'
                  ? enableGoogleDrive ? 'Drive & links' : 'Links'
                  : 'Example'}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div className="p-2 sm:p-3">

          {/* ── Upload tab ── */}
          {activeTab === 'upload' && (
            <>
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
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                onDrop={handleDrop}
                onDragOver={(e) => e.preventDefault()}
                className="flex w-full items-center justify-start gap-3 rounded-[18px] border border-dashed border-[rgba(14,15,12,0.22)] bg-[#fbfcf8] px-3 py-3 text-left transition hover:border-[#9fe870] hover:bg-[#f2fde8] sm:rounded-[22px] sm:px-5 sm:py-4"
              >
                <div className="grid size-9 shrink-0 place-items-center rounded-full bg-[#e2f6d5] sm:size-10">
                  <UploadCloud className="size-4 text-[#163300] sm:size-5" />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-black text-[#0e0f0c] sm:text-sm">Choose files or drag them here</p>
                  <p className="mt-0.5 truncate text-[10px] font-semibold text-[#454745] sm:text-xs">PDF · PNG · JPG · WEBP · MP4 · MOV · WEBM</p>
                </div>
              </button>
            </>
          )}

          {/* ── Links tab ── */}
          {activeTab === 'links' && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 rounded-[22px] border border-[rgba(14,15,12,0.14)] bg-[#fbfcf8] px-4 py-3">
                <Link2 className="size-4 shrink-0 text-[#454745]" />
                <input
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); handleAddUrl() }
                  }}
                  placeholder={enableGoogleDrive ? 'Google Drive, YouTube, Loom, or direct video URL' : 'YouTube, Loom, or direct video URL'}
                  className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-[#0e0f0c] outline-none placeholder:text-[#454745]/60"
                />
                {providerBadge && (
                  <span className={cn('hidden shrink-0 rounded-full px-2.5 py-1 text-xs font-black sm:inline-flex', providerBadge.className)}>
                    {providerBadge.label}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleAddUrl}
                  disabled={!urlInput.trim()}
                  className="shrink-0 rounded-full bg-[#9fe870] px-3.5 py-1.5 text-xs font-black text-[#163300] transition hover:bg-[#8fe060] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Add
                </button>
              </div>
              {enableGoogleDrive ? (
                <p className="px-1 text-xs font-semibold leading-5 text-[#454745]">
                  Paste a file or folder link. Browse folders and select any mix of folders and PDFs. Drive content must use “Anyone with the link” access.
                </p>
              ) : null}
            </div>
          )}

          {/* ── Example tab ── */}
          {activeTab === 'example' && (
            <div className="space-y-2">
              {EXAMPLE_ITEMS.map((example) => {
                const isAdded = items.some(
                  (i) => i.kind === 'example' && i.fileUrl === example.fileUrl
                )
                return (
                  <div
                    key={example.key}
                    className={cn(
                      'flex items-center gap-3 rounded-[22px] border px-4 py-3 transition',
                      isAdded
                        ? 'border-[#163300] bg-[#9fe870]'
                        : 'border-[rgba(14,15,12,0.10)] bg-[#fbfcf8]'
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p className={cn('text-sm font-black', isAdded ? 'text-[#163300]' : 'text-[#0e0f0c]')}>
                        {example.name}
                      </p>
                      <p className={cn('text-xs font-semibold', isAdded ? 'text-[#163300]/70' : 'text-[#454745]')}>
                        {example.description}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => { setPreviewName(example.name); setPreviewUrl(example.fileUrl) }}
                        className={cn(
                          'grid size-8 place-items-center rounded-full transition',
                          isAdded
                            ? 'text-[#163300]/70 hover:bg-[#163300]/10'
                            : 'text-[#454745] hover:bg-[rgba(14,15,12,0.08)] hover:text-[#0e0f0c]'
                        )}
                        aria-label={`Preview ${example.name}`}
                      >
                        <Eye className="size-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAddExample(example)}
                        disabled={isAdded}
                        className={cn(
                          'rounded-full px-3.5 py-1.5 text-xs font-black transition',
                          isAdded
                            ? 'cursor-default bg-[#163300] text-[#9fe870]'
                            : 'bg-[#e2f6d5] text-[#163300] hover:bg-[#9fe870]'
                        )}
                      >
                        {isAdded ? '✓ Added' : 'Add'}
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </>
  )
}

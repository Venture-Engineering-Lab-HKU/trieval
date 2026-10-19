'use client'

import { Button } from '@/components/ui/button'

import { useState } from 'react'
import { Film, Link2, UploadCloud, X } from 'lucide-react'
import { cn } from '@/lib/utils'

// Compatibility-only source selectors. Current creation routes use PitchInputShelf.
type ExampleDeck = {
  label: string
  description: string
  filename: string
}

const EXAMPLE_DECKS: ExampleDeck[] = [
  {
    label: 'BlossomTech',
    description: 'Seed-stage consumer app pitch deck',
    filename: 'blossomtech.pdf',
  },
  {
    label: 'Abraham Grace Agency',
    description: 'Co-ideation programme — seed × ideation stage',
    filename: 'abraham-grace-agency.pdf',
  },
  {
    label: 'Example Pitch',
    description: 'Full-length investor-ready pitch deck',
    filename: 'example-pitch-1.pdf',
  },
]

export function PitchSourceSelector({
  file,
  onSelect,
  onUploadClick,
}: {
  file: File | null
  onSelect: (file: File) => void
  onUploadClick: () => void
}) {
  const [tab, setTab] = useState<'upload' | 'example'>('upload')
  const [loadingExample, setLoadingExample] = useState<string | null>(null)

  const handleExampleSelect = async (deck: ExampleDeck) => {
    if (loadingExample) return
    setLoadingExample(deck.filename)
    try {
      const res = await fetch(`/examples/${deck.filename}`)
      if (!res.ok) throw new Error('Could not load example')
      const blob = await res.blob()
      const f = new File([blob], deck.filename, { type: 'application/pdf' })
      onSelect(f)
    } catch {
      // silently fall back
    } finally {
      setLoadingExample(null)
    }
  }

  const selectedExample = file
    ? EXAMPLE_DECKS.find((d) => d.filename === file.name) ?? null
    : null

  return (
    <div className="space-y-3">
      {/* Tab toggle — same card style as SubmissionOptionCards */}
      <div className="grid min-w-0 grid-cols-2 gap-3">
        {(['upload', 'example'] as const).map((t) => (
          <Button variant="ghost" size="sm"
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={["inline-block h-auto min-w-0 whitespace-normal", cn(
              'rounded-[var(--radius-panel)] border px-5 py-3 text-sm font-semibold transition',
              tab === t
                ? 'border-primary bg-primary text-success shadow-sm'
                : 'border-border bg-card text-muted-foreground hover:border-primary hover:bg-success-surface hover:text-foreground'
            )].join(" ")}
          >
            {t === 'upload' ? 'Upload PDF' : 'Try an example'}
          </Button>
        ))}
      </div>

      {/* Upload tab */}
      {tab === 'upload' && (
        <Button variant="ghost" size="sm"
          type="button"
          onClick={onUploadClick}
          className="inline-block h-auto min-w-0 whitespace-normal flex w-full items-center justify-between gap-4 rounded-[var(--radius-panel)] border border-dashed border-border bg-muted/40 px-6 py-5 text-left transition hover:border-primary hover:bg-success-surface"
        >
          <div className="flex min-w-0 items-center gap-4">
            <div className="grid min-w-0 size-10 shrink-0 place-items-center rounded-full bg-success-surface">
              <UploadCloud className="size-5 text-success" />
            </div>
            <div className="min-w-0">
              {file && !selectedExample ? (
                <>
                  <p className="break-words text-base font-semibold text-foreground">{file.name}</p>
                  <p className="text-sm font-semibold text-muted-foreground">
                    {(file.size / 1024 / 1024).toFixed(2)} MB · Click to replace
                  </p>
                </>
              ) : (
                <>
                  <p className="text-base font-semibold text-foreground">Upload your pitch deck</p>
                  <p className="text-sm font-semibold text-muted-foreground">Click to browse or drop a PDF here</p>
                </>
              )}
            </div>
          </div>
          <div className="shrink-0 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-success">
            Choose PDF
          </div>
        </Button>
      )}

      {/* Example tab */}
      {tab === 'example' && (
        <div className="space-y-2">
          {EXAMPLE_DECKS.map((deck) => {
            const isSelected = file?.name === deck.filename
            const isLoading = loadingExample === deck.filename
            return (
              <div
                key={deck.filename}
                className={cn(
                  'flex items-center gap-4 rounded-[var(--radius-panel)] border px-5 py-3.5 transition',
                  isSelected
                    ? 'border-primary bg-primary'
                    : 'border-border bg-card'
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className={cn('text-sm font-semibold', isSelected ? 'text-success' : 'text-foreground')}>
                    {deck.label}
                  </p>
                  <p className={cn('text-xs font-semibold', isSelected ? 'text-success/70' : 'text-muted-foreground')}>
                    {deck.description}
                  </p>
                </div>

                <a
                  href={`/examples/${deck.filename}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className={cn(
                    'shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition',
                    isSelected
                      ? 'border-primary/20 text-success hover:bg-primary/10'
                      : 'border-border text-muted-foreground hover:border-primary hover:text-success'
                  )}
                >
                  Preview
                </a>

                <Button variant="ghost" size="sm"
                  type="button"
                  onClick={() => handleExampleSelect(deck)}
                  disabled={!!loadingExample}
                  className={["inline-block h-auto min-w-0 whitespace-normal", cn(
                    'shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition',
                    isSelected
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-success-surface text-success hover:bg-primary'
                  )].join(" ")}
                >
                  {isLoading ? 'Loading…' : isSelected ? '✓ Selected' : 'Use this'}
                </Button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ─── VideoSourceSelector ──────────────────────────────────────────────────────

export type VideoSource =
  | { kind: 'url'; url: string }
  | { kind: 'file'; file: File; audioBlob: Blob | null }
  | null

type AudioExtractionState =
  | { phase: 'idle' }
  | { phase: 'loading' }
  | { phase: 'extracting'; progress: number }
  | { phase: 'done'; sizeKb: number }
  | { phase: 'error' }

function detectUrlProvider(url: string): 'youtube' | 'loom' | null {
  try {
    const host = new URL(url).hostname.toLowerCase()
    if (host.includes('youtube.com') || host === 'youtu.be') return 'youtube'
    if (host.includes('loom.com')) return 'loom'
  } catch { /* ignore */ }
  return null
}

export function VideoSourceSelector({
  value,
  onChange,
  onFileInputRef,
  onExtractingChange,
}: {
  value: VideoSource
  onChange: (v: VideoSource) => void
  onFileInputRef?: (el: HTMLInputElement | null) => void
  onExtractingChange?: (extracting: boolean) => void
}) {
  const [tab, setTab] = useState<'url' | 'file'>('url')
  const [urlInput, setUrlInput] = useState(value?.kind === 'url' ? value.url : '')
  const [audioState, setAudioState] = useState<AudioExtractionState>({ phase: 'idle' })

  const provider = detectUrlProvider(urlInput)

  const providerBadge = provider === 'youtube'
    ? { label: 'YouTube', color: 'bg-danger-surface text-destructive' }
    : provider === 'loom'
      ? { label: 'Loom', color: 'bg-neutral-surface text-subtle-foreground' }
      : urlInput.startsWith('http')
        ? { label: 'Direct URL', color: 'bg-success-surface text-success' }
        : null

  const handleUrlChange = (raw: string) => {
    setUrlInput(raw)
    if (raw.trim()) {
      onChange({ kind: 'url', url: raw.trim() })
    } else {
      onChange(null)
    }
  }

  const handleFileSelect = async (file: File) => {
    setAudioState({ phase: 'loading' })
    onExtractingChange?.(true)
    onChange({ kind: 'file', file, audioBlob: null })

    try {
      const { extractAudioFromVideo } = await import('@/lib/media/audio-extractor')
      const blob = await extractAudioFromVideo(file, {
        onProgress: ({ phase, ratio }) => {
          if (phase === 'loading') setAudioState({ phase: 'loading' })
          else if (phase === 'extracting') setAudioState({ phase: 'extracting', progress: Math.round(ratio * 100) })
        },
      })
      setAudioState({ phase: 'done', sizeKb: Math.round(blob.size / 1024) })
      onExtractingChange?.(false)
      onChange({ kind: 'file', file, audioBlob: blob })
    } catch {
      setAudioState({ phase: 'error' })
      onExtractingChange?.(false)
      onChange({ kind: 'file', file, audioBlob: null })
    }
  }

  const clearFile = () => {
    setAudioState({ phase: 'idle' })
    onChange(null)
  }

  const currentFile = value?.kind === 'file' ? value.file : null

  return (
    <div className="space-y-3">
      {/* Tab toggle */}
      <div className="grid min-w-0 grid-cols-2 gap-3">
        {(['url', 'file'] as const).map((t) => (
          <Button variant="ghost" size="sm"
            key={t}
            type="button"
            onClick={() => { setTab(t); onChange(null); setUrlInput(''); setAudioState({ phase: 'idle' }) }}
            className={["inline-block h-auto min-w-0 whitespace-normal", cn(
              'rounded-[var(--radius-panel)] border px-5 py-3 text-sm font-semibold transition',
              tab === t
                ? 'border-primary bg-primary text-success shadow-sm'
                : 'border-border bg-card text-muted-foreground hover:border-primary hover:bg-success-surface hover:text-foreground'
            )].join(" ")}
          >
            {t === 'url' ? 'Paste a link' : 'Upload a file'}
          </Button>
        ))}
      </div>

      {/* URL tab */}
      {tab === 'url' && (
        <div className="space-y-2 rounded-[var(--radius-panel)] border border-dashed border-border bg-muted/40 px-6 py-5">
          <div className="flex items-center gap-2">
            <Link2 className="size-4 shrink-0 text-muted-foreground" />
            <span className="text-sm font-semibold text-foreground">Video URL</span>
            {providerBadge && (
              <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold', providerBadge.color)}>
                {providerBadge.label}
              </span>
            )}
          </div>
          <input
            type="url"
            value={urlInput}
            onChange={(e) => handleUrlChange(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=… or https://www.loom.com/share/…"
            className="w-full rounded-[var(--radius-control)] border border-border bg-card px-4 py-3 font-mono text-sm font-semibold text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-ring/30"
          />
          <p className="text-xs font-semibold text-muted-foreground">
            YouTube and Loom links are analyzed natively. Direct mp4/mov URLs are also supported.
          </p>
        </div>
      )}

      {/* File tab */}
      {tab === 'file' && (
        <>
          <input
            type="file"
            accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
            className="hidden"
            ref={onFileInputRef}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFileSelect(f) }}
          />

          {!currentFile ? (
            <Button variant="ghost" size="sm"
              type="button"
              onClick={() => (document.querySelector('input[accept*="video"]') as HTMLInputElement | null)?.click()}
              className="inline-block h-auto min-w-0 whitespace-normal flex w-full items-center justify-between gap-4 rounded-[var(--radius-panel)] border border-dashed border-border bg-muted/40 px-6 py-5 text-left transition hover:border-primary hover:bg-success-surface"
            >
              <div className="flex min-w-0 items-center gap-4">
                <div className="grid min-w-0 size-10 shrink-0 place-items-center rounded-full bg-success-surface">
                  <Film className="size-5 text-success" />
                </div>
                <div>
                  <p className="text-base font-semibold text-foreground">Upload your pitch video</p>
                  <p className="text-sm font-semibold text-muted-foreground">mp4, mov, webm · audio extracted in browser</p>
                </div>
              </div>
              <div className="shrink-0 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-success">
                Choose file
              </div>
            </Button>
          ) : (
            <div className="rounded-[var(--radius-panel)] border border-border bg-muted/40 px-6 py-5">
              {/* File row */}
              <div className="flex items-center gap-3">
                <div className="grid min-w-0 size-10 shrink-0 place-items-center rounded-full bg-success-surface">
                  <Film className="size-5 text-success" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="break-words text-base font-semibold text-foreground">{currentFile.name}</p>
                  <p className="text-sm font-semibold text-muted-foreground">
                    {(currentFile.size / 1024 / 1024).toFixed(1)} MB
                  </p>
                </div>
                <Button variant="ghost" size="sm"
                  type="button"
                  onClick={clearFile}
                  className="inline-block h-auto min-w-0 whitespace-normal grid min-w-0 size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label="Remove file"
                >
                  <X className="size-4" />
                </Button>
              </div>

              {/* Audio extraction status */}
              <div className="mt-4 rounded-[var(--radius-control)] bg-card px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">Audio extraction</span>
                  <span className={cn(
                    'text-xs font-semibold',
                    audioState.phase === 'done' ? 'text-success'
                      : audioState.phase === 'error' ? 'text-destructive'
                        : 'text-muted-foreground'
                  )}>
                    {audioState.phase === 'idle' && 'Pending'}
                    {audioState.phase === 'loading' && 'Loading ffmpeg…'}
                    {audioState.phase === 'extracting' && `${audioState.progress}%`}
                    {audioState.phase === 'done' && `Done · ${audioState.sizeKb} KB`}
                    {audioState.phase === 'error' && 'Failed — visual only'}
                  </span>
                </div>
                {audioState.phase === 'extracting' && (
                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{ width: `${audioState.progress}%` }}
                    />
                  </div>
                )}
                {audioState.phase === 'done' && (
                  <p className="mt-1 text-xs font-semibold text-muted-foreground">
                    Audio track extracted. Whisper will transcribe speech; Gemini will read the slides.
                  </p>
                )}
                {audioState.phase === 'error' && (
                  <p className="mt-1 text-xs font-semibold text-muted-foreground">
                    Extraction failed — Gemini will still analyse visuals and audio natively.
                  </p>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}

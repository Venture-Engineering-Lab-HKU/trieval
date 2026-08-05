'use client'

import { useState, type ReactNode } from 'react'
import { Film, Link2, UploadCloud, X } from 'lucide-react'
import { cn } from '@/lib/utils'

type WizardStep = {
  label: string
  detail: string
}

export function SubmissionWizardPage({
  sidebar,
  children,
  className,
}: {
  sidebar: ReactNode
  children: ReactNode
  className?: string
}) {
  return (
    <div className="min-h-screen bg-[#fbfcf8] px-3 py-3 text-[#0e0f0c] sm:px-6 sm:py-5 lg:px-10">
      <div className={cn('mx-auto grid w-full max-w-[1720px] gap-3 sm:gap-4 xl:grid-cols-[minmax(380px,0.78fr)_minmax(680px,1.22fr)]', className)}>
        {sidebar}
        {children}
      </div>
    </div>
  )
}

export function SubmissionWizardSidebar({
  eyebrow,
  title,
  description,
  steps,
  currentStep,
  stepCount,
  tone = 'dark',
  compactOnMobile = false,
}: {
  eyebrow: string
  title: string
  description: string
  steps: WizardStep[]
  currentStep?: number
  stepCount?: number
  tone?: 'dark' | 'green'
  compactOnMobile?: boolean
}) {
  const mobileStepCount = stepCount || steps.length
  const toneClassName =
    tone === 'green'
      ? 'bg-[#163300] text-white'
      : 'bg-[#0e0f0c] text-white'

  return (
    <>
      <section className={cn('rounded-[22px] px-4 py-3.5 text-white sm:rounded-[26px] sm:px-5 sm:py-4 xl:hidden', toneClassName)}>
        {compactOnMobile ? (
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-base font-black leading-tight sm:text-lg">{eyebrow}</h1>
            {currentStep ? (
              <span className="shrink-0 text-xs font-black text-white/65">
                Step {currentStep} of {mobileStepCount}
              </span>
            ) : null}
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-[0.14em] text-[#9fe870]">{eyebrow}</p>
                <h1 className="mt-1 text-xl font-black leading-tight tracking-normal sm:text-2xl">{title}</h1>
              </div>
              {currentStep ? (
                <span className="shrink-0 rounded-full border border-white/12 bg-white/[0.08] px-3 py-1.5 text-xs font-black text-white/75">
                  {currentStep}/{mobileStepCount}
                </span>
              ) : null}
            </div>

            <p className="mt-2 hidden max-w-3xl text-sm font-semibold leading-5 text-white/62 sm:block">
              {description}
            </p>
          </>
        )}

        {currentStep ? (
          <div className={cn('flex gap-1.5', compactOnMobile ? 'mt-2' : 'mt-3')} aria-label={`Step ${currentStep} of ${mobileStepCount}`}>
            {Array.from({ length: mobileStepCount }).map((_, index) => (
              <span
                key={index}
                className={cn(
                  'h-1.5 flex-1 rounded-full',
                  index < currentStep ? 'bg-[#9fe870]' : 'bg-white/15'
                )}
              />
            ))}
          </div>
        ) : null}
      </section>

      <section className={cn('hidden flex-col justify-between gap-6 rounded-[30px] p-7 xl:sticky xl:top-24 xl:flex xl:h-[calc(100vh-116px)]', toneClassName)}>
        <div>
          <p className="text-xs font-black uppercase tracking-[0.12em] text-[#9fe870]">{eyebrow}</p>
          <h1 className="mt-3 max-w-[760px] text-4xl font-black leading-none tracking-normal">
            {title}
          </h1>
          <p className="mt-4 max-w-[620px] text-base font-semibold leading-6 text-white/70">
            {description}
          </p>
        </div>

        <div className="space-y-3">
          {steps.map((step, index) => (
            <div
              key={step.label}
              className="flex items-center gap-3 rounded-[18px] border border-white/10 bg-white/[0.02] px-4 py-3.5 text-sm font-black text-white/75"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#9fe870] text-sm text-[#163300]">
                {index + 1}
              </span>
              <div>
                <div>{step.label}</div>
                <div className="mt-1 text-xs font-semibold leading-5 text-white/50">{step.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </>
  )
}

export function SubmissionWizardSurface({
  eyebrow,
  title,
  description,
  actions,
  children,
}: {
  eyebrow: string
  title: string
  description?: string
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="rounded-[22px] bg-white sm:rounded-[28px] xl:rounded-[30px]">
      <div className="p-4 sm:p-6 md:p-7 xl:p-8">
        <div className="mb-3 flex flex-col gap-3 sm:mb-6 lg:flex-row lg:items-start lg:justify-between lg:gap-4">
          <div>
            <p className="hidden text-xs font-black uppercase tracking-[0.12em] text-[#454745] sm:block">{eyebrow}</p>
            <h2 className="text-lg font-black leading-tight tracking-normal sm:mt-1.5 sm:text-2xl md:text-3xl">
              {title}
            </h2>
            {description ? (
              <p className="mt-2 max-w-2xl text-sm font-semibold leading-5 text-[#454745]">
                {description}
              </p>
            ) : null}
          </div>
          {actions}
        </div>
        {children}
      </div>
    </div>
  )
}

export function SubmissionWizardStats({
  items,
}: {
  items: Array<{ label: string; value: ReactNode; tone?: 'neutral' | 'success' }>
}) {
  return (
    <div className="grid grid-cols-3 gap-2 text-center">
      {items.map((item) => (
        <div
          key={item.label}
          className={cn(
            'rounded-[18px] px-4 py-3',
            item.tone === 'success' ? 'bg-[#e2f6d5]' : 'bg-[#f6f8f3]'
          )}
        >
          <div
            className={cn(
              'text-xs font-black uppercase',
              item.tone === 'success' ? 'text-[#163300]' : 'text-[#545752]'
            )}
          >
            {item.label}
          </div>
          <div className="mt-1 text-2xl font-black">{item.value}</div>
        </div>
      ))}
    </div>
  )
}

export function SubmissionFormSection({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <div className="space-y-2 sm:space-y-3">
      <div>
        <div className="text-sm font-black sm:text-base">{title}</div>
        {description ? (
          <p className="mt-1 text-xs font-semibold leading-5 text-[#454745] sm:text-sm sm:leading-6">{description}</p>
        ) : null}
      </div>
      {children}
    </div>
  )
}

export function SubmissionOptionCards<T extends string>({
  value,
  onChange,
  options,
  columnsClassName = 'md:grid-cols-3',
  compactMobile = false,
}: {
  value: T
  onChange: (value: T) => void
  options: Array<{
    value: T
    label: string
    description: string
  }>
  columnsClassName?: string
  compactMobile?: boolean
}) {
  return (
    <div className={cn('grid', compactMobile ? 'grid-cols-3 gap-2 sm:gap-3' : 'gap-3', columnsClassName)}>
      {options.map((option) => {
        const active = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={cn(
              compactMobile
                ? 'min-h-[54px] rounded-[16px] border px-2 py-2 text-center transition sm:min-h-[64px] sm:rounded-[22px] sm:px-5 sm:py-3.5 sm:text-left'
                : 'min-h-[64px] rounded-[22px] border px-5 py-3.5 text-left transition',
              active
                ? 'border-[#163300] bg-[#9fe870] text-[#163300] shadow-[rgba(22,51,0,0.14)_0_14px_30px]'
                : 'border-[rgba(14,15,12,0.13)] bg-white text-[#454745] hover:border-[#9fe870] hover:bg-[#f2fde8] hover:text-[#0e0f0c]'
            )}
          >
            <div className={cn('font-black', compactMobile ? 'text-xs sm:text-base' : 'text-base')}>{option.label}</div>
            <p className={cn('mt-1 text-sm font-semibold leading-6', compactMobile && 'hidden sm:block')}>{option.description}</p>
          </button>
        )
      })}
    </div>
  )
}

export function SubmissionUploadDropzone({
  title,
  description,
  fileLabel,
  actionLabel = 'Choose PDF files',
  onClick,
}: {
  title: string
  description: string
  fileLabel?: string
  actionLabel?: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[150px] w-full items-center justify-between gap-6 rounded-[30px] border border-dashed border-[rgba(14,15,12,0.24)] bg-[#fbfcf8] p-6 text-left transition hover:border-[#9fe870] hover:bg-[#f2fde8]"
    >
      <div className="min-w-0">
        <div className="flex items-center gap-3 text-2xl font-black">
          <UploadCloud className="size-7" />
          <span className="truncate">{fileLabel || title}</span>
        </div>
        <p className="mt-3 max-w-xl text-sm font-bold leading-6 text-[#454745]">
          {description}
        </p>
      </div>
      <div className="shrink-0 rounded-full bg-[#9fe870] px-5 py-3 text-sm font-black text-[#163300]">
        {actionLabel}
      </div>
    </button>
  )
}

export function SubmissionHelperCard({
  title,
  body,
}: {
  title: string
  body: ReactNode
}) {
  return (
    <div className="rounded-[24px] border border-[rgba(14,15,12,0.10)] bg-[#fbfcf8] p-5">
      <div className="text-sm font-black uppercase tracking-wide text-[#454745]">{title}</div>
      <div className="mt-3 text-sm font-semibold leading-6 text-[#454745]">{body}</div>
    </div>
  )
}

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
      <div className="grid grid-cols-2 gap-3">
        {(['upload', 'example'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={cn(
              'rounded-[22px] border px-5 py-3 text-sm font-black transition',
              tab === t
                ? 'border-[#163300] bg-[#9fe870] text-[#163300] shadow-[rgba(22,51,0,0.14)_0_14px_30px]'
                : 'border-[rgba(14,15,12,0.13)] bg-white text-[#454745] hover:border-[#9fe870] hover:bg-[#f2fde8] hover:text-[#0e0f0c]'
            )}
          >
            {t === 'upload' ? 'Upload PDF' : 'Try an example'}
          </button>
        ))}
      </div>

      {/* Upload tab */}
      {tab === 'upload' && (
        <button
          type="button"
          onClick={onUploadClick}
          className="flex w-full items-center justify-between gap-4 rounded-[22px] border border-dashed border-[rgba(14,15,12,0.24)] bg-[#fbfcf8] px-6 py-5 text-left transition hover:border-[#9fe870] hover:bg-[#f2fde8]"
        >
          <div className="flex min-w-0 items-center gap-4">
            <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#e2f6d5]">
              <UploadCloud className="size-5 text-[#163300]" />
            </div>
            <div className="min-w-0">
              {file && !selectedExample ? (
                <>
                  <p className="truncate text-base font-black text-[#0e0f0c]">{file.name}</p>
                  <p className="text-sm font-semibold text-[#454745]">
                    {(file.size / 1024 / 1024).toFixed(2)} MB · Click to replace
                  </p>
                </>
              ) : (
                <>
                  <p className="text-base font-black text-[#0e0f0c]">Upload your pitch deck</p>
                  <p className="text-sm font-semibold text-[#454745]">Click to browse or drop a PDF here</p>
                </>
              )}
            </div>
          </div>
          <div className="shrink-0 rounded-full bg-[#9fe870] px-5 py-2.5 text-sm font-black text-[#163300]">
            Choose PDF
          </div>
        </button>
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
                  'flex items-center gap-4 rounded-[22px] border px-5 py-3.5 transition',
                  isSelected
                    ? 'border-[#163300] bg-[#9fe870]'
                    : 'border-[rgba(14,15,12,0.12)] bg-white'
                )}
              >
                <div className="min-w-0 flex-1">
                  <p className={cn('text-sm font-black', isSelected ? 'text-[#163300]' : 'text-[#0e0f0c]')}>
                    {deck.label}
                  </p>
                  <p className={cn('text-xs font-semibold', isSelected ? 'text-[#163300]/70' : 'text-[#454745]')}>
                    {deck.description}
                  </p>
                </div>

                <a
                  href={`/examples/${deck.filename}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className={cn(
                    'shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-black transition',
                    isSelected
                      ? 'border-[#163300]/20 text-[#163300] hover:bg-[#163300]/10'
                      : 'border-[rgba(14,15,12,0.12)] text-[#454745] hover:border-[#163300] hover:text-[#163300]'
                  )}
                >
                  Preview
                </a>

                <button
                  type="button"
                  onClick={() => handleExampleSelect(deck)}
                  disabled={!!loadingExample}
                  className={cn(
                    'shrink-0 rounded-full px-3.5 py-1.5 text-xs font-black transition',
                    isSelected
                      ? 'bg-[#163300] text-[#9fe870]'
                      : 'bg-[#e2f6d5] text-[#163300] hover:bg-[#9fe870]'
                  )}
                >
                  {isLoading ? 'Loading…' : isSelected ? '✓ Selected' : 'Use this'}
                </button>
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
    ? { label: 'YouTube', color: 'bg-red-50 text-red-700' }
    : provider === 'loom'
      ? { label: 'Loom', color: 'bg-violet-50 text-violet-700' }
      : urlInput.startsWith('http')
        ? { label: 'Direct URL', color: 'bg-[#e2f6d5] text-[#163300]' }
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
      <div className="grid grid-cols-2 gap-3">
        {(['url', 'file'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => { setTab(t); onChange(null); setUrlInput(''); setAudioState({ phase: 'idle' }) }}
            className={cn(
              'rounded-[22px] border px-5 py-3 text-sm font-black transition',
              tab === t
                ? 'border-[#163300] bg-[#9fe870] text-[#163300] shadow-[rgba(22,51,0,0.14)_0_14px_30px]'
                : 'border-[rgba(14,15,12,0.13)] bg-white text-[#454745] hover:border-[#9fe870] hover:bg-[#f2fde8] hover:text-[#0e0f0c]'
            )}
          >
            {t === 'url' ? 'Paste a link' : 'Upload a file'}
          </button>
        ))}
      </div>

      {/* URL tab */}
      {tab === 'url' && (
        <div className="space-y-2 rounded-[22px] border border-dashed border-[rgba(14,15,12,0.24)] bg-[#fbfcf8] px-6 py-5">
          <div className="flex items-center gap-2">
            <Link2 className="size-4 shrink-0 text-[#454745]" />
            <span className="text-sm font-black text-[#0e0f0c]">Video URL</span>
            {providerBadge && (
              <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-black', providerBadge.color)}>
                {providerBadge.label}
              </span>
            )}
          </div>
          <input
            type="url"
            value={urlInput}
            onChange={(e) => handleUrlChange(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=… or https://www.loom.com/share/…"
            className="w-full rounded-[14px] border border-[rgba(14,15,12,0.14)] bg-white px-4 py-3 font-mono text-sm font-semibold text-[#0e0f0c] outline-none focus:border-[#9fe870] focus:ring-2 focus:ring-[#9fe870]/30"
          />
          <p className="text-xs font-semibold text-[#454745]">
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
            <button
              type="button"
              onClick={() => (document.querySelector('input[accept*="video"]') as HTMLInputElement | null)?.click()}
              className="flex w-full items-center justify-between gap-4 rounded-[22px] border border-dashed border-[rgba(14,15,12,0.24)] bg-[#fbfcf8] px-6 py-5 text-left transition hover:border-[#9fe870] hover:bg-[#f2fde8]"
            >
              <div className="flex min-w-0 items-center gap-4">
                <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#e2f6d5]">
                  <Film className="size-5 text-[#163300]" />
                </div>
                <div>
                  <p className="text-base font-black text-[#0e0f0c]">Upload your pitch video</p>
                  <p className="text-sm font-semibold text-[#454745]">mp4, mov, webm · audio extracted in browser</p>
                </div>
              </div>
              <div className="shrink-0 rounded-full bg-[#9fe870] px-5 py-2.5 text-sm font-black text-[#163300]">
                Choose file
              </div>
            </button>
          ) : (
            <div className="rounded-[22px] border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] px-6 py-5">
              {/* File row */}
              <div className="flex items-center gap-3">
                <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#e2f6d5]">
                  <Film className="size-5 text-[#163300]" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-black text-[#0e0f0c]">{currentFile.name}</p>
                  <p className="text-sm font-semibold text-[#454745]">
                    {(currentFile.size / 1024 / 1024).toFixed(1)} MB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={clearFile}
                  className="grid size-8 shrink-0 place-items-center rounded-full text-[#454745] hover:bg-[#e2e8e0] hover:text-[#0e0f0c]"
                  aria-label="Remove file"
                >
                  <X className="size-4" />
                </button>
              </div>

              {/* Audio extraction status */}
              <div className="mt-4 rounded-[16px] bg-white px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-[#0e0f0c]">Audio extraction</span>
                  <span className={cn(
                    'text-xs font-black',
                    audioState.phase === 'done' ? 'text-[#163300]'
                      : audioState.phase === 'error' ? 'text-red-500'
                        : 'text-[#454745]'
                  )}>
                    {audioState.phase === 'idle' && 'Pending'}
                    {audioState.phase === 'loading' && 'Loading ffmpeg…'}
                    {audioState.phase === 'extracting' && `${audioState.progress}%`}
                    {audioState.phase === 'done' && `Done · ${audioState.sizeKb} KB`}
                    {audioState.phase === 'error' && 'Failed — visual only'}
                  </span>
                </div>
                {audioState.phase === 'extracting' && (
                  <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[#e2e8e0]">
                    <div
                      className="h-full rounded-full bg-[#9fe870] transition-all duration-300"
                      style={{ width: `${audioState.progress}%` }}
                    />
                  </div>
                )}
                {audioState.phase === 'done' && (
                  <p className="mt-1 text-xs font-semibold text-[#454745]">
                    Audio track extracted. Whisper will transcribe speech; Gemini will read the slides.
                  </p>
                )}
                {audioState.phase === 'error' && (
                  <p className="mt-1 text-xs font-semibold text-[#454745]">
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

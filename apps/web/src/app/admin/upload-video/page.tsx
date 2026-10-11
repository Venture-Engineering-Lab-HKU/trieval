'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Film, Link2, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field } from '@/components/ui/field'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
import { createUploadAttempt } from '@/lib/workspace/uploads'
import { useRequireRole } from '@/hooks/use-require-role'
import { PageLoader } from '@/components/layout/page-loader'
import {
  SubmissionFormSection,
  SubmissionWizardPage,
  SubmissionWizardSidebar,
  SubmissionWizardSurface,
} from '@/components/submissions/submission-wizard'

type VideoSource = 'url' | 'file'

type AudioPhase = 'idle' | 'loading-ffmpeg' | 'extracting' | 'done' | 'error'

function safeFilePart(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

function isVideoFile(file: File) {
  return (
    file.type.startsWith('video/') ||
    /\.(mp4|mov|webm|m4v)$/i.test(file.name)
  )
}

function detectUrlProvider(url: string): 'youtube' | 'loom' | 'other' | null {
  try {
    const parsed = new URL(url)
    const host = parsed.hostname.toLowerCase()
    if (host.includes('youtube.com') || host === 'youtu.be') return 'youtube'
    if (host.includes('loom.com')) return 'loom'
    return 'other'
  } catch {
    return null
  }
}

export default function UploadVideoPage() {
  const router = useRouter()
  const { checking, authorized } = useRequireRole(['super_admin', 'admin'])
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [videoSource, setVideoSource] = useState<VideoSource>('url')
  const [submissionName, setSubmissionName] = useState('')
  const [videoUrl, setVideoUrl] = useState('')
  const [videoFile, setVideoFile] = useState<File | null>(null)
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null)
  const [audioPhase, setAudioPhase] = useState<AudioPhase>('idle')
  const [audioProgress, setAudioProgress] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const submissionInFlight = useRef(false)

  const urlProvider = detectUrlProvider(videoUrl)

  const handleFileSelect = async (file: File) => {
    if (!isVideoFile(file)) {
      toast.error('Choose a video file (mp4, mov, webm)')
      return
    }

    setVideoFile(file)
    setAudioBlob(null)
    setAudioProgress(0)

    // Extract audio in browser using ffmpeg.wasm
    try {
      setAudioPhase('loading-ffmpeg')
      const { extractAudioFromVideo } = await import('@/lib/media/audio-extractor')
      const blob = await extractAudioFromVideo(file, {
        onProgress: ({ phase, ratio }) => {
          if (phase === 'loading') setAudioPhase('loading-ffmpeg')
          else if (phase === 'extracting') {
            setAudioPhase('extracting')
            setAudioProgress(Math.round(ratio * 100))
          } else {
            setAudioPhase('done')
            setAudioProgress(100)
          }
        },
      })
      setAudioBlob(blob)
      setAudioPhase('done')
    } catch (err) {
      console.error('[upload-video] Audio extraction failed:', err)
      setAudioPhase('error')
      toast.error('Audio extraction failed — video will still be analyzed visually.')
    }
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()

    if (!submissionName.trim()) {
      toast.error('Add a submission name')
      return
    }

    if (videoSource === 'url' && !videoUrl.trim()) {
      toast.error('Paste a YouTube or Loom URL')
      return
    }

    if (videoSource === 'file' && !videoFile) {
      toast.error('Choose a video file')
      return
    }
    if (submissionInFlight.current) return
    submissionInFlight.current = true
    setSubmitting(true)
    const uploads = createUploadAttempt(supabase.storage.from('pitch-decks'))

    try {
      let body: Record<string, unknown>

      if (videoSource === 'url') {
        body = {
          source: 'url',
          video_url: videoUrl.trim(),
          submission_name: submissionName.trim(),
        }
      } else {
        // Upload video to Supabase Storage
        const ext = videoFile!.name.split('.').pop()?.toLowerCase() || 'mp4'
        toast.info('Uploading video...')
        const videoPath = await uploads.upload(`admin-uploads/videos/${Date.now()}-${safeFilePart(videoFile!.name)}.${ext}`, videoFile!)

        // Upload extracted audio if available
        let audioStoragePath: string | null = null
        const audioStorageBucket = 'pitch-decks'

        if (audioBlob) {
          toast.info('Uploading audio for transcription...')
          try {
            audioStoragePath = await uploads.upload(`admin-uploads/audio/${Date.now()}-${safeFilePart(videoFile!.name)}.mp3`, audioBlob, { contentType: 'audio/mpeg' }, false)
          } catch {
            toast.warning('Audio upload unavailable; continuing with the video only.')
          }
        }

        body = {
          source: 'upload',
          storage_path: videoPath,
          storage_bucket: 'pitch-decks',
          audio_storage_path: audioStoragePath,
          audio_storage_bucket: audioStoragePath ? audioStorageBucket : null,
          original_filename: videoFile!.name,
          mime_type: videoFile!.type || 'video/mp4',
          size_bytes: videoFile!.size,
          submission_name: submissionName.trim(),
        }
      }

      const payload = await uploads.persist<{ deck_id: string }>(() => authFetch('/api/decks/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }), 'deck_id', 'Could not create submission')

      const { deck_id } = payload

      // Kick off the video analysis pipeline in the background
      authFetch(`/api/decks/${deck_id}/analyze-video`, { method: 'POST' }).catch(() => { })

      toast.success('Video submission created — analysis started')
      router.push(`/admin/decks/${deck_id}/assign`)
    } catch (error) {
      let failure = error
      try { await uploads.fail(error) } catch (cleanupError) { failure = cleanupError }
      toast.error(failure instanceof Error ? failure.message : 'Could not create submission')
    } finally {
      submissionInFlight.current = false
      setSubmitting(false)
    }
  }

  if (checking) return <PageLoader label="Opening video upload" />
  if (!authorized) return null

  return (
    <SubmissionWizardPage
      sidebar={
        <SubmissionWizardSidebar
          eyebrow="Video pitch"
          title="Add a video pitch for analysis."
          description="Submit a YouTube link, a Loom recording, or upload a video file directly. The system extracts speech and visual content from both channels."
          steps={[
            { label: 'Choose source', detail: 'Paste a YouTube/Loom URL or upload an mp4, mov, or webm file.' },
            { label: 'Audio extraction', detail: 'For file uploads, audio is extracted in your browser before upload.' },
            { label: 'Pipeline analysis', detail: 'Whisper transcribes speech; Gemini reads slides and visual content.' },
            { label: 'Evaluation ready', detail: 'The combined evidence feeds into the rubric evaluation flow.' },
          ]}
        />
      }
    >
      <SubmissionWizardSurface
        eyebrow="Video submission"
        title="Upload video pitch"
        description="Supports YouTube, Loom, and direct video file uploads."
      >
        <form className="space-y-8" onSubmit={handleSubmit} aria-busy={submitting}>

          {/* Submission name */}
          <SubmissionFormSection title="Submission name">
            <Field label="Submission name" required>
              {(control) => <Input {...control}
                value={submissionName}
                onChange={(e) => setSubmissionName(e.target.value)}
                placeholder="Company or project name"
              />}
            </Field>
          </SubmissionFormSection>

          {/* Source selector */}
          <SubmissionFormSection title="Video source">
            <div role="group" aria-label="Video source" className="grid min-w-0 gap-3 @@sm:grid-cols-2">
              {(['url', 'file'] as const).map((option) => (
                <Button variant="outline"
                  key={option}
                  type="button"
                  onClick={() => setVideoSource(option)}
                  aria-pressed={videoSource === option}
                  className={`h-auto min-h-11 max-w-full items-start justify-start gap-4 whitespace-normal break-words rounded-[var(--radius-control)] p-4 text-left ${videoSource === option
                    ? 'border-primary bg-primary'
                    : 'border-border bg-muted/40 hover:border-primary hover:bg-success-surface'
                    }`}
                >
                  {option === 'url' ? (
                    <Link2 className="size-6 shrink-0" />
                  ) : (
                    <Upload className="size-6 shrink-0" />
                  )}
                  <div>
                    <div className="text-base font-semibold">
                      {option === 'url' ? 'YouTube / Loom URL' : 'Upload file'}
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-muted-foreground">
                      {option === 'url'
                        ? 'Paste a public video URL'
                        : 'mp4, mov, or webm — audio extracted in browser'}
                    </div>
                  </div>
                </Button>
              ))}
            </div>
          </SubmissionFormSection>

          {/* URL input */}
          {videoSource === 'url' && (
            <SubmissionFormSection
              title="Video URL"
              description={
                urlProvider === 'youtube'
                  ? 'YouTube detected — Gemini will analyze natively.'
                  : urlProvider === 'loom'
                    ? 'Loom detected — transcript and CDN URL will be fetched automatically.'
                    : urlProvider === 'other'
                      ? 'Custom URL detected — video will be downloaded and analyzed.'
                      : 'Paste a YouTube, Loom, or direct video URL.'
              }
            >
              <Field label="Video URL">
                {(control) => <Input {...control}
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=... or https://www.loom.com/share/..."
                  type="url"
                />}
              </Field>
            </SubmissionFormSection>
          )}

          {/* File upload */}
          {videoSource === 'file' && (
            <SubmissionFormSection
              title="Video file"
              description="The browser prepares the audio track before upload. The stored video is used by the existing analysis pipeline."
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) handleFileSelect(f)
                }}
              />

              {videoFile ? (
                <div className="rounded-[var(--radius-panel)] border border-border bg-muted/40 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Film className="size-6 shrink-0 text-muted-foreground" />
                      <div>
                        <div className="break-words font-semibold">{videoFile.name}</div>
                        <div className="mt-0.5 text-sm font-semibold text-muted-foreground">
                          {(videoFile.size / 1024 / 1024).toFixed(1)} MB
                        </div>
                      </div>
                    </div>
                    <Button variant="outline"
                      type="button"
                      onClick={() => {
                        setVideoFile(null)
                        setAudioBlob(null)
                        setAudioPhase('idle')
                        if (fileInputRef.current) fileInputRef.current.value = ''
                      }}
                      className="shrink-0"
                      aria-label={`Remove ${videoFile.name}`}
                      size="icon"
                    >
                      <X className="size-5" />
                    </Button>
                  </div>

                  {/* Audio extraction status */}
                  <div role="status" aria-live="polite" className="mt-4 rounded-[var(--radius-control)] bg-card p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">Audio extraction</span>
                      <span
                        className={`text-xs font-semibold uppercase ${audioPhase === 'done'
                          ? 'text-success'
                          : audioPhase === 'error'
                            ? 'text-destructive'
                            : 'text-muted-foreground'
                          }`}
                      >
                        {audioPhase === 'idle'
                          ? 'Pending'
                          : audioPhase === 'loading-ffmpeg'
                            ? 'Loading...'
                            : audioPhase === 'extracting'
                              ? `${audioProgress}%`
                              : audioPhase === 'done'
                                ? `Done · ${audioBlob ? (audioBlob.size / 1024).toFixed(0) + ' KB' : ''}`
                                : 'Failed (visual analysis only)'}
                      </span>
                    </div>
                    {audioPhase === 'extracting' && (
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary transition-all"
                          style={{ width: `${audioProgress}%` }}
                        />
                      </div>
                    )}
                    {audioPhase === 'error' && (
                      <p className="mt-2 text-xs font-semibold text-muted-foreground">
                        Audio extraction failed. The video will still be analyzed visually by Gemini.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <Button variant="outline"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-auto min-h-28 w-full flex-col whitespace-normal border-dashed p-5 text-center"
                >
                  <Upload className="size-8 text-muted-foreground" />
                  <span className="text-base font-semibold">Click to choose a video file</span>
                  <span className="text-sm font-semibold text-muted-foreground">mp4, mov, webm</span>
                </Button>
              )}
            </SubmissionFormSection>
          )}

          {/* Submit */}
          <div className="flex min-w-0 flex-wrap items-center gap-3 border-t border-border pt-4">
            <Button
              type="submit"
              disabled={
                submitting ||
                (videoSource === 'file' && (!videoFile || audioPhase === 'extracting' || audioPhase === 'loading-ffmpeg'))
              }
            >
              {submitting ? 'Creating...' : 'Create submission'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push('/admin/submissions')}
            >
              Cancel
            </Button>
            {videoSource === 'file' && audioPhase === 'extracting' && (
              <span className="text-sm font-semibold text-muted-foreground">
                Extracting audio… {audioProgress}%
              </span>
            )}
          </div>
        </form>
      </SubmissionWizardSurface>
    </SubmissionWizardPage>
  )
}

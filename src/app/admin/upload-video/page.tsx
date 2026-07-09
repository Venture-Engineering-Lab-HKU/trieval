'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Film, Link2, Upload, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { supabase } from '@/lib/supabase'
import { authFetch } from '@/lib/api-client'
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

    setSubmitting(true)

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
        const videoPath = `admin-uploads/videos/${Date.now()}-${safeFilePart(videoFile!.name)}.${ext}`

        toast.info('Uploading video...')
        const { error: videoUploadError } = await supabase.storage
          .from('pitch-decks')
          .upload(videoPath, videoFile!)

        if (videoUploadError) throw new Error(videoUploadError.message)

        // Upload extracted audio if available
        let audioStoragePath: string | null = null
        const audioStorageBucket = 'pitch-decks'

        if (audioBlob) {
          const audioPath = `admin-uploads/audio/${Date.now()}-${safeFilePart(videoFile!.name)}.mp3`
          toast.info('Uploading audio for transcription...')
          const { error: audioUploadError } = await supabase.storage
            .from('pitch-decks')
            .upload(audioPath, audioBlob, { contentType: 'audio/mpeg' })

          if (!audioUploadError) {
            audioStoragePath = audioPath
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

      const res = await authFetch('/api/decks/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })

      const payload = await res.json().catch(() => ({}))

      if (!res.ok) throw new Error(payload.error || 'Could not create submission')

      const { deck_id } = payload

      // Kick off the video analysis pipeline in the background
      authFetch(`/api/decks/${deck_id}/analyze-video`, { method: 'POST' }).catch(() => {})

      toast.success('Video submission created — analysis started')
      router.push(`/admin/decks/${deck_id}/assign`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not create submission')
    } finally {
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
        <form className="space-y-8" onSubmit={handleSubmit}>

          {/* Submission name */}
          <SubmissionFormSection title="Submission name">
            <Input
              value={submissionName}
              onChange={(e) => setSubmissionName(e.target.value)}
              placeholder="Company or project name"
              required
              className="h-14 rounded-2xl px-5 text-base font-semibold"
            />
          </SubmissionFormSection>

          {/* Source selector */}
          <SubmissionFormSection title="Video source">
            <div className="grid gap-3 sm:grid-cols-2">
              {(['url', 'file'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setVideoSource(option)}
                  className={`flex items-center gap-4 rounded-[22px] border p-5 text-left transition ${
                    videoSource === option
                      ? 'border-[#163300] bg-[#9fe870]'
                      : 'border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] hover:border-[#9fe870] hover:bg-[#f2fde8]'
                  }`}
                >
                  {option === 'url' ? (
                    <Link2 className="size-6 shrink-0" />
                  ) : (
                    <Upload className="size-6 shrink-0" />
                  )}
                  <div>
                    <div className="text-base font-black">
                      {option === 'url' ? 'YouTube / Loom URL' : 'Upload file'}
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-[#454745]">
                      {option === 'url'
                        ? 'Paste a public video URL'
                        : 'mp4, mov, or webm — audio extracted in browser'}
                    </div>
                  </div>
                </button>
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
              <Input
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=... or https://www.loom.com/share/..."
                type="url"
                className="h-14 rounded-2xl px-5 font-mono text-sm"
              />
            </SubmissionFormSection>
          )}

          {/* File upload */}
          {videoSource === 'file' && (
            <SubmissionFormSection
              title="Video file"
              description="The audio track is extracted in your browser before upload. No video processing happens on the server."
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
                <div className="rounded-[22px] border border-[rgba(14,15,12,0.12)] bg-[#fbfcf8] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Film className="size-6 shrink-0 text-[#454745]" />
                      <div>
                        <div className="font-black">{videoFile.name}</div>
                        <div className="mt-0.5 text-sm font-semibold text-[#454745]">
                          {(videoFile.size / 1024 / 1024).toFixed(1)} MB
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setVideoFile(null)
                        setAudioBlob(null)
                        setAudioPhase('idle')
                        if (fileInputRef.current) fileInputRef.current.value = ''
                      }}
                      className="text-[#454745] hover:text-[#0e0f0c]"
                      aria-label="Remove file"
                    >
                      <X className="size-5" />
                    </button>
                  </div>

                  {/* Audio extraction status */}
                  <div className="mt-4 rounded-[16px] bg-white p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-black">Audio extraction</span>
                      <span
                        className={`text-xs font-black uppercase ${
                          audioPhase === 'done'
                            ? 'text-[#163300]'
                            : audioPhase === 'error'
                              ? 'text-red-500'
                              : 'text-[#454745]'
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
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#e2e8e0]">
                        <div
                          className="h-full rounded-full bg-[#9fe870] transition-all"
                          style={{ width: `${audioProgress}%` }}
                        />
                      </div>
                    )}
                    {audioPhase === 'error' && (
                      <p className="mt-2 text-xs font-semibold text-[#454745]">
                        Audio extraction failed. The video will still be analyzed visually by Gemini.
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex w-full flex-col items-center justify-center gap-3 rounded-[22px] border-2 border-dashed border-[rgba(14,15,12,0.18)] bg-[#fbfcf8] p-10 transition hover:border-[#9fe870] hover:bg-[#f2fde8]"
                >
                  <Upload className="size-8 text-[#454745]" />
                  <span className="text-base font-black">Click to choose a video file</span>
                  <span className="text-sm font-semibold text-[#454745]">mp4, mov, webm — max 2 GB</span>
                </button>
              )}
            </SubmissionFormSection>
          )}

          {/* Submit */}
          <div className="sticky bottom-0 z-10 -mx-7 -mb-7 mt-2 flex flex-wrap items-center gap-3 border-t border-[rgba(14,15,12,0.10)] bg-white px-7 py-5 md:-mx-10 md:-mb-10 md:px-10 xl:-mx-12 xl:-mb-12 xl:px-12">
            <Button
              type="submit"
              disabled={
                submitting ||
                (videoSource === 'file' && (!videoFile || audioPhase === 'extracting' || audioPhase === 'loading-ffmpeg'))
              }
              className="h-12 px-8 text-base"
            >
              {submitting ? 'Creating...' : 'Create submission'}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => router.push('/admin/submissions')}
              className="h-12 px-8 text-base"
            >
              Cancel
            </Button>
            {videoSource === 'file' && audioPhase === 'extracting' && (
              <span className="text-sm font-semibold text-[#454745]">
                Extracting audio… {audioProgress}%
              </span>
            )}
          </div>
        </form>
      </SubmissionWizardSurface>
    </SubmissionWizardPage>
  )
}

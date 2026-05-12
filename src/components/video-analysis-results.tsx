'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp, Mic, Eye, Layers } from 'lucide-react'
import type { VideoAnalysisNormalizedOutput, VideoTranscript } from '@/lib/types'

type VideoAnalysisResultsProps = {
  normalizedOutput: VideoAnalysisNormalizedOutput
  transcript: VideoTranscript | null
  visualRaw?: VideoAnalysisNormalizedOutput | null
  modelUsed: string
}

const PROVIDER_LABELS: Record<string, string> = {
  'groq-whisper': 'Groq Whisper (whisper-large-v3-turbo)',
  'openai-whisper': 'OpenAI Whisper (whisper-1)',
  'youtube-captions': 'YouTube Captions',
  'loom-native': 'Loom Auto-Transcript',
  'gemini-audio': 'Gemini Audio',
  none: 'None',
}

function Section({
  icon,
  title,
  badge,
  defaultOpen = false,
  children,
}: {
  icon: React.ReactNode
  title: string
  badge?: string
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="overflow-hidden rounded-[22px] border border-[rgba(14,15,12,0.10)] bg-white">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-4 px-6 py-5"
      >
        <div className="flex items-center gap-3">
          <div className="grid size-9 place-items-center rounded-full bg-[#f2fde8] text-[#163300]">
            {icon}
          </div>
          <span className="text-base font-black">{title}</span>
          {badge && (
            <span className="rounded-full bg-[#e2f6d5] px-2.5 py-0.5 text-xs font-black text-[#163300]">
              {badge}
            </span>
          )}
        </div>
        {open ? <ChevronUp className="size-4 shrink-0 text-[#454745]" /> : <ChevronDown className="size-4 shrink-0 text-[#454745]" />}
      </button>

      {open && <div className="border-t border-[rgba(14,15,12,0.08)] px-6 pb-6 pt-5">{children}</div>}
    </div>
  )
}

function Field({ label, value }: { label: string; value: string }) {
  if (!value || value === 'Not stated') return null
  return (
    <div>
      <div className="text-xs font-black uppercase tracking-wide text-[#454745]">{label}</div>
      <div className="mt-1 text-sm font-semibold leading-6 text-[#0e0f0c]">{value}</div>
    </div>
  )
}

function BulletList({ label, items }: { label: string; items: string[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <div className="text-xs font-black uppercase tracking-wide text-[#454745]">{label}</div>
      <ul className="mt-1 space-y-1">
        {items.map((item, i) => (
          <li key={i} className="flex gap-2 text-sm font-semibold leading-6 text-[#0e0f0c]">
            <span className="mt-2 size-1.5 shrink-0 rounded-full bg-[#9fe870]" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  )
}

function TranscriptView({ transcript }: { transcript: VideoTranscript }) {
  const label = PROVIDER_LABELS[transcript.provider] ?? transcript.provider
  const hasSegments = transcript.segments && transcript.segments.length > 0

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <span className="rounded-full bg-[#e2f6d5] px-3 py-1 text-xs font-black text-[#163300]">
          {label}
        </span>
        {hasSegments && (
          <span className="text-xs font-semibold text-[#454745]">
            {transcript.segments!.length} segments
          </span>
        )}
      </div>

      {hasSegments ? (
        <div className="max-h-96 overflow-y-auto rounded-[16px] bg-[#fbfcf8] p-4">
          <div className="space-y-2">
            {transcript.segments!.map((seg, i) => {
              const start = seg.start >= 60
                ? `${Math.floor(seg.start / 60)}:${String(Math.round(seg.start % 60)).padStart(2, '0')}`
                : `0:${String(Math.round(seg.start)).padStart(2, '0')}`
              return (
                <div key={i} className="flex gap-3 text-sm">
                  <span className="w-10 shrink-0 font-mono text-xs font-bold text-[#454745] pt-0.5">{start}</span>
                  <span className="font-semibold leading-6 text-[#0e0f0c]">{seg.text}</span>
                </div>
              )
            })}
          </div>
        </div>
      ) : (
        <p className="rounded-[16px] bg-[#fbfcf8] p-4 text-sm font-semibold leading-7 text-[#0e0f0c]">
          {transcript.text}
        </p>
      )}
    </div>
  )
}

function VisualOutputView({ output }: { output: VideoAnalysisNormalizedOutput }) {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Summary" value={output.summary} />
      <Field label="Problem" value={output.problem} />
      <Field label="Solution" value={output.solution} />
      <Field label="Target Customer" value={output.target_customer} />
      <Field label="Business Model" value={output.business_model} />
      <Field label="Traction" value={output.traction} />
      <Field label="Market" value={output.market} />
      <Field label="Team" value={output.team} />
      <BulletList label="Strengths" items={output.strengths} />
      <BulletList label="Risks" items={output.risks} />
      <BulletList label="Delivery Notes" items={output.delivery_notes} />
      <BulletList label="Unanswered Questions" items={output.unanswered_questions} />
      {output.evidence_timestamps.length > 0 && (
        <div className="sm:col-span-2">
          <div className="text-xs font-black uppercase tracking-wide text-[#454745]">Evidence Timestamps</div>
          <div className="mt-2 space-y-1.5">
            {output.evidence_timestamps.map((ts, i) => (
              <div key={i} className="flex gap-3 text-sm">
                <span className="w-10 shrink-0 font-mono text-xs font-bold text-[#454745] pt-0.5">{ts.timestamp}</span>
                <span className="font-semibold leading-6 text-[#0e0f0c]">{ts.observation}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function VideoAnalysisResults({
  normalizedOutput,
  transcript,
  visualRaw,
  modelUsed,
}: VideoAnalysisResultsProps) {
  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-black">Video Analysis</h3>
        <span className="text-xs font-semibold text-[#454745]">{modelUsed}</span>
      </div>

      {/* Speech channel */}
      <Section
        icon={<Mic className="size-4" />}
        title="Speech Transcript"
        badge={transcript ? PROVIDER_LABELS[transcript.provider] ?? transcript.provider : 'No transcript'}
        defaultOpen={!!transcript}
      >
        {transcript ? (
          <TranscriptView transcript={transcript} />
        ) : (
          <p className="text-sm font-semibold text-[#454745]">
            No transcript available. Gemini&apos;s built-in audio understanding is used in the combined analysis below.
          </p>
        )}
      </Section>

      {/* Visual channel */}
      {visualRaw && (
        <Section icon={<Eye className="size-4" />} title="Visual Analysis (Gemini)" defaultOpen={false}>
          <VisualOutputView output={visualRaw} />
        </Section>
      )}

      {/* Combined synthesis */}
      <Section
        icon={<Layers className="size-4" />}
        title="Combined Analysis"
        badge={transcript ? 'Whisper + Gemini' : 'Gemini only'}
        defaultOpen
      >
        <VisualOutputView output={normalizedOutput} />
      </Section>
    </div>
  )
}

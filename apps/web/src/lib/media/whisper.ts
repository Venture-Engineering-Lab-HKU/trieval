import type { VideoTranscript, VideoTranscriptSegment } from '../types'

type WhisperProvider = 'groq' | 'openai'

type TranscribeOptions = {
  provider?: WhisperProvider
  language?: string
}

type GroqTranscriptionWord = {
  word: string
  start: number
  end: number
}

type GroqVerboseTranscription = {
  text: string
  words?: GroqTranscriptionWord[]
  segments?: Array<{ start: number; end: number; text: string }>
}

let groqClientPromise: Promise<import('groq-sdk').default> | null = null
let openaiClientPromise: Promise<import('openai').default> | null = null

async function getGroqClient() {
  if (!groqClientPromise) {
    groqClientPromise = import('groq-sdk').then(({ default: Groq }) => new Groq({ apiKey: process.env.GROQ_API_KEY }))
  }
  return groqClientPromise
}

async function getOpenAIClient() {
  if (!openaiClientPromise) {
    openaiClientPromise = import('openai').then(({ default: OpenAI }) => new OpenAI({ apiKey: process.env.OPENAI_API_KEY }))
  }
  return openaiClientPromise
}

function resolveProvider(): WhisperProvider {
  const env = process.env.WHISPER_PROVIDER?.toLowerCase()
  if (env === 'openai') return 'openai'
  return 'groq'
}

function buildSegmentsFromGroq(result: GroqVerboseTranscription): VideoTranscriptSegment[] {
  if (result.segments && result.segments.length > 0) {
    return result.segments.map((s) => ({ start: s.start, end: s.end, text: s.text.trim() }))
  }
  return []
}

async function transcribeWithGroq(file: File, language?: string): Promise<VideoTranscript> {
  const groq = await getGroqClient()

  const result = (await groq.audio.transcriptions.create({
    file,
    model: 'whisper-large-v3-turbo',
    response_format: 'verbose_json',
    ...(language ? { language } : {}),
  })) as GroqVerboseTranscription

  return {
    text: result.text.trim(),
    provider: 'groq-whisper',
    model: 'whisper-large-v3-turbo',
    segments: buildSegmentsFromGroq(result),
  }
}

async function transcribeWithOpenAI(file: File, language?: string): Promise<VideoTranscript> {
  const openai = await getOpenAIClient()

  const result = await openai.audio.transcriptions.create({
    file,
    model: 'whisper-1',
    response_format: 'verbose_json',
    timestamp_granularities: ['segment'],
    ...(language ? { language } : {}),
  })

  const segments: VideoTranscriptSegment[] =
    (result as unknown as { segments?: Array<{ start: number; end: number; text: string }> }).segments?.map((s) => ({
      start: s.start,
      end: s.end,
      text: s.text.trim(),
    })) ?? []

  return {
    text: result.text.trim(),
    provider: 'openai-whisper',
    model: 'whisper-1',
    segments,
  }
}

/**
 * Transcribe a local audio Blob/File.
 * Tries Groq first (fast, cheap), falls back to OpenAI on failure.
 * Pass `provider` to force a specific provider.
 */
export async function transcribeAudio(audioFile: File, opts: TranscribeOptions = {}): Promise<VideoTranscript> {
  const primary = opts.provider ?? resolveProvider()

  if (primary === 'groq') {
    try {
      return await transcribeWithGroq(audioFile, opts.language)
    } catch (err) {
      console.warn('[whisper] Groq transcription failed, falling back to OpenAI:', err)
      return await transcribeWithOpenAI(audioFile, opts.language)
    }
  }

  // openai primary
  try {
    return await transcribeWithOpenAI(audioFile, opts.language)
  } catch (err) {
    console.warn('[whisper] OpenAI transcription failed, falling back to Groq:', err)
    return await transcribeWithGroq(audioFile, opts.language)
  }
}

/**
 * Transcribe audio from a URL (Supabase signed URL or any public HTTPS URL).
 * Downloads the file first, then sends to Whisper.
 * The downloaded audio must be ≤25 MB — use extracted MP3s, not raw video files.
 */
export async function transcribeFromUrl(url: string, opts: TranscribeOptions = {}): Promise<VideoTranscript> {
  const response = await fetch(url)

  if (!response.ok) {
    throw new Error(`Failed to fetch audio from URL for transcription (HTTP ${response.status})`)
  }

  const contentType = response.headers.get('content-type') || 'audio/mpeg'
  const buffer = await response.arrayBuffer()
  const sizeBytes = buffer.byteLength
  const sizeMb = sizeBytes / (1024 * 1024)

  if (sizeMb > 24.5) {
    throw new Error(
      `Audio file is ${sizeMb.toFixed(1)} MB — too large for Whisper (25 MB limit). ` +
        'Extract a lower-bitrate audio track before transcribing.'
    )
  }

  const extension = contentType.includes('mp4') ? 'mp4' : contentType.includes('wav') ? 'wav' : 'mp3'
  const file = new File([buffer], `audio.${extension}`, { type: contentType })

  return transcribeAudio(file, opts)
}

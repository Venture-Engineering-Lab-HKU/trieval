import type { VideoTranscript, VideoTranscriptSegment } from '../types'

type LoomAdapterResult = {
  cdnUrl: string
  transcript: VideoTranscript | null
}

const LOOM_GRAPHQL_URL = 'https://www.loom.com/api/graphql'

// Common headers that make Loom's internal API accept the request
const LOOM_HEADERS = {
  'content-type': 'application/json',
  'x-loom-request-source': 'loom_web',
  'accept': 'application/json',
  'user-agent':
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
}

function extractLoomVideoId(url: string): string | null {
  try {
    const parsed = new URL(url)
    if (!parsed.hostname.includes('loom.com')) return null
    // handles /share/{id} and /share/{id}?... and /embed/{id}
    const match = parsed.pathname.match(/\/(?:share|embed)\/([a-f0-9]{32})/i)
    return match?.[1] ?? null
  } catch {
    return null
  }
}

// ─── VTT transcript fetch ─────────────────────────────────────────────────────

type VttCue = { start: number; end: number; text: string }

function parseVttTime(ts: string): number {
  const parts = ts.split(':').map(Number)
  if (parts.length === 3) {
    const [h, m, s] = parts
    return h * 3600 + m * 60 + s
  }
  if (parts.length === 2) {
    const [m, s] = parts
    return m * 60 + s
  }
  return 0
}

function parseVtt(vttText: string): VttCue[] {
  const cues: VttCue[] = []
  const blocks = vttText.split(/\n\n+/)

  for (const block of blocks) {
    const lines = block.trim().split('\n')
    const timingLine = lines.find((l) => l.includes('-->'))
    if (!timingLine) continue

    const [startStr, endStr] = timingLine.split('-->').map((s) => s.trim())
    const textLines = lines.filter((l) => !l.includes('-->') && !l.match(/^\d+$/) && l !== 'WEBVTT')
    const text = textLines.join(' ').trim()

    if (!text) continue

    cues.push({
      start: parseVttTime(startStr.split(' ')[0]),
      end: parseVttTime(endStr.split(' ')[0]),
      text,
    })
  }

  return cues
}

async function fetchLoomVttTranscript(videoId: string): Promise<VideoTranscript | null> {
  const vttUrl = `https://cdn.loom.com/sessions/transcripts/${videoId}.vtt`

  try {
    const res = await fetch(vttUrl, { headers: { 'user-agent': LOOM_HEADERS['user-agent'] } })

    if (!res.ok) return null

    const vttText = await res.text()

    if (!vttText.startsWith('WEBVTT')) return null

    const cues = parseVtt(vttText)

    if (cues.length === 0) return null

    const segments: VideoTranscriptSegment[] = cues.map((c) => ({
      start: c.start,
      end: c.end,
      text: c.text,
    }))

    return {
      text: segments.map((s) => s.text).join(' '),
      provider: 'loom-native',
      model: 'loom-auto-transcript',
      segments,
    }
  } catch {
    return null
  }
}

// ─── GraphQL CDN URL fetch ────────────────────────────────────────────────────

const VIDEO_SOURCE_QUERY = `
  query FetchVideoSource($videoId: ID!) {
    getVideo(videoId: $videoId) {
      id
      raw_video_url
      transcoded_video_url
    }
  }
`

async function fetchLoomCdnUrl(videoId: string): Promise<string | null> {
  try {
    const res = await fetch(LOOM_GRAPHQL_URL, {
      method: 'POST',
      headers: LOOM_HEADERS,
      body: JSON.stringify({ query: VIDEO_SOURCE_QUERY, variables: { videoId } }),
    })

    if (!res.ok) return null

    const json = (await res.json()) as {
      data?: { getVideo?: { raw_video_url?: string; transcoded_video_url?: string } }
    }

    const video = json?.data?.getVideo
    return video?.transcoded_video_url ?? video?.raw_video_url ?? null
  } catch {
    return null
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Fetches a Loom video's CDN URL and native transcript for a public share URL.
 *
 * Transcript is fetched via the CDN VTT endpoint (most stable path).
 * CDN URL is fetched via Loom's internal GraphQL (may break on Loom API changes).
 *
 * Throws when the video is private, password-protected, or the CDN URL cannot
 * be obtained — callers should surface this to the user with a clear message.
 */
export async function getLoomVideoInfo(loomUrl: string): Promise<LoomAdapterResult> {
  const videoId = extractLoomVideoId(loomUrl)

  if (!videoId) {
    throw new Error('Invalid Loom URL. Expected format: https://www.loom.com/share/{id}')
  }

  // Run VTT transcript fetch and CDN URL fetch in parallel
  const [transcript, cdnUrl] = await Promise.all([
    fetchLoomVttTranscript(videoId),
    fetchLoomCdnUrl(videoId),
  ])

  if (!cdnUrl) {
    throw new Error(
      'Could not retrieve the Loom video URL. The video may be private or password-protected. ' +
        'Please make the video public or upload the file directly instead.'
    )
  }

  return { cdnUrl, transcript }
}

/**
 * Returns true if the URL looks like a Loom share link.
 */
export function isLoomUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.hostname.includes('loom.com')
  } catch {
    return false
  }
}

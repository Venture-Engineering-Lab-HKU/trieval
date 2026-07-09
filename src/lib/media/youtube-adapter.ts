import type { VideoTranscript, VideoTranscriptSegment } from '../types'

type YoutubeTranscriptItem = {
  text: string
  duration: number
  offset: number
  lang?: string
}

function extractVideoId(url: string): string | null {
  try {
    const parsed = new URL(url)
    const hostname = parsed.hostname.toLowerCase()

    if (hostname === 'youtu.be') {
      return parsed.pathname.split('/').filter(Boolean)[0] ?? null
    }

    if (hostname.endsWith('youtube.com')) {
      return parsed.searchParams.get('v')
    }
  } catch {
    // not a valid URL
  }

  return null
}

/**
 * Fetch the transcript for a public YouTube video using the youtube-transcript
 * package (no API key, uses YouTube's internal Innertube captions endpoint).
 *
 * Returns null when:
 * - Captions are disabled on the video
 * - The video is private / unavailable
 * - The youtube-transcript package fails for any reason
 *
 * The caller should treat null as "fall back to Gemini audio understanding".
 */
export async function getYouTubeTranscript(videoUrl: string): Promise<VideoTranscript | null> {
  const videoId = extractVideoId(videoUrl)

  if (!videoId) {
    return null
  }

  try {
    const { YoutubeTranscript } = await import('youtube-transcript')
    const items: YoutubeTranscriptItem[] = await YoutubeTranscript.fetchTranscript(videoId)

    if (!items || items.length === 0) {
      return null
    }

    const segments: VideoTranscriptSegment[] = items.map((item) => ({
      start: item.offset / 1000,
      end: (item.offset + item.duration) / 1000,
      text: item.text.trim(),
    }))

    const text = segments.map((s) => s.text).join(' ')

    return {
      text,
      provider: 'youtube-captions',
      model: 'youtube-innertube',
      segments,
    }
  } catch (err) {
    console.warn('[youtube-adapter] Transcript fetch failed (captions may be disabled):', err)
    return null
  }
}

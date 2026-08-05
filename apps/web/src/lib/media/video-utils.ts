import type {
  VideoAnalysisNormalizedOutput,
  VideoEvidenceTimestamp,
  VideoProvider,
} from '../types'

const DIRECT_VIDEO_EXTENSION_REGEX = /\.(mp4|mov|webm|m4v)$/i

function cleanString(value: unknown, fallback = 'Not stated'): string {
  if (typeof value !== 'string') return fallback
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : fallback
}

function cleanStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return []

  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter((item) => item.length > 0)
}

function cleanTimestampArray(value: unknown): VideoEvidenceTimestamp[] {
  if (!Array.isArray(value)) return []

  return value
    .map((item) => {
      if (!item || typeof item !== 'object') return null

      const candidate = item as { timestamp?: unknown; observation?: unknown }
      const timestamp = cleanString(candidate.timestamp, '').trim()
      const observation = cleanString(candidate.observation, '').trim()

      if (!timestamp || !observation) return null

      return {
        timestamp,
        observation,
      }
    })
    .filter((item): item is VideoEvidenceTimestamp => Boolean(item))
}

export function normalizeVideoUrl(rawUrl: string): string {
  let parsed: URL

  try {
    parsed = new URL(rawUrl.trim())
  } catch {
    throw new Error('Enter a valid video URL')
  }

  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http and https video URLs are supported')
  }

  parsed.hash = ''

  const hostname = parsed.hostname.toLowerCase()

  if (hostname === 'youtu.be') {
    const videoId = parsed.pathname.split('/').filter(Boolean)[0]
    if (!videoId) {
      throw new Error('Invalid YouTube URL')
    }

    return `https://www.youtube.com/watch?v=${videoId}`
  }

  if (hostname.endsWith('youtube.com')) {
    const videoId = parsed.searchParams.get('v')
    if (!videoId) {
      throw new Error('YouTube URL is missing the video identifier')
    }

    return `https://www.youtube.com/watch?v=${videoId}`
  }

  return parsed.toString()
}

export function detectVideoProvider(normalizedUrl: string): VideoProvider {
  let parsed: URL

  try {
    parsed = new URL(normalizedUrl)
  } catch {
    return 'generic'
  }

  const hostname = parsed.hostname.toLowerCase()
  const pathname = parsed.pathname.toLowerCase()

  if (hostname.includes('youtube.com') || hostname === 'youtu.be') {
    return 'youtube'
  }

  if (hostname.includes('loom.com')) {
    return 'loom'
  }

  if (hostname.includes('vimeo.com')) {
    return 'vimeo'
  }

  if (DIRECT_VIDEO_EXTENSION_REGEX.test(pathname)) {
    return 'direct'
  }

  return 'generic'
}

export function isSupportedExternalVideoProvider(provider: VideoProvider): boolean {
  return provider === 'youtube' || provider === 'direct'
}

export function normalizeVideoAnalysisOutput(input: unknown): VideoAnalysisNormalizedOutput {
  const record = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}

  return {
    summary: cleanString(record.summary),
    problem: cleanString(record.problem),
    solution: cleanString(record.solution),
    target_customer: cleanString(record.target_customer),
    business_model: cleanString(record.business_model),
    traction: cleanString(record.traction),
    team: cleanString(record.team),
    market: cleanString(record.market),
    strengths: cleanStringArray(record.strengths),
    risks: cleanStringArray(record.risks),
    delivery_notes: cleanStringArray(record.delivery_notes),
    unanswered_questions: cleanStringArray(record.unanswered_questions),
    evidence_timestamps: cleanTimestampArray(record.evidence_timestamps),
  }
}

function formatBulletedSection(title: string, items: string[]): string {
  if (items.length === 0) {
    return `${title}: Not stated`
  }

  return `${title}:\n${items.map((item) => `- ${item}`).join('\n')}`
}

export function formatVideoEvidenceText(output: VideoAnalysisNormalizedOutput): string {
  const timestampSection =
    output.evidence_timestamps.length === 0
      ? 'Evidence Timestamps: Not stated'
      : `Evidence Timestamps:\n${output.evidence_timestamps
          .map((item) => `- ${item.timestamp}: ${item.observation}`)
          .join('\n')}`

  return [
    'VIDEO PITCH EVIDENCE PACKAGE',
    `Summary: ${output.summary}`,
    `Problem: ${output.problem}`,
    `Solution: ${output.solution}`,
    `Target Customer: ${output.target_customer}`,
    `Business Model: ${output.business_model}`,
    `Traction: ${output.traction}`,
    `Team: ${output.team}`,
    `Market: ${output.market}`,
    formatBulletedSection('Strengths', output.strengths),
    formatBulletedSection('Risks', output.risks),
    formatBulletedSection('Delivery Notes', output.delivery_notes),
    formatBulletedSection('Unanswered Questions', output.unanswered_questions),
    timestampSection,
  ].join('\n\n')
}

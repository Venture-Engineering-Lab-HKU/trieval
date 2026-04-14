import { normalizeVideoUrl } from '@/lib/video-utils'
import type { DeckContentType, DeckSourceType } from '@/lib/types'

export type UploadVersion = 'before' | 'after'
export type SubmissionQueueStatus =
  | 'pending'
  | 'uploading'
  | 'processing'
  | 'success'
  | 'failed'

export type SubmissionSourceKind = 'file' | 'link'

export type SubmissionQueueItem = {
  id: string
  contentType: DeckContentType
  sourceType: DeckSourceType
  sourceKind: SubmissionSourceKind
  version: UploadVersion
  teamName: string
  sourceLabel: string
  status: SubmissionQueueStatus
  file?: File
  url?: string
  normalizedUrl?: string
  mimeType?: string
  originalFilename?: string
  deckId?: string
  error?: string
}

const VIDEO_FILE_EXTENSION_REGEX = /\.(mp4|mov|webm|m4v)$/i
const PDF_FILE_EXTENSION_REGEX = /\.pdf$/i

export function getSubmissionFingerprint(file: File): string {
  return `${file.name}-${file.size}-${file.lastModified}`
}

export function sanitizeTeamName(raw: string): string {
  return raw
    .replace(/\.[^.]+$/, '')
    .replace(/[\-_]+(before|after)$/i, '')
    .replace(/[\-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function inferVersionFromFilename(filename: string): UploadVersion {
  const base = filename.replace(/\.[^.]+$/, '')
  if (/(?:^|[\s_-])after$/i.test(base)) return 'after'
  return 'before'
}

function resolveContentType(file: File): DeckContentType | null {
  const lowerName = file.name.toLowerCase()

  if (file.type === 'application/pdf' || PDF_FILE_EXTENSION_REGEX.test(lowerName)) {
    return 'pdf'
  }

  if (file.type.startsWith('video/') || VIDEO_FILE_EXTENSION_REGEX.test(lowerName)) {
    return 'video'
  }

  return null
}

export function normalizeSubmissionFiles(files: FileList | null): SubmissionQueueItem[] {
  if (!files) return []

  return Array.from(files)
    .map((file, index) => {
      const contentType = resolveContentType(file)
      if (!contentType) return null

      return {
        id: `${getSubmissionFingerprint(file)}-${Date.now()}-${index}`,
        contentType,
        sourceType: 'upload' as DeckSourceType,
        sourceKind: 'file' as SubmissionSourceKind,
        version: inferVersionFromFilename(file.name),
        teamName: sanitizeTeamName(file.name),
        sourceLabel: file.name,
        status: 'pending' as SubmissionQueueStatus,
        file,
        mimeType: file.type || undefined,
        originalFilename: file.name,
      }
    })
    .filter((item): item is SubmissionQueueItem => Boolean(item))
}

type ParsedLinkParts = {
  teamName?: string
  version?: UploadVersion
  url: string
}

function parseLinkLine(line: string): ParsedLinkParts | null {
  const trimmed = line.trim()
  if (!trimmed) return null

  const parts = trimmed.split('|').map((item) => item.trim()).filter(Boolean)
  if (parts.length === 1) {
    return { url: parts[0] }
  }

  if (parts.length === 2) {
    return {
      teamName: parts[0],
      url: parts[1],
    }
  }

  return {
    teamName: parts[0],
    version: parts[1]?.toLowerCase() === 'after' ? 'after' : 'before',
    url: parts[2],
  }
}

export function parseVideoLinkQueue(
  rawInput: string,
  defaults?: {
    teamName?: string
    version?: UploadVersion
  }
): SubmissionQueueItem[] {
  const lines = rawInput
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

  return lines.map((line, index) => {
    const parsed = parseLinkLine(line)

    if (!parsed) {
      return {
        id: `invalid-${Date.now()}-${index}`,
        contentType: 'video',
        sourceType: 'external_url',
        sourceKind: 'link',
        version: defaults?.version || 'before',
        teamName: defaults?.teamName || '',
        sourceLabel: line,
        status: 'failed',
        url: line,
        error: 'Could not parse this row',
      }
    }

    try {
      const normalizedUrl = normalizeVideoUrl(parsed.url)
      return {
        id: `${normalizedUrl}-${Date.now()}-${index}`,
        contentType: 'video',
        sourceType: 'external_url',
        sourceKind: 'link',
        version: parsed.version || defaults?.version || 'before',
        teamName: parsed.teamName || defaults?.teamName || '',
        sourceLabel: normalizedUrl,
        status: 'pending',
        url: parsed.url,
        normalizedUrl,
      }
    } catch (error) {
      return {
        id: `invalid-${Date.now()}-${index}`,
        contentType: 'video',
        sourceType: 'external_url',
        sourceKind: 'link',
        version: parsed.version || defaults?.version || 'before',
        teamName: parsed.teamName || defaults?.teamName || '',
        sourceLabel: parsed.url,
        status: 'failed',
        url: parsed.url,
        error: error instanceof Error ? error.message : 'Invalid video URL',
      }
    }
  })
}

export function getQueueDuplicateKey(item: SubmissionQueueItem): string {
  if (item.sourceKind === 'file' && item.file) {
    return getSubmissionFingerprint(item.file)
  }

  return item.normalizedUrl || item.url || item.sourceLabel
}

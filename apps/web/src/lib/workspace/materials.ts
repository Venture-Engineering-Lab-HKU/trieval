import type { DeckContentType } from '@/lib/types'

export const IMAGE_FILE_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp'
export const PDF_FILE_ACCEPT = 'application/pdf,.pdf'
// PowerPoint decks (.pptx and the old .ppt) are converted to PDF on the site
// after upload (lib/workspace/presentation-convert.ts). Where that is not
// available a .pptx is read as it is (lib/media/pptx.ts); a .ppt cannot be.
export const PPTX_FILE_MIME = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
export const PPTX_FILE_ACCEPT = `${PPTX_FILE_MIME},.pptx,application/vnd.ms-powerpoint,.ppt`
// A deck document is a PDF or a PowerPoint file. Both are stored with the
// content type 'pdf' (the "document" kind); which one a file is, is read from
// its name or address (isPptxFile, isPptxUrl). That keeps every place that
// handles a document working for PowerPoint without a database change.
export const DECK_FILE_ACCEPT = `${PDF_FILE_ACCEPT},${PPTX_FILE_ACCEPT}`

// One ceiling for every uploaded file (owner, 22 December 2026: no small
// limits). It exists only so a wrong file, such as a raw video export, cannot
// stall scoring. Supabase Storage has its own "Global file size limit", which
// must be at least this high in the project's Storage settings.
export const MAX_UPLOAD_BYTES = 500 * 1024 * 1024
export const MAX_UPLOAD_LABEL = '500 MB'
export const VIDEO_FILE_ACCEPT = 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm'
// Admin batch upload and review groups run PDF-only steps (OCR), so they take no PowerPoint.
export const DOCUMENT_UPLOAD_ACCEPT = `${PDF_FILE_ACCEPT},${IMAGE_FILE_ACCEPT}`
// A new version of a submission: a PDF, a PowerPoint deck or an image.
export const VERSION_UPLOAD_ACCEPT = `${DECK_FILE_ACCEPT},${IMAGE_FILE_ACCEPT}`
export const SUBMISSION_UPLOAD_ACCEPT = `${DECK_FILE_ACCEPT},${IMAGE_FILE_ACCEPT},${VIDEO_FILE_ACCEPT}`

export function safeFilePart(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

const PDF_FILE_EXTENSION_REGEX = /\.pdf$/i
const PPTX_FILE_EXTENSION_REGEX = /\.pptx$/i
const LEGACY_PPT_EXTENSION_REGEX = /\.ppt$/i
const IMAGE_FILE_EXTENSION_REGEX = /\.(png|jpe?g|webp)$/i
const VIDEO_FILE_EXTENSION_REGEX = /\.(mp4|mov|webm|m4v)$/i

export function isImageContentType(contentType?: string | null): boolean {
  return contentType === 'image'
}

export function isPdfContentType(contentType?: string | null): boolean {
  return !contentType || contentType === 'pdf'
}

export function isVideoContentType(contentType?: string | null): boolean {
  return contentType === 'video'
}

/** A PowerPoint deck (.pptx) chosen from the person's device. */
export function isPptxFile(file: { name: string; type?: string }): boolean {
  return PPTX_FILE_EXTENSION_REGEX.test(file.name) || (file.type === PPTX_FILE_MIME && !/\.[a-z0-9]+$/i.test(file.name))
}

/** An old PowerPoint file (.ppt, PowerPoint 97-2003): usable only once converted to PDF. */
export function isLegacyPptFile(file: { name: string }): boolean {
  return LEGACY_PPT_EXTENSION_REGEX.test(file.name)
}

/** Any PowerPoint deck Trieval takes: .pptx or .ppt. */
export function isPresentationFile(file: { name: string; type?: string }): boolean {
  return isPptxFile(file) || isLegacyPptFile(file)
}

/** A stored deck that is a PowerPoint file: the browser cannot show it in a frame, so it is offered as a download. */
export function isPptxUrl(url?: string | null): boolean {
  return Boolean(url && /\.pptx(?:$|[?#])/i.test(url))
}

export function resolveFileContentType(file: File): DeckContentType | null {
  const lowerName = file.name.toLowerCase()

  if (file.type === 'application/pdf' || PDF_FILE_EXTENSION_REGEX.test(lowerName)) {
    return 'pdf'
  }

  // A PowerPoint deck is a document like a PDF (see DECK_FILE_ACCEPT).
  if (isPresentationFile(file)) {
    return 'pdf'
  }

  if (file.type.startsWith('image/') || IMAGE_FILE_EXTENSION_REGEX.test(lowerName)) {
    return 'image'
  }

  if (file.type.startsWith('video/') || VIDEO_FILE_EXTENSION_REGEX.test(lowerName)) {
    return 'video'
  }

  return null
}

/**
 * Why a chosen file cannot be used, in words for the person, or null when it
 * can. Upload controls call this so a refused file is never silent.
 */
export function uploadRefusal(file: File, allowed: readonly DeckContentType[] = ['pdf', 'image', 'video']): string | null {
  const lowerName = file.name.toLowerCase()
  if (/\.(pps|pot)$/.test(lowerName)) {
    return `${file.name} is a PowerPoint show or template. Save it as .pptx or PDF and add that.`
  }
  if (/\.key$/.test(lowerName)) return `${file.name} is a Keynote file. Export it as PowerPoint or PDF and add that.`
  if (/\.(ppsx|potx|odp)$/.test(lowerName)) return `${file.name} cannot be read. Save it as .pptx or PDF and add that.`
  const contentType = resolveFileContentType(file)
  if (!contentType || !allowed.includes(contentType)) {
    const kinds = [allowed.includes('pdf') ? 'PDF' : null, allowed.includes('pdf') ? 'PowerPoint (.pptx)' : null, allowed.includes('image') ? 'image' : null, allowed.includes('video') ? 'video' : null].filter(Boolean)
    return `${file.name} is not a file Trieval can read. Add a ${kinds.join(', ').replace(/, ([^,]*)$/, ' or $1')} file.`
  }
  if (file.size > MAX_UPLOAD_BYTES) return `${file.name} is larger than ${MAX_UPLOAD_LABEL}.`
  if (file.size === 0) return `${file.name} is empty.`
  return null
}

/**
 * Supabase Storage refuses a file past the project's own "Global file size
 * limit" (50 MB until it is raised in Storage settings). That is a setting, not
 * something the person did wrong, so the message says so.
 */
export function storageRefusalMessage(error: { message?: string; statusCode?: string | number; status?: number } | null | undefined, fileName = 'This file'): string | null {
  const text = `${error?.message || ''} ${error?.statusCode || ''} ${error?.status || ''}`
  if (!/maximum allowed size|payload too large|entity too large|\b413\b/i.test(text)) return null
  return `${fileName} is larger than the storage limit set for this site. The limit is raised in Supabase, under Storage settings (Global file size limit).`
}

export function parseDeckContentType(value: unknown): DeckContentType {
  return value === 'image' || value === 'video' || value === 'pdf' ? value : 'pdf'
}

export function materialNoun(contentType?: string | null, url?: string | null): string {
  if (isPptxUrl(url)) return 'PowerPoint deck'
  if (contentType === 'image') return 'image'
  if (contentType === 'video') return 'video'
  return 'PDF'
}

export function materialTitle(contentType?: string | null, url?: string | null): string {
  if (isPptxUrl(url)) return 'PowerPoint'
  if (contentType === 'image') return 'Image'
  if (contentType === 'video') return 'Video'
  return 'PDF'
}

export function materialDownloadName(baseName: string, contentType?: string | null, url?: string | null): string {
  const safeBase = baseName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'submission'
  if (isPptxUrl(url)) return `${safeBase}.pptx`
  if (contentType === 'image') return `${safeBase}.png`
  if (contentType === 'video') return `${safeBase}.mp4`
  return `${safeBase}.pdf`
}

import type { DeckContentType } from '@/lib/types'

export const IMAGE_FILE_ACCEPT = 'image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp'
export const PDF_FILE_ACCEPT = 'application/pdf,.pdf'
export const VIDEO_FILE_ACCEPT = 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm'
export const DOCUMENT_UPLOAD_ACCEPT = `${PDF_FILE_ACCEPT},${IMAGE_FILE_ACCEPT}`
export const SUBMISSION_UPLOAD_ACCEPT = `${PDF_FILE_ACCEPT},${IMAGE_FILE_ACCEPT},${VIDEO_FILE_ACCEPT}`

export function safeFilePart(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_')
}

const PDF_FILE_EXTENSION_REGEX = /\.pdf$/i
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

export function resolveFileContentType(file: File): DeckContentType | null {
  const lowerName = file.name.toLowerCase()

  if (file.type === 'application/pdf' || PDF_FILE_EXTENSION_REGEX.test(lowerName)) {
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

export function parseDeckContentType(value: unknown): DeckContentType {
  return value === 'image' || value === 'video' || value === 'pdf' ? value : 'pdf'
}

export function materialNoun(contentType?: string | null): string {
  if (contentType === 'image') return 'image'
  if (contentType === 'video') return 'video'
  return 'PDF'
}

export function materialTitle(contentType?: string | null): string {
  if (contentType === 'image') return 'Image'
  if (contentType === 'video') return 'Video'
  return 'PDF'
}

export function materialDownloadName(baseName: string, contentType?: string | null): string {
  const safeBase = baseName.replace(/[^a-zA-Z0-9._-]/g, '_') || 'submission'
  if (contentType === 'image') return `${safeBase}.png`
  if (contentType === 'video') return `${safeBase}.mp4`
  return `${safeBase}.pdf`
}

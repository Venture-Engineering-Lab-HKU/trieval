import { convertStoredPresentation, isConvertedDeck, presentationExtension } from '@/lib/workspace/presentation-convert'
import { PPTX_MIME_TYPE, isLegacyPpt, isZip } from '@/lib/media/pptx'
import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import {
  googleDriveDownloadUrl,
  isGoogleDriveLink,
  parseGoogleDriveResource,
  parseGoogleDriveFolderId,
  type GoogleDriveResource,
} from '@/lib/google-drive'

export const runtime = 'nodejs'
// A PowerPoint deck from Drive is also converted to PDF before this answers (a 33 MB deck took 17.5 s).
export const maxDuration = 300

// A Drive file passes through this function's memory on its way to storage,
// so its ceiling is lower than a direct upload's (lib/workspace/materials.ts).
const MAX_IMPORT_BYTES = 200 * 1024 * 1024
const MAX_IMPORT_LABEL = '200 MB'
const FETCH_TIMEOUT_MS = 30_000
const STORAGE_BUCKET = 'pitch-decks'

type ImportedContentType = 'pdf' | 'image'

class DriveImportError extends Error {
  constructor(
    message: string,
    readonly status = 400
  ) {
    super(message)
  }
}

function contentDispositionFilename(header: string | null): string | null {
  if (!header) return null

  const utf8Match = header.match(/filename\*=UTF-8''([^;]+)/i)
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ''))
    } catch {
      return utf8Match[1].trim().replace(/^"|"$/g, '')
    }
  }

  const filenameMatch = header.match(/filename="([^"]+)"/i) || header.match(/filename=([^;]+)/i)
  return filenameMatch?.[1]?.trim().replace(/^"|"$/g, '') || null
}

function safeFilename(name: string): string {
  return name
    .replace(/[\\/\0]/g, '-')
    .replace(/[^a-zA-Z0-9._() -]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 140)
}

function safeStoragePart(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_+/g, '_').slice(0, 120)
}

function hasPrefix(bytes: Uint8Array, prefix: number[]): boolean {
  return prefix.every((value, index) => bytes[index] === value)
}

function detectImportedType(
  bytes: Uint8Array,
  responseContentType: string,
  responseFilename: string | null,
  resource: GoogleDriveResource
): { contentType: ImportedContentType; mimeType: string; extension: string } {
  const normalizedMime = responseContentType.split(';', 1)[0].trim().toLowerCase()
  const filename = responseFilename?.toLowerCase() || ''

  // A PowerPoint deck stored in Drive: a zip, named or typed as .pptx. It is
  // kept as it is and stored as a document, like a PDF.
  if (resource.kind === 'file' && isZip(bytes) && (normalizedMime === PPTX_MIME_TYPE || filename.endsWith('.pptx'))) {
    return { contentType: 'pdf', mimeType: PPTX_MIME_TYPE, extension: 'pptx' }
  }
  // An old .ppt is stored as it is and then converted to PDF (below); it cannot be read directly.
  if (resource.kind === 'file' && isLegacyPpt(bytes)) {
    return { contentType: 'pdf', mimeType: 'application/vnd.ms-powerpoint', extension: 'ppt' }
  }

  if (
    resource.kind !== 'file' ||
    normalizedMime === 'application/pdf' ||
    filename.endsWith('.pdf') ||
    hasPrefix(bytes, [0x25, 0x50, 0x44, 0x46])
  ) {
    return { contentType: 'pdf', mimeType: 'application/pdf', extension: 'pdf' }
  }

  if (normalizedMime === 'image/png' || filename.endsWith('.png') || hasPrefix(bytes, [0x89, 0x50, 0x4e, 0x47])) {
    return { contentType: 'image', mimeType: 'image/png', extension: 'png' }
  }

  if (
    normalizedMime === 'image/jpeg' ||
    filename.endsWith('.jpg') ||
    filename.endsWith('.jpeg') ||
    hasPrefix(bytes, [0xff, 0xd8, 0xff])
  ) {
    return { contentType: 'image', mimeType: 'image/jpeg', extension: 'jpg' }
  }

  const isWebp = bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  if (normalizedMime === 'image/webp' || filename.endsWith('.webp') || isWebp) {
    return { contentType: 'image', mimeType: 'image/webp', extension: 'webp' }
  }

  throw new DriveImportError(
    'This Drive file is not a supported pitch format. Use a PDF, PowerPoint (.pptx), PNG, JPG, WEBP, or a Google Slides link.'
  )
}

async function readLimitedBody(response: Response): Promise<Uint8Array> {
  const declaredSize = Number(response.headers.get('content-length') || 0)
  if (Number.isFinite(declaredSize) && declaredSize > MAX_IMPORT_BYTES) {
    throw new DriveImportError(`This Drive file is larger than ${MAX_IMPORT_LABEL}. Download it and add the file itself instead.`, 413)
  }

  if (!response.body) {
    throw new DriveImportError('Google Drive returned an empty file.')
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let totalBytes = 0

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue

    totalBytes += value.byteLength
    if (totalBytes > MAX_IMPORT_BYTES) {
      await reader.cancel()
      throw new DriveImportError(`This Drive file is larger than ${MAX_IMPORT_LABEL}. Download it and add the file itself instead.`, 413)
    }
    chunks.push(value)
  }

  if (totalBytes === 0) {
    throw new DriveImportError('Google Drive returned an empty file.')
  }

  const output = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

async function fetchDriveFile(resource: GoogleDriveResource): Promise<{
  bytes: Uint8Array
  filename: string | null
  responseContentType: string
}> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS)

  try {
    const response = await fetch(googleDriveDownloadUrl(resource), {
      cache: 'no-store',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: `application/pdf,${PPTX_MIME_TYPE},image/png,image/jpeg,image/webp,application/octet-stream`,
      },
    })

    if (!response.ok) {
      throw new DriveImportError(
        response.status === 401 || response.status === 403 || response.status === 404
          ? 'The Drive file is not publicly accessible. Set General access to “Anyone with the link” and try again.'
          : 'Google Drive could not provide this file right now.',
        response.status === 404 ? 404 : 400
      )
    }

    const responseContentType = response.headers.get('content-type') || ''
    if (responseContentType.toLowerCase().includes('text/html')) {
      throw new DriveImportError(
        'The Drive file is not publicly downloadable. Set General access to “Anyone with the link” and allow viewers to download it.'
      )
    }

    return {
      bytes: await readLimitedBody(response),
      filename: contentDispositionFilename(response.headers.get('content-disposition')),
      responseContentType,
    }
  } catch (error) {
    if (error instanceof DriveImportError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new DriveImportError('Google Drive took too long to return this file. Please try again.', 504)
    }
    throw new DriveImportError('Google Drive could not provide this file. Check the sharing settings and try again.')
  } finally {
    clearTimeout(timeout)
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  try {
    const body = await request.json()
    const sourceUrl = typeof body?.url === 'string' ? body.url.trim() : ''

    if (!sourceUrl || !isGoogleDriveLink(sourceUrl)) {
      return NextResponse.json({ error: 'Paste a valid Google Drive or Google Slides link.' }, { status: 400 })
    }

    const resource = parseGoogleDriveResource(sourceUrl)
    if (!resource) {
      return NextResponse.json(
        {
          error: parseGoogleDriveFolderId(sourceUrl)
            ? 'Choose PDFs from this folder in the Drive browser before importing.'
            : 'Use a link to one Drive file, Google Slides deck, Google Doc, or shared folder.',
        },
        { status: 400 }
      )
    }

    const imported = await fetchDriveFile(resource)
    const detected = detectImportedType(
      imported.bytes,
      imported.responseContentType,
      imported.filename,
      resource
    )
    const fallbackName = resource.kind === 'presentation'
      ? 'Google Slides pitch.pdf'
      : resource.kind === 'document'
        ? 'Google Doc pitch.pdf'
        : `Drive pitch.${detected.extension}`
    const originalName = safeFilename(imported.filename || fallbackName) || fallbackName
    const nameWithoutExtension = originalName.replace(/\.[^.]+$/, '') || 'Drive pitch'
    const storedFilename = `${safeStoragePart(nameWithoutExtension) || 'drive-pitch'}.${detected.extension}`
    const storagePath = `customer-submissions/drive/${auth.user.id}/${Date.now()}-${crypto.randomUUID()}-${storedFilename}`

    const { error: uploadError } = await auth.supabase.storage
      .from(STORAGE_BUCKET)
      .upload(storagePath, imported.bytes, {
        contentType: detected.mimeType,
        upsert: false,
      })

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message || 'Could not store the Drive file.' }, { status: 500 })
    }

    const { data: publicUrlData } = auth.supabase.storage
      .from(STORAGE_BUCKET)
      .getPublicUrl(storagePath)

    // A PowerPoint deck is converted to PDF by the one route that carries LibreOffice. A .pptx that
    // cannot be converted is still usable (it is read directly); an old .ppt is not.
    if (presentationExtension(storagePath)) {
      const authorization = request.headers.get('authorization') || ''
      const converted = await convertStoredPresentation((input, init) => fetch(new URL(input, request.nextUrl.origin), { ...init, headers: { ...(init?.headers as Record<string, string>), Authorization: authorization } }), { path: storagePath })
      if (isConvertedDeck(converted)) {
        return NextResponse.json({ success: true, file_url: converted.file_url, storage_path: converted.path, name: originalName, content_type: 'pdf', mime_type: 'application/pdf', size_bytes: imported.bytes.byteLength })
      }
      if (detected.extension === 'ppt') {
        await auth.supabase.storage.from(STORAGE_BUCKET).remove([storagePath])
        throw new DriveImportError('This old PowerPoint file (.ppt) could not be converted. Save it as .pptx or PDF and add that.')
      }
    }

    return NextResponse.json({
      success: true,
      file_url: publicUrlData.publicUrl,
      storage_path: storagePath,
      name: originalName,
      content_type: detected.contentType,
      mime_type: detected.mimeType,
      size_bytes: imported.bytes.byteLength,
    })
  } catch (error) {
    if (error instanceof DriveImportError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return NextResponse.json({ error: 'Could not import this Google Drive file.' }, { status: 500 })
  }
}

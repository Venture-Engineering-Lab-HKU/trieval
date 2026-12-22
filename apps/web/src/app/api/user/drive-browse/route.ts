import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import {
  GOOGLE_DRIVE_DOCUMENT_MIME_TYPE,
  GOOGLE_DRIVE_FOLDER_MIME_TYPE,
  GOOGLE_DRIVE_PRESENTATION_MIME_TYPE,
  googleDriveResourceUrl,
  parseGoogleDriveFolderId,
} from '@/lib/google-drive'

export const runtime = 'nodejs'
export const maxDuration = 60

const PDF_MIME_TYPE = 'application/pdf'
const PPTX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const MAX_RESOLVED_FILES = 200
const MAX_VISITED_FOLDERS = 250
const DRIVE_ID_PATTERN = /^[a-zA-Z0-9_-]{10,}$/

type DriveFile = {
  id: string
  name: string
  mimeType: string
  size?: string
}

type Selection = {
  id: string
  kind: 'file' | 'folder'
  name?: string
  mime_type?: string
  size_bytes?: number
}

class DriveBrowseError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message)
  }
}

function isSupportedFile(file: DriveFile): boolean {
  return file.mimeType === PDF_MIME_TYPE ||
    file.mimeType === PPTX_MIME_TYPE ||
    file.mimeType === GOOGLE_DRIVE_PRESENTATION_MIME_TYPE ||
    file.mimeType === GOOGLE_DRIVE_DOCUMENT_MIME_TYPE
}

function selectionEntry(file: DriveFile) {
  return {
    id: file.id,
    name: file.name,
    kind: file.mimeType === GOOGLE_DRIVE_FOLDER_MIME_TYPE ? 'folder' as const : 'file' as const,
    mime_type: file.mimeType,
    size_bytes: Number(file.size || 0),
    url: file.mimeType === GOOGLE_DRIVE_FOLDER_MIME_TYPE
      ? `https://drive.google.com/drive/folders/${encodeURIComponent(file.id)}`
      : googleDriveResourceUrl(file.id, file.mimeType),
  }
}

function decodeHtmlText(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .trim()
}

function decodeDriveListing(encoded: string): unknown {
  try {
    // Google places the listing in a JavaScript string containing \xNN escapes.
    // Convert those to JSON-compatible unicode escapes so no eval is needed.
    const jsonCompatible = encoded
      .replace(/\\x([0-9a-fA-F]{2})/g, '\\u00$1')
      .replace(/"/g, '\\"')
    const decodedString = JSON.parse(`"${jsonCompatible}"`) as string
    return JSON.parse(decodedString) as unknown
  } catch {
    throw new DriveBrowseError('Google Drive returned a folder listing that could not be read.', 502)
  }
}

function parsePublicFolderPage(html: string, folderId: string): { name: string; files: DriveFile[] } {
  const startMarker = "window['_DRIVE_ivd'] = '"
  const endMarker = "';if (window['_DRIVE_ivdc'])"
  const start = html.indexOf(startMarker)
  const end = start >= 0 ? html.indexOf(endMarker, start + startMarker.length) : -1

  if (start < 0 || end < 0) {
    throw new DriveBrowseError(
      'This Drive folder is not publicly browseable. Set General access to “Anyone with the link” and try again.',
      403
    )
  }

  const payload = decodeDriveListing(html.slice(start + startMarker.length, end))
  const rows = Array.isArray(payload) && Array.isArray(payload[0]) ? payload[0] : []
  const files: DriveFile[] = []

  for (const row of rows) {
    if (!Array.isArray(row)) continue
    const [id, , name, mimeType] = row
    if (
      typeof id !== 'string' ||
      !DRIVE_ID_PATTERN.test(id) ||
      typeof name !== 'string' ||
      typeof mimeType !== 'string'
    ) continue
    const size = typeof row[13] === 'number' ? String(row[13]) : undefined
    files.push({ id, name, mimeType, size })
  }

  const titleMatch = html.match(/<title>([^<]*)<\/title>/i)
  const pageTitle = titleMatch?.[1] ? decodeHtmlText(titleMatch[1]) : ''
  const folderName = pageTitle.replace(/\s+-\s+Google.*$/i, '').trim()

  return {
    name: folderName || `Drive folder ${folderId.slice(0, 8)}`,
    files,
  }
}

async function listPublicFolder(folderId: string): Promise<{ name: string; files: DriveFile[] }> {
  if (!DRIVE_ID_PATTERN.test(folderId)) throw new DriveBrowseError('Invalid Google Drive folder ID.')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30_000)
  try {
    const url = `https://drive.google.com/drive/folders/${encodeURIComponent(folderId)}?usp=sharing&hl=en`
    const response = await fetch(url, {
      cache: 'no-store',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: 'text/html,application/xhtml+xml',
        'User-Agent': 'Mozilla/5.0 (compatible; TriEval/1.0; public-folder-reader)',
      },
    })
    if (!response.ok) {
      throw new DriveBrowseError(
        'This Drive folder is not publicly accessible. Check its sharing settings and try again.',
        response.status === 404 ? 404 : 403
      )
    }
    return parsePublicFolderPage(await response.text(), folderId)
  } catch (error) {
    if (error instanceof DriveBrowseError) throw error
    if (error instanceof Error && error.name === 'AbortError') {
      throw new DriveBrowseError('Google Drive took too long to open this folder. Please try again.', 504)
    }
    throw new DriveBrowseError('Google Drive could not open this public folder right now.', 502)
  } finally {
    clearTimeout(timeout)
  }
}

async function browse(folderId: string) {
  const listing = await listPublicFolder(folderId)
  const visible = listing.files.filter((file) =>
    file.mimeType === GOOGLE_DRIVE_FOLDER_MIME_TYPE || isSupportedFile(file)
  )
  return {
    folder: selectionEntry({ id: folderId, name: listing.name, mimeType: GOOGLE_DRIVE_FOLDER_MIME_TYPE }),
    items: visible.map(selectionEntry),
    hidden_count: listing.files.length - visible.length,
  }
}

async function resolveSelections(selections: Selection[]) {
  const resolved = new Map<string, DriveFile>()
  const folderQueue: string[] = []
  const visitedFolders = new Set<string>()

  for (const selection of selections) {
    if (selection.kind === 'folder') {
      folderQueue.push(selection.id)
      continue
    }
    const file: DriveFile = {
      id: selection.id,
      name: selection.name || 'Google Drive PDF',
      mimeType: selection.mime_type || '',
      size: String(selection.size_bytes || 0),
    }
    if (DRIVE_ID_PATTERN.test(file.id) && isSupportedFile(file)) resolved.set(file.id, file)
  }

  while (folderQueue.length > 0) {
    const folderId = folderQueue.shift()!
    if (visitedFolders.has(folderId)) continue
    if (visitedFolders.size >= MAX_VISITED_FOLDERS) {
      throw new DriveBrowseError(`The selection contains more than ${MAX_VISITED_FOLDERS} folders. Choose a smaller set.`, 413)
    }
    visitedFolders.add(folderId)

    const listing = await listPublicFolder(folderId)
    for (const file of listing.files) {
      if (file.mimeType === GOOGLE_DRIVE_FOLDER_MIME_TYPE) folderQueue.push(file.id)
      else if (isSupportedFile(file)) resolved.set(file.id, file)
      if (resolved.size > MAX_RESOLVED_FILES) {
        throw new DriveBrowseError(`The selection contains more than ${MAX_RESOLVED_FILES} PDF-ready files. Choose a smaller set.`, 413)
      }
    }
  }

  return Array.from(resolved.values())
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    .map(selectionEntry)
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  try {
    const body = await request.json()
    const action = body?.action === 'resolve' ? 'resolve' : 'browse'

    if (action === 'resolve') {
      const selections = Array.isArray(body?.selections)
        ? body.selections.filter((item: unknown): item is Selection => {
            if (!item || typeof item !== 'object') return false
            const value = item as Partial<Selection>
            return typeof value.id === 'string' &&
              DRIVE_ID_PATTERN.test(value.id) &&
              (value.kind === 'file' || value.kind === 'folder')
          })
        : []
      if (selections.length === 0) {
        return NextResponse.json({ error: 'Select at least one Drive file or folder.' }, { status: 400 })
      }
      return NextResponse.json({ files: await resolveSelections(selections) })
    }

    const folderId = typeof body?.folder_id === 'string'
      ? body.folder_id.trim()
      : typeof body?.url === 'string'
        ? parseGoogleDriveFolderId(body.url.trim())
        : null
    if (!folderId) {
      return NextResponse.json({ error: 'Paste a valid Google Drive folder link.' }, { status: 400 })
    }
    return NextResponse.json(await browse(folderId))
  } catch (error) {
    if (error instanceof DriveBrowseError) {
      return NextResponse.json({ error: error.message }, { status: error.status })
    }
    return NextResponse.json({ error: 'Could not browse this public Google Drive folder.' }, { status: 500 })
  }
}

export type GoogleDriveResourceKind = 'file' | 'presentation' | 'document'

export type GoogleDriveResource = {
  fileId: string
  kind: GoogleDriveResourceKind
}

const GOOGLE_DRIVE_HOSTS = new Set([
  'drive.google.com',
  'drive.usercontent.google.com',
  'docs.google.com',
])

const FILE_ID_PATTERN = /^[a-zA-Z0-9_-]{10,}$/

export const GOOGLE_DRIVE_FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder'
export const GOOGLE_DRIVE_PRESENTATION_MIME_TYPE = 'application/vnd.google-apps.presentation'
export const GOOGLE_DRIVE_DOCUMENT_MIME_TYPE = 'application/vnd.google-apps.document'

function normalizedHostname(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, '')
}

export function isGoogleDriveLink(input: string): boolean {
  try {
    const url = new URL(input)
    return url.protocol === 'https:' && GOOGLE_DRIVE_HOSTS.has(normalizedHostname(url))
  } catch {
    return false
  }
}

export function parseGoogleDriveResource(input: string): GoogleDriveResource | null {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return null
  }

  if (url.protocol !== 'https:' || !GOOGLE_DRIVE_HOSTS.has(normalizedHostname(url))) {
    return null
  }

  const pathMatch = url.pathname.match(/^\/(file|presentation|document)(?:\/u\/\d+)?\/d\/([^/]+)/i)
  if (pathMatch) {
    const fileId = decodeURIComponent(pathMatch[2])
    if (!FILE_ID_PATTERN.test(fileId)) return null
    const resourceType = pathMatch[1].toLowerCase()
    return {
      fileId,
      kind: resourceType === 'presentation'
        ? 'presentation'
        : resourceType === 'document'
          ? 'document'
          : 'file',
    }
  }

  const queryId = url.searchParams.get('id')
  if (queryId && FILE_ID_PATTERN.test(queryId)) {
    return { fileId: queryId, kind: 'file' }
  }

  return null
}

export function parseGoogleDriveFolderId(input: string): string | null {
  let url: URL
  try {
    url = new URL(input)
  } catch {
    return null
  }

  if (url.protocol !== 'https:' || !GOOGLE_DRIVE_HOSTS.has(normalizedHostname(url))) {
    return null
  }

  const pathMatch = url.pathname.match(/^\/drive(?:\/u\/\d+)?\/folders\/([^/]+)/i)
  if (!pathMatch?.[1]) return null
  const folderId = decodeURIComponent(pathMatch[1])
  return FILE_ID_PATTERN.test(folderId) ? folderId : null
}

export function googleDriveResourceUrl(fileId: string, mimeType: string): string {
  const encodedId = encodeURIComponent(fileId)
  if (mimeType === GOOGLE_DRIVE_PRESENTATION_MIME_TYPE) {
    return `https://docs.google.com/presentation/d/${encodedId}/edit`
  }
  if (mimeType === GOOGLE_DRIVE_DOCUMENT_MIME_TYPE) {
    return `https://docs.google.com/document/d/${encodedId}/edit`
  }
  return `https://drive.google.com/file/d/${encodedId}/view`
}

export function googleDriveDownloadUrl(resource: GoogleDriveResource): string {
  const fileId = encodeURIComponent(resource.fileId)

  if (resource.kind === 'presentation') {
    return `https://docs.google.com/presentation/d/${fileId}/export/pdf`
  }

  if (resource.kind === 'document') {
    return `https://docs.google.com/document/d/${fileId}/export?format=pdf`
  }

  return `https://drive.usercontent.google.com/download?id=${fileId}&export=download&confirm=t`
}

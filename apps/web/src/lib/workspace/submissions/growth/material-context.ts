import { isZip, pptxText, readPptx } from '@/lib/media/pptx'
import type { SupabaseClient } from '@supabase/supabase-js'
import { GrowthError } from './server'
import type { SubmissionResearchSource } from './submission-context'

// Discovery reads the deck's text in this function's memory.
const MAX_MATERIAL_BYTES = 100 * 1024 * 1024

export function pitchStoragePath(fileUrl: string, projectUrl: string): string {
  try {
    const url = new URL(fileUrl), project = new URL(projectUrl)
    if (url.origin !== project.origin || url.username || url.password) throw new Error()
    const match = url.pathname.match(/^\/storage\/v1\/object\/(?:public|sign|authenticated)\/pitch-decks\/(.+)$/)
    if (!match) throw new Error()
    const path = decodeURIComponent(match[1])
    if (path.split('/').some(part => !part || part === '.' || part === '..' || /[\\\x00-\x1f]/.test(part))) throw new Error()
    return path
  } catch { throw new GrowthError('The saved pitch file is not in the workspace’s supported storage. Discovery can use saved text or a workspace upload.', 422) }
}

async function materialBytes(db: SupabaseClient, source: NonNullable<SubmissionResearchSource['material']>) {
  const project = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
  const path = pitchStoragePath(source.url, project)
  const signed = await db.storage.from('pitch-decks').createSignedUrl(path, 60)
  const original = new URL(source.url)
  original.search = ''; original.hash = ''
  // Older public uploads remain readable under the existing public-bucket
  // contract even when the caller cannot create a signed Storage URL.
  const downloadUrl = !signed.error && signed.data?.signedUrl ? signed.data.signedUrl
    : original.pathname.startsWith('/storage/v1/object/public/pitch-decks/') ? original.href : null
  if (!downloadUrl) throw new GrowthError('The saved pitch file could not be opened. Check file access and try again.')
  pitchStoragePath(downloadUrl, project)
  const response = await fetch(downloadUrl, { redirect: 'error', signal: AbortSignal.timeout(20_000), cache: 'no-store' })
  if (!response.ok || !response.body) throw new GrowthError('The saved pitch file could not be downloaded. Try again later.')
  const reader = response.body.getReader(), chunks: Uint8Array[] = []
  let size = 0
  try {
    if (Number(response.headers.get('content-length')) > MAX_MATERIAL_BYTES) throw new GrowthError('This pitch is too large for automatic discovery. The limit is 100 MB.', 422)
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_MATERIAL_BYTES) throw new GrowthError('This pitch is too large for automatic discovery. The limit is 100 MB.', 422)
      chunks.push(value)
    }
  } finally { await reader.cancel().catch(() => undefined) }
  if (!size) throw new GrowthError('The saved pitch file is empty.', 422)
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
  return { bytes, mime: response.headers.get('content-type')?.split(';')[0] || '' }
}

/** Original-material reading is a discovery operation, after its quota claim.
 * It does not create/re-run evaluations or alter any score/report/agent state. */
export async function prepareResearchSource(db: SupabaseClient, source: SubmissionResearchSource): Promise<SubmissionResearchSource> {
  if (!source.material) return source
  const { bytes, mime } = await materialBytes(db, source.material)
  if (source.material.contentType === 'pdf' && isZip(bytes)) {
    // A PowerPoint deck is stored as a document like a PDF; its text is read directly.
    try {
      const text = pptxText(readPptx(bytes)).trim().slice(0, 12000)
      if (text.length >= 40) return { context: { ...source.context, description: text.slice(0, 1800) }, sourceText: text }
    } catch { /* An unreadable deck falls through to the saved text below. */ }
  } else if (source.material.contentType === 'pdf') {
    if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') throw new GrowthError('The saved file is not a readable PDF.', 422)
    try {
      const { default: pdfParse } = await import('pdf-parse-fork')
      const parsed = await pdfParse(bytes, { max: 60 })
      const text = String(parsed.text || '').trim().slice(0, 12000)
      if (text.length >= 40) return { context: { ...source.context, description: text.slice(0, 1800) }, sourceText: text }
    } catch { /* A scanned PDF has no text layer: it falls through to the saved text below. */ }
  } else if (!['image/png', 'image/jpeg', 'image/webp'].includes(mime)) throw new GrowthError('The saved image format is not supported for discovery.', 422)
  // Discovery reads text only (DeepSeek). A scanned PDF or an image uses the
  // submission's saved text when there is enough of it.
  if (source.sourceText && source.sourceText.length >= 40) return { context: source.context, sourceText: source.sourceText }
  throw new GrowthError('This pitch has no readable text for discovery. Upload a PDF with selectable text, or add a description, and try again.', 422)
}


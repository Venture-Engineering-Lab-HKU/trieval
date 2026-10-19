import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import { requireAuth } from '@/lib/server-auth'
import { MAX_PDF_REDACTION_TERMS, MAX_REDACTED_PDF_BYTES } from '@/lib/media/pdf-redaction'
import { redactDocument } from '@/lib/ocr/redacted-document'

export const maxDuration = 300
export const runtime = 'nodejs'

const SOURCE_PATH = /^customer-submissions\/redaction-temp\/[0-9a-f-]{36}\.pdf$/i

function parseTerms(value: unknown): string[] {
  if (!Array.isArray(value)) throw new Error('The information-to-hide list is invalid.')
  const terms = Array.from(new Set(value.flatMap((term) => (
    typeof term === 'string' && term.trim() ? [term.trim()] : []
  ))))
  if (terms.length > MAX_PDF_REDACTION_TERMS || terms.some((term) => term.length > 200)) {
    throw new Error(`Use at most ${MAX_PDF_REDACTION_TERMS} phrases, with no phrase longer than 200 characters.`)
  }
  return terms
}

export async function POST(request: NextRequest) {
  const auth = await requireAuth(request)
  if ('response' in auth) return auth.response

  const storage = auth.supabase.storage.from('pitch-decks')
  const temporaryPaths: string[] = []
  let completed = false

  try {
    const body = await request.json().catch(() => ({})) as { storage_path?: unknown; terms?: unknown }
    const sourcePath = typeof body.storage_path === 'string' ? body.storage_path : ''
    if (!SOURCE_PATH.test(sourcePath)) {
      return NextResponse.json({ error: 'The temporary PDF reference is invalid.' }, { status: 400 })
    }
    temporaryPaths.push(sourcePath)

    const { data: source, error: downloadError } = await storage.download(sourcePath)
    if (downloadError || !source) throw new Error('The temporary PDF could not be read. Please try again.')
    if (source.size < 1 || source.size > MAX_REDACTED_PDF_BYTES) {
      throw new Error('Use a PDF no larger than 50 MB.')
    }

    const bytes = Buffer.from(await source.arrayBuffer())
    if (bytes.subarray(0, 5).toString() !== '%PDF-') throw new Error('This file is not a valid PDF.')

    const requestId = randomUUID()
    const result = await redactDocument({
      requestId,
      bytes,
      maxPages: Math.max(1, Math.min(120, Number(process.env.OCR_MAX_PAGES || 40))),
      terms: parseTerms(body.terms),
    })

    const outputRoot = `customer-submissions/redaction-temp/${requestId}`
    const pdfPath = `${outputRoot}/protected.pdf`
    const { error: pdfUploadError } = await storage.upload(
      pdfPath,
      Buffer.from(result.pdfBase64, 'base64'),
      { contentType: 'application/pdf', upsert: false }
    )
    if (pdfUploadError) throw new Error('The protected PDF could not be staged for preview.')
    temporaryPaths.push(pdfPath)

    const pages = []
    for (const page of result.pages) {
      const imagePath = `${outputRoot}/page-${String(page.number).padStart(3, '0')}.jpg`
      const { error: imageUploadError } = await storage.upload(
        imagePath,
        Buffer.from(page.imageBase64, 'base64'),
        { contentType: 'image/jpeg', upsert: false }
      )
      if (imageUploadError) throw new Error(`Preview page ${page.number} could not be staged.`)
      temporaryPaths.push(imagePath)
      pages.push({ number: page.number, path: imagePath, redactions: page.redactions })
    }

    const { error: sourceDeleteError } = await storage.remove([sourcePath])
    if (sourceDeleteError) {
      throw new Error('The temporary original could not be deleted, so the protected copy was not released.')
    }

    completed = true
    return NextResponse.json({
      data: {
        pdfPath,
        sha256: result.sha256,
        pages,
        unmatchedTerms: result.unmatchedTerms,
        counts: result.counts,
        temporaryPaths: temporaryPaths.filter((path) => path !== sourcePath),
      },
    }, {
      headers: { 'Cache-Control': 'no-store, private' },
    })
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'The PDF could not be redacted.',
    }, {
      status: 400,
      headers: { 'Cache-Control': 'no-store, private' },
    })
  } finally {
    if (!completed && temporaryPaths.length > 0) {
      await storage.remove(temporaryPaths).catch(() => undefined)
    }
  }
}

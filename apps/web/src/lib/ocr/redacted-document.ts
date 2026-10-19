import { createHash } from 'node:crypto'

export type RedactedDocument = {
  pdfBase64: string
  sha256: string
  pages: Array<{ number: number; imageBase64: string; redactions: number }>
  unmatchedTerms: string[]
  counts: { emails: number; phones: number; links: number; terms: number }
}

function digest(value: Uint8Array): string {
  return createHash('sha256').update(value).digest('hex')
}

export async function redactDocument(input: {
  requestId: string
  bytes: Buffer
  maxPages: number
  terms: string[]
}): Promise<RedactedDocument> {
  const endpoint = process.env.MODAL_OCR_ENDPOINT?.trim().replace(/\/+$/, '').replace(/\/parse-pdf$/, '')
  const secret = process.env.MODAL_OCR_SECRET
  if (!endpoint || !secret) {
    throw new Error('Automatic PDF redaction is not configured. Contact your workspace administrator.')
  }

  const response = await fetch(`${endpoint}/redact-document`, {
    method: 'POST',
    signal: AbortSignal.timeout(240_000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${secret}`,
    },
    body: JSON.stringify({
      deck_id: input.requestId,
      file_base64: input.bytes.toString('base64'),
      content_type: 'pdf',
      max_pages: input.maxPages,
      terms: input.terms,
    }),
  })

  if (!response.ok) {
    throw new Error(response.status === 404
      ? 'The document redaction service needs an update. Contact your workspace administrator.'
      : 'The PDF could not be redacted. Check the phrases and use an unlocked PDF within the size and page limits.')
  }

  const data = await response.json()
  if (
    data.complete !== true ||
    data.deck_id !== input.requestId ||
    data.source_sha256 !== digest(input.bytes) ||
    typeof data.pdf_base64 !== 'string' ||
    data.pdf_base64.length > 70_000_000 ||
    !Array.isArray(data.pages) ||
    data.pages.length < 1 ||
    data.pages.length > input.maxPages ||
    data.page_count !== data.pages.length ||
    !Array.isArray(data.unmatched_terms) ||
    data.unmatched_terms.some((term: unknown) => typeof term !== 'string') ||
    !data.counts ||
    ['emails', 'phones', 'links', 'terms'].some((key) => !Number.isInteger(data.counts[key]) || data.counts[key] < 0) ||
    data.pages.some((page: { number: number; image_base64: string; redactions: number }, index: number) => (
      page.number !== index + 1 ||
      typeof page.image_base64 !== 'string' ||
      !Number.isInteger(page.redactions) ||
      page.redactions < 0
    ))
  ) {
    throw new Error('The redaction service returned an incomplete document. Please try again.')
  }

  const pdfBytes = Buffer.from(data.pdf_base64, 'base64')
  if (pdfBytes.subarray(0, 5).toString() !== '%PDF-' || digest(pdfBytes) !== data.pdf_sha256) {
    throw new Error('The redacted PDF could not be verified. Please try again.')
  }

  return {
    pdfBase64: data.pdf_base64,
    sha256: data.pdf_sha256,
    pages: data.pages.map((page: { number: number; image_base64: string; redactions: number }) => ({
      number: page.number,
      imageBase64: page.image_base64,
      redactions: page.redactions,
    })),
    unmatchedTerms: data.unmatched_terms,
    counts: data.counts,
  }
}

export const MAX_REDACTED_PDF_BYTES = 50 * 1024 * 1024
export const MAX_PDF_REDACTION_TERMS = 50

export type PdfRedactionCounts = {
  emails: number
  phones: number
  links: number
  terms: number
}

export type PdfRedactionPage = {
  number: number
  imageUrl: string
  redactions: number
}

export type PdfRedactionPreview = {
  file: File
  sha256: string
  pages: PdfRedactionPage[]
  unmatchedTerms: string[]
  counts: PdfRedactionCounts
}

export type PdfRedactionSummary = {
  terms: string[]
  pageCount: number
  totalRedactions: number
  counts: PdfRedactionCounts
  sha256: string
}

export function parsePdfRedactionTerms(value: string): string[] {
  return Array.from(new Set(
    value
      .split(/\r?\n/)
      .map((term) => term.trim())
      .filter(Boolean)
  )).slice(0, MAX_PDF_REDACTION_TERMS)
}

export function countPdfRedactions(preview: Pick<PdfRedactionPreview, 'pages'>): number {
  return preview.pages.reduce((total, page) => total + page.redactions, 0)
}

export function redactedPdfFileName(originalName: string): string {
  const withoutExtension = originalName.replace(/\.pdf$/i, '').replace(/-redacted$/i, '')
  return `${withoutExtension || 'document'}-redacted.pdf`
}


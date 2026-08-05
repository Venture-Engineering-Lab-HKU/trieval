import type { ModalOcrResponse } from './types'

type ParsePdfInput = {
  deckId: string
  fileUrl: string
  maxPages?: number
}

export function isModalOcrConfigured(): boolean {
  return Boolean(process.env.MODAL_OCR_ENDPOINT)
}

function getParsePdfEndpoint(rawEndpoint: string): string {
  const endpoint = rawEndpoint.trim().replace(/\/+$/, '')
  if (endpoint.includes('modal.com/apps/')) {
    throw new Error(
      'MODAL_OCR_ENDPOINT is a Modal dashboard URL. Use the callable web endpoint from `modal deploy`, for example https://<workspace>--vcdeck-deepseek-ocr-web.modal.run'
    )
  }

  if (endpoint.endsWith('/parse-pdf')) {
    return endpoint
  }

  return `${endpoint}/parse-pdf`
}

export async function parsePdfWithModal(input: ParsePdfInput): Promise<ModalOcrResponse> {
  const rawEndpoint = process.env.MODAL_OCR_ENDPOINT
  if (!rawEndpoint) {
    throw new Error('MODAL_OCR_ENDPOINT is not configured')
  }
  const endpoint = getParsePdfEndpoint(rawEndpoint)

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(process.env.MODAL_OCR_SECRET
        ? { Authorization: `Bearer ${process.env.MODAL_OCR_SECRET}` }
        : {}),
    },
    body: JSON.stringify({
      deck_id: input.deckId,
      file_url: input.fileUrl,
      max_pages: input.maxPages ?? Number(process.env.OCR_MAX_PAGES || 40),
    }),
  })

  if (!response.ok) {
    const text = await response.text().catch(() => '')
    throw new Error(`Modal OCR failed with ${response.status} at ${endpoint}: ${text || response.statusText}`)
  }

  const payload = (await response.json()) as ModalOcrResponse
  if (!payload.combined_markdown || !Array.isArray(payload.pages)) {
    throw new Error('Modal OCR returned an invalid response')
  }

  return payload
}

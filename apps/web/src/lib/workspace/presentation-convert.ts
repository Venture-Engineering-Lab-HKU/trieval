// Turning an uploaded PowerPoint deck into a PDF: the rules both the browser
// and the convert route (src/app/api/decks/convert) go by. The conversion
// itself is LibreOffice inside that one Vercel function
// (lib/media/presentation-pdf.ts); nothing here loads it.
//
// The uploaded file stays in storage as it is. The PDF is stored beside it
// under the same name, and the submission points at the PDF, so everything
// after the upload (preview, human review, scoring with slide images) treats
// the deck as the PDF it now is.
//
// Where conversion is not available (a laptop, or a deploy whose build could
// not prepare LibreOffice) or the file is too large for it, a .pptx is still
// read directly (lib/media/pptx.ts). An old .ppt cannot be read directly, so
// it needs the conversion.

export const CONVERT_ROUTE = '/api/decks/convert'
export const DECK_BUCKET = 'pitch-decks'

/** Folders a signed-in person's uploads go to. A founder's upload is checked against their submit link instead. */
export const USER_UPLOAD_PREFIXES = ['customer-submissions/', 'admin-submissions/', 'customer-versions/', 'user-team-versions/', 'admin-versions/'] as const

export type PresentationExtension = 'pptx' | 'ppt'

export function presentationExtension(nameOrPath: string | null | undefined): PresentationExtension | null {
  const match = /\.(pptx|ppt)$/i.exec(nameOrPath || '')
  return match ? (match[1].toLowerCase() as PresentationExtension) : null
}

/** Where the PDF made from a stored deck is kept: beside it, under the same name. */
export function convertedPdfPath(path: string): string {
  return path.replace(/\.(pptx|ppt)$/i, '.pdf')
}

/** A storage path a signed-in person may ask to convert: one of the upload folders, a plain path, a PowerPoint file. */
export function isUserDeckPath(path: unknown): path is string {
  return typeof path === 'string' && path.length < 600 && !path.includes('..') && !path.includes('//') && !path.startsWith('/')
    && /^[A-Za-z0-9._\-/]+$/.test(path) && USER_UPLOAD_PREFIXES.some((prefix) => path.startsWith(prefix)) && presentationExtension(path) !== null
}

export type ConvertedDeck = { file_url: string; path: string; pages: number }
/** Why there is no PDF: the caller decides whether the deck can still be used as it is. */
export type ConvertRefusal = { reason: 'unavailable' | 'too-large' | 'failed'; message: string }

type Request = (input: string, init?: RequestInit) => Promise<Response>

/**
 * Asks the site to convert a deck that is already in storage. Resolves with the
 * PDF, or with the reason there is none. Never throws for a deck that simply
 * could not be converted; it throws only when the answer cannot be understood.
 */
export async function convertStoredPresentation(request: Request, input: { path: string; token?: string }): Promise<ConvertedDeck | ConvertRefusal> {
  let response: Response
  try {
    response = await request(CONVERT_ROUTE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })
  } catch {
    return { reason: 'unavailable', message: 'The conversion could not be reached.' }
  }
  const payload = await response.json().catch(() => null) as (Partial<ConvertedDeck> & { error?: string; reason?: string }) | null
  if (response.ok && payload && typeof payload.file_url === 'string' && typeof payload.path === 'string') {
    return { file_url: payload.file_url, path: payload.path, pages: Number(payload.pages) || 0 }
  }
  const reason = payload?.reason === 'too-large' || payload?.reason === 'failed' ? payload.reason : 'unavailable'
  return { reason, message: typeof payload?.error === 'string' ? payload.error : 'This PowerPoint file could not be converted to PDF.' }
}

export function isConvertedDeck(result: ConvertedDeck | ConvertRefusal): result is ConvertedDeck {
  return 'file_url' in result
}

/**
 * What to store for an uploaded deck: the PDF when the conversion worked; the
 * .pptx itself when it did not (it is then read directly); an error for an
 * old .ppt, which can only be used converted.
 */
export function deckAfterConversion(original: { url: string; path: string; name: string }, result: ConvertedDeck | ConvertRefusal): { url: string; converted: boolean } {
  if (isConvertedDeck(result)) return { url: result.file_url, converted: true }
  if (presentationExtension(original.path) === 'ppt') {
    throw new Error(result.reason === 'too-large'
      ? `${original.name} is too large to convert. Save it as PDF and add that.`
      : `${original.name} is an old PowerPoint file and could not be converted. Save it as .pptx or PDF and add that.`)
  }
  return { url: original.url, converted: false }
}

/**
 * The address to save for a file that was just uploaded. Anything that is not
 * a PowerPoint deck keeps its own address. A deck is converted first; see
 * deckAfterConversion for what happens when it cannot be.
 */
export async function storedDeckUrl(request: Request, uploaded: { path: string; url: string; name: string }, token?: string): Promise<string> {
  if (!presentationExtension(uploaded.path)) return uploaded.url
  return deckAfterConversion(uploaded, await convertStoredPresentation(request, token ? { path: uploaded.path, token } : { path: uploaded.path })).url
}

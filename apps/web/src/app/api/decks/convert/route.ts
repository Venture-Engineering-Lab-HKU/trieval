import { NextRequest, NextResponse } from 'next/server'
import { createServiceRoleClient, requireRole } from '@/lib/server-auth'
import { PresentationPdfError, presentationPdfAvailable, presentationToPdf, PRESENTATION_PDF } from '@/lib/media/presentation-pdf'
import { competitionState, isToken, isUploadPath } from '@/lib/workspace/competition/rules'
import { DECK_BUCKET, convertedPdfPath, isUserDeckPath, presentationExtension } from '@/lib/workspace/presentation-convert'

// POST { path, token? }: turns a PowerPoint deck that is already in storage
// into a PDF stored beside it, and answers with the PDF's address.
//
// This is the only route that carries LibreOffice (about 200 MB, prepared by
// scripts/prepare-libreoffice.mjs and listed in next.config.ts). Everything
// else asks this route, so no other function grows. For the same reason this
// file must import nothing that leads to the scoring code (PDF reading, the
// image tools): with those it passed Vercel's 250 MB limit on the first try.
// scripts/verify-scout-traces.mjs checks both.
//
// Who may ask: a signed-in person, for a file in one of the upload folders; or
// a founder on a team's submit link, for a file uploaded through that link.
// The answer never says more than the PDF's address, and a PDF is only ever
// written beside the PowerPoint file it came from.

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
// First use unpacks LibreOffice (about 3 s); a 33 MB deck took 17.5 s.
export const maxDuration = 300

const refusal = (reason: 'unavailable' | 'too-large' | 'failed', error: string, status: number) => NextResponse.json({ error, reason }, { status })

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({})) as { path?: unknown; token?: unknown }
  const db = createServiceRoleClient()

  // Who is asking, and are they allowed to ask for this file?
  if (body.token !== undefined) {
    if (!db) return NextResponse.json({ error: 'Submissions are unavailable right now.' }, { status: 503 })
    // The team behind the link, read here rather than through submit-server (which leads to the scoring code).
    const found = isToken(body.token)
      ? await db.from('cohorts').select('cohort_id, status, submission_opens_at, submission_closes_at').eq('submit_token', body.token).maybeSingle()
      : null
    const row = found && !found.error ? found.data as { cohort_id: string; status: string | null; submission_opens_at: string | null; submission_closes_at: string | null } | null : null
    if (!row) return NextResponse.json({ error: 'This submit link is not valid.' }, { status: 404 })
    if (competitionState({ status: row.status, opensAt: row.submission_opens_at, closesAt: row.submission_closes_at }) !== 'open') return NextResponse.json({ error: 'Submissions are closed.' }, { status: 409 })
    if (typeof body.path !== 'string' || !isUploadPath(body.path, row.cohort_id) || !presentationExtension(body.path)) return NextResponse.json({ error: 'Upload your deck again.' }, { status: 400 })
  } else {
    const auth = await requireRole(request, ['user', 'entrepreneur', 'team_admin', 'admin', 'super_admin'])
    if ('response' in auth) return auth.response
    if (!isUserDeckPath(body.path)) return NextResponse.json({ error: 'This file cannot be converted.' }, { status: 400 })
  }
  const path = body.path as string
  const extension = presentationExtension(path)!

  if (!presentationPdfAvailable()) return refusal('unavailable', 'PowerPoint conversion is not available here.', 503)
  if (!db) return refusal('unavailable', 'Storage is not available right now.', 503)
  const storage = db.storage.from(DECK_BUCKET)
  const pdfPath = convertedPdfPath(path)
  const answer = (pages: number) => NextResponse.json({ file_url: storage.getPublicUrl(pdfPath).data.publicUrl, path: pdfPath, pages })

  try {
    const source = await storage.download(path)
    if (source.error || !source.data) return NextResponse.json({ error: 'The uploaded file was not found. Upload it again.' }, { status: 404 })
    if (source.data.size > PRESENTATION_PDF.maxInputBytes) return refusal('too-large', `This PowerPoint file is larger than ${Math.round(PRESENTATION_PDF.maxInputBytes / 1048576)} MB, so it cannot be converted to PDF.`, 413)
    const converted = await presentationToPdf(new Uint8Array(await source.data.arrayBuffer()), extension)
    const stored = await storage.upload(pdfPath, converted.pdf, { contentType: 'application/pdf', upsert: true })
    if (stored.error) {
      console.error('[convert] the PDF could not be stored:', stored.error.message)
      return refusal('failed', 'The PDF could not be saved. Try again.', 502)
    }
    console.log(`[convert] ${extension} ${Math.round(source.data.size / 1024)} KB -> ${converted.pages} pages, ${Math.round(converted.pdf.length / 1024)} KB in ${converted.ms} ms${converted.firstUse ? ' (first use)' : ''}`)
    return answer(converted.pages)
  } catch (error) {
    if (error instanceof PresentationPdfError) return refusal(error.reason, error.message, error.reason === 'unavailable' ? 503 : error.reason === 'too-large' ? 413 : 422)
    console.error('[convert]', error instanceof Error ? error.message : error)
    return refusal('failed', 'This PowerPoint file could not be converted to PDF.', 500)
  }
}

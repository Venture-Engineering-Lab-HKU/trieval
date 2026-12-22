import { NextRequest, NextResponse } from 'next/server'
import { requireRole, adminRoles } from '@/lib/server-auth'
import { PptxError, isZip, pptxText, readPptx } from '@/lib/media/pptx'

export const runtime = 'nodejs'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, adminRoles())
  if ('response' in auth) {
    return auth.response
  }
  const db = auth.supabase

  try {
    const resolvedParams = await params
    const deckId = resolvedParams.id

    // Get deck information
    const { data: deck, error: deckError } = await db
      .from('decks')
      .select('file_url, extracted_text')
      .eq('deck_id', deckId)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
    }

    // If text already extracted, return it
    if (deck.extracted_text) {
      return NextResponse.json({
        text: deck.extracted_text,
        cached: true
      })
    }

    // Download PDF from Supabase storage
    const pdfResponse = await fetch(deck.file_url)
    if (!pdfResponse.ok) {
      return NextResponse.json({ error: 'Failed to download PDF' }, { status: 500 })
    }

    const pdfBuffer = await pdfResponse.arrayBuffer()
    const uint8Array = new Uint8Array(pdfBuffer)

    // Extract text: a PowerPoint deck is read directly, a PDF with pdf-parse.
    let extractedText: string
    let pages: number | null = null
    let info: unknown = null
    if (isZip(uint8Array)) {
      try {
        const deck = readPptx(uint8Array)
        extractedText = pptxText(deck)
        pages = deck.slides.length
      } catch (error) {
        return NextResponse.json({ error: error instanceof PptxError ? error.message : 'The PowerPoint file could not be read' }, { status: 400 })
      }
    } else {
      const { default: pdfParse } = await import('pdf-parse-fork')
      const pdfData = await pdfParse(uint8Array)
      extractedText = pdfData.text
      pages = pdfData.numpages
      info = pdfData.info
    }

    if (!extractedText || extractedText.trim().length === 0) {
      return NextResponse.json({ error: 'No text found in PDF' }, { status: 400 })
    }

    // Save extracted text to database
    const { error: updateError } = await db
      .from('decks')
      .update({
        extracted_text: extractedText,
        status: 'uploaded' // Ensure status is updated
      })
      .eq('deck_id', deckId)

    if (updateError) {
      console.error('Failed to save extracted text:', updateError)
      // Still return the text even if saving fails
    }

    return NextResponse.json({
      text: extractedText,
      cached: false,
      pages,
      info
    })

  } catch (error) {
    console.error('PDF extraction error:', error)

    // Provide more specific error messages
    if (error instanceof Error) {
      if (error.message.includes('Invalid PDF')) {
        return NextResponse.json({ error: 'Invalid PDF file format' }, { status: 400 })
      }
      if (error.message.includes('Encrypted')) {
        return NextResponse.json({ error: 'PDF is encrypted or password protected' }, { status: 400 })
      }
    }

    return NextResponse.json({
      error: 'Failed to extract text from PDF',
      details: error instanceof Error ? error.message : 'Unknown error'
    }, { status: 500 })
  }
}

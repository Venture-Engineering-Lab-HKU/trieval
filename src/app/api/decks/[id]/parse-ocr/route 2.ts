import { NextRequest, NextResponse } from 'next/server'
import { ensureDeckOcrText } from '@/lib/ocr/deck-ocr'
import { requireRole } from '@/lib/server-auth'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireRole(request, ['super_admin', 'admin', 'user', 'entrepreneur'])
  if ('response' in auth) return auth.response

  const db = auth.supabase
  const { id } = await params

  const { data: deck, error: deckError } = await db
    .from('decks')
    .select('deck_id, submitted_by_user_id, content_type')
    .eq('deck_id', id)
    .single()

  if (deckError || !deck) {
    return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
  }

  if (auth.role === 'entrepreneur' && deck.submitted_by_user_id !== auth.user.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  if ((deck.content_type || 'pdf') !== 'pdf') {
    return NextResponse.json({ error: 'OCR parsing is only available for PDF decks' }, { status: 400 })
  }

  try {
    const extractedText = await ensureDeckOcrText(id, db)

    if (!extractedText) {
      return NextResponse.json(
        { error: 'OCR is not configured. Set MODAL_OCR_ENDPOINT first.' },
        { status: 503 }
      )
    }

    return NextResponse.json({
      success: true,
      deck_id: id,
      character_count: extractedText.length,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to parse deck with OCR'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

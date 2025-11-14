import { NextRequest, NextResponse } from 'next/server'
import { generateAllEvaluations } from '@/lib/evaluation-generator'
import { supabase } from '@/lib/supabase'

export async function POST(request: NextRequest) {
  try {
    const { deck_id, llm_provider } = await request.json()

    if (!deck_id) {
      return NextResponse.json({ error: 'deck_id is required' }, { status: 400 })
    }

    const { data: deck, error: deckError } = await supabase
      .from('decks')
      .select('status')
      .eq('deck_id', deck_id)
      .single()

    if (deckError || !deck) {
      return NextResponse.json({ error: 'Deck not found' }, { status: 404 })
    }

    if (deck.status === 'evaluating') {
      return NextResponse.json(
        { error: 'Evaluations are already running for this deck' },
        { status: 409 }
      )
    }

    // Generate evaluations asynchronously with specified LLM provider
    await generateAllEvaluations(deck_id, llm_provider || 'openai-gpt4')

    return NextResponse.json({ success: true, message: 'Evaluations generated successfully' })
  } catch (error) {
    console.error('Evaluation generation error:', error)
    return NextResponse.json(
      { error: 'Failed to generate evaluations' },
      { status: 500 }
    )
  }
}

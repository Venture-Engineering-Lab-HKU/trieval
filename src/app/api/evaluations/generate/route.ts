import { NextRequest, NextResponse } from 'next/server'
import { generateAllEvaluations } from '@/lib/evaluation-generator'
import { supabase } from '@/lib/supabase'

export async function POST(request: NextRequest) {
  try {
    const { deck_id, llm_provider, visual_analysis } = await request.json()

    if (!deck_id) {
      return NextResponse.json({ error: 'deck_id is required' }, { status: 400 })
    }

    const { data: deck, error: deckError } = await supabase
      .from('decks')
      .select('status, enable_visual_analysis')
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

    const visualAnalysisFlag = typeof visual_analysis === 'boolean'
      ? visual_analysis
      : deck.enable_visual_analysis ?? false

    if (deck.enable_visual_analysis !== visualAnalysisFlag) {
      await supabase
        .from('decks')
        .update({ enable_visual_analysis: visualAnalysisFlag })
        .eq('deck_id', deck_id)
    }

    // Generate evaluations asynchronously with specified LLM provider
    await generateAllEvaluations(deck_id, llm_provider || 'openai-gpt4', {
      visualAnalysis: visualAnalysisFlag,
    })

    return NextResponse.json({ success: true, message: 'Evaluations generated successfully' })
  } catch (error) {
    console.error('Evaluation generation error:', error)
    return NextResponse.json(
      { error: 'Failed to generate evaluations' },
      { status: 500 }
    )
  }
}

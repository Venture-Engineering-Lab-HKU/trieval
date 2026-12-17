import type { SupabaseClient } from '@supabase/supabase-js'
import { isModalOcrConfigured, parsePdfWithModal } from './modal-client'
import type { ModalOcrResponse } from './types'
import { materialAccessConfig } from '@/lib/workspace/material-storage'
import { materialReadUrl } from '@/lib/workspace/material-storage-server'

type DeckForOcr = {
  deck_id: string
  file_url: string
  content_type?: 'pdf' | 'image' | 'video' | null
  extracted_text?: string | null
}

type ParseJobRow = {
  job_id: string
}

function hasUsefulText(value?: string | null): boolean {
  return Boolean(value && value.trim().length >= 80)
}

async function createParseJob(
  dbClient: SupabaseClient,
  deckId: string,
  provider: string
): Promise<string | null> {
  const { data, error } = await dbClient
    .from('deck_parse_jobs')
    .insert({
      deck_id: deckId,
      provider,
      status: 'running',
      started_at: new Date().toISOString(),
    })
    .select('job_id')
    .single()

  if (error) {
    console.warn('Could not create OCR parse job:', error.message)
    return null
  }

  return (data as ParseJobRow).job_id
}

async function storeOcrResult(
  dbClient: SupabaseClient,
  jobId: string | null,
  deckId: string,
  result: ModalOcrResponse
): Promise<void> {
  if (jobId) {
    const pageRows = result.pages.map((page) => ({
      job_id: jobId,
      deck_id: deckId,
      page_number: page.page_number,
      ocr_markdown: page.ocr_markdown || '',
      raw_output: page.raw_output || {},
      confidence: page.confidence ?? null,
      image_metadata: page.image_metadata || {},
    }))

    if (pageRows.length > 0) {
      const { error: pagesError } = await dbClient
        .from('deck_ocr_pages')
        .insert(pageRows)

      if (pagesError) {
        throw new Error(`Failed to store OCR pages: ${pagesError.message}`)
      }
    }

    const { error: jobError } = await dbClient
      .from('deck_parse_jobs')
      .update({
        status: 'completed',
        provider: result.provider,
        page_count: result.page_count,
        combined_markdown: result.combined_markdown,
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('job_id', jobId)

    if (jobError) {
      throw new Error(`Failed to update OCR job: ${jobError.message}`)
    }
  }

  const { error: deckError } = await dbClient
    .from('decks')
    .update({
      extracted_text: result.combined_markdown,
    })
    .eq('deck_id', deckId)

  if (deckError) {
    console.warn('Could not update decks.extracted_text with OCR output:', deckError.message)
  }
}

async function markParseJobFailed(
  dbClient: SupabaseClient,
  jobId: string | null,
  message: string
): Promise<void> {
  if (!jobId) return

  await dbClient
    .from('deck_parse_jobs')
    .update({
      status: 'failed',
      error_message: message,
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('job_id', jobId)
}

export async function ensureDeckOcrText(
  deckId: string,
  dbClient: SupabaseClient
): Promise<string | null> {
  const { data: deck, error } = await dbClient
    .from('decks')
    .select('deck_id, file_url, content_type, extracted_text')
    .eq('deck_id', deckId)
    .single()

  if (error || !deck) {
    throw new Error(error?.message || 'Deck not found')
  }

  const typedDeck = deck as DeckForOcr
  if ((typedDeck.content_type || 'pdf') !== 'pdf') {
    return typedDeck.extracted_text || null
  }

  if (hasUsefulText(typedDeck.extracted_text)) {
    return typedDeck.extracted_text || null
  }

  const { data: latestJob } = await dbClient
    .from('deck_parse_jobs')
    .select('combined_markdown')
    .eq('deck_id', deckId)
    .eq('status', 'completed')
    .not('combined_markdown', 'is', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  const latestMarkdown = latestJob?.combined_markdown as string | undefined
  if (hasUsefulText(latestMarkdown)) {
    return latestMarkdown || null
  }

  if (!isModalOcrConfigured()) {
    return null
  }

  const provider = process.env.OCR_PROVIDER || 'modal-deepseek-ocr'
  const jobId = await createParseJob(dbClient, deckId, provider)

  try {
    // The OCR service downloads the file itself, so it gets a signed link
    // that outlives its queue wait but still expires the same hour.
    const result = await parsePdfWithModal({
      deckId,
      fileUrl: await materialReadUrl(typedDeck.file_url, {
        seconds: materialAccessConfig.externalServiceSeconds,
        db: dbClient,
      }),
    })
    await storeOcrResult(dbClient, jobId, deckId, result)
    return result.combined_markdown
  } catch (ocrError) {
    const message = ocrError instanceof Error ? ocrError.message : 'OCR failed'
    await markParseJobFailed(dbClient, jobId, message)
    throw ocrError
  }
}

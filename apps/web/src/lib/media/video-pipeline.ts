import type { SupabaseClient } from '@supabase/supabase-js'
import type { VideoTranscript, VideoAnalysisNormalizedOutput } from '../types'
import { analyzeVideoPitch } from './gemini-video'
import { formatVideoEvidenceText, normalizeVideoAnalysisOutput, detectVideoProvider } from './video-utils'
import { getYouTubeTranscript } from './youtube-adapter'
import { getLoomVideoInfo } from './loom-adapter'
import { transcribeFromUrl } from './whisper'
import { materialAccessConfig } from '../workspace/material-storage'

const DEFAULT_MODEL = process.env.GEMINI_VIDEO_MODEL || 'gemini-2.5-flash'

export type PipelineResult = {
  modelUsed: string
  transcript: VideoTranscript | null
  normalizedOutput: VideoAnalysisNormalizedOutput
  evidenceText: string
  summary: string
  geminiFileName?: string
  geminiFileUri?: string
  visualRaw?: VideoAnalysisNormalizedOutput
  cached: boolean
}

type RunPipelineOptions = {
  force?: boolean
  model?: string
  whisperProvider?: 'groq' | 'openai'
}

type VideoAssetRow = {
  source_type: string
  source_url: string
  normalized_source_url: string
  mime_type: string | null
  original_filename: string | null
  audio_storage_path: string | null
  audio_storage_bucket: string | null
}

type CachedAnalysisRow = {
  status: string
  evidence_text: string | null
  normalized_output: VideoAnalysisNormalizedOutput | null
  summary: string | null
  model_used: string | null
  prompt_used: string | null
  raw_response: Record<string, unknown> | null
  gemini_file_name: string | null
  gemini_file_uri: string | null
  transcript_text: string | null
  transcript_provider: string | null
  transcript_model: string | null
  gemini_visual_raw: VideoAnalysisNormalizedOutput | null
}

// ─── Speech channel helpers ───────────────────────────────────────────────────

async function getSpeechTranscript(
  asset: VideoAssetRow,
  dbClient: SupabaseClient,
  opts: RunPipelineOptions
): Promise<VideoTranscript | null> {
  const provider = detectVideoProvider(asset.normalized_source_url)

  // YouTube: use caption API (free, no audio download)
  if (provider === 'youtube') {
    const ytTranscript = await getYouTubeTranscript(asset.normalized_source_url)
    if (ytTranscript) return ytTranscript
    // null = captions disabled → Gemini will handle audio natively
    return null
  }

  // Loom: native VTT transcript is fetched alongside the CDN URL in the visual channel;
  // we return it separately after getLoomVideoInfo resolves (see runVideoPipeline).
  // This helper is called only for the upload path.
  if (provider === 'loom') {
    return null
  }

  // Direct upload: use the extracted audio file stored in Supabase
  if (asset.audio_storage_path && asset.audio_storage_bucket) {
    const { data: signedUrlData } = await dbClient.storage
      .from(asset.audio_storage_bucket)
      .createSignedUrl(asset.audio_storage_path, materialAccessConfig.serverReadSeconds)

    if (signedUrlData?.signedUrl) {
      try {
        return await transcribeFromUrl(signedUrlData.signedUrl, {
          provider: opts.whisperProvider,
        })
      } catch (err) {
        console.warn('[video-pipeline] Whisper transcription failed, continuing without transcript:', err)
        return null
      }
    }
  }

  return null
}

// ─── Evidence text builder (adds transcript section) ─────────────────────────

function buildEvidenceTextWithTranscript(
  output: VideoAnalysisNormalizedOutput,
  transcript: VideoTranscript | null
): string {
  const base = formatVideoEvidenceText(output)

  if (!transcript || !transcript.text.trim()) return base

  const providerLabel: Record<string, string> = {
    'groq-whisper': 'Groq Whisper (whisper-large-v3-turbo)',
    'openai-whisper': 'OpenAI Whisper (whisper-1)',
    'youtube-captions': 'YouTube Captions',
    'loom-native': 'Loom Auto-Transcript',
    'gemini-audio': 'Gemini Audio',
    none: 'None',
  }

  const label = providerLabel[transcript.provider] ?? transcript.provider

  return [
    base,
    '',
    `=== SPEECH TRANSCRIPT (${label}) ===`,
    transcript.text,
  ].join('\n')
}

// ─── Main orchestrator ────────────────────────────────────────────────────────

export async function runVideoPipeline(
  deckId: string,
  dbClient: SupabaseClient,
  opts: RunPipelineOptions = {}
): Promise<PipelineResult> {
  // Load deck
  const { data: deck, error: deckError } = await dbClient
    .from('decks')
    .select('deck_id, content_type, source_type, file_url, extracted_text')
    .eq('deck_id', deckId)
    .single()

  if (deckError || !deck) throw new Error('Deck not found')
  if (deck.content_type !== 'video') throw new Error('Deck is not a video submission')

  // Check cache
  if (!opts.force) {
    const { data: cached } = await dbClient
      .from('video_analyses')
      .select(
        'status, evidence_text, normalized_output, summary, model_used, prompt_used, raw_response, gemini_file_name, gemini_file_uri, transcript_text, transcript_provider, transcript_model, gemini_visual_raw'
      )
      .eq('deck_id', deckId)
      .maybeSingle()

    const c = cached as CachedAnalysisRow | null

    if (c?.status === 'completed' && c.evidence_text) {
      // Sync extracted_text if it drifted
      if (deck.extracted_text !== c.evidence_text) {
        await dbClient.from('decks').update({ extracted_text: c.evidence_text }).eq('deck_id', deckId)
      }

      const transcript: VideoTranscript | null =
        c.transcript_text
          ? {
              text: c.transcript_text,
              provider: (c.transcript_provider ?? 'none') as VideoTranscript['provider'],
              model: c.transcript_model ?? '',
            }
          : null

      return {
        modelUsed: c.model_used ?? DEFAULT_MODEL,
        transcript,
        normalizedOutput:
          c.normalized_output ?? normalizeVideoAnalysisOutput({ summary: c.summary ?? 'Not stated' }),
        evidenceText: c.evidence_text,
        summary: c.summary ?? 'Not stated',
        geminiFileName: c.gemini_file_name ?? undefined,
        geminiFileUri: c.gemini_file_uri ?? undefined,
        visualRaw: c.gemini_visual_raw ?? undefined,
        cached: true,
      }
    }
  }

  // Load video asset
  const { data: asset, error: assetError } = await dbClient
    .from('video_assets')
    .select('source_type, source_url, normalized_source_url, mime_type, original_filename, audio_storage_path, audio_storage_bucket')
    .eq('deck_id', deckId)
    .single()

  if (assetError || !asset) throw new Error('Video asset metadata not found for this submission')

  const videoAsset = asset as VideoAssetRow
  const provider = detectVideoProvider(videoAsset.normalized_source_url)
  const model = opts.model ?? DEFAULT_MODEL

  // Mark as processing
  await dbClient.from('video_analyses').upsert(
    {
      deck_id: deckId,
      provider: 'gemini',
      model_used: model,
      status: 'processing',
      error_message: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'deck_id' }
  )

  try {
    let transcript: VideoTranscript | null = null
    let cdnOverrideUrl: string | null = null

    // ── Source-specific setup ──────────────────────────────────────────────
    if (provider === 'loom') {
      // For Loom, fetch CDN URL and native transcript in one call
      const loomInfo = await getLoomVideoInfo(videoAsset.normalized_source_url)
      cdnOverrideUrl = loomInfo.cdnUrl
      transcript = loomInfo.transcript
    } else {
      // For YouTube and direct uploads, fetch transcript independently
      transcript = await getSpeechTranscript(videoAsset, dbClient, opts)
    }

    // ── Gemini visual analysis (+ synthesis if we have a transcript) ───────
    const analysis = await analyzeVideoPitch({
      sourceUrl: videoAsset.source_url,
      normalizedSourceUrl: videoAsset.normalized_source_url,
      sourceType: videoAsset.source_type as 'upload' | 'external_url',
      mimeType: videoAsset.mime_type,
      originalFilename: videoAsset.original_filename,
      model,
      priorTranscript: transcript?.text ?? null,
      cdnOverrideUrl,
    })

    // Attach transcript to the normalized output for downstream consumers
    if (transcript) {
      analysis.normalizedOutput.transcript = transcript
    }

    const evidenceText = buildEvidenceTextWithTranscript(analysis.normalizedOutput, transcript)

    // ── Persist ────────────────────────────────────────────────────────────
    await dbClient.from('video_analyses').upsert(
      {
        deck_id: deckId,
        provider: 'gemini',
        model_used: analysis.modelUsed,
        status: 'completed',
        prompt_used: analysis.promptUsed,
        raw_response: analysis.rawResponse,
        normalized_output: analysis.normalizedOutput,
        evidence_text: evidenceText,
        summary: analysis.summary,
        gemini_file_name: analysis.geminiFileName ?? null,
        gemini_file_uri: analysis.geminiFileUri ?? null,
        gemini_visual_raw: analysis.visualRaw ?? null,
        synthesis_prompt: analysis.promptUsed,
        transcript_text: transcript?.text ?? null,
        transcript_provider: transcript?.provider ?? 'none',
        transcript_model: transcript?.model ?? null,
        error_message: null,
        updated_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      },
      { onConflict: 'deck_id' }
    )

    await dbClient.from('decks').update({ extracted_text: evidenceText }).eq('deck_id', deckId)

    return {
      modelUsed: analysis.modelUsed,
      transcript,
      normalizedOutput: analysis.normalizedOutput,
      evidenceText,
      summary: analysis.summary,
      geminiFileName: analysis.geminiFileName,
      geminiFileUri: analysis.geminiFileUri,
      visualRaw: analysis.visualRaw,
      cached: false,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown video pipeline error'

    await dbClient.from('video_analyses').upsert(
      {
        deck_id: deckId,
        provider: 'gemini',
        model_used: model,
        status: 'failed',
        error_message: message,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'deck_id' }
    )

    throw error
  }
}

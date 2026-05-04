import type { SupabaseClient } from '@supabase/supabase-js'
import type { DeckSourceType, VideoAnalysisNormalizedOutput, VideoAnalysisStatus } from './types'
import {
  detectVideoProvider,
  formatVideoEvidenceText,
  isSupportedExternalVideoProvider,
  normalizeVideoAnalysisOutput,
} from './video-utils'

const DEFAULT_GEMINI_VIDEO_MODEL = process.env.GEMINI_VIDEO_MODEL || 'gemini-2.5-flash'
let googleGenAiModulePromise: Promise<typeof import('@google/genai')> | null = null

const VIDEO_ANALYSIS_PROMPT = [
  'You are analyzing a startup pitch video for downstream venture evaluation.',
  'Focus on the actual claims made in the video, visible slide content, product explanation, market logic, business model, traction, and delivery quality.',
  'Do not invent missing facts.',
  'If information is absent, return "Not stated" for strings and [] for lists.',
  'Return strictly valid JSON matching the schema.',
  'Include MM:SS timestamps where possible in evidence_timestamps.',
].join(' ')

const VIDEO_ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    problem: { type: 'string' },
    solution: { type: 'string' },
    target_customer: { type: 'string' },
    business_model: { type: 'string' },
    traction: { type: 'string' },
    team: { type: 'string' },
    market: { type: 'string' },
    strengths: {
      type: 'array',
      items: { type: 'string' },
    },
    risks: {
      type: 'array',
      items: { type: 'string' },
    },
    delivery_notes: {
      type: 'array',
      items: { type: 'string' },
    },
    unanswered_questions: {
      type: 'array',
      items: { type: 'string' },
    },
    evidence_timestamps: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          timestamp: { type: 'string' },
          observation: { type: 'string' },
        },
        required: ['timestamp', 'observation'],
      },
    },
  },
  required: [
    'summary',
    'problem',
    'solution',
    'target_customer',
    'business_model',
    'traction',
    'team',
    'market',
    'strengths',
    'risks',
    'delivery_notes',
    'unanswered_questions',
    'evidence_timestamps',
  ],
}

type AnalyzeVideoPitchInput = {
  sourceUrl: string
  normalizedSourceUrl: string
  sourceType: DeckSourceType
  mimeType?: string | null
  originalFilename?: string | null
  model?: string
}

type AnalyzeVideoPitchResult = {
  modelUsed: string
  promptUsed: string
  rawResponse: Record<string, unknown>
  normalizedOutput: VideoAnalysisNormalizedOutput
  evidenceText: string
  summary: string
  geminiFileName?: string
  geminiFileUri?: string
}

type EnsureVideoAnalysisOptions = {
  force?: boolean
  model?: string
}

type VideoAnalysisCacheRecord = {
  status: VideoAnalysisStatus
  evidence_text?: string | null
  normalized_output?: VideoAnalysisNormalizedOutput | null
  summary?: string | null
  model_used?: string | null
  prompt_used?: string | null
  raw_response?: Record<string, unknown> | null
  gemini_file_name?: string | null
  gemini_file_uri?: string | null
}

async function loadGoogleGenAi() {
  if (!googleGenAiModulePromise) {
    googleGenAiModulePromise = import('@google/genai')
  }

  return googleGenAiModulePromise
}

async function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY

  if (!apiKey) {
    throw new Error('Missing GEMINI_API_KEY')
  }

  const { GoogleGenAI } = await loadGoogleGenAi()
  return new GoogleGenAI({ apiKey })
}

type GeminiClient = Awaited<ReturnType<typeof getGeminiClient>>

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function waitForGeminiFileActive(ai: GeminiClient, fileName: string) {
  const { FileState } = await loadGoogleGenAi()

  for (let attempt = 0; attempt < 60; attempt += 1) {
    const file = await ai.files.get({ name: fileName })

    if (file.state === FileState.ACTIVE) {
      return file
    }

    if (file.state === FileState.FAILED) {
      const errorRecord = file.error as { message?: unknown } | undefined
      const reason =
        typeof errorRecord?.message === 'string'
          ? errorRecord.message
          : 'Unknown file processing error'
      throw new Error(`Gemini file processing failed: ${reason}`)
    }

    await sleep(2000)
  }

  throw new Error('Timed out waiting for Gemini to process the video')
}

async function uploadRemoteVideo(
  ai: GeminiClient,
  sourceUrl: string,
  mimeType?: string | null,
  displayName?: string | null
) {
  const response = await fetch(sourceUrl)

  if (!response.ok) {
    throw new Error(`Failed to download video from source URL (${response.status})`)
  }

  const blob = await response.blob()
  const resolvedMimeType = mimeType || response.headers.get('content-type') || blob.type || 'video/mp4'

  const uploadedFile = await ai.files.upload({
    file: blob,
    config: {
      mimeType: resolvedMimeType,
      displayName: displayName || 'pitch-video',
    },
  })

  if (!uploadedFile.name) {
    throw new Error('Gemini file upload did not return a file name')
  }

  return waitForGeminiFileActive(ai, uploadedFile.name)
}

export async function analyzeVideoPitch({
  sourceUrl,
  normalizedSourceUrl,
  sourceType,
  mimeType,
  originalFilename,
  model = DEFAULT_GEMINI_VIDEO_MODEL,
}: AnalyzeVideoPitchInput): Promise<AnalyzeVideoPitchResult> {
  const ai = await getGeminiClient()
  const { createPartFromUri, createUserContent } = await loadGoogleGenAi()
  const provider = detectVideoProvider(normalizedSourceUrl)
  let geminiFileName: string | undefined
  let geminiFileUri: string | undefined
  let videoPart: ReturnType<typeof createPartFromUri>

  if (sourceType === 'external_url' && provider === 'youtube') {
    videoPart = createPartFromUri(normalizedSourceUrl, mimeType || 'video/*')
  } else {
    if (sourceType === 'external_url' && !isSupportedExternalVideoProvider(provider)) {
      throw new Error('Only YouTube and direct video file URLs are supported right now')
    }

    const uploadedFile = await uploadRemoteVideo(ai, sourceUrl, mimeType, originalFilename)

    if (!uploadedFile.uri || !uploadedFile.mimeType) {
      throw new Error('Gemini upload finished without a usable file URI')
    }

    geminiFileName = uploadedFile.name
    geminiFileUri = uploadedFile.uri
    videoPart = createPartFromUri(uploadedFile.uri, uploadedFile.mimeType)
  }

  const response = await ai.models.generateContent({
    model,
    contents: createUserContent([videoPart, VIDEO_ANALYSIS_PROMPT]),
    config: {
      responseMimeType: 'application/json',
      responseJsonSchema: VIDEO_ANALYSIS_SCHEMA,
    },
  })

  const responseText = response.text?.trim()

  if (!responseText) {
    throw new Error('Gemini returned an empty response for the video analysis')
  }

  let parsedResponse: unknown

  try {
    parsedResponse = JSON.parse(responseText)
  } catch {
    throw new Error('Gemini returned invalid JSON for the video analysis')
  }

  const normalizedOutput = normalizeVideoAnalysisOutput(parsedResponse)

  return {
    modelUsed: model,
    promptUsed: VIDEO_ANALYSIS_PROMPT,
    rawResponse: JSON.parse(JSON.stringify(response)) as Record<string, unknown>,
    normalizedOutput,
    evidenceText: formatVideoEvidenceText(normalizedOutput),
    summary: normalizedOutput.summary,
    geminiFileName,
    geminiFileUri,
  }
}

export async function ensureVideoAnalysisForDeck(
  deckId: string,
  dbClient: SupabaseClient,
  options: EnsureVideoAnalysisOptions = {}
) {
  const { data: deck, error: deckError } = await dbClient
    .from('decks')
    .select('deck_id, content_type, source_type, file_url, extracted_text')
    .eq('deck_id', deckId)
    .single()

  if (deckError || !deck) {
    throw new Error('Deck not found')
  }

  if (deck.content_type !== 'video') {
    throw new Error('Deck is not a video submission')
  }

  const { data: cachedAnalysis } = await dbClient
    .from('video_analyses')
    .select('status, evidence_text, normalized_output, summary, model_used, prompt_used, raw_response, gemini_file_name, gemini_file_uri')
    .eq('deck_id', deckId)
    .maybeSingle()

  const typedCachedAnalysis = cachedAnalysis as VideoAnalysisCacheRecord | null

  if (!options.force && typedCachedAnalysis?.status === 'completed' && typedCachedAnalysis.evidence_text) {
    if (deck.extracted_text !== typedCachedAnalysis.evidence_text) {
      await dbClient
        .from('decks')
        .update({ extracted_text: typedCachedAnalysis.evidence_text })
        .eq('deck_id', deckId)
    }

    return {
      modelUsed: typedCachedAnalysis.model_used || DEFAULT_GEMINI_VIDEO_MODEL,
      promptUsed: typedCachedAnalysis.prompt_used || VIDEO_ANALYSIS_PROMPT,
      rawResponse: typedCachedAnalysis.raw_response || {},
      normalizedOutput:
        typedCachedAnalysis.normalized_output ||
        normalizeVideoAnalysisOutput({ summary: typedCachedAnalysis.summary || 'Not stated' }),
      evidenceText: typedCachedAnalysis.evidence_text,
      summary: typedCachedAnalysis.summary || 'Not stated',
      geminiFileName: typedCachedAnalysis.gemini_file_name || undefined,
      geminiFileUri: typedCachedAnalysis.gemini_file_uri || undefined,
      cached: true,
    }
  }

  const { data: videoAsset, error: videoAssetError } = await dbClient
    .from('video_assets')
    .select('source_type, source_url, normalized_source_url, mime_type, original_filename')
    .eq('deck_id', deckId)
    .single()

  if (videoAssetError || !videoAsset) {
    throw new Error('Video asset metadata not found for this submission')
  }

  await dbClient.from('video_analyses').upsert(
    {
      deck_id: deckId,
      provider: 'gemini',
      model_used: options.model || DEFAULT_GEMINI_VIDEO_MODEL,
      status: 'processing',
      prompt_used: VIDEO_ANALYSIS_PROMPT,
      error_message: null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'deck_id' }
  )

  try {
    const analysis = await analyzeVideoPitch({
      sourceUrl: videoAsset.source_url,
      normalizedSourceUrl: videoAsset.normalized_source_url,
      sourceType: videoAsset.source_type as DeckSourceType,
      mimeType: videoAsset.mime_type,
      originalFilename: videoAsset.original_filename,
      model: options.model,
    })

    await dbClient.from('video_analyses').upsert(
      {
        deck_id: deckId,
        provider: 'gemini',
        model_used: analysis.modelUsed,
        status: 'completed',
        prompt_used: analysis.promptUsed,
        raw_response: analysis.rawResponse,
        normalized_output: analysis.normalizedOutput,
        evidence_text: analysis.evidenceText,
        summary: analysis.summary,
        gemini_file_name: analysis.geminiFileName,
        gemini_file_uri: analysis.geminiFileUri,
        error_message: null,
        updated_at: new Date().toISOString(),
        completed_at: new Date().toISOString(),
      },
      { onConflict: 'deck_id' }
    )

    await dbClient
      .from('decks')
      .update({ extracted_text: analysis.evidenceText })
      .eq('deck_id', deckId)

    return {
      ...analysis,
      cached: false,
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown video analysis error'

    await dbClient.from('video_analyses').upsert(
      {
        deck_id: deckId,
        provider: 'gemini',
        model_used: options.model || DEFAULT_GEMINI_VIDEO_MODEL,
        status: 'failed',
        prompt_used: VIDEO_ANALYSIS_PROMPT,
        error_message: message,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'deck_id' }
    )

    throw error
  }
}

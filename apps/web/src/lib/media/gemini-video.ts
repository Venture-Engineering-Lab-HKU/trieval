import type { SupabaseClient } from '@supabase/supabase-js'
import type { DeckSourceType, VideoAnalysisNormalizedOutput, VideoAnalysisStatus } from '../types'
import { fetchMaterial } from '../workspace/material-storage-server'
import {
  detectVideoProvider,
  formatVideoEvidenceText,
  isSupportedExternalVideoProvider,
  normalizeVideoAnalysisOutput,
} from './video-utils'

const DEFAULT_GEMINI_VIDEO_MODEL = process.env.GEMINI_VIDEO_MODEL || 'gemini-2.5-flash'
let googleGenAiModulePromise: Promise<typeof import('@google/genai')> | null = null

// Full combined prompt — used when no separate Whisper transcript is available
const VIDEO_ANALYSIS_PROMPT = [
  'You are analyzing a startup pitch video for downstream venture evaluation.',
  'Focus on the actual claims made in the video, visible slide content, product explanation, market logic, business model, traction, and delivery quality.',
  'Do not invent missing facts.',
  'If information is absent, return "Not stated" for strings and [] for lists.',
  'Return strictly valid JSON matching the schema.',
  'Include MM:SS timestamps where possible in evidence_timestamps.',
].join(' ')

// Visual-only prompt — used when a Whisper transcript is provided separately
const VISUAL_ONLY_PROMPT = [
  'You are analyzing a startup pitch video for downstream venture evaluation.',
  'Focus ONLY on what is VISIBLE: slide text, charts, graphs, product UI screenshots, on-screen numbers, and visual layout.',
  'Do NOT attempt to transcribe speech — a separate transcript will be provided.',
  'Do not invent missing facts.',
  'If information is absent, return "Not stated" for strings and [] for lists.',
  'Return strictly valid JSON matching the schema.',
  'Include MM:SS timestamps in evidence_timestamps for every significant visual observation.',
].join(' ')

function buildSynthesisPrompt(transcript: string): string {
  return [
    'You are synthesizing a startup pitch video analysis for venture evaluation.',
    'You have two evidence sources:',
    '1. A speech transcript (from Whisper ASR) capturing everything the presenter said.',
    '2. A visual analysis (from Gemini) capturing slide content, on-screen text, and visual observations.',
    'Combine BOTH sources. Do not discard information from either channel.',
    'Prefer the transcript for spoken claims and the visual analysis for slide data.',
    'Do not invent missing facts. Return "Not stated" for strings and [] for lists when absent.',
    'Return strictly valid JSON matching the schema.',
    'Include MM:SS timestamps in evidence_timestamps for key moments from either channel.',
    '',
    '=== SPEECH TRANSCRIPT ===',
    transcript,
  ].join(' ')
}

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
  // When provided, Gemini runs in visual-only mode and uses this transcript for synthesis
  priorTranscript?: string | null
  // Override to a direct CDN URL (e.g. Loom CDN) instead of the normalizedSourceUrl for Gemini
  cdnOverrideUrl?: string | null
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
  visualRaw?: VideoAnalysisNormalizedOutput
}

type AnalyzeUploadedVideoPitchInput = {
  file: Blob
  mimeType?: string | null
  originalFilename?: string | null
  model?: string
  priorTranscript?: string | null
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
  const response = await fetchMaterial(sourceUrl)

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

async function uploadVideoBlob(
  ai: GeminiClient,
  file: Blob,
  mimeType?: string | null,
  displayName?: string | null
) {
  const resolvedMimeType = mimeType || file.type || 'video/mp4'

  const uploadedFile = await ai.files.upload({
    file,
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
  priorTranscript,
  cdnOverrideUrl,
}: AnalyzeVideoPitchInput): Promise<AnalyzeVideoPitchResult> {
  const ai = await getGeminiClient()
  const { createPartFromUri, createUserContent } = await loadGoogleGenAi()
  const provider = detectVideoProvider(normalizedSourceUrl)
  let geminiFileName: string | undefined
  let geminiFileUri: string | undefined
  let videoPart: ReturnType<typeof createPartFromUri>

  if (sourceType === 'external_url' && provider === 'youtube') {
    // YouTube: Gemini accepts the URL natively, no download needed
    videoPart = createPartFromUri(normalizedSourceUrl, mimeType || 'video/*')
  } else if (cdnOverrideUrl) {
    // Loom CDN URL or any pre-signed HTTPS URL: try Gemini external URL first.
    // Falls back to Files API upload if the direct URL doesn't work.
    try {
      videoPart = createPartFromUri(cdnOverrideUrl, mimeType || 'video/mp4')
    } catch {
      const uploadedFile = await uploadRemoteVideo(ai, cdnOverrideUrl, mimeType, originalFilename)
      if (!uploadedFile.uri || !uploadedFile.mimeType) {
        throw new Error('Gemini upload finished without a usable file URI')
      }
      geminiFileName = uploadedFile.name
      geminiFileUri = uploadedFile.uri
      videoPart = createPartFromUri(uploadedFile.uri, uploadedFile.mimeType)
    }
  } else {
    if (sourceType === 'external_url' && !isSupportedExternalVideoProvider(provider)) {
      throw new Error(
        'Unsupported video URL. Please provide a YouTube link, a Loom link, or upload the video file directly.'
      )
    }

    const uploadedFile = await uploadRemoteVideo(ai, sourceUrl, mimeType, originalFilename)

    if (!uploadedFile.uri || !uploadedFile.mimeType) {
      throw new Error('Gemini upload finished without a usable file URI')
    }

    geminiFileName = uploadedFile.name
    geminiFileUri = uploadedFile.uri
    videoPart = createPartFromUri(uploadedFile.uri, uploadedFile.mimeType)
  }

  // Choose prompt based on whether a Whisper transcript was pre-computed
  const hasTranscript = typeof priorTranscript === 'string' && priorTranscript.trim().length > 0
  const prompt = hasTranscript ? buildSynthesisPrompt(priorTranscript!) : VIDEO_ANALYSIS_PROMPT
  const visualPrompt = hasTranscript ? VISUAL_ONLY_PROMPT : VIDEO_ANALYSIS_PROMPT

  // Step 1: visual-only pass (always)
  const visualResponse = await ai.models.generateContent({
    model,
    contents: createUserContent([videoPart, visualPrompt]),
    config: {
      responseMimeType: 'application/json',
      responseJsonSchema: VIDEO_ANALYSIS_SCHEMA,
    },
  })

  const visualText = visualResponse.text?.trim()
  if (!visualText) throw new Error('Gemini returned an empty visual analysis response')

  let visualParsed: unknown
  try {
    visualParsed = JSON.parse(visualText)
  } catch {
    throw new Error('Gemini returned invalid JSON for visual analysis')
  }
  const visualRaw = normalizeVideoAnalysisOutput(visualParsed)

  // Step 2: synthesis pass when we have a transcript
  let finalOutput: VideoAnalysisNormalizedOutput
  let promptUsed: string
  let rawResponse: Record<string, unknown>

  if (hasTranscript) {
    const synthResponse = await ai.models.generateContent({
      model,
      contents: createUserContent([videoPart, prompt]),
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema: VIDEO_ANALYSIS_SCHEMA,
      },
    })

    const synthText = synthResponse.text?.trim()
    if (!synthText) throw new Error('Gemini returned an empty synthesis response')

    let synthParsed: unknown
    try {
      synthParsed = JSON.parse(synthText)
    } catch {
      throw new Error('Gemini returned invalid JSON for synthesis')
    }

    finalOutput = normalizeVideoAnalysisOutput(synthParsed)
    promptUsed = prompt
    rawResponse = JSON.parse(JSON.stringify(synthResponse)) as Record<string, unknown>
  } else {
    finalOutput = visualRaw
    promptUsed = VIDEO_ANALYSIS_PROMPT
    rawResponse = JSON.parse(JSON.stringify(visualResponse)) as Record<string, unknown>
  }

  return {
    modelUsed: model,
    promptUsed,
    rawResponse,
    normalizedOutput: finalOutput,
    evidenceText: formatVideoEvidenceText(finalOutput),
    summary: finalOutput.summary,
    geminiFileName,
    geminiFileUri,
    visualRaw,
  }
}

export async function analyzeUploadedVideoPitch({
  file,
  mimeType,
  originalFilename,
  model = DEFAULT_GEMINI_VIDEO_MODEL,
  priorTranscript,
}: AnalyzeUploadedVideoPitchInput): Promise<AnalyzeVideoPitchResult> {
  const ai = await getGeminiClient()
  const { createPartFromUri, createUserContent } = await loadGoogleGenAi()
  const uploadedFile = await uploadVideoBlob(ai, file, mimeType, originalFilename)

  if (!uploadedFile.uri || !uploadedFile.mimeType) {
    throw new Error('Gemini upload finished without a usable file URI')
  }

  const videoPart = createPartFromUri(uploadedFile.uri, uploadedFile.mimeType)
  const hasTranscript = typeof priorTranscript === 'string' && priorTranscript.trim().length > 0
  const prompt = hasTranscript ? buildSynthesisPrompt(priorTranscript!) : VIDEO_ANALYSIS_PROMPT
  const visualPrompt = hasTranscript ? VISUAL_ONLY_PROMPT : VIDEO_ANALYSIS_PROMPT

  const visualResponse = await ai.models.generateContent({
    model,
    contents: createUserContent([videoPart, visualPrompt]),
    config: {
      responseMimeType: 'application/json',
      responseJsonSchema: VIDEO_ANALYSIS_SCHEMA,
    },
  })

  const visualText = visualResponse.text?.trim()
  if (!visualText) throw new Error('Gemini returned an empty visual analysis response')

  let visualParsed: unknown
  try {
    visualParsed = JSON.parse(visualText)
  } catch {
    throw new Error('Gemini returned invalid JSON for visual analysis')
  }
  const visualRaw = normalizeVideoAnalysisOutput(visualParsed)

  let finalOutput: VideoAnalysisNormalizedOutput
  let promptUsed: string
  let rawResponse: Record<string, unknown>

  if (hasTranscript) {
    const synthResponse = await ai.models.generateContent({
      model,
      contents: createUserContent([videoPart, prompt]),
      config: {
        responseMimeType: 'application/json',
        responseJsonSchema: VIDEO_ANALYSIS_SCHEMA,
      },
    })

    const synthText = synthResponse.text?.trim()
    if (!synthText) throw new Error('Gemini returned an empty synthesis response')

    let synthParsed: unknown
    try {
      synthParsed = JSON.parse(synthText)
    } catch {
      throw new Error('Gemini returned invalid JSON for synthesis')
    }

    finalOutput = normalizeVideoAnalysisOutput(synthParsed)
    promptUsed = prompt
    rawResponse = JSON.parse(JSON.stringify(synthResponse)) as Record<string, unknown>
  } else {
    finalOutput = visualRaw
    promptUsed = VIDEO_ANALYSIS_PROMPT
    rawResponse = JSON.parse(JSON.stringify(visualResponse)) as Record<string, unknown>
  }

  return {
    modelUsed: model,
    promptUsed,
    rawResponse,
    normalizedOutput: finalOutput,
    evidenceText: formatVideoEvidenceText(finalOutput),
    summary: finalOutput.summary,
    geminiFileName: uploadedFile.name,
    geminiFileUri: uploadedFile.uri,
    visualRaw,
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
        gemini_visual_raw: analysis.visualRaw ?? null,
        synthesis_prompt: analysis.promptUsed,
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

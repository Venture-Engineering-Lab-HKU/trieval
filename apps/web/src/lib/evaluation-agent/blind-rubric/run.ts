import { BLIND_RUBRIC_CONFIG as CONFIG } from './config'
import {
  deckText,
  repairTruncatedJson,
  hideNames,
  nameFindingMessages,
  readFoundNames,
  readScores,
  scoringMessages,
  type HideResult,
  type RubricScores,
} from './core'

// Scores one deck with names hidden:
//   1. Reads each PDF page's text. A page with almost no text is rendered and
//      the model transcribes it in a separate call (text only goes forward).
//   2. A separate call lists the venture's and people's names; with the team
//      and founder names on file, they are replaced in the text (core.ts).
//   3. The hidden text is scored runsPerOrder times in each criterion order,
//      one fresh call each, in random order.
// Nothing here touches the database; the server module saves the result.

type ContentPart = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
type Message = { role: 'system' | 'user'; content: string | ContentPart[] }

export type ModelCall = { value: unknown; model: string; usage: Record<string, unknown> | null; raw: string }

export type RubricModel = {
  configured: () => boolean
  json: (messages: Message[], temperature: number) => Promise<ModelCall>
}

export class BlindRubricError extends Error {
  constructor(message: string, readonly retryable = false) {
    super(message)
  }
}

const short = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 300)
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** `send` is fetch; tests pass a double. */
export function createDeepSeekRubricModel(send: typeof fetch = (input, init) => fetch(input, init), sleep = wait): RubricModel {
  const settings = CONFIG.model
  const key = () => process.env[settings.apiKeyEnv]?.trim() || ''

  async function once(messages: Message[], temperature: number): Promise<ModelCall> {
    if (!key()) throw new BlindRubricError(`${settings.apiKeyEnv} is not set`)
    let response: Response
    try {
      response = await send(`${settings.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key()}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: settings.model,
          temperature,
          max_tokens: settings.maxOutputTokens,
          response_format: { type: 'json_object' },
          thinking: { type: 'disabled' },
          messages,
        }),
        signal: AbortSignal.timeout(settings.requestTimeoutMs),
      })
    } catch (error) {
      throw new BlindRubricError(`DeepSeek request failed: ${short(error)}`, true)
    }
    if (!response.ok) {
      const status = response.status
      throw new BlindRubricError(`DeepSeek request failed (HTTP ${status}): ${short(await response.text().catch(() => ''))}`, status === 408 || status === 429 || status >= 500)
    }
    const payload = await response.json().catch(() => null) as {
      model?: string
      choices?: Array<{ message?: { content?: string | null }; finish_reason?: string }>
      usage?: Record<string, unknown>
    } | null
    const raw = payload?.choices?.[0]?.message?.content ?? ''
    let value: unknown = null
    try {
      value = JSON.parse(raw.replace(/^```(?:json)?\s*|\s*```$/g, ''))
    } catch {
      // Cut off at the token limit: keep what was complete (callers check it).
      value = payload?.choices?.[0]?.finish_reason === 'length' ? repairTruncatedJson(raw) : null
      if (value === null) throw new BlindRubricError('DeepSeek did not return JSON', true)
    }
    return { value, model: payload?.model || settings.model, usage: payload?.usage ?? null, raw }
  }

  return {
    configured: () => Boolean(key()),
    async json(messages, temperature) {
      let last: unknown = null
      for (let attempt = 1; attempt <= settings.maxAttempts; attempt += 1) {
        try {
          return await once(messages, temperature)
        } catch (error) {
          last = error
          if (!(error instanceof BlindRubricError) || !error.retryable || attempt === settings.maxAttempts) break
          await sleep(2_000 * attempt)
        }
      }
      throw last instanceof Error ? last : new BlindRubricError(short(last))
    },
  }
}

export const deepSeekRubricModel = createDeepSeekRubricModel()

// ─── Deck pages ───────────────────────────────────────────────────────────────

export type DeckPages = { pages: string[]; images: Map<number, Uint8Array> }

async function loadPdfParse() {
  // Same loading order as question-panel/material.ts, for Vercel's traced files.
  const { CanvasFactory, getData } = await import('pdf-parse/worker')
  const { PDFParse } = await import('pdf-parse')
  PDFParse.setWorker(getData())
  return { PDFParse, CanvasFactory }
}

const visibleLength = (text: string) => text.replace(/\s+/g, '').length

/** Each page's text, plus JPEGs of the pages with too little text to read. */
export async function readDeckPages(pdfBytes: Uint8Array): Promise<DeckPages> {
  const { PDFParse, CanvasFactory } = await loadPdfParse()
  const parser = new PDFParse({ data: new Uint8Array(pdfBytes), CanvasFactory })
  try {
    const result = await parser.getText({ first: CONFIG.material.maxSlides })
    const pages = result.pages.map((page) => page.text || '')
    const thin = pages.flatMap((text, index) => (visibleLength(text) < CONFIG.material.minPageCharacters ? [index + 1] : []))
    const images = new Map<number, Uint8Array>()
    if (thin.length) {
      const { createCanvas, loadImage } = await import('@napi-rs/canvas')
      const shots = await parser.getScreenshot({ partial: thin, desiredWidth: CONFIG.material.slideWidthPx, imageBuffer: true, imageDataUrl: false })
      for (const page of shots.pages) {
        if (!page.data?.length) continue
        const image = await loadImage(Buffer.from(page.data))
        const canvas = createCanvas(image.width, image.height)
        const context = canvas.getContext('2d')
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, image.width, image.height)
        context.drawImage(image, 0, 0)
        images.set(page.pageNumber, new Uint8Array(await canvas.encode('jpeg', 80)))
      }
    }
    return { pages, images }
  } finally {
    await parser.destroy().catch(() => undefined)
  }
}

async function parallel<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++
      out[index] = await work(items[index])
    }
  }))
  return out
}

// ─── One deck ─────────────────────────────────────────────────────────────────

export type RubricRunResult = {
  order_key: string
  run_number: number
  status: 'ok' | 'repaired' | 'failed'
  scores: RubricScores | null
  model: string | null
  usage: Record<string, unknown> | null
  raw: string | null
  error: string | null
}

export type PreparedDeck = {
  text: string
  hide: HideResult
  readFromImages: number[]
  usage: Array<Record<string, unknown> | null>
}

/** Text the scorer sees, with names hidden. */
export async function prepareDeck(input: {
  deck: DeckPages
  knownVentureNames: string[]
  knownPersonNames: string[]
  model?: RubricModel
}): Promise<PreparedDeck> {
  const model = input.model ?? deepSeekRubricModel
  const pages = [...input.deck.pages]
  const usage: Array<Record<string, unknown> | null> = []
  const readFromImages: number[] = []
  await parallel([...input.deck.images.entries()], CONFIG.batch.parallelCalls, async ([pageNumber, jpeg]) => {
    try {
      const call = await model.json([{
        role: 'user',
        content: [
          { type: 'text', text: 'Transcribe all readable text on this slide image, in reading order. Return JSON {"text": "..."}.' },
          { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${Buffer.from(jpeg).toString('base64')}` } },
        ],
      }], 0)
      const text = (call.value as { text?: unknown } | null)?.text
      if (typeof text === 'string' && text.trim()) {
        pages[pageNumber - 1] = text
        readFromImages.push(pageNumber)
      }
      usage.push(call.usage)
    } catch (error) {
      console.warn('[blind-rubric] slide reading failed', pageNumber, short(error))
    }
  })

  let found = { ventureNames: [] as string[], personNames: [] as string[] }
  if (CONFIG.hideNames.findWithModel) {
    const call = await model.json(nameFindingMessages(deckText(pages)), 0)
    found = readFoundNames(call.value)
    usage.push(call.usage)
  }
  const hide = hideNames(pages, {
    ventureNames: [...found.ventureNames, ...input.knownVentureNames],
    personNames: [...found.personNames, ...input.knownPersonNames],
  })
  return { text: deckText(hide.pages), hide, readFromImages: readFromImages.sort((a, b) => a - b), usage }
}

/** Every planned call for one deck (orders × runs), missing ones only. */
export async function scoreDeck(input: {
  text: string
  missing: Array<{ order_key: string; run_number: number }>
  model?: RubricModel
  /** The programme context line; the config default when left out. */
  context?: string
}): Promise<RubricRunResult[]> {
  const model = input.model ?? deepSeekRubricModel
  const jobs = [...input.missing].sort(() => Math.random() - 0.5)
  return parallel(jobs, CONFIG.batch.parallelCalls, async ({ order_key, run_number }) => {
    const messages = scoringMessages(input.text, order_key, input.context)
    let lastError: string | null = null
    let last: { model: string; usage: Record<string, unknown> | null; raw: string } | null = null
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        const call = await model.json(messages, CONFIG.model.temperature)
        last = call
        const scores = readScores(call.value, order_key)
        if (scores) return { order_key, run_number, status: attempt === 1 ? 'ok' : 'repaired', scores, model: call.model, usage: call.usage, raw: call.raw, error: null }
        lastError = 'Scores missing or off the scale'
      } catch (error) {
        lastError = short(error)
      }
    }
    return { order_key, run_number, status: 'failed', scores: null, model: last?.model ?? null, usage: last?.usage ?? null, raw: last?.raw ?? null, error: lastError }
  })
}

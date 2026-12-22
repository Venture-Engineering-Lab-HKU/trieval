import { PITCH_DECK_SCORING_CONFIG } from '../scoring-config'
import { checkedPictureSize } from '@/lib/media/picture-check'
import { PptxError, pptxPageText, readPptx, type PptxDeck } from '@/lib/media/pptx'
import { QuestionPanelError, shortMessage, type DeckMaterial, type SlideImage } from './jev'

// Prepares what Jev reads. A PDF: its own text plus each slide rendered as a
// JPEG 1024 pixels wide, as in the 2026-12-14 test. pdf-parse renders the
// pages with pdf.js and @napi-rs/canvas; the canvas re-encodes them as JPEG.
// If the slides cannot be rendered, Jev still reads the text (also tested).

const MATERIAL = PITCH_DECK_SCORING_CONFIG.jevQuestions.material

function cleanText(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

function limitText(text: string, notes: string[]): string {
  const clean = cleanText(text)
  if (clean.length <= MATERIAL.maxTextCharacters) return clean
  notes.push(`Deck text cut to the first ${MATERIAL.maxTextCharacters.toLocaleString('en-US')} characters.`)
  return clean.slice(0, MATERIAL.maxTextCharacters)
}

async function toJpeg(png: Uint8Array): Promise<Uint8Array> {
  const { createCanvas, loadImage } = await import('@napi-rs/canvas')
  const image = await loadImage(Buffer.from(png))
  const canvas = createCanvas(image.width, image.height)
  const context = canvas.getContext('2d')
  // Transparent slides would turn black in a JPEG.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, image.width, image.height)
  context.drawImage(image, 0, 0)
  return new Uint8Array(await canvas.encode('jpeg', MATERIAL.jpegQuality))
}

/**
 * Loads pdf-parse so it works where only the files the build traced are
 * deployed (Vercel). On its own, pdf.js loads its worker file and
 * @napi-rs/canvas by paths the build cannot follow, so on Vercel both were
 * missing and every PDF failed with "Setting up fake worker failed".
 * pdf-parse/worker carries the worker inline and gives pdf.js its canvas, so
 * it must load before pdf-parse. scripts/verify-scout-traces.mjs checks the
 * build keeps these files.
 */
async function loadPdfParse() {
  const { CanvasFactory, getData } = await import('pdf-parse/worker')
  const { PDFParse } = await import('pdf-parse')
  PDFParse.setWorker(getData())
  return { PDFParse, CanvasFactory }
}

/** A PDF's text and slide images. Rendering failures fall back to text only and are noted. */
export async function pdfMaterial(pdfBytes: Uint8Array): Promise<DeckMaterial> {
  const { PDFParse, CanvasFactory } = await loadPdfParse()
  const notes: string[] = []
  const parser = new PDFParse({ data: new Uint8Array(pdfBytes), CanvasFactory })
  try {
    let text = ''
    let pageCount: number | null = null
    try {
      const result = await parser.getText()
      text = limitText(result.text || '', notes)
      pageCount = result.total || null
    } catch (error) {
      notes.push(`The PDF's text could not be read (${shortMessage(error)}).`)
    }

    const slides: SlideImage[] = []
    if (MATERIAL.slideImages) {
      try {
        const shots = await parser.getScreenshot({
          first: MATERIAL.maxSlides,
          desiredWidth: MATERIAL.slideWidthPx,
          imageBuffer: true,
          imageDataUrl: false,
        })
        pageCount = pageCount ?? shots.total ?? null
        for (const page of shots.pages) {
          if (!page.data?.length) continue
          slides.push({ slide: page.pageNumber, format: 'jpg', data: await toJpeg(page.data) })
        }
        if (pageCount && pageCount > MATERIAL.maxSlides) {
          notes.push(`Only the first ${MATERIAL.maxSlides} of ${pageCount} slides were sent as images; all the text was sent.`)
        }
      } catch (error) {
        slides.length = 0
        notes.push(`Slide images could not be rendered (${shortMessage(error)}), so Jev read the text only.`)
      }
    }

    if (!slides.length && text.length < MATERIAL.minTextCharactersWithoutSlides) {
      throw new QuestionPanelError('The PDF has too little readable text and its slides could not be rendered, so it cannot be scored.')
    }
    return { text, slides, pageCount, notes }
  } finally {
    await parser.destroy().catch(() => undefined)
  }
}

// Pictures from a PowerPoint deck go to Jev as they are, never decoded here.
// The image library (@napi-rs/canvas 0.1.80) ends the whole process on some
// damaged pictures instead of failing: 15 of 224 cut or corrupted test
// pictures did so on 22 December 2026, even after their headers were checked.
// A process that dies takes the scoring job with it, so a picture from
// someone's file is only measured (lib/media/picture-check.ts, plain code) and
// passed on. That is also how a single uploaded image is read (imageMaterial).
const PPTX_PICTURES = {
  // Jev takes a picture only when each side is within these (measured against
  // Jev on 22 December 2026: 300 and 1568 accepted, 256 and 1569 refused with
  // "Invalid image dimensions", which fails the whole request). A picture is
  // not resized here, so one outside this is left out; the text is still read.
  minSidePx: 300,
  maxSidePx: 1568,
  maxPictureBytes: 3 * 1024 * 1024,
  // All pictures of one deck together; a PDF's 40 rendered slides are about this much.
  maxTotalBytes: 12 * 1024 * 1024,
} as const

/**
 * A PowerPoint (.pptx) deck: every slide's text, speaker notes and chart
 * numbers, plus the pictures placed on the slides. Slides are not drawn, so
 * layout and shapes are not seen; text alone ranked decks the same as text
 * with slide images in the 2026-12-14 test (0.98). A picture repeated across
 * the deck (a logo, a background) is left out.
 */
export async function pptxMaterial(pptxBytes: Uint8Array): Promise<DeckMaterial> {
  let deck: PptxDeck
  try {
    deck = readPptx(pptxBytes)
  } catch (error) {
    throw new QuestionPanelError(error instanceof PptxError ? error.message : `The PowerPoint file could not be read (${shortMessage(error)}). Export it as PDF and upload that.`)
  }
  const notes: string[] = ['Read from a PowerPoint file: each slide\u2019s text, notes, chart numbers and pictures. Slide layout and drawings were not seen.']
  if (deck.hiddenSlides) notes.push(`${deck.hiddenSlides} hidden ${deck.hiddenSlides === 1 ? 'slide was' : 'slides were'} left out.`)
  const text = limitText(pptxPageText(deck), notes)

  const slides: SlideImage[] = []
  if (MATERIAL.slideImages) {
    const uses = new Map<string, number>()
    const keyOf = (data: Uint8Array) => `${data.length}:${Buffer.from(data.subarray(0, 64)).toString('hex')}:${Buffer.from(data.subarray(Math.max(0, data.length - 64))).toString('hex')}`
    for (const slide of deck.slides) for (const picture of slide.pictures) uses.set(keyOf(picture.data), (uses.get(keyOf(picture.data)) ?? 0) + 1)
    const repeatedPast = Math.max(2, Math.floor(deck.slides.length / 4))
    let total = 0, wrongSize = 0, overBudget = 0
    for (const slide of deck.slides) {
      for (const picture of slide.pictures) {
        if ((uses.get(keyOf(picture.data)) ?? 0) > repeatedPast) continue
        const size = checkedPictureSize(picture.data, picture.mimeType)
        if (!size || size.width < PPTX_PICTURES.minSidePx || size.height < PPTX_PICTURES.minSidePx) continue
        if (size.width > PPTX_PICTURES.maxSidePx || size.height > PPTX_PICTURES.maxSidePx || picture.data.length > PPTX_PICTURES.maxPictureBytes) { wrongSize += 1; continue }
        if (slides.length >= MATERIAL.maxSlides || total + picture.data.length > PPTX_PICTURES.maxTotalBytes) { overBudget += 1; continue }
        total += picture.data.length
        slides.push({ slide: slide.number, format: picture.mimeType === 'image/png' ? 'png' : 'jpg', data: picture.data })
      }
    }
    const left = wrongSize + overBudget
    if (left) notes.push(`${left} ${left === 1 ? 'picture was' : 'pictures were'} too large for the reader and ${left === 1 ? 'was' : 'were'} left out; all the text was sent.`)
  }

  if (!slides.length && text.length < MATERIAL.minTextCharactersWithoutSlides) {
    throw new QuestionPanelError('This PowerPoint deck has too little readable text and no pictures, so it cannot be scored. Export it as PDF and upload that.')
  }
  return { text, slides, pageCount: deck.slides.length, notes }
}

/** One uploaded image: Jev reads the picture itself. */
export function imageMaterial(bytes: Uint8Array, mimeType: string): DeckMaterial {
  const format: SlideImage['format'] = mimeType.includes('png') ? 'png' : mimeType.includes('webp') ? 'webp' : 'jpg'
  return { text: '', slides: [{ slide: 1, format, data: bytes }], pageCount: 1, notes: [] }
}

/** Material that is already text, such as a video pitch's transcript summary. */
export function textMaterial(text: string): DeckMaterial {
  const notes: string[] = []
  const limited = limitText(text, notes)
  if (!limited) throw new QuestionPanelError('The submission has no readable text to score.')
  return { text: limited, slides: [], pageCount: null, notes }
}

/** Adds the submitter's context notes, when the config sends them. They never count as deck text. */
export function withSubmitterNotes(material: DeckMaterial, submitterNotes?: string | null): DeckMaterial {
  const clean = MATERIAL.submitterNotes ? cleanText(submitterNotes || '') : ''
  if (!clean) return material
  const notes = [...material.notes]
  if (clean.length > MATERIAL.maxNotesCharacters) notes.push(`Context notes cut to the first ${MATERIAL.maxNotesCharacters.toLocaleString('en-US')} characters.`)
  notes.push('The submitter\u2019s context notes were sent to Jev beside the deck.')
  return { ...material, submitterNotes: clean.slice(0, MATERIAL.maxNotesCharacters), notes }
}

import { PITCH_DECK_SCORING_CONFIG } from '../scoring-config'
import { QuestionPanelError, shortMessage, type DeckMaterial, type SlideImage } from './jev'

// Prepares what Jev reads: the PDF's own text plus each slide rendered as a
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

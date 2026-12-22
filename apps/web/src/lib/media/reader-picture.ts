import { checkedPictureSize } from './picture-check'

// Makes a picture from someone's file fit what the deck reader (Jev) accepts.
//
// Jev takes a picture only when each side is 300 to 1568 pixels (measured on
// 22 December 2026: 256 and 1569 are refused with "Invalid image dimensions",
// and that fails the whole request). An uploaded infographic or a photo in a
// deck is often larger, so it is scaled down here; the stored file is untouched.
//
// The scaling is done with sharp (libvips), never with @napi-rs/canvas: canvas
// ends the whole process on some damaged pictures (15 of 224 cut or corrupted
// test pictures on 22 December 2026), while sharp failed cleanly on all 238 of
// the same set. A picture that already fits is passed on as it is, once sharp
// has confirmed it decodes.

export const READER_PICTURE = {
  minSidePx: 300,
  maxSidePx: 1568,
  // A picture that fits but is heavier than this is re-encoded smaller.
  maxBytes: 600 * 1024,
  jpegQuality: 82,
  // Refuse to unpack anything larger than this many pixels.
  maxInputPixels: 80_000_000,
} as const

export type ReaderPicture = { format: 'png' | 'jpg' | 'webp'; data: Uint8Array; width: number; height: number; resized: boolean }

const PASS_THROUGH: Record<string, ReaderPicture['format']> = { 'image/png': 'png', 'image/jpeg': 'jpg' }

/** The size a picture is scaled to so that both sides land inside what the reader accepts. */
export function readerTargetSize(width: number, height: number): { width: number; height: number; padded: boolean } {
  const { minSidePx: min, maxSidePx: max } = READER_PICTURE
  // Scale down to fit the longest side, or up when the picture is smaller than the reader takes.
  const scale = Math.max(width, height) > max ? max / Math.max(width, height) : Math.min(width, height) < min ? Math.min(min / Math.min(width, height), max / Math.max(width, height)) : 1
  const scaledWidth = Math.max(1, Math.round(width * scale)), scaledHeight = Math.max(1, Math.round(height * scale))
  // A very long strip cannot reach the minimum on its short side by scaling; it is set on white.
  const padded = scaledWidth < min || scaledHeight < min
  return { width: Math.min(max, Math.max(min, scaledWidth)), height: Math.min(max, Math.max(min, scaledHeight)), padded }
}

/** True when sharp decodes the whole picture. If sharp itself cannot load, the picture is given the benefit of the doubt. */
async function decodes(bytes: Uint8Array): Promise<boolean> {
  let sharp: typeof import('sharp')
  try {
    sharp = (await import('sharp')).default
  } catch {
    return true
  }
  try {
    await sharp(bytes, { failOn: 'error', limitInputPixels: READER_PICTURE.maxInputPixels }).resize(8, 8, { fit: 'fill' }).raw().toBuffer()
    return true
  } catch {
    return false
  }
}

/**
 * The picture as the reader accepts it, or null when it cannot be read as a
 * picture at all. Never throws and never ends the process.
 */
export async function readerPicture(bytes: Uint8Array, mimeType: string): Promise<ReaderPicture | null> {
  if (!bytes.length) return null
  const { minSidePx: min, maxSidePx: max } = READER_PICTURE
  // Already acceptable: pass the file's own bytes on.
  const measured = checkedPictureSize(bytes, mimeType)
  const passThrough = PASS_THROUGH[mimeType]
  if (measured && passThrough && bytes.length <= READER_PICTURE.maxBytes
    && measured.width >= min && measured.height >= min && measured.width <= max && measured.height <= max) {
    // The file's own bytes go on untouched, but only after sharp has decoded
    // them once: a damaged picture would make Jev refuse the whole request.
    return await decodes(bytes) ? { format: passThrough, data: bytes, width: measured.width, height: measured.height, resized: false } : null
  }

  try {
    const { default: sharp } = await import('sharp')
    const image = sharp(bytes, { failOn: 'error', limitInputPixels: READER_PICTURE.maxInputPixels }).rotate()
    const metadata = await image.metadata()
    // After rotate(), a sideways phone photo's sides are swapped.
    const turned = (metadata.orientation ?? 1) >= 5
    const width = turned ? metadata.height : metadata.width, height = turned ? metadata.width : metadata.height
    if (!width || !height) return null
    const target = readerTargetSize(width, height)
    const out = await image
      .resize({ width: target.width, height: target.height, fit: target.padded ? 'contain' : 'fill', background: '#ffffff' })
      // Transparent pictures would turn black as a JPEG.
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: READER_PICTURE.jpegQuality })
      .toBuffer({ resolveWithObject: true })
    return { format: 'jpg', data: new Uint8Array(out.data), width: out.info.width, height: out.info.height, resized: true }
  } catch {
    return null
  }
}

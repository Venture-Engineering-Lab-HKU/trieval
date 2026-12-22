// Measures a PNG or JPEG taken from someone's file, in plain code, without
// decoding it. Trieval never hands such a picture to the image library:
// @napi-rs/canvas (0.1.80) ends the whole process on some damaged pictures
// instead of failing (found 22 December 2026 with cut and corrupted test
// pictures), and no check of the headers was enough to prevent it. This says
// whether a picture looks whole and how big it is, so icons and broken
// pictures can be left out of what the deck reader is sent.

export const PICTURE_LIMITS = {
  maxSide: 16_000,
  maxPixels: 50_000_000,
  // Less compressed data than this cannot be a picture worth reading.
  minDataBytes: 64,
} as const

export type PictureSize = { width: number; height: number }

function saneSize(width: number, height: number): PictureSize | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) return null
  if (width > PICTURE_LIMITS.maxSide || height > PICTURE_LIMITS.maxSide || width * height > PICTURE_LIMITS.maxPixels) return null
  return { width, height }
}

function pngSize(bytes: Uint8Array): PictureSize | null {
  const signature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length < 8 + 25 || !signature.every((value, index) => bytes[index] === value)) return null
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let at = 8, size: PictureSize | null = null, data = 0
  while (at + 12 <= bytes.length) {
    const length = view.getUint32(at)
    const type = String.fromCharCode(bytes[at + 4], bytes[at + 5], bytes[at + 6], bytes[at + 7])
    if (!/^[A-Za-z]{4}$/.test(type)) return null
    if (at === 8) {
      if (type !== 'IHDR' || length !== 13) return null
      size = saneSize(view.getUint32(at + 8), view.getUint32(at + 12))
      const depth = bytes[at + 16], colour = bytes[at + 17]
      if (!size || ![1, 2, 4, 8, 16].includes(depth) || ![0, 2, 3, 4, 6].includes(colour)) return null
    }
    if (type === 'IEND') break
    // The last chunk may be cut short (a truncated file still decodes); count what is there.
    if (type === 'IDAT') data += Math.min(length, Math.max(0, bytes.length - (at + 8)))
    at += 12 + length
  }
  return size && data >= PICTURE_LIMITS.minDataBytes ? size : null
}

function jpegSize(bytes: Uint8Array): PictureSize | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let at = 2, size: PictureSize | null = null
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return null
    const marker = bytes[at + 1]
    // Fill bytes and markers that stand alone.
    if (marker === 0xff) { at += 1; continue }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue }
    if (marker === 0xd9) return null
    const length = (bytes[at + 2] << 8) | bytes[at + 3]
    if (length < 2 || at + 2 + length > bytes.length) return null
    const frame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
    if (frame) {
      if (length < 8) return null
      size = saneSize((bytes[at + 7] << 8) | bytes[at + 8], (bytes[at + 5] << 8) | bytes[at + 6])
      if (!size) return null
    }
    if (marker === 0xda) {
      // The scan: there must be picture data after its header.
      return size && bytes.length - (at + 2 + length) >= PICTURE_LIMITS.minDataBytes ? size : null
    }
    at += 2 + length
  }
  return null
}

/** The picture's size when it looks like a whole PNG or JPEG; otherwise null. This is not a promise that it decodes. */
export function checkedPictureSize(bytes: Uint8Array, mimeType: string): PictureSize | null {
  if (mimeType === 'image/png') return pngSize(bytes)
  if (mimeType === 'image/jpeg') return jpegSize(bytes)
  return null
}

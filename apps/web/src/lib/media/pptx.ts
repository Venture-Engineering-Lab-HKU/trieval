import { inflateRawSync } from 'node:zlib'

// Reads a PowerPoint (.pptx) deck without PowerPoint: each slide's text in
// reading order, its speaker notes, the numbers behind its charts, and the
// pictures placed on it. A .pptx is a zip of XML files, so nothing here needs
// a converter or another service. What this cannot do is draw a slide: layout,
// shapes and anything that exists only as a drawing are not seen.
//
// The old binary format (.ppt, PowerPoint 97-2003) is not a zip and is refused
// with a message that says what to do.

export const PPTX_MIME_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
export const PPT_LEGACY_MIME_TYPE = 'application/vnd.ms-powerpoint'

export const PPTX_READ_LIMITS = {
  // A deck with more parts than this is not a pitch deck; refuse instead of reading for minutes.
  maxZipEntries: 5_000,
  // No single XML part or picture is read past this size once unpacked.
  maxEntryBytes: 60 * 1024 * 1024,
  // All parts read from one deck, unpacked.
  maxTotalBytes: 400 * 1024 * 1024,
  maxSlides: 300,
} as const

export class PptxError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PptxError'
  }
}

export type PptxPicture = { name: string; mimeType: 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp'; data: Uint8Array }

export type PptxSlide = {
  /** Position in the deck as presented, from 1. */
  number: number
  title: string
  /** The slide's text, one entry per paragraph or table row, title first. */
  lines: string[]
  /** Charts on the slide, as their title, series and numbers. */
  charts: string[]
  notes: string
  pictures: PptxPicture[]
}

export type PptxDeck = {
  slides: PptxSlide[]
  /** Slides in the file, including hidden ones that were skipped. */
  slideCount: number
  hiddenSlides: number
}

// ─── Zip ──────────────────────────────────────────────────────────────────────

type ZipEntry = { name: string; method: number; compressedSize: number; size: number; offset: number }

function u16(bytes: Uint8Array, at: number) { return bytes[at] | (bytes[at + 1] << 8) }
function u32(bytes: Uint8Array, at: number) { return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0 }

/** True for the old binary PowerPoint format (an OLE file), which cannot be read here. */
export function isLegacyPpt(bytes: Uint8Array): boolean {
  const signature = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]
  return bytes.length >= 8 && signature.every((value, index) => bytes[index] === value)
}

/** True for a zip file, which is what a .pptx is. */
export function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05) && (bytes[3] === 0x04 || bytes[3] === 0x06)
}

/** True for a PDF: "%PDF" within the first kilobyte, as PDF readers accept. */
export function isPdf(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length - 4, 1024)
  for (let at = 0; at <= limit; at += 1) if (bytes[at] === 0x25 && bytes[at + 1] === 0x50 && bytes[at + 2] === 0x44 && bytes[at + 3] === 0x46) return true
  return false
}

function zipEntries(bytes: Uint8Array): Map<string, ZipEntry> {
  if (isLegacyPpt(bytes)) throw new PptxError('This is an old PowerPoint file (.ppt). Save it as .pptx or PDF and upload that.')
  // The end-of-central-directory record sits in the last 64 KB.
  let end = -1
  for (let at = bytes.length - 22; at >= Math.max(0, bytes.length - 65_557); at -= 1) {
    if (u32(bytes, at) === 0x06054b50) { end = at; break }
  }
  if (end < 0) throw new PptxError('This file is not a PowerPoint deck (.pptx).')
  const count = u16(bytes, end + 10)
  const directoryOffset = u32(bytes, end + 16)
  if (count === 0xffff || directoryOffset === 0xffffffff) throw new PptxError('This PowerPoint file is too large to read. Export it as PDF and upload that.')
  if (count > PPTX_READ_LIMITS.maxZipEntries) throw new PptxError('This PowerPoint file has too many parts to read. Export it as PDF and upload that.')
  const decoder = new TextDecoder('utf-8')
  const entries = new Map<string, ZipEntry>()
  let at = directoryOffset
  for (let index = 0; index < count; index += 1) {
    if (at + 46 > bytes.length || u32(bytes, at) !== 0x02014b50) throw new PptxError('This PowerPoint file is damaged and could not be read.')
    const nameLength = u16(bytes, at + 28), extraLength = u16(bytes, at + 30), commentLength = u16(bytes, at + 32)
    const name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength))
    entries.set(name, { name, method: u16(bytes, at + 10), compressedSize: u32(bytes, at + 20), size: u32(bytes, at + 24), offset: u32(bytes, at + 42) })
    at += 46 + nameLength + extraLength + commentLength
  }
  return entries
}

function createArchive(bytes: Uint8Array) {
  const entries = zipEntries(bytes)
  let total = 0
  const read = (name: string): Uint8Array | null => {
    const entry = entries.get(name)
    if (!entry) return null
    if (entry.size > PPTX_READ_LIMITS.maxEntryBytes) return null
    total += entry.size
    if (total > PPTX_READ_LIMITS.maxTotalBytes) throw new PptxError('This PowerPoint file is too large to read. Export it as PDF and upload that.')
    const at = entry.offset
    if (at + 30 > bytes.length || u32(bytes, at) !== 0x04034b50) throw new PptxError('This PowerPoint file is damaged and could not be read.')
    const start = at + 30 + u16(bytes, at + 26) + u16(bytes, at + 28)
    const packed = bytes.subarray(start, start + entry.compressedSize)
    if (entry.method === 0) return packed
    if (entry.method !== 8) return null
    try {
      return new Uint8Array(inflateRawSync(packed, { maxOutputLength: PPTX_READ_LIMITS.maxEntryBytes }))
    } catch {
      return null
    }
  }
  const decoder = new TextDecoder('utf-8')
  return {
    has: (name: string) => entries.has(name),
    names: () => [...entries.keys()],
    read,
    text: (name: string) => { const data = read(name); return data ? decoder.decode(data) : null },
  }
}

type Archive = ReturnType<typeof createArchive>

// ─── XML (only what PowerPoint's files need) ──────────────────────────────────

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

function unescapeXml(value: string) {
  return value.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (whole, code: string) => {
    if (code[0] === '#') {
      const point = code[1] === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10)
      return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : ''
    }
    return ENTITIES[code] ?? whole
  })
}

function attribute(tag: string, name: string): string | null {
  const match = tag.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))
  return match ? unescapeXml(match[1]) : null
}

/** The inner XML of every <name ...>...</name> element, outermost first, in document order. */
function elements(xml: string, name: string): Array<{ open: string; inner: string }> {
  const found: Array<{ open: string; inner: string }> = []
  const pattern = new RegExp(`<${name}(?=[\\s>/])([^>]*)>`, 'g')
  const close = `</${name}>`
  let match: RegExpExecArray | null
  while ((match = pattern.exec(xml))) {
    if (match[1].endsWith('/')) { found.push({ open: match[0], inner: '' }); continue }
    // Elements of the same name nest (groups inside groups), so count them.
    let depth = 1, at = pattern.lastIndex
    const inner = new RegExp(`<${name}(?=[\\s>/])[^>]*>|${close.replace('/', '\\/')}`, 'g')
    inner.lastIndex = at
    let step: RegExpExecArray | null, endAt = -1
    while ((step = inner.exec(xml))) {
      if (step[0] === close) { depth -= 1; if (depth === 0) { endAt = step.index; break } }
      else if (!step[0].endsWith('/>')) depth += 1
    }
    if (endAt < 0) break
    found.push({ open: match[0], inner: xml.slice(at, endAt) })
    at = endAt + close.length
    pattern.lastIndex = at
  }
  return found
}

function clean(value: string) {
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[ \t\u00a0]+/g, ' ').trim()
}

/** One paragraph's text: its runs joined, with line breaks and tabs as spaces. */
function paragraphText(paragraph: string): string {
  let text = ''
  const pattern = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>|<a:br\s*\/?>|<a:tab\s*\/?>/g
  let match: RegExpExecArray | null
  while ((match = pattern.exec(paragraph))) text += match[1] !== undefined ? unescapeXml(match[1]) : ' '
  return clean(text)
}

function paragraphs(xml: string): string[] {
  return elements(xml, 'a:p').map((paragraph) => paragraphText(paragraph.inner)).filter(Boolean)
}

// ─── Parts of a deck ──────────────────────────────────────────────────────────

type Relationship = { id: string; type: string; target: string }

function directoryOf(path: string) { return path.slice(0, path.lastIndexOf('/') + 1) }

function resolvePath(base: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1)
  const parts = (directoryOf(base) + target).split('/')
  const out: string[] = []
  for (const part of parts) {
    if (part === '..') out.pop()
    else if (part && part !== '.') out.push(part)
  }
  return out.join('/')
}

function relationships(archive: Archive, part: string): Relationship[] {
  const slash = part.lastIndexOf('/')
  const xml = archive.text(`${part.slice(0, slash + 1)}_rels/${part.slice(slash + 1)}.rels`)
  if (!xml) return []
  return [...xml.matchAll(/<Relationship\s([^>]*?)\/?>/g)].flatMap((match) => {
    const id = attribute(match[1], 'Id'), type = attribute(match[1], 'Type'), target = attribute(match[1], 'Target')
    if (!id || !type || !target || attribute(match[1], 'TargetMode') === 'External') return []
    return [{ id, type: type.slice(type.lastIndexOf('/') + 1), target: resolvePath(part, target) }]
  })
}

const PICTURE_TYPES: Record<string, PptxPicture['mimeType']> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' }

function tableRows(xml: string): string[] {
  return elements(xml, 'a:tr').map((row) => elements(row.inner, 'a:tc').map((cell) => paragraphs(cell.inner).join(' ')).join(' | ')).filter((row) => row.replace(/[| ]/g, ''))
}

/** A chart as text: its title, then each series with its points, so the numbers reach the reader. */
function chartText(xml: string): string {
  const title = elements(xml, 'c:title').map((item) => paragraphs(item.inner).join(' ')).find(Boolean) || ''
  const values = (block: string) => [...block.matchAll(/<c:v>([\s\S]*?)<\/c:v>/g)].map((match) => clean(unescapeXml(match[1])))
  const series = elements(xml, 'c:ser').slice(0, 12).map((item) => {
    const name = elements(item.inner, 'c:tx').flatMap((tx) => values(tx.inner))[0] || ''
    const categories = elements(item.inner, 'c:cat').flatMap((cat) => values(cat.inner)).concat(elements(item.inner, 'c:xVal').flatMap((cat) => values(cat.inner)))
    const numbers = elements(item.inner, 'c:val').flatMap((val) => values(val.inner)).concat(elements(item.inner, 'c:yVal').flatMap((val) => values(val.inner)))
    const points = numbers.slice(0, 40).map((value, index) => categories[index] ? `${categories[index]}: ${value}` : value)
    return [name, points.join(', ')].filter(Boolean).join(' — ')
  }).filter(Boolean)
  if (!title && !series.length) return ''
  return [`Chart${title ? `: ${title}` : ''}`, ...series].join('\n')
}

function slideTitle(xml: string): string {
  for (const shape of elements(xml, 'p:sp')) {
    const placeholder = shape.inner.match(/<p:ph\s[^>]*>/)?.[0]
    const type = placeholder ? attribute(placeholder, 'type') : null
    if (type === 'title' || type === 'ctrTitle') return paragraphs(shape.inner).join(' ')
  }
  return ''
}

function readSlide(archive: Archive, part: string, number: number): PptxSlide {
  const xml = archive.text(part) || ''
  const rels = relationships(archive, part)
  const title = slideTitle(xml)

  // Text in reading order: tables row by row, every other paragraph as written.
  const tables = elements(xml, 'a:tbl')
  let rest = xml
  for (const table of tables) rest = rest.replace(table.inner, '')
  const lines = [...paragraphs(rest), ...tables.flatMap((table) => tableRows(table.inner))]
  // SmartArt keeps its words in a separate part.
  for (const rel of rels) if (rel.type === 'diagramData') lines.push(...paragraphs(archive.text(rel.target) || ''))
  const ordered = title ? [title, ...lines.filter((line, index) => !(line === title && lines.indexOf(title) === index))] : lines

  const charts = rels.filter((rel) => rel.type === 'chart').map((rel) => chartText(archive.text(rel.target) || '')).filter(Boolean)

  const notesPart = rels.find((rel) => rel.type === 'notesSlide')?.target
  const notesXml = notesPart ? archive.text(notesPart) || '' : ''
  // The notes page repeats the slide number in its own placeholder; keep only the notes body.
  const notes = elements(notesXml, 'p:sp')
    .filter((shape) => { const placeholder = shape.inner.match(/<p:ph\s[^>]*>/)?.[0]; return !placeholder || attribute(placeholder, 'type') === 'body' })
    .flatMap((shape) => paragraphs(shape.inner)).join('\n')

  // Pictures in the order they sit on the slide, each once.
  const byId = new Map(rels.filter((rel) => rel.type === 'image').map((rel) => [rel.id, rel.target]))
  const seen = new Set<string>()
  const pictures: PptxPicture[] = []
  for (const match of xml.matchAll(/<a:blip\s[^>]*r:embed="([^"]+)"/g)) {
    const target = byId.get(match[1])
    if (!target || seen.has(target)) continue
    seen.add(target)
    const mimeType = PICTURE_TYPES[target.slice(target.lastIndexOf('.') + 1).toLowerCase()]
    if (!mimeType) continue
    const data = archive.read(target)
    if (data?.length) pictures.push({ name: target.slice(target.lastIndexOf('/') + 1), mimeType, data })
  }

  return { number, title, lines: ordered, charts, notes, pictures }
}

/** Reads a .pptx deck. Hidden slides are skipped, as they are when the deck is presented. */
export function readPptx(bytes: Uint8Array): PptxDeck {
  const archive = createArchive(bytes)
  const presentation = archive.text('ppt/presentation.xml')
  if (!presentation) {
    if (archive.has('word/document.xml')) throw new PptxError('This is a Word document, not a PowerPoint deck. Export it as PDF and upload that.')
    if (archive.has('xl/workbook.xml')) throw new PptxError('This is an Excel workbook, not a PowerPoint deck.')
    if (archive.names().some((name) => name.endsWith('.key') || name === 'Index/Document.iwa')) throw new PptxError('This is a Keynote file. Export it as PowerPoint or PDF and upload that.')
    throw new PptxError('This file is not a PowerPoint deck (.pptx).')
  }
  const rels = new Map(relationships(archive, 'ppt/presentation.xml').map((rel) => [rel.id, rel.target]))
  const order = [...presentation.matchAll(/<p:sldId\s([^>]*?)\/?>/g)].map((match) => rels.get(attribute(match[1], 'r:id') || '')).filter((part): part is string => Boolean(part))
  // A deck with no slide list (rare, damaged) still has its slide parts.
  const parts = order.length ? order : archive.names().filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name)).sort((a, b) => Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]))
  if (!parts.length) throw new PptxError('This PowerPoint deck has no slides.')
  if (parts.length > PPTX_READ_LIMITS.maxSlides) throw new PptxError(`This PowerPoint deck has more than ${PPTX_READ_LIMITS.maxSlides} slides. Export the pitch as PDF and upload that.`)

  const slides: PptxSlide[] = []
  let hiddenSlides = 0
  for (const part of parts) {
    const head = (archive.text(part) || '').slice(0, 2_000).match(/<p:sld\s[^>]*>/)?.[0] || ''
    if (attribute(head, 'show') === '0') { hiddenSlides += 1; continue }
    slides.push(readSlide(archive, part, slides.length + 1))
  }
  if (!slides.length) throw new PptxError('Every slide in this PowerPoint deck is hidden, so there is nothing to read.')
  return { slides, slideCount: parts.length, hiddenSlides }
}

/**
 * The deck as the text a PDF of it would give: each slide's words, then a line
 * like "-- 3 of 18 --". The report writer finds quotes and slide numbers by
 * these lines (question-panel/writer.ts), so a PowerPoint deck gets the same
 * slide references in its report as a PDF.
 */
export function pptxPageText(deck: PptxDeck): string {
  const total = deck.slides.length
  return deck.slides.map((slide) => [
    ...slide.lines,
    ...slide.charts,
    ...(slide.notes ? [`Speaker notes: ${slide.notes.replace(/\n+/g, ' ')}`] : []),
    `-- ${slide.number} of ${total} --`,
  ].join('\n')).join('\n\n')
}

/** The deck as plain text, slide by slide, the way a reader would go through it. */
export function pptxText(deck: PptxDeck): string {
  return deck.slides.map((slide) => {
    const body = [...slide.lines.slice(slide.title ? 1 : 0), ...slide.charts]
    return [
      `Slide ${slide.number}${slide.title ? `: ${slide.title}` : ''}`,
      ...body,
      ...(slide.notes ? [`Speaker notes: ${slide.notes.replace(/\n+/g, ' ')}`] : []),
    ].join('\n')
  }).join('\n\n')
}

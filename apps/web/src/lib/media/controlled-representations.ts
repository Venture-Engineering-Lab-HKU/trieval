import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { DocumentRepresentation } from '@trieval/evaluation-contracts'
import { parseImageWithModal, parsePdfWithModal } from '@/lib/ocr/modal-client'

const execFileAsync = promisify(execFile)
const MAX_EXTRACTED_CHARACTERS = 180_000
const TEXT_PAGE_BOUNDARY = '\n\n\f\n\n'
const REPRESENTATION_VERSION = '1'
const RENDER_WIDTH = 1100
const STORAGE_BUCKET = 'evaluation-inputs'

export type ControlledRepresentationArtifact = {
  artifact_id: string
  deck_id: string
  representation_id: DocumentRepresentation
  representation_version: string
  source_sha256: string
  artifact_sha256: string
  status: 'completed'
  storage_prefix: string
  manifest: Record<string, unknown>
  text: string
  text_available: boolean
  was_truncated: boolean
  pages: Array<{
    page_number: number
    text: string
    image_storage_path: string | null
    image_sha256: string | null
    image_width: number | null
    image_height: number | null
    text_sha256: string
    ocr_markdown?: string | null
    ocr_raw_storage_path?: string | null
  }>
  page_images: Array<{
    file_name: string
    bytes: Uint8Array
    mime_type: 'image/png' | 'image/jpeg' | 'image/webp'
  }>
}

type DeckRow = {
  deck_id: string
  file_url: string
  content_type: string | null
  submitted_by_user_id: string | null
}

function sha256(value: Uint8Array | string): string {
  return createHash('sha256').update(value).digest('hex')
}

function isPdf(deck: DeckRow) {
  return (deck.content_type || 'pdf') === 'pdf'
}

function cleanPageText(value: string): string {
  return value.replace(/\u0000/g, ' ').trim()
}

function imageDimensions(bytes: Uint8Array): { width: number | null; height: number | null } {
  if (bytes.length >= 24 && String.fromCharCode(...bytes.slice(1, 4)) === 'PNG') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    return { width: view.getUint32(16), height: view.getUint32(20) }
  }
  if (bytes.length >= 10 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset += 1; continue }
      const marker = bytes[offset + 1]
      const length = (bytes[offset + 2] << 8) | bytes[offset + 3]
      if (marker >= 0xc0 && marker <= 0xc3 && offset + 8 < bytes.length) {
        return {
          height: (bytes[offset + 5] << 8) | bytes[offset + 6],
          width: (bytes[offset + 7] << 8) | bytes[offset + 8],
        }
      }
      if (!length) break
      offset += 2 + length
    }
  }
  return { width: null, height: null }
}

async function extractPdfPages(bytes: Uint8Array): Promise<string[]> {
  const packageModule = await import('pdf-parse-fork')
  const pdfParse = (packageModule.default || packageModule) as (data: Uint8Array, options?: {
    max?: number
    pagerender?: (page: {
      getTextContent: (options?: Record<string, unknown>) => Promise<{ items: Array<{ str?: string; transform?: number[] }> }>
    }) => Promise<string>
  }) => Promise<{ numpages: number }>

  const pages: string[] = []
  await pdfParse(bytes, {
    pagerender: async (page) => {
      const content = await page.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false })
      let text = ''
      let lastY: number | null = null
      for (const item of content.items) {
        const currentY = item.transform?.[5] ?? null
        if (lastY !== null && currentY !== lastY) text += '\n'
        text += item.str || ''
        lastY = currentY
      }
      pages.push(cleanPageText(text))
      return text
    },
  })

  return pages
}

async function renderPdfPages(bytes: Uint8Array, directory: string) {
  const sourcePath = path.join(directory, 'source.pdf')
  const prefix = path.join(directory, 'page')
  await fs.writeFile(sourcePath, bytes)
  try {
    await execFileAsync('pdftoppm', [
      '-png',
      '-scale-to-x', String(RENDER_WIDTH),
      '-scale-to-y', '-1',
      sourcePath,
      prefix,
    ], { maxBuffer: 1024 * 1024 })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`Controlled page rendering requires pdftoppm: ${detail}`)
  }

  const files = (await fs.readdir(directory))
    .filter((file) => /^page-\d+\.png$/.test(file))
    .sort((left, right) => Number(left.match(/\d+/)?.[0]) - Number(right.match(/\d+/)?.[0]))
  if (files.length === 0) throw new Error('The controlled renderer produced no page images.')
  return Promise.all(files.map(async (file) => ({
    file,
    bytes: new Uint8Array(await fs.readFile(path.join(directory, file))),
  })))
}

function orderedArtifactHash(parts: string[]): string {
  const hash = createHash('sha256')
  parts.forEach((part, index) => {
    hash.update(`component-${index}:${part}\0`)
  })
  return hash.digest('hex')
}

async function upload(db: SupabaseClient, storagePath: string, bytes: Uint8Array, contentType: string) {
  const { error } = await db.storage.from(STORAGE_BUCKET).upload(storagePath, bytes, {
    contentType,
    upsert: false,
  })
  if (error && !error.message.toLowerCase().includes('already exists')) {
    throw new Error(`Could not store controlled artifact: ${error.message}`)
  }
}

async function loadDeck(db: SupabaseClient, deckId: string): Promise<DeckRow> {
  const { data, error } = await db
    .from('decks')
    .select('deck_id, file_url, content_type, submitted_by_user_id')
    .eq('deck_id', deckId)
    .single()
  if (error || !data) throw new Error(error?.message || 'Deck not found')
  return data as DeckRow
}

export async function prepareControlledRepresentation(input: {
  db: SupabaseClient
  deckId: string
  requestedByUserId?: string | null
  representation: DocumentRepresentation
}): Promise<ControlledRepresentationArtifact> {
  const deck = await loadDeck(input.db, input.deckId)
  if ((input.representation as string) === 'provider_native_pdf') {
    throw new Error('provider_native_pdf is a legacy representation and cannot be prepared for a new run.')
  }

  const response = await fetch(deck.file_url)
  if (!response.ok) throw new Error(`Could not download source material: ${response.status}`)
  const sourceBytes = new Uint8Array(await response.arrayBuffer())
  const sourceSha = sha256(sourceBytes)

  const { data: existing } = await input.db
    .from('deck_representation_artifacts')
    .select('*')
    .eq('deck_id', input.deckId)
    .eq('representation_id', input.representation)
    .eq('representation_version', REPRESENTATION_VERSION)
    .eq('source_sha256', sourceSha)
    .eq('status', 'completed')
    .maybeSingle()
  if (existing) return hydrateArtifact(input.db, existing)

  const tempDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'trieval-representation-'))
  try {
    const pdf = isPdf(deck)
    if (!pdf && input.representation !== 'page_images' && input.representation !== 'ocr_text_plus_images') {
      throw new Error('Native text representations are unavailable for image-only submissions.')
    }
    const sourceMimeType = response.headers.get('content-type')?.split(';')[0]?.toLowerCase() || ''
    const imageMimeType = sourceMimeType === 'image/jpeg' || (deck.content_type || '').toLowerCase().includes('jpeg') || deck.file_url.toLowerCase().includes('.jpg') || deck.file_url.toLowerCase().includes('.jpeg')
      ? 'image/jpeg' as const
      : sourceMimeType === 'image/webp' || (deck.content_type || '').toLowerCase().includes('webp') || deck.file_url.toLowerCase().includes('.webp')
        ? 'image/webp' as const
        : 'image/png' as const

    const nativePages = pdf && (input.representation === 'text_linear' || input.representation === 'hybrid_text_plus_images')
      ? await extractPdfPages(sourceBytes)
      : []
    const renderedPages = input.representation === 'text_linear'
      ? []
      : pdf
        ? await renderPdfPages(sourceBytes, tempDirectory)
        : [{ file: `page-001.${imageMimeType === 'image/jpeg' ? 'jpg' : imageMimeType === 'image/webp' ? 'webp' : 'png'}`, bytes: sourceBytes }]
    const ocr = input.representation === 'ocr_text_plus_images'
      ? pdf
        ? await parsePdfWithModal({ deckId: input.deckId, fileUrl: deck.file_url })
        : await parseImageWithModal({ deckId: input.deckId, fileUrl: deck.file_url })
      : null
    const pageCount = Math.max(renderedPages.length, nativePages.length, ocr?.pages.length || 0)
    const pageRows: ControlledRepresentationArtifact['pages'] = []
    const pageImages: ControlledRepresentationArtifact['page_images'] = []
    const componentHashes: string[] = []
    const storagePrefix = `decks/${input.deckId}/${sourceSha}/${input.representation}/v${REPRESENTATION_VERSION}`

    for (let index = 0; index < pageCount; index += 1) {
      const pageNumber = index + 1
      const rendered = renderedPages[index]
      const ocrPage = ocr?.pages.find((page) => page.page_number === pageNumber)
      const pageText = input.representation === 'ocr_text_plus_images'
        ? ocrPage?.ocr_markdown || ''
        : nativePages[index] || ''
      const imageStoragePath = input.representation === 'text_linear' || !rendered
        ? null
        : `${storagePrefix}/pages/page-${String(pageNumber).padStart(4, '0')}.${pdf ? 'png' : imageMimeType.split('/')[1]}`
      let imageSha: string | null = null
      const dimensions = rendered ? imageDimensions(rendered.bytes) : { width: null, height: null }
      const ocrRawStoragePath = ocrPage
        ? `${storagePrefix}/ocr/page-${String(pageNumber).padStart(4, '0')}-raw.json`
        : null
      if (rendered && imageStoragePath) {
        imageSha = sha256(rendered.bytes)
        componentHashes.push(imageSha)
        await upload(input.db, imageStoragePath, rendered.bytes, pdf ? 'image/png' : imageMimeType)
        pageImages.push({
          file_name: path.basename(imageStoragePath),
          bytes: rendered.bytes,
          mime_type: pdf ? 'image/png' : imageMimeType,
        })
      }
      const textSha = sha256(pageText)
      if (input.representation !== 'page_images') componentHashes.push(textSha)
      if (ocrPage && ocrRawStoragePath) {
        await upload(input.db, ocrRawStoragePath, new TextEncoder().encode(JSON.stringify(ocrPage.raw_output || {}, null, 2)), 'application/json')
      }
      pageRows.push({
        page_number: pageNumber,
        text: pageText,
        image_storage_path: imageStoragePath,
        image_sha256: imageSha,
        image_width: dimensions.width,
        image_height: dimensions.height,
        ocr_markdown: ocrPage?.ocr_markdown || null,
        ocr_raw_storage_path: ocrRawStoragePath,
        text_sha256: textSha,
      })
    }

    const combinedText = pageRows.map((page) => page.text).join(TEXT_PAGE_BOUNDARY).trim()
    if (input.representation === 'text_linear' && !combinedText) {
      throw new Error('Native text extraction found no machine-readable PDF text.')
    }
    const wasTruncated = combinedText.length > MAX_EXTRACTED_CHARACTERS
    const text = wasTruncated ? Array.from(combinedText).slice(0, MAX_EXTRACTED_CHARACTERS).join('') : combinedText
    const artifactSha = orderedArtifactHash([
      ...componentHashes,
      input.representation,
      REPRESENTATION_VERSION,
      JSON.stringify({ render_width: RENDER_WIDTH, format: pdf ? 'png' : imageMimeType }),
    ])
    const manifest = {
      source_sha256: sourceSha,
      representation_id: input.representation,
      representation_version: REPRESENTATION_VERSION,
      page_count: pageCount,
      text_page_boundary: TEXT_PAGE_BOUNDARY,
      render_settings: input.representation === 'text_linear'
        ? null
        : { renderer: 'pdftoppm', width_px: RENDER_WIDTH, format: 'png' },
      extractor: input.representation === 'ocr_text_plus_images' ? null : 'pdf-parse-fork-page-render',
      ocr_provider: ocr?.provider || null,
      ocr_model: ocr?.model || null,
      component_hashes: componentHashes,
      truncation_status: wasTruncated ? 'truncated' : 'not_truncated',
      pages: pageRows.map(({ page_number, text_sha256, image_sha256, image_storage_path, ocr_raw_storage_path }) => ({
        page_number, text_sha256, image_sha256, image_storage_path, ocr_raw_storage_path,
      })),
    }
    const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest, null, 2))
    const textBytes = new TextEncoder().encode(text)
    const manifestStoragePath = `${storagePrefix}/manifest.json`
    const textStoragePath = `${storagePrefix}/document.txt`
    await upload(input.db, manifestStoragePath, manifestBytes, 'application/json')
    if (input.representation !== 'page_images') await upload(input.db, textStoragePath, textBytes, 'text/plain; charset=utf-8')

    const { data: artifact, error: artifactError } = await input.db
      .from('deck_representation_artifacts')
      .insert({
        deck_id: input.deckId,
        representation_id: input.representation,
        representation_version: REPRESENTATION_VERSION,
        source_sha256: sourceSha,
        artifact_sha256: artifactSha,
        status: 'completed',
        storage_prefix: storagePrefix,
        manifest_json: { ...manifest, manifest_storage_path: manifestStoragePath, text_storage_path: input.representation === 'page_images' ? null : textStoragePath },
        extractor_version: input.representation === 'ocr_text_plus_images' ? null : 'pdf-parse-fork-page-render',
        renderer_version: input.representation === 'text_linear' ? null : `pdftoppm-width-${RENDER_WIDTH}`,
        ocr_provider: ocr?.provider || null,
        generation_parameters: { max_characters: MAX_EXTRACTED_CHARACTERS, page_boundary: TEXT_PAGE_BOUNDARY },
        page_count: pageCount,
        character_count: text.length,
        truncation_status: wasTruncated ? 'truncated' : 'not_truncated',
        created_by_user_id: input.requestedByUserId || deck.submitted_by_user_id || null,
      })
      .select('*')
      .single()
    if (artifactError || !artifact) throw new Error(artifactError?.message || 'Could not persist representation artifact')

    const { error: pageError } = await input.db.from('deck_representation_pages').insert(pageRows.map((page) => ({
      artifact_id: artifact.artifact_id,
      deck_id: input.deckId,
      ...page,
      ocr_raw_output: null,
      ocr_raw_storage_path: page.ocr_raw_storage_path || null,
      ocr_metadata: ocr?.pages.find((candidate) => candidate.page_number === page.page_number)?.image_metadata || {},
    })))
    if (pageError) throw new Error(`Could not persist representation pages: ${pageError.message}`)

    return {
      artifact_id: artifact.artifact_id,
      deck_id: input.deckId,
      representation_id: input.representation,
      representation_version: REPRESENTATION_VERSION,
      source_sha256: sourceSha,
      artifact_sha256: artifactSha,
      status: 'completed',
      storage_prefix: storagePrefix,
      manifest,
      text,
      text_available: Boolean(text),
      was_truncated: wasTruncated,
      pages: pageRows,
      page_images: pageImages,
    }
  } finally {
    await fs.rm(tempDirectory, { recursive: true, force: true }).catch(() => undefined)
  }
}

async function hydrateArtifact(
  db: SupabaseClient,
  row: Record<string, unknown>,
  options: { includeImageBytes?: boolean } = {},
): Promise<ControlledRepresentationArtifact> {
  const { data: pages, error } = await db
    .from('deck_representation_pages')
    .select('page_number, text, image_storage_path, image_sha256, image_width, image_height, ocr_markdown, ocr_raw_storage_path, text_sha256')
    .eq('artifact_id', row.artifact_id)
    .order('page_number', { ascending: true })
  if (error) throw new Error(error.message)
  const manifest = (row.manifest_json && typeof row.manifest_json === 'object' ? row.manifest_json : {}) as Record<string, unknown>
  const text = (pages || []).map((page) => page.text || '').join(TEXT_PAGE_BOUNDARY).trim()
  const pageImages: ControlledRepresentationArtifact['page_images'] = []
  if (options.includeImageBytes !== false) {
    for (const page of pages || []) {
      if (!page.image_storage_path) continue
      const { data, error: downloadError } = await db.storage.from(STORAGE_BUCKET).download(page.image_storage_path)
      if (downloadError || !data) throw new Error(downloadError?.message || 'Could not load stored page image')
      pageImages.push({
        file_name: path.basename(page.image_storage_path),
        bytes: new Uint8Array(await data.arrayBuffer()),
        mime_type: page.image_storage_path.toLowerCase().endsWith('.jpg') || page.image_storage_path.toLowerCase().endsWith('.jpeg')
          ? 'image/jpeg'
          : page.image_storage_path.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/png',
      })
    }
  }
  return {
    artifact_id: String(row.artifact_id),
    deck_id: String(row.deck_id),
    representation_id: row.representation_id as DocumentRepresentation,
    representation_version: String(row.representation_version),
    source_sha256: String(row.source_sha256),
    artifact_sha256: String(row.artifact_sha256),
    status: 'completed',
    storage_prefix: String(row.storage_prefix || ''),
    manifest,
    text,
    text_available: Boolean(text),
    was_truncated: row.truncation_status === 'truncated',
    pages: (pages || []) as ControlledRepresentationArtifact['pages'],
    page_images: pageImages,
  }
}

export async function loadControlledRepresentationArtifact(input: {
  db: SupabaseClient
  deckId: string
  representation: DocumentRepresentation
  includeImageBytes?: boolean
}): Promise<ControlledRepresentationArtifact | null> {
  const { data: row, error } = await input.db
    .from('deck_representation_artifacts')
    .select('*')
    .eq('deck_id', input.deckId)
    .eq('representation_id', input.representation)
    .eq('status', 'completed')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return row
    ? hydrateArtifact(input.db, row as Record<string, unknown>, { includeImageBytes: input.includeImageBytes })
    : null
}

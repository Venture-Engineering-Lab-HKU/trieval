import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import type { SupabaseClient } from '@supabase/supabase-js'
import { config } from './config.ts'

const execFileAsync = promisify(execFile)
const STORAGE_BUCKET = 'evaluation-inputs'
const REPRESENTATION_VERSION = '1'
const RENDER_WIDTH = 1100
const MAX_EXTRACTED_CHARACTERS = 180_000
const TEXT_PAGE_BOUNDARY = '\n\n\f\n\n'
const SUPPORTED_REPRESENTATIONS = new Set(['text_linear', 'page_images', 'hybrid_text_plus_images', 'ocr_text_plus_images'])

type Representation = 'text_linear' | 'page_images' | 'hybrid_text_plus_images' | 'ocr_text_plus_images'

function sha256(value: Uint8Array | string): string {
  return createHash('sha256').update(value).digest('hex')
}

function orderedHash(parts: string[]): string {
  const hash = createHash('sha256')
  parts.forEach((part, index) => hash.update(`component-${index}:${part}\0`))
  return hash.digest('hex')
}

function dimensions(bytes: Uint8Array): { width: number | null; height: number | null } {
  if (bytes.length >= 24 && String.fromCharCode(...bytes.slice(1, 4)) === 'PNG') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    return { width: view.getUint32(16), height: view.getUint32(20) }
  }
  return { width: null, height: null }
}

function cleanText(value: string): string {
  return value.replace(/\u0000/g, ' ').trim()
}

function resolveWorkerSourceUrl(fileUrl: string): string {
  let parsed: URL
  try {
    parsed = new URL(fileUrl)
  } catch {
    return fileUrl
  }

  const isLoopback = parsed.hostname === 'localhost'
    || parsed.hostname === '127.0.0.1'
    || parsed.hostname === '[::1]'
    || parsed.hostname === '::1'
  if (!isLoopback) return fileUrl

  if (!config.webBaseUrl) {
    throw new Error('Source material uses a loopback URL, but TRIEVAL_WEB_BASE_URL is not configured on the worker')
  }

  const base = new URL(config.webBaseUrl)
  return new URL(`${parsed.pathname}${parsed.search}`, base).toString()
}

async function upload(db: SupabaseClient, storagePath: string, bytes: Uint8Array, contentType: string) {
  const { error } = await db.storage.from(STORAGE_BUCKET).upload(storagePath, bytes, { contentType, upsert: false })
  if (error && !error.message.toLowerCase().includes('already exists')) {
    throw new Error(`Could not store controlled artifact: ${error.message}`)
  }
}

async function extractPdfPages(sourcePath: string, directory: string): Promise<string[]> {
  const textPath = path.join(directory, 'document.txt')
  try {
    await execFileAsync(config.pdftotextBin, ['-enc', 'UTF-8', sourcePath, textPath], { maxBuffer: 8 * 1024 * 1024 })
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`Controlled text extraction requires pdftotext: ${detail}`)
  }
  const text = await fs.readFile(textPath, 'utf8')
  return text.split('\f').map(cleanText)
}

async function renderPdfPages(sourcePath: string, directory: string) {
  const prefix = path.join(directory, 'page')
  try {
    await execFileAsync(config.pdftoppmBin, [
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
  return Promise.all(files.map(async (file) => ({ file, bytes: new Uint8Array(await fs.readFile(path.join(directory, file))) })))
}

async function requestOcr(input: { deckId: string; fileUrl: string; isPdf: boolean }) {
  if (!config.modalOcrEndpoint) throw new Error('MODAL_OCR_ENDPOINT is not configured on the Linux worker')
  const operation = input.isPdf ? 'parse-pdf' : 'parse-image'
  const configuredEndpoint = config.modalOcrEndpoint.replace(/\/+$/, '')
  const endpoint = configuredEndpoint.endsWith(`/${operation}`)
    ? configuredEndpoint
    : `${configuredEndpoint}/${operation}`
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(config.modalOcrSecret ? { Authorization: `Bearer ${config.modalOcrSecret}` } : {}),
    },
    body: JSON.stringify(input.isPdf
      ? { deck_id: input.deckId, file_url: input.fileUrl, max_pages: config.ocrMaxPages }
      : { deck_id: input.deckId, file_url: input.fileUrl }),
  })
  if (!response.ok) throw new Error(`OCR preparation failed with HTTP ${response.status}: ${await response.text().catch(() => '')}`)
  const payload = await response.json() as { provider?: string; model?: string; pages?: Array<{ page_number: number; ocr_markdown?: string; raw_output?: unknown; image_metadata?: Record<string, unknown> }>; combined_markdown?: string }
  if (!Array.isArray(payload.pages) || typeof payload.combined_markdown !== 'string') throw new Error('OCR returned an invalid response')
  return payload
}

export async function prepareRepresentationJob(db: SupabaseClient, preparationJobId: string): Promise<string> {
  const { data: job, error: jobError } = await db
    .from('deck_representation_jobs')
    .select('preparation_job_id, deck_id, requested_by_user_id, representation_id, representation_version')
    .eq('preparation_job_id', preparationJobId)
    .single()
  if (jobError || !job) throw new Error(jobError?.message || 'Representation job not found')
  if (!SUPPORTED_REPRESENTATIONS.has(job.representation_id)) throw new Error(`Unsupported controlled representation: ${job.representation_id}`)
  const representation = job.representation_id as Representation

  const { data: deck, error: deckError } = await db
    .from('decks')
    .select('deck_id, file_url, content_type, submitted_by_user_id')
    .eq('deck_id', job.deck_id)
    .single()
  if (deckError || !deck) throw new Error(deckError?.message || 'Deck not found')

  const sourceUrl = resolveWorkerSourceUrl(deck.file_url)
  let response: Response
  try {
    response = await fetch(sourceUrl)
  } catch {
    throw new Error(`Could not fetch source material from ${new URL(sourceUrl).origin}`)
  }
  if (!response.ok) throw new Error(`Could not download source material: ${response.status}`)
  const sourceBytes = new Uint8Array(await response.arrayBuffer())
  const sourceSha = sha256(sourceBytes)
  await db.from('deck_representation_jobs').update({ source_sha256: sourceSha }).eq('preparation_job_id', preparationJobId)

  const { data: existing } = await db
    .from('deck_representation_artifacts')
    .select('artifact_id')
    .eq('deck_id', job.deck_id)
    .eq('representation_id', representation)
    .eq('representation_version', REPRESENTATION_VERSION)
    .eq('source_sha256', sourceSha)
    .eq('status', 'completed')
    .maybeSingle()
  if (existing?.artifact_id) return String(existing.artifact_id)

  const isPdf = (deck.content_type || 'pdf') === 'pdf'
  if (!isPdf && representation !== 'page_images' && representation !== 'ocr_text_plus_images') {
    throw new Error('Native text representations are unavailable for image-only submissions.')
  }

  const sourceMime = response.headers.get('content-type')?.split(';')[0].toLowerCase() || 'image/png'
  const imageMime = sourceMime === 'image/jpeg' || deck.file_url.toLowerCase().match(/\.jpe?g(?:$|\?)/) ? 'image/jpeg' : sourceMime === 'image/webp' ? 'image/webp' : 'image/png'
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'trieval-representation-'))
  try {
    const sourcePath = path.join(directory, isPdf ? 'source.pdf' : `source.${imageMime.split('/')[1]}`)
    await fs.writeFile(sourcePath, sourceBytes)
    const nativePages = isPdf && (representation === 'text_linear' || representation === 'hybrid_text_plus_images')
      ? await extractPdfPages(sourcePath, directory)
      : []
    const renderedPages = representation === 'text_linear'
      ? []
      : isPdf
        ? await renderPdfPages(sourcePath, directory)
        : [{ file: `page-001.${imageMime.split('/')[1]}`, bytes: sourceBytes }]
    const ocr = representation === 'ocr_text_plus_images'
      ? await requestOcr({ deckId: job.deck_id, fileUrl: deck.file_url, isPdf })
      : null
    const pageCount = Math.max(nativePages.length, renderedPages.length, ocr?.pages?.length || 0)
    const storagePrefix = `decks/${job.deck_id}/${sourceSha}/${representation}/v${REPRESENTATION_VERSION}`
    const componentHashes: string[] = []
    const pageRows: Array<Record<string, unknown>> = []

    for (let index = 0; index < pageCount; index += 1) {
      const pageNumber = index + 1
      const rendered = renderedPages[index]
      const ocrPage = ocr?.pages?.find((page) => page.page_number === pageNumber)
      const pageText = representation === 'ocr_text_plus_images' ? cleanText(ocrPage?.ocr_markdown || '') : nativePages[index] || ''
      const imagePath = representation === 'text_linear' || !rendered ? null : `${storagePrefix}/pages/page-${String(pageNumber).padStart(4, '0')}.${isPdf ? 'png' : imageMime.split('/')[1]}`
      const imageSha = rendered ? sha256(rendered.bytes) : null
      if (imageSha) componentHashes.push(imageSha)
      const textSha = sha256(pageText)
      if (representation !== 'page_images') componentHashes.push(textSha)
      const ocrRawPath = ocrPage ? `${storagePrefix}/ocr/page-${String(pageNumber).padStart(4, '0')}-raw.json` : null
      if (rendered && imagePath) await upload(db, imagePath, rendered.bytes, isPdf ? 'image/png' : imageMime)
      if (ocrPage && ocrRawPath) await upload(db, ocrRawPath, new TextEncoder().encode(JSON.stringify(ocrPage.raw_output || {}, null, 2)), 'application/json')
      const size = rendered ? dimensions(rendered.bytes) : { width: null, height: null }
      pageRows.push({
        page_number: pageNumber,
        text: pageText,
        text_sha256: textSha,
        image_storage_path: imagePath,
        image_sha256: imageSha,
        image_width: size.width,
        image_height: size.height,
        ocr_raw_output: null,
        ocr_raw_storage_path: ocrRawPath,
        ocr_markdown: ocrPage?.ocr_markdown || null,
        ocr_metadata: ocrPage?.image_metadata || {},
      })
    }

    const combined = pageRows.map((page) => String(page.text || '')).join(TEXT_PAGE_BOUNDARY).trim()
    // Hybrid keeps page images as the source of truth when a scanned PDF has
    // no native text. Only text-only mode requires machine-readable text.
    if (representation === 'text_linear' && !combined) throw new Error('Native text extraction found no machine-readable PDF text.')
    const truncated = combined.length > MAX_EXTRACTED_CHARACTERS
    const text = truncated ? Array.from(combined).slice(0, MAX_EXTRACTED_CHARACTERS).join('') : combined
    const artifactSha = orderedHash([...componentHashes, representation, REPRESENTATION_VERSION, JSON.stringify({ renderer: 'pdftoppm', width: RENDER_WIDTH, extractor: 'pdftotext' })])
    const manifest = {
      source_sha256: sourceSha,
      representation_id: representation,
      representation_version: REPRESENTATION_VERSION,
      page_count: pageCount,
      text_page_boundary: TEXT_PAGE_BOUNDARY,
      render_settings: representation === 'text_linear' ? null : { renderer: 'pdftoppm', width_px: RENDER_WIDTH, format: isPdf ? 'png' : imageMime.split('/')[1] },
      extractor: representation === 'ocr_text_plus_images' ? null : 'poppler-pdftotext',
      ocr_provider: ocr?.provider || null,
      ocr_model: ocr?.model || null,
      component_hashes: componentHashes,
      truncation_status: truncated ? 'truncated' : 'not_truncated',
      pages: pageRows.map((page) => ({ page_number: page.page_number, text_sha256: page.text_sha256, image_sha256: page.image_sha256, image_storage_path: page.image_storage_path, ocr_raw_storage_path: page.ocr_raw_storage_path })),
    }
    const manifestPath = `${storagePrefix}/manifest.json`
    const textPath = `${storagePrefix}/document.txt`
    await upload(db, manifestPath, new TextEncoder().encode(JSON.stringify(manifest, null, 2)), 'application/json')
    if (representation !== 'page_images') await upload(db, textPath, new TextEncoder().encode(text), 'text/plain; charset=utf-8')
    const { data: artifact, error: artifactError } = await db.from('deck_representation_artifacts').insert({
      deck_id: job.deck_id,
      representation_id: representation,
      representation_version: REPRESENTATION_VERSION,
      source_sha256: sourceSha,
      artifact_sha256: artifactSha,
      status: 'completed',
      storage_prefix: storagePrefix,
      manifest_json: { ...manifest, manifest_storage_path: manifestPath, text_storage_path: representation === 'page_images' ? null : textPath },
      extractor_version: representation === 'ocr_text_plus_images' ? null : 'poppler-pdftotext',
      renderer_version: representation === 'text_linear' ? null : `pdftoppm-width-${RENDER_WIDTH}`,
      ocr_provider: ocr?.provider || null,
      generation_parameters: { max_characters: MAX_EXTRACTED_CHARACTERS, page_boundary: TEXT_PAGE_BOUNDARY },
      page_count: pageCount,
      character_count: text.length,
      truncation_status: truncated ? 'truncated' : 'not_truncated',
      created_by_user_id: job.requested_by_user_id || deck.submitted_by_user_id || null,
    }).select('artifact_id').single()
    if (artifactError || !artifact) {
      const { data: raced } = await db.from('deck_representation_artifacts').select('artifact_id').eq('deck_id', job.deck_id).eq('representation_id', representation).eq('representation_version', REPRESENTATION_VERSION).eq('source_sha256', sourceSha).eq('status', 'completed').maybeSingle()
      if (raced?.artifact_id) return String(raced.artifact_id)
      throw new Error(artifactError?.message || 'Could not persist representation artifact')
    }
    const { error: pageError } = await db.from('deck_representation_pages').insert(pageRows.map((page) => ({ artifact_id: artifact.artifact_id, deck_id: job.deck_id, ...page })))
    if (pageError) throw new Error(`Could not persist representation pages: ${pageError.message}`)
    return String(artifact.artifact_id)
  } finally {
    await fs.rm(directory, { recursive: true, force: true }).catch(() => undefined)
  }
}
